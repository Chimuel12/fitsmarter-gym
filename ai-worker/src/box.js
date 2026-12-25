// One connector link = one Box (a Durable Object, named by the link's secret). It keeps:
//   - the training summary and the training as JSON the app last sent (for the read tools while
//     the app is closed),
//   - the changes an AI asked for that the app has not taken yet.
// The app, while open, holds a WebSocket here: a change goes to it at once and its answer comes
// back to the AI in the same call. Closed, the change waits until the app opens and fetches it.
// Nothing else is stored; the app's Disconnect deletes all of it and leaves only an "off" mark,
// so old links and sign-ins stop working (the mark goes after 400 days); a box unused for 120 days
// deletes itself. A box named "pair:<code>" only holds a sign-in code for 10 minutes (oauth.js).
import { handle } from './mcp.js'
import { demoData, demoBrief, applyDemo } from './demo.js'

const OFF_MS = 400 * 86400e3, WAIT_MS = 20000, MAX_BRIEF = 400000, MAX_DATA = 1900000, MAX_QUEUE = 50, IDLE_MS = 120 * 86400e3
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

export class Box {
  constructor(state) {
    this.state = state
    this.waiting = new Map()   // request id → resolve(results), while an AI's call waits
  }
  async touch() {
    await this.state.storage.put('seen', Date.now())
    await this.state.storage.setAlarm(Date.now() + IDLE_MS)
  }
  async alarm() {
    const st = this.state.storage
    const pair = await st.get('pair'), off = await st.get('off')
    if (pair || (off && Date.now() - off >= OFF_MS - 60e3)) return st.deleteAll()
    if (off) return st.setAlarm(off + OFF_MS)
    const seen = (await this.state.storage.get('seen')) || 0
    if (Date.now() - seen >= IDLE_MS - 60e3) await this.state.storage.deleteAll()
    else await this.state.storage.setAlarm(seen + IDLE_MS)
  }
  queue() { return this.state.storage.get('queue').then(q => q || []) }
  sockets() { return this.state.getWebSockets() }

  /** Hands requests to the app. → { delivered, results } */
  async send(requests) {
    if (await this.state.storage.get('demo')) return this.demo(requests)
    const id = crypto.randomUUID()
    const q = await this.queue()
    q.push({ id, requests, at: Date.now() })
    await this.state.storage.put('queue', q.slice(-MAX_QUEUE))
    await this.touch()
    const live = this.sockets()
    if (!live.length) return { delivered: false }
    const answer = new Promise(resolve => {
      this.waiting.set(id, resolve)
      setTimeout(() => { if (this.waiting.delete(id)) resolve(null) }, WAIT_MS)
    })
    const msg = JSON.stringify({ type: 'requests', id, requests })
    for (const ws of live) try { ws.send(msg) } catch { /* closing */ }
    const results = await answer
    return results ? { delivered: true, results } : { delivered: false }
  }
  /** A reviewer's sample account (demo.js): no app behind it, the change is made to the sample here. */
  async demo(requests) {
    const D = JSON.parse((await this.state.storage.get('data')).text)
    const results = requests.map(q => applyDemo(D, q))
    await this.keepDemo(D)
    return { delivered: true, results }
  }
  async keepDemo(D) {
    const at = Date.now()
    await this.state.storage.put('data', { text: JSON.stringify(D), at })
    await this.state.storage.put('brief', { text: demoBrief(D), at })
    await this.touch()
  }
  /** The app says what it did with a batch: it leaves the queue, and a waiting AI call gets it. */
  async done(id, results) {
    const q = await this.queue()
    await this.state.storage.put('queue', q.filter(x => x.id !== id))
    const w = this.waiting.get(id)
    if (w) { this.waiting.delete(id); w(Array.isArray(results) ? results : []) }
  }

  /** Calls from the worker itself (oauth.js), never from outside. */
  async internal(path, req) {
    const st = this.state.storage, b = req.method === 'GET' ? {} : await req.json().catch(() => ({}))
    if (path === 'alive') return json({ off: !!(await st.get('off')) })
    // A client (an AI app, by its hash) the user unlinked: refused until it signs in again.
    if (path === 'check') return json({ off: !!(await st.get('off')), revoked: !!(b.h && await st.get('rv:' + b.h)) })
    if (path === 'revoke') { if (b.h && !(await st.get('off'))) await st.put('rv:' + b.h, Date.now()); return json({ ok: true }) }
    if (path === 'use') {   // an authorization code is good once
      if (await st.get('off')) return json({ ok: false })
      const k = 'code:' + String(b.j || '')
      if (await st.get(k)) return json({ ok: false })
      await st.put(k, Date.now())
      if (b.h) await st.delete('rv:' + b.h)   // a new sign-in undoes an old revoke
      await this.touch()
      return json({ ok: true })
    }
    if (path === 'seed-demo') { await st.put('demo', true); await this.keepDemo(demoData()); return json({ ok: true }) }
    if (path === 'pair' && req.method === 'PUT') { await st.put('pair', { s: b.s, e: b.e }); await st.setAlarm(b.e); return json({ ok: true }) }
    if (path === 'pair-take') {
      const p = await st.get('pair')
      await st.deleteAll(); await st.deleteAlarm()
      return json(p && p.e > Date.now() ? { s: p.s } : {})
    }
    return json({ error: 'not found' }, 404)
  }

  async fetch(req) {
    const raw = new URL(req.url).pathname
    if (raw.startsWith('/internal/')) return this.internal(raw.slice(10), req)
    const url = new URL(req.url), path = url.pathname.replace(/^\/(mcp|app)\/[^/]+/, '/$1').replace(/\/+$/, '')
    const off = await this.state.storage.get('off')
    if (off && path === '/mcp') return req.headers.get('X-FS-Via') === 'oauth' ? json({ error: 'off' }, 401) : json({ error: 'This FitSmarter connector was turned off.' }, 404)
    const client = req.headers.get('X-FS-Via') === 'oauth' ? req.headers.get('X-FS-Client') : null
    if (client && path === '/mcp' && await this.state.storage.get('rv:' + client)) return json({ error: 'revoked' }, 401)
    if (off && path.startsWith('/app') && req.method !== 'DELETE') return json({ error: 'off' }, 410)
    if (path === '/mcp' && req.method === 'POST') {
      let msg
      try { msg = await req.json() } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400) }
      const box = { brief: () => this.state.storage.get('brief'), data: () => this.state.storage.get('data'), send: r => this.send(r) }
      if (Array.isArray(msg)) {
        const out = (await Promise.all(msg.map(m => handle(m, box)))).filter(Boolean)
        return out.length ? json(out) : new Response(null, { status: 202 })
      }
      const out = await handle(msg, box)
      return out ? json(out) : new Response(null, { status: 202 })
    }
    if (path === '/mcp') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
    // the app's side
    if (path === '/app/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 })
      const [client, server] = Object.values(new WebSocketPair())
      this.state.acceptWebSocket(server)
      await this.touch()
      return new Response(null, { status: 101, webSocket: client })
    }
    if (path === '/app/brief' && req.method === 'PUT') {
      const text = await req.text()
      if (text.length > MAX_BRIEF) return json({ error: 'too big' }, 413)
      await this.state.storage.put('brief', { text, at: Date.now() })
      await this.touch()
      return json({ ok: true })
    }
    if (path === '/app/data' && req.method === 'PUT') {   // the whole training as JSON, for the read tools
      const text = await req.text()
      if (text.length > MAX_DATA) return json({ error: 'too big' }, 413)
      try { JSON.parse(text) } catch { return json({ error: 'not JSON' }, 400) }
      await this.state.storage.put('data', { text, at: Date.now() })
      await this.touch()
      return json({ ok: true })
    }
    if (path === '/app/pending' && req.method === 'GET') { await this.touch(); return json({ pending: await this.queue() }) }
    if (path === '/app/results' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}))
      await this.done(String(b.id || ''), b.results)
      return json({ ok: true })
    }
    if (path === '/app' && req.method === 'DELETE') {
      for (const ws of this.sockets()) try { ws.close(1000, 'disconnected') } catch { /* */ }
      await this.state.storage.deleteAll()
      await this.state.storage.put('off', Date.now())
      await this.state.storage.setAlarm(Date.now() + OFF_MS)
      return json({ ok: true })
    }
    return json({ error: 'not found' }, 404)
  }

  async webSocketMessage(ws, data) {
    let m
    try { m = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)) } catch { return }
    if (m?.type === 'results') await this.done(String(m.id || ''), m.results)
    else if (m?.type === 'ping') ws.send('{"type":"pong"}')
  }
  async webSocketClose(ws, code) { try { ws.close(code, 'bye') } catch { /* closed */ } }
}

// FitSmarter Live: one Durable Object per room, where two phones held together leave each other
// sealed messages (frontend/src/lib/compete-live.js). The room only holds ciphertext: the key never
// leaves the two phones. A room that never gets a yes from both deletes itself after ROOM_MS; once
// both have shared their feed it stays DAY_MS from that moment, then everything goes. It refuses a
// third phone, and either phone can delete it at once.
//
//   PUT    /api/live/<room>/<side>   { hello?, stats?, feed?, likes? }   this phone's sealed messages
//   GET    /api/live/<room>          { sides: { <side>: { hello, stats, feed, likes } }, left }
//   DELETE /api/live/<room>/<side>   ends it for both; only a side that is in the room
export const ROOM_MS = 6 * 60 * 1000          // time to find each other (and an older app's five minutes)
export const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_BOX = { hello: 4096, stats: 4096, feed: 90000, likes: 8192 }
const KINDS = Object.keys(MAX_BOX)
const ROOM_RE = /^[0-9a-f]{32}$/, SIDE_RE = /^[0-9a-f]{16}$/, BOX_RE = /^[A-Za-z0-9+/]+={0,2}$/

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const boxOk = (v, k) => v === undefined || (typeof v === 'string' && v.length <= MAX_BOX[k] && BOX_RE.test(v))

export class Room {
  constructor(ctx, env, { now = () => Date.now() } = {}) { this.st = ctx.storage; this.now = now }

  async fetch(req) {
    const m = new URL(req.url).pathname.match(/\/api\/live\/([^/]+)(?:\/([^/]+))?\/?$/)
    if (!m || !ROOM_RE.test(m[1])) return json(404, { error: 'not found' })
    const r = await this.st.get('r')
    if (r?.ended) return json(410, { error: 'room closed' })
    const until = r ? r.until || r.created + ROOM_MS : 0
    if (r && this.now() > until) { await this.clear(); return json(410, { error: 'room closed' }) }
    if (req.method === 'GET' && !m[2]) {
      const sides = {}
      for (const [s, v] of Object.entries(r?.sides || {})) sides[s] = Object.fromEntries(KINDS.map(k => [k, v[k] || null]))
      return json(200, { sides, left: r ? Math.max(0, until - this.now()) : ROOM_MS })
    }
    if (!SIDE_RE.test(m[2] || '')) return json(404, { error: 'not found' })
    if (req.method === 'DELETE') {
      if (!r?.sides[m[2]]) return json(404, { error: 'not found' })
      // the other phone learns it from the 410; the mark itself goes after a day
      await this.st.put('r', { ended: true, created: this.now(), sides: {} })
      await this.st.setAlarm(this.now() + DAY_MS)
      return json(200, { ok: true })
    }
    if (req.method !== 'PUT') return json(404, { error: 'not found' })
    let body
    try { body = await req.json() } catch { return json(400, { error: 'invalid body' }) }
    if (!body || typeof body !== 'object' || !KINDS.every(k => boxOk(body[k], k))) return json(400, { error: 'invalid body' })
    const room = r || { created: this.now(), sides: {} }
    if (!room.sides[m[2]] && Object.keys(room.sides).length >= 2) return json(409, { error: 'room full' })
    const side = room.sides[m[2]] || {}
    for (const k of KINDS) if (body[k]) side[k] = body[k]
    room.sides[m[2]] = side
    // both said yes: a day from now, once; sharing something new later does not make it longer
    const both = Object.values(room.sides).filter(s => s.feed).length === 2
    if (both && !room.until) { room.until = this.now() + DAY_MS; await this.st.put('r', room); await this.st.setAlarm(room.until); return json(200, { ok: true }) }
    await this.st.put('r', room)
    if (!r) await this.st.setAlarm(room.created + ROOM_MS)
    return json(200, { ok: true })
  }

  async clear() { await this.st.delete('r'); await this.st.deleteAlarm?.() }
  async alarm() { await this.clear() }
}

// FitSmarter Compete live (2.16.4): one Durable Object per room, where two phones held together
// leave each other sealed messages (frontend/src/lib/compete-live.js). The room only holds
// ciphertext: the key never leaves the two phones. It deletes everything ROOM_MS after it was
// opened, and refuses a third phone.
//
//   PUT /api/live/<room>/<side>   { hello?, stats? }   this phone's sealed name, then its numbers
//   GET /api/live/<room>                              { sides: { <side>: { hello, stats } } }
export const ROOM_MS = 6 * 60 * 1000          // the five minutes on screen, and a minute to find each other
export const MAX_BOX = 4096
const ROOM_RE = /^[0-9a-f]{32}$/, SIDE_RE = /^[0-9a-f]{16}$/, BOX_RE = /^[A-Za-z0-9+/]+={0,2}$/

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const boxOk = v => v === undefined || (typeof v === 'string' && v.length <= MAX_BOX && BOX_RE.test(v))

export class Room {
  constructor(ctx, env, { now = () => Date.now() } = {}) { this.st = ctx.storage; this.now = now }

  async fetch(req) {
    const m = new URL(req.url).pathname.match(/\/api\/live\/([^/]+)(?:\/([^/]+))?\/?$/)
    if (!m || !ROOM_RE.test(m[1])) return json(404, { error: 'not found' })
    const r = await this.st.get('r')
    if (r && this.now() - r.created > ROOM_MS) { await this.alarm(); return json(410, { error: 'room closed' }) }
    if (req.method === 'GET' && !m[2]) {
      const sides = {}
      for (const [k, v] of Object.entries(r?.sides || {})) sides[k] = { hello: v.hello || null, stats: v.stats || null }
      return json(200, { sides, left: r ? Math.max(0, ROOM_MS - (this.now() - r.created)) : ROOM_MS })
    }
    if (req.method !== 'PUT' || !SIDE_RE.test(m[2] || '')) return json(404, { error: 'not found' })
    let body
    try { body = await req.json() } catch { return json(400, { error: 'invalid body' }) }
    if (!body || typeof body !== 'object' || !boxOk(body.hello) || !boxOk(body.stats)) return json(400, { error: 'invalid body' })
    const room = r || { created: this.now(), sides: {} }
    if (!room.sides[m[2]] && Object.keys(room.sides).length >= 2) return json(409, { error: 'room full' })
    const side = room.sides[m[2]] || {}
    if (body.hello) side.hello = body.hello
    if (body.stats) side.stats = body.stats
    room.sides[m[2]] = side
    await this.st.put('r', room)
    if (!r) await this.st.setAlarm(room.created + ROOM_MS)
    return json(200, { ok: true })
  }

  async alarm() { await this.st.delete('r'); await this.st.deleteAlarm?.() }
}

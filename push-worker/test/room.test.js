import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Room, ROOM_MS, DAY_MS } from '../src/room.js'
import worker from '../src/index.js'

function storage() {
  const m = new Map(); let alarm = null
  return { m, get alarm() { return alarm }, async get(k) { return structuredClone(m.get(k)) }, async put(k, v) { m.set(k, structuredClone(v)) }, async delete(k) { m.delete(k) }, async setAlarm(t) { alarm = t }, async deleteAlarm() { alarm = null } }
}
const ROOM = 'a'.repeat(32), A = '1'.repeat(16), B = '2'.repeat(16), C = '3'.repeat(16)
function setup() {
  const st = storage(), clock = { t: 1_800_000_000_000 }
  const room = new Room({ storage: st }, {}, { now: () => clock.t })
  const call = async (method, path, body) => { const r = await room.fetch(new Request('https://x/api/live/' + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: r.status, body: await r.json() } }
  return { st, clock, room, call }
}

test('two phones leave sealed messages, a third is refused', async () => {
  const { st, clock, call } = setup()
  assert.deepEqual((await call('GET', ROOM)).body.sides, {})
  assert.equal((await call('PUT', `${ROOM}/${A}`, { hello: 'aGVsbG8=' })).status, 200)
  assert.equal(st.alarm, clock.t + ROOM_MS)
  assert.equal((await call('PUT', `${ROOM}/${B}`, { hello: 'Ymk=' })).status, 200)
  assert.equal((await call('PUT', `${ROOM}/${A}`, { stats: 'c3RhdHM=' })).status, 200)
  assert.equal((await call('PUT', `${ROOM}/${C}`, { hello: 'eA==' })).status, 409)
  const g = (await call('GET', ROOM)).body
  assert.deepEqual(g.sides[A], { hello: 'aGVsbG8=', stats: 'c3RhdHM=', feed: null, likes: null })
  assert.deepEqual(g.sides[B], { hello: 'Ymk=', stats: null, feed: null, likes: null })
})

test('only sealed text, small, under valid names', async () => {
  const { call } = setup()
  assert.equal((await call('PUT', `${ROOM}/${A}`, { hello: '<script>' })).status, 400)
  assert.equal((await call('PUT', `${ROOM}/${A}`, { hello: 'A'.repeat(5000) })).status, 400)
  assert.equal((await call('PUT', `${ROOM}/xyz`, { hello: 'AA==' })).status, 404)
  assert.equal((await call('GET', 'nope')).status, 404)
})

test('everything is deleted when the time is up', async () => {
  const { st, clock, room, call } = setup()
  await call('PUT', `${ROOM}/${A}`, { hello: 'AA==' })
  clock.t += ROOM_MS + 1
  assert.equal((await call('GET', ROOM)).status, 410)
  assert.equal(st.m.size, 0)
  await call('PUT', `${ROOM}/${A}`, { hello: 'AA==' })
  await room.alarm()
  assert.equal(st.m.size, 0)
})

test('the worker sends /api/live to the room named in the path, with CORS for the phone apps', async () => {
  const seen = []
  const env = { ALLOWED_ORIGINS: 'capacitor://localhost', ROOM: { idFromName: n => n, get: n => ({ fetch: async () => { seen.push(n); return new Response('{}', { status: 200 }) } }) }, HUB: { idFromName: () => 'hub', get: () => ({ fetch: async () => new Response('{}') }) } }
  const r = await worker.fetch(new Request(`https://x/api/live/${ROOM}/${A}`, { method: 'PUT', body: '{}', headers: { Origin: 'capacitor://localhost' } }), env)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost')
  assert.deepEqual(seen, [ROOM])
})

test('once both shared their feed it lasts a day, not longer, and either can end it', async () => {
  const { st, clock, call } = setup()
  await call('PUT', `${ROOM}/${A}`, { hello: 'AA==', feed: 'AA==' })
  await call('PUT', `${ROOM}/${B}`, { hello: 'AA==' })
  assert.equal(st.alarm, clock.t + ROOM_MS)
  await call('PUT', `${ROOM}/${B}`, { feed: 'AA==' })
  assert.equal(st.alarm, clock.t + DAY_MS)
  clock.t += DAY_MS - 1000
  await call('PUT', `${ROOM}/${A}`, { feed: 'BB==', likes: 'AA==' })
  const g = await call('GET', ROOM)
  assert.equal(g.body.left, 1000); assert.equal(g.body.sides[A].likes, 'AA==')
  assert.equal((await call('DELETE', `${ROOM}/${C}`)).status, 404)
  assert.equal((await call('DELETE', `${ROOM}/${B}`)).status, 200)
  assert.equal((await call('GET', ROOM)).status, 410)
  assert.equal((await call('PUT', `${ROOM}/${A}`, { feed: 'AA==' })).status, 410)
  assert.ok(!JSON.stringify([...st.m]).includes('BB=='))
})

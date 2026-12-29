// @vitest-environment happy-dom
// Two phones on one air and one server: whoever hears whom, both end up asking about the other.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Room } from '../../../push-worker/src/room.js'

const air = vi.hoisted(() => ({ on: [], deaf: new Set(), rssi: -62 }))
vi.mock('../lib/live-session.js', async orig => ({ ...(await orig()),
  bluetoothStatus: async () => ({ ok: true, why: '' }),
  listen: async (uuid, onPeer) => {
    const me = { uuid, onPeer, n: air.on.length + 1 }
    air.on.push(me)
    const tick = setInterval(() => { for (const o of air.on) if (o !== me && !air.deaf.has(o.n)) o.onPeer({ uuid, rssi: air.rssi }) }, 100)
    return () => { clearInterval(tick); air.on = air.on.filter(x => x !== me) }
  } }))
import { liveState, _resetLiveForTests } from '../lib/live-friends.js'
import { useStore } from '../store/useStore.js'
import { isoOf } from '../lib/format.js'
import CompeteLive from './CompeteLive.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const rooms = new Map()
globalThis.fetch = async (url, opts = {}) => {
  const id = /live\/([0-9a-f]{32})/.exec(url)[1]
  if (!rooms.has(id)) { const m = new Map(); rooms.set(id, new Room({ storage: { get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), setAlarm: async () => {} } })) }
  return rooms.get(id).fetch(new Request(url, { method: opts.method, body: opts.body }))
}
const roots = []
const phone = async () => { const host = document.body.appendChild(document.createElement('div')), root = createRoot(host); roots.push(root); await act(async () => root.render(<CompeteLive />)); return host }
const tap = (h, text) => act(async () => [...h.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
const wait = ms => act(async () => { await new Promise(r => setTimeout(r, ms)) })
afterEach(async () => { await act(async () => roots.splice(0).forEach(r => r.unmount())); air.on = []; air.deaf.clear(); rooms.clear(); localStorage.clear(); _resetLiveForTests() })

describe('Hold phones together', () => {
  const meet = async () => {
    const a = await phone(), b = await phone()
    await tap(a, 'Hold phones together'); await wait(300); await tap(b, 'Hold phones together')
    await wait(3600)
    return [a, b].map(h => /Connect with/.test(h.textContent))
  }
  it('both hear each other, in cases', async () => { expect(await meet()).toEqual([true, true]); expect(air.on).toEqual([]) }, 15000)
  it('both say yes: connected for a day, their workouts in the feed', async () => {
    localStorage.clear(); _resetLiveForTests()
    useStore.getState().update(s => { s.liveName = 'Fran'; s.workouts = [{ id: 'w1', name: 'Leg Day', d: isoOf(new Date()), start: Date.now() - 36e5, end: Date.now() - 6e4, entries: [{ id: '0043', sets: [{ w: 60, r: 8, done: true }] }] }] })
    const [a, b] = [await phone(), await phone()]
    await tap(a, 'Hold phones together'); await wait(300); await tap(b, 'Hold phones together'); await wait(3600)
    expect(a.textContent).toContain('For one day')
    await tap(a, 'Connect'); await wait(200); await tap(b, 'Connect'); await wait(1800)
    expect(liveState().friends.length).toBeGreaterThan(0)
    const f = liveState().friends[0]
    expect(f.end - Date.now()).toBeGreaterThan(23.9 * 36e5)
    expect(f.feed.posts[0]).toMatchObject({ t: 'Leg Day', kg: 480 })
    expect(a.querySelectorAll('.fs-post').length).toBeGreaterThan(0); expect(a.textContent).toContain('Fran')
  }, 15000)
  it('only the first hears the second', async () => { air.deaf.add(2); expect(await meet()).toEqual([true, true]) }, 15000)
  it('only the second hears the first', async () => { air.deaf.add(1); expect(await meet()).toEqual([true, true]) }, 15000)
})

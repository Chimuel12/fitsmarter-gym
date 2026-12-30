// @vitest-environment happy-dom
// FitSmarter: a workout that starts asks for the notification permission, so the lock screen card
// is there from the first set, and the card goes out again once it is allowed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
const ask = vi.hoisted(() => vi.fn(async () => true))
vi.mock('./rest-alert.js', async o => ({ ...(await o()), askNotifPermissionOnce: ask }))
import * as L from './live-activity.js'

const rig = () => {
  let S = {}, sub
  const store = { getState: () => ({ S, ready: true }), subscribe: fn => { sub = fn; return () => {} } }
  const ui = { getState: () => ({ timer: null }), subscribe: () => () => {} }
  const plugin = { status: async () => ({ supported: true }), update: vi.fn(async () => ({})), end: vi.fn(async () => {}), drain: async () => ({ events: [] }), ack: async () => {}, addListener: async () => ({ remove() {} }) }
  L._setLivePluginForTest(plugin)
  const set = next => { const prev = { S, ready: true }; S = next; sub({ S, ready: true }, prev) }
  return { start: () => L.startLiveActivitySync({ useStore: store, useUI: ui }), set }
}
beforeEach(() => { ask.mockClear(); localStorage.clear() })
afterEach(() => { vi.unstubAllEnvs(); L._resetLiveActivity() })

describe('asking when a workout starts', () => {
  const active = { id: 'a', start: 1, entries: [] }
  it('asks once per start in FitSmarter, not while editing or logging a past one', async () => {
    vi.stubEnv('VITE_STANDALONE', '1')
    const r = rig(), stop = await r.start()
    r.set({ active }); await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
    r.set({ active: { ...active, cur: 1 } }); r.set({}); r.set({ active: { ...active, backfill: true } }); r.set({}); r.set({ active: { ...active, editingWorkoutId: 'x' } })
    await new Promise(f => setTimeout(f, 20))
    expect(ask).toHaveBeenCalledTimes(1)
    stop()
  })
  it('leaves FitSmarter’s own build alone', async () => {
    const r = rig(), stop = await r.start()
    r.set({ active }); await new Promise(f => setTimeout(f, 20))
    expect(ask).not.toHaveBeenCalled(); stop()
  })
})

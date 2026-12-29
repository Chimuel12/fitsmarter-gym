// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('../lib/demo.js', async o => ({ ...(await o()), STANDALONE: true }))
import { workoutLink, dropLinks, workoutIdFromUrl, linkCard } from './workout-link.js'
import { shareMessage } from './share-cards.js'
import { incomingLink } from '../components/RoutineShare.jsx'
import { linkFor, decodePayload, routinePayloadFromUrl } from '../lib/routine-link.js'

const set = (w, r) => ({ w, r, done: true })
const w = { id: 'w1', name: 'Back', d: '2026-12-29', note: 'secret note', entries: [{ id: '0652', sets: [set(80, 8), set(80, 8)] }] }
const S = { unit: 'kg', routines: [], customEx: [], workouts: [w], liveName: 'Paolo' }
const model = { title: 'Back', date: 'Tue', stats: [{ id: 'duration', value: '45 min' }, { id: 'volume', value: '3,780 kg' }, { id: 'sets', value: '4' }], lifts: [{ name: 'Pull Up', sets: 4, best: '80 kg × 8', pr: true }] }
let calls
beforeEach(() => { localStorage.clear(); calls = []; globalThis.fetch = vi.fn(async (url, o) => { calls.push({ url, ...o, body: JSON.parse(o.body) }); return new Response('{"ok":true}') }) })

describe('the link of a shared workout', () => {
  it('has what the picture says and a routine without weights, never the note', async () => {
    const c = await linkCard(S, w, model)
    expect(c).toMatchObject({ t: 'Back', by: 'Paolo', vol: '3,780 kg', l: [{ n: 'Pull Up', s: 4, b: '80 kg × 8', pr: 1 }] })
    const plan = JSON.stringify(await decodePayload(c.p))
    expect(plan).toContain('0652'); expect(plan).not.toMatch(/"weight"/)
    expect(JSON.stringify(c) + plan).not.toContain('secret')
  })
  it('is the same when shared again, and goes with its workout', async () => {
    const a = await workoutLink(S, w, model), b = await workoutLink(S, w, model)
    expect(a).toMatch(/\/w\/[A-Za-z0-9]{10}$/); expect(b).toBe(a)
    expect(workoutIdFromUrl(a)).toHaveLength(10); expect(incomingLink(a)).toEqual({ workout: a.slice(-10) })
    globalThis.fetch.mockRejectedValueOnce(new Error('offline'))
    await dropLinks(['w1']); expect(localStorage.fs_links).toContain('gone')
    await dropLinks(); expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: a }); expect(localStorage.fs_links).toBe('{}')
  })
  it('without internet is the app’s own address, never a dead link', async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error('offline') })
    expect(await workoutLink(S, w, model)).toBe('https://chimuel12.github.io/fitsmarter-gym/')
    expect(localStorage.fs_links).toBeUndefined()
  })
  it('comes with a message for each app, and a routine link stays in FitSmarter', () => {
    expect(shareMessage('whatsapp', model, 'L')).toBe('Check out my workout on FitSmarter! 💪\nL')
    expect(shareMessage('x', model, 'L')).toBe('I just lifted 3,780 kg on FitSmarter 💪\n\nL')
    expect(shareMessage('x', { ...model, stats: [{ id: 'volume', value: '0 kg' }] }, 'L')).toBe('I just finished Back on FitSmarter 💪\n\nL')
    expect(routinePayloadFromUrl(linkFor('1.d.abc'))).toBe('1.d.abc'); expect(linkFor('1.d.abc')).toContain('fitsmarter-gym')
  })
})

// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
vi.mock('../lib/demo.js', async o => ({ ...(await o()), STANDALONE: true }))
import { streakStep, flameSize } from './StreakHero.jsx'
import { heroFade } from './CompeteLive.jsx'
import LiveFlame from './LiveFlame.jsx'
import { besideActive, nextUp } from './NextUp.jsx'
import { useHold, HOLD_MS } from './use-hold.js'
import { ideaMail } from './Feedback.jsx'
import { postsOf, readFeed, postModel, feedOf, readLikes } from '../lib/live-feed.js'
import { prune, addFriend, liveState, _resetLiveForTests } from '../lib/live-friends.js'
import { isoOf } from '../lib/format.js'
import { summaryOf } from '../lib/compete-live.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mount = async el => { const h = document.body.appendChild(document.createElement('div')); await act(async () => createRoot(h).render(el)); return h }
const today = new Date()
const w = (id, ago, extra = {}) => ({ id, name: 'Pull', d: isoOf(new Date(today - ago * 864e5)), start: today - ago * 864e5 - 36e5, end: today - ago * 864e5, note: 'secret', entries: [{ id: '0652', sets: [{ w: 10, r: 8, done: true }] }], ...extra })
beforeEach(() => { localStorage.clear(); _resetLiveForTests() })

describe('the streak', () => {
  it('celebrates going up once, never on a new device, but does for the very first workout', () => {
    expect(streakStep(4, 3, 20)).toEqual({ from: 3, to: 4 })
    expect(streakStep(4, 4, 20)).toBeNull(); expect(streakStep(1, 5, 20)).toBeNull(); expect(streakStep(9, null, 90)).toBeNull()
    expect(streakStep(1, null, 1)).toEqual({ from: 0, to: 1 })
  })
  it('the flame takes the room there is, never less than it needs to be seen', () => {
    expect(flameSize(360, 150)).toBe(150); expect(flameSize(300, 900)).toBe(210)
    expect(flameSize(360, 20)).toBe(56); expect(flameSize(640, 900)).toBe(420)
  })
  it('the flame keeps moving, and is still when it is out', async () => {
    const h = await mount(<LiveFlame />), off = await mount(<LiveFlame lit={false} />)
    const a = [...h.querySelectorAll('animate')]
    expect(a).toHaveLength(3); expect(a.every(x => x.getAttribute('repeatCount') === 'indefinite')).toBe(true)
    const cmds = a[0].getAttribute('values').split(';').map(v => v.replace(/[-\d. ]/g, ''))
    expect(cmds).toHaveLength(6); expect(new Set(cmds).size).toBe(1)
    expect(off.querySelectorAll('animate')).toHaveLength(0)
  })
})
describe('Start', () => {
  it('lists today and the planned days ahead by name', () => {
    const S = { routines: [{ id: 'r', name: 'Push', ex: [{ id: '0025', sets: 3 }] }], week: { [(today.getDay() + 1) % 7]: ['r'], [(today.getDay() + 3) % 7]: ['r'] }, dayPlan: {}, workouts: [] }
    const l = nextUp(S, today)
    expect(l.map(x => x.routines.length)).toEqual([0, 1, 1])
    expect(l.slice(0, 2).map(x => x.day)).toEqual(['Today', 'Tomorrow']); expect(l.map(x => x.day).join()).not.toMatch(/\d/)
  })
  it('leaves today out while it is the workout under way, never while an old one is edited', () => {
    const S = { routines: [{ id: 'r', name: 'Push', ex: [{ id: '0025', sets: 3 }] }], week: { [today.getDay()]: ['r'], [(today.getDay() + 1) % 7]: ['r'] }, dayPlan: {}, workouts: [] }
    const l = nextUp(S, today), days = a => besideActive(l, a).map(x => x.day)
    expect(days({ routineIds: ['r'] })).toEqual(['Tomorrow'])
    expect(days({ routineIds: ['other'] })).toEqual(['Today', 'Tomorrow'])
    expect(days({ routineIds: ['r'], editingWorkoutId: 'w' })).toEqual(['Today', 'Tomorrow']); expect(days(null)).toHaveLength(2)
  })
})
describe('the styles', () => {
  // Live's round faces and the flame once took the names of the body's parts: it shrank and wobbled
  it('no animation is defined twice, and the body keeps its own class names', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/fitsmarter/fitsmarter.css', 'utf8'), names = [...css.matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1])
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
    expect(css).not.toMatch(/\.fs-face\{[^}]*(width|height|display)/); expect(css.match(/^\.fs-next\{/gm)).toHaveLength(1)
  })
})
describe('press and hold', () => {
  it('opens the options and the release is not a tap; a tap and a scroll are not a hold', async () => {
    vi.useFakeTimers()
    const held = vi.fn(), tapped = vi.fn()
    function X() { return <div {...useHold(held)}><button onClick={tapped}>x</button></div> }
    const b = (await mount(<X />)).querySelector('button')
    const ev = (n, o) => act(async () => { b.dispatchEvent(new PointerEvent(n, { bubbles: true, clientX: 5, clientY: 5, ...o })) })
    await ev('pointerdown'); await act(async () => { vi.advanceTimersByTime(HOLD_MS + 5) }); await ev('pointerup'); await act(async () => b.click())
    expect(held).toHaveBeenCalledTimes(1); expect(tapped).not.toHaveBeenCalled()
    await ev('pointerdown'); await ev('pointerup'); await act(async () => b.click()); expect(tapped).toHaveBeenCalledTimes(1)
    await ev('pointerdown'); await ev('pointermove', { clientY: 60 }); await act(async () => { vi.advanceTimersByTime(HOLD_MS + 5) })
    expect(held).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
describe('Live’s picture', () => {
  it('fades as the page scrolls, also on a page with little to scroll, and stays on one with none', () => {
    expect(heroFade(0, 500, 400)).toBe(1); expect(heroFade(125, 500, 400)).toBe(0.5); expect(heroFade(300, 500, 400)).toBe(0)
    expect(heroFade(120, 500, 120)).toBe(0); expect(heroFade(10, 500, 20)).toBe(1); expect(heroFade(-40, 500, 400)).toBe(1)
  })
})
describe('Live posts', () => {
  const S = { unit: 'kg', liveName: 'A', workouts: [w('old', 9), w('a', 2), w('b', 0)], activities: { x: { d: isoOf(today), sport: 'gym', min: 50, kcal: 400, src: 'hc' }, y: { d: isoOf(today), sport: 'run', min: 30, src: 'manual' } } }
  it('the last seven days, newest first, without the note', () => {
    const p = postsOf(S, +today)
    // A session filled in from Apple Health keeps its time and length on the phone.
    const first = S.workouts.at(-1), [h] = postsOf({ ...S, workouts: [{ ...first, activity: { id: 'x', src: 'ah' } }] }, +today)
    expect(h.dur).toBe(''); expect(h.at).not.toBe(first.end); expect(h.l.length).toBeGreaterThan(0)
    expect(p.map(x => x.id)).toEqual(['b', 'a']); expect(JSON.stringify(p)).not.toContain('secret')
    expect(p[0]).toMatchObject({ kg: 80, l: [{ s: 1 }] }); expect(postModel(p[0], 'lb').stats[1].value).toBe('176 lb')
  })
  it('nothing from Health Connect goes out', () => { expect(summaryOf(S)).toMatchObject({ kcal: 0, min: 60 * 3 + 30 - 60 * 0 }) })
  it('takes only what is in order from the other phone', () => {
    const f = readFeed({ v: 1, pid: 'x', posts: [{ id: 'k', at: 9e15, t: 'A\u202eB', kg: -4, l: [{ n: 'Row', s: 900 }], m: { chest: 77, nope: 3 } }, { id: '<b>', l: [{ n: 'x' }] }, null, { id: 'z' }] }, 1000)
    expect(f).toEqual({ v: 1, pid: '', posts: [{ id: 'k', at: 1000, t: 'A B', dur: '', kg: 0, sets: '', l: [{ n: 'Row', s: 99, b: '' }], m: { chest: 4 } }] })
    expect(readFeed({ v: 2 })).toBeNull(); expect(readLikes(['a', 4, '<x>'])).toEqual(['a'])
  })
  it('people add up, meeting again renews, and after a day only the name stays', () => {
    const pid = 'a'.repeat(16), o = (name, p) => ({ name, stats: null, feed: feedOf(S, p, +today), likes: [] })
    addFriend({ secret: 's1', side: '1', o: o('Ana', pid), now: +today }); addFriend({ secret: 's2', side: '1', o: o('Ben', 'b'.repeat(16)), now: +today })
    addFriend({ secret: 's3', side: '1', o: o('Ana', pid), now: +today })
    expect(liveState().friends.map(f => f.secret)).toEqual(['s3', 's2'])
    const later = prune(liveState(), +today + 25 * 36e5)
    expect(later.friends).toEqual([]); expect(later.met.map(m => m.name).sort()).toEqual(['Ana', 'Ben']); expect(JSON.stringify(later.met)).not.toContain('Pull')
  })
})
describe('an idea', () => {
  it('is an email with the text and the version, ready to send', () => {
    const u = new URL(ideaMail('ideas@example.com', 'idea', 'Dark mode & more\nplease', 'v9'))
    expect(u.pathname).toBe('ideas@example.com'); expect(u.searchParams.get('subject')).toBe('FitSmarter idea: Dark mode & more')
    expect(u.searchParams.get('body')).toContain('please'); expect(u.searchParams.get('body')).toContain('v9')
  })
})

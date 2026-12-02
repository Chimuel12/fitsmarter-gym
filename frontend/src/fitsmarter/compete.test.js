import { describe, it, expect } from 'vitest'
import { postOf, board, shareFrom, keepFrom, KEEP_DAYS, reportUrl, blockedList, setBlocked, withoutBlocked, SUPPORT_EMAIL } from './compete.js'

const MAN = { sex: 'm', weight: 80, height: 178, birthYear: 1995, unit: 'kg' }
const now = Date.now()
const workout = { id: 'w1', start: now - 3600e3, end: now, entries: [
  { id: '0025', sets: [{ w: 90, r: 10, done: true }, { w: 90, r: 8, done: true }, { w: 60, r: 10, done: false }] },
  { id: '0043', sets: [{ w: 100, r: 10, done: true }] },
] }

describe('a workout as friends see it', () => {
  it('counts done sets, keeps integer points within the security rules and rates the best lift', () => {
    const p = postOf(workout, MAN)
    expect(p.sets).toBe(3)
    expect(Number.isInteger(p.points) && p.points <= 400).toBe(true)
    expect(Number.isInteger(p.durationS)).toBe(true)
    expect(p.durationS).toBe(3600)
    const bench = p.lifts.find(l => l.ex === '0025')
    expect(bench).toMatchObject({ w: 90, r: 10, tier: 'emerald' })
  })
})

describe('the leaderboard', () => {
  const posts = [
    { uid: 'a', name: 'Ana', start: now, points: 30, volume: 4000, lifts: [{ ex: '0025', pct: 85 }] },
    { uid: 'b', name: 'Ben', start: now, points: 50, volume: 2000, lifts: [{ ex: '0025', pct: 40 }] },
    { uid: 'a', name: 'Ana', start: now, points: 10, volume: 1000, lifts: [{ ex: '0025', pct: 60 }] },
  ]
  const members = [{ uid: 'a', name: 'Ana' }, { uid: 'b', name: 'Ben' }, { uid: 'c', name: 'Cy' }]
  it('sums points and lists members without workouts at zero', () => {
    const b = board(posts, members, 'week', 'points')
    expect(b.map(x => [x.p.uid, x.v])).toEqual([['b', 50], ['a', 40], ['c', 0]])
  })
  it('ranks by volume in tonnes and by the tier of each member’s best lift', () => {
    expect(board(posts, members, 'week', 'volume')[0].p.uid).toBe('a')
    const tiers = board(posts, members, 'week', 'tiers')
    expect(tiers[0].p.uid).toBe('a')   // best bench at the 85th percentile beats the 40th
  })
})

describe('privacy choices', () => {
  const DAY = 864e5, T = Date.UTC(2026, 10, 26)
  it('leaves out weights and reps unless you chose to share them, keeping the level', () => {
    const bench = postOf(workout, MAN, { weights: false }).lifts.find(l => l.ex === '0025')
    expect(bench).not.toHaveProperty('w'); expect(bench).not.toHaveProperty('r')
    expect(bench.tier).toBe('emerald')
    expect(postOf(workout, MAN, { weights: true }).lifts.find(l => l.ex === '0025')).toMatchObject({ w: 90, r: 10 })
  })
  it('shares only workouts from your yes on, unless you chose the last 30 days', () => {
    expect(shareFrom({ at: T - 2 * DAY, past: false }, T)).toBe(T - 2 * DAY)
    expect(shareFrom({ at: T - 2 * DAY, past: true }, T)).toBe(T - 30 * DAY)
    expect(shareFrom({ at: T - 60 * DAY, past: false }, T)).toBe(T - 30 * DAY)
  })
  it('deletes your posts after the keeping time, and earlier ones you did not agree to share', () => {
    expect(KEEP_DAYS).toBe(90)
    expect(keepFrom({ at: T - 200 * DAY, past: true }, T)).toBe(T - 90 * DAY)
    expect(keepFrom({ at: T - 5 * DAY, past: false }, T)).toBe(T - 5 * DAY)
    expect(keepFrom({ at: T - 5 * DAY, past: true }, T)).toBe(T - 90 * DAY)
  })
})

describe('report and block (Google Play user-generated content)', () => {
  const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v) } } }
  it('a report is an email to the developer with what is needed to find the post', () => {
    const url = reportUrl({ id: 'p1', uid: 'u2', name: 'Ana', start: Date.UTC(2026, 11, 1), title: 'Push' }, 'ABC123', 'u1')
    expect(url.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true)
    const body = decodeURIComponent(url.split('&body=')[1])
    expect(body).toContain('group: ABC123')
    expect(body).toContain('post: p1')
    expect(body).toContain('author: u2 (Ana)')
    expect(body).toContain('reported by: u1')
  })
  it('blocking is kept on this device, once per person, and can be undone', () => {
    const store = mem()
    expect(blockedList(store)).toEqual([])
    setBlocked('u2', 'Ana', true, store)
    setBlocked('u2', 'Ana', true, store)
    expect(blockedList(store)).toEqual([{ uid: 'u2', name: 'Ana' }])
    setBlocked('u2', '', false, store)
    expect(blockedList(store)).toEqual([])
  })
  it('a broken stored list counts as nobody blocked', () => {
    const store = mem(); store.setItem('fs_blocked', '{oops')
    expect(blockedList(store)).toEqual([])
  })
  it('hides the posts and leaderboard rows of blocked people, never your own', () => {
    const blocked = [{ uid: 'u2' }, { uid: 'me' }]
    const posts = [{ uid: 'me' }, { uid: 'u2' }, { uid: 'u3' }]
    expect(withoutBlocked(posts, blocked, 'me').map(p => p.uid)).toEqual(['me', 'u3'])
  })
})

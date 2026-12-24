import { describe, it, expect } from 'vitest'
import { calendarEvents, planChanges, preferredCalendar } from './calendar-events.js'

const routines = [{ id: 'r1', name: 'Push', emoji: '💪', ex: [{ id: 'mine' }] }, { id: 'r2', name: 'Pull', ex: [] }]
const customEx = [{ id: 'mine', name: 'Sled hack squat' }]
const TODAY = '2026-12-16'                       // a Wednesday → getDay() 3
const NOW = new Date(TODAY + 'T09:00:00').getTime()
const S = (extra = {}) => ({ routines, customEx, week: { 3: 'r1', 5: 'r2' }, dayPlan: {}, workouts: [], ...extra })

describe('calendarEvents', () => {
  it('puts the weekday plan on its days as all-day events, named after the routine', () => {
    const ev = calendarEvents(S(), { now: NOW, today: TODAY })
    const today = ev.find(e => e.key === `plan-${TODAY}-r1`)
    expect(today).toMatchObject({ date: TODAY, title: '💪 Push', notes: 'Sled hack squat' })
    expect(today.start).toBeUndefined()
    expect(ev.some(e => e.key === 'plan-2026-12-18-r2')).toBe(true)        // Friday
    expect(ev.some(e => e.key === 'plan-2026-12-17-r1')).toBe(false)       // Thursday has nothing
  })

  it('a rest day you set holds nothing, a moved session shows on its new day', () => {
    const ev = calendarEvents(S({ dayPlan: { [TODAY]: 'rest', '2026-12-17': 'r2' } }), { now: NOW, today: TODAY })
    expect(ev.some(e => e.date === TODAY)).toBe(false)
    expect(ev.some(e => e.key === 'plan-2026-12-17-r2')).toBe(true)
  })

  it('a finished workout is a timed event and replaces that day\'s plan', () => {
    const start = NOW - 36e5
    const w = { id: 'w1', d: TODAY, name: 'Push', start, end: NOW, entries: [{ id: 'mine', sets: [{ done: true }, { done: false }] }] }
    const ev = calendarEvents(S({ workouts: [w] }), { now: NOW, today: TODAY })
    expect(ev.find(e => e.key === 'done-w1')).toMatchObject({ title: '✓ Push', start, end: NOW, notes: '1 set\nSled hack squat' })
    expect(ev.some(e => e.key === `plan-${TODAY}-r1`)).toBe(false)
  })

  it('a change in what an event shows changes its hash, nothing else does', () => {
    const a = calendarEvents(S(), { now: NOW, today: TODAY }).find(e => e.key === `plan-${TODAY}-r1`)
    const b = calendarEvents(S(), { now: NOW + 1000, today: TODAY }).find(e => e.key === `plan-${TODAY}-r1`)
    const c = calendarEvents(S({ routines: [{ ...routines[0], name: 'Push day' }, routines[1]] }), { now: NOW, today: TODAY }).find(e => e.key === `plan-${TODAY}-r1`)
    expect(a.hash).toBe(b.hash)
    expect(a.hash).not.toBe(c.hash)
  })

  it('survives an empty or half-made state', () => {
    expect(calendarEvents(null, { now: NOW, today: TODAY })).toEqual([])
    expect(calendarEvents({}, { now: NOW, today: TODAY })).toEqual([])
  })
})

describe('planChanges', () => {
  const ev = (key, hash, date = TODAY) => ({ key, hash, date })
  it('creates the new, updates the changed, leaves the same alone', () => {
    const r = planChanges([ev('a', '1'), ev('b', '2'), ev('c', '3')], { b: { id: 'B', hash: '2', date: TODAY }, c: { id: 'C', hash: 'old', date: TODAY } }, { today: TODAY })
    expect(r.create.map(e => e.key)).toEqual(['a'])
    expect(r.update).toEqual([{ ...ev('c', '3'), id: 'C' }])
    expect(r.remove).toEqual([])
  })
  it('deletes what left the plan, but only forgets what fell out of the window', () => {
    const r = planChanges([], { gone: { id: 'G', hash: 'x', date: '2026-12-20' }, old: { id: 'O', hash: 'x', date: '2026-11-01' } }, { today: TODAY })
    expect(r.remove).toEqual([{ key: 'gone', id: 'G' }])
    expect(r.forget).toEqual(['old'])
  })
})

describe('preferredCalendar', () => {
  it('follows the calendar used before, then the connected cloud', () => {
    expect(preferredCalendar({ last: 'microsoft', cloud: 'google' })).toBe('microsoft')
    expect(preferredCalendar({ cloud: 'microsoft' })).toBe('microsoft')
    expect(preferredCalendar({ cloud: 'google', email: 'a@outlook.com' })).toBe('google')
  })
  it('reads the account email when no cloud is connected', () => {
    expect(preferredCalendar({ email: 'someone@hotmail.de' })).toBe('microsoft')
    expect(preferredCalendar({ email: 'someone@gmail.com', ios: true })).toBe('google')
  })
  it('an iPhone without hints gets Outlook, anything else Google', () => {
    expect(preferredCalendar({ ios: true, can: { google: false, microsoft: true } })).toBe('microsoft')
    expect(preferredCalendar({})).toBe('google')
  })
  it('never offers a calendar this build cannot connect', () => {
    expect(preferredCalendar({ last: 'google', can: { google: false, microsoft: true } })).toBe('microsoft')
    expect(preferredCalendar({ can: { google: false, microsoft: false } })).toBe(null)
  })
})

import { describe, it, expect } from 'vitest'
import { aiData } from './ai-data.js'
import { applyAiRequests, INBOX_EXAMPLE } from './ai-link.js'

const NOW = new Date('2026-12-11T20:00:00').getTime()
const base = () => ({ unit: 'kg', workouts: [], routines: [], week: {}, bodyweight: [], customEx: [], measurements: [], dayNotes: {} })
const filled = () => {
  const S = base()
  applyAiRequests(S, [
    ...INBOX_EXAMPLE.requests.filter(r => r.type !== 'add_exercise_today'),
    { type: 'log_workout', date: '2026-12-04', name: 'Push day', exercises: [{ exercise: 'Bench press', sets: [{ reps: 5, weight: 70 }, { reps: 10, weight: 50, warmup: true }] }] },
    { type: 'weigh_in', date: '2026-11-01', weight: 82 },
  ], { now: NOW })
  return S
}

describe('AI data', () => {
  it('has the plan, every workout with its sets, records and body weight, newest first', () => {
    const D = aiData(filled(), { now: NOW })
    expect(D.units.weight).toBe('kg')
    expect(D.routines[0]).toMatchObject({ name: 'Legs', weekdays: ['monday', 'thursday'] })
    expect(D.routines[0].exercises[0]).toMatchObject({ sets: 5, reps: 5, weight: 100 })
    expect(D.workouts.map(w => w.date)).toEqual(['2026-12-11', '2026-12-04'])
    expect(D.workouts[0].exercises[0].sets).toHaveLength(3)
    const bench = D.records.find(r => /bench/i.test(r.exercise))
    expect(bench).toMatchObject({ sessions: 2, first: '2026-12-04', last: '2026-12-11', heaviest: { weight: 70, reps: 5, date: '2026-12-04' } })
    expect(bench.e1rm.estimate).toBeGreaterThan(70)
    expect(D.bodyweight.map(b => b.date)).toEqual(['2026-12-11', '2026-11-01'])
  })
  it('sends fewer workouts when asked', () => {
    expect(aiData(filled(), { now: NOW, maxWorkouts: 1 }).workouts).toHaveLength(1)
  })
})

describe('AI changes beyond the first five', () => {
  it('measurements: logged in the profile\'s length unit, merged per day, deleted', () => {
    const S = base()
    let [r] = applyAiRequests(S, [{ type: 'log_measurements', date: '2026-12-10', values: { waist: 82, bodyFat: 15 } }], { now: NOW })
    expect(r.ok).toBe(true)
    ;[r] = applyAiRequests(S, [{ type: 'log_measurements', date: '2026-12-10', unit: 'in', values: { chest: 40 } }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(S.measurements).toHaveLength(1)
    expect(S.measurements[0]).toMatchObject({ waist: 82, bodyFat: 15, chest: 101.6 })
    expect(S.measurementEnabled).toContain('bodyFat')
    expect(aiData(S, { now: NOW }).measurements[0]).toMatchObject({ date: '2026-12-10', waist: 82, chest: 101.6, bodyFat: 15 })
    ;[r] = applyAiRequests(S, [{ type: 'log_measurements', values: { tail: 3 } }], { now: NOW })
    expect(r.ok).toBe(false)
    ;[r] = applyAiRequests(S, [{ type: 'delete_measurements', date: '2026-12-10' }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(S.measurements).toEqual([])
  })
  it('deletes a workout by date, asking for a name when the day has two', () => {
    const S = filled()
    applyAiRequests(S, [{ type: 'log_workout', date: '2026-12-04', name: 'Cardio', exercises: [{ exercise: 'Plank', sets: [{ seconds: 60 }] }] }], { now: NOW })
    let [r] = applyAiRequests(S, [{ type: 'delete_workout', date: '2026-12-04' }], { now: NOW })
    expect(r.ok).toBe(false)
    expect(r.said).toMatch(/"Push day".*"Cardio"/)
    ;[r] = applyAiRequests(S, [{ type: 'delete_workout', date: '2026-12-04', name: 'cardio' }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(S.workouts.map(w => w.name)).toEqual(['Push day', 'Push day'])
  })
  it('deletes a routine, a weigh-in; sets goal weight, rest time and day notes', () => {
    const S = filled()
    const res = applyAiRequests(S, [
      { type: 'delete_routine', routine: 'legs' },
      { type: 'delete_weigh_in', date: '2026-11-01' },
      { type: 'set_goal_weight', weight: 165, unit: 'lb' },
      { type: 'set_rest_time', seconds: 120 },
      { type: 'day_note', date: '2026-12-09', tag: 'sick', text: 'flu' },
      { type: 'day_note', date: '2027-01-01', tag: 'rest' },
      { type: 'delete_routine', routine: 'Nope' },
    ], { now: NOW })
    expect(res.map(r => r.ok)).toEqual([true, true, true, true, true, false, false])
    expect(S.routines).toEqual([])
    expect(S.bodyweight.map(b => b.d)).toEqual(['2026-12-11'])
    expect(S.targetW).toBe(74.8)
    expect(S.restSec).toBe(120)
    expect(aiData(S, { now: NOW }).day_notes).toEqual([{ date: '2026-12-09', tag: 'sick', text: 'flu' }])
    expect(aiData(S, { now: NOW }).profile).toMatchObject({ goal_weight: 74.8, rest_sec: 120 })
    applyAiRequests(S, [{ type: 'set_goal_weight', weight: 0 }], { now: NOW })
    expect(S.targetW).toBe(null)
  })
})

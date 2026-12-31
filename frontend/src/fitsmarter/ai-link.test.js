import { describe, it, expect } from 'vitest'
import { EXIDX } from '../lib/exercises.js'
import { resolveExercise } from '../lib/log-workout.js'
import { fitExercise } from './ai-exercise.js'
import { aiBrief, healthLines, parseInbox, applyAiRequests, inboxAfter, INBOX_EXAMPLE } from './ai-link.js'

const NOW = new Date('2026-12-11T20:00:00').getTime()
const base = () => ({ unit: 'kg', workouts: [], routines: [], week: {}, bodyweight: [], customEx: [] })

describe('AI link', () => {
  it('applies the example requests and the brief reads them back', () => {
    const S = base()
    const res = applyAiRequests(S, INBOX_EXAMPLE.requests, { now: NOW })
    expect(res.map(r => [r.type, r.ok])).toEqual([['log_workout', true], ['create_routine', true], ['update_routine', true], ['weigh_in', true], ['add_exercise_today', true]])
    expect(S.workouts).toHaveLength(1)
    expect(S.routines[0].name).toBe('Legs')
    expect(S.routines[0].ex).toHaveLength(3)
    const md = aiBrief(S, { now: NOW })
    expect(md).toContain('### Legs (monday, thursday)')
    expect(md).toContain('2026-12-11: Push day')
    expect(md).toContain('- 2026-12-11: 80.2 kg')
    expect(md).toContain('"requests"')
  })
  it('says what it could not do and changes nothing for it', () => {
    const S = base()
    const res = applyAiRequests(S, [{ type: 'update_routine', routine: 'Nope', name: 'X' }, { type: 'dance' }], { now: NOW })
    expect(res.every(r => !r.ok)).toBe(true)
    expect(S.routines).toEqual([])
  })
  it('reads a pasted inbox in its usual shapes', () => {
    expect(parseInbox('```json\n{"requests":[{"type":"weigh_in","weight":80}]}\n```').requests).toHaveLength(1)
    expect(parseInbox('[{"type":"weigh_in","weight":80}]').requests).toHaveLength(1)
    expect(parseInbox('{"type":"weigh_in","weight":80}').requests).toHaveLength(1)
    expect(parseInbox('hello').error).toBeTruthy()
    expect(parseInbox('').requests).toEqual([])
    expect(JSON.parse(inboxAfter([{ type: 'x', ok: true, said: 'y' }], { now: NOW })).requests).toEqual([])
  })
})

describe('add an exercise to today', () => {
  it('goes into the workout in progress', () => {
    const S = { ...base(), active: { id: 'a1', d: '2026-12-11', start: NOW - 600e3, cur: 0, entries: [] } }
    const [r] = applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Sled hack squat', sets: 4, reps: 8, weight: 60 }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(S.active.entries).toHaveLength(1)
    expect(S.active.entries[0].sets.filter(s => !s.warmup).length).toBeGreaterThanOrEqual(4)
  })
  it('waits for today\'s workout when none is running, and only today', async () => {
    const { takeTodayAdds } = await import('./ai-link.js')
    const S = base()
    const [r] = applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Sled hack squat' }], { now: NOW })
    expect(r).toMatchObject({ ok: true })
    expect(S.aiToday.add).toHaveLength(1)
    S.active = { id: 'a2', d: '2026-12-11', start: NOW, cur: 0, entries: [] }
    expect(takeTodayAdds(S, { now: NOW })).toBe(1)
    expect(S.active.entries).toHaveLength(1)
    expect(S.aiToday).toBeUndefined()
    const T = base(); applyAiRequests(T, [{ type: 'add_exercise_today', exercise: 'Sled hack squat' }], { now: NOW })
    T.active = { id: 'a3', d: '2026-12-12', start: NOW + 86400e3, cur: 0, entries: [] }
    expect(takeTodayAdds(T, { now: NOW + 86400e3 })).toBe(0)
  })
  it('takes a name the library does not know as the user\'s own exercise', () => {
    const S = base()
    const [r] = applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Zzzz lift' }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(r.said).toContain('added as the user\'s own exercise')
    expect(S.customEx.map(c => c.n)).toEqual(['Zzzz lift'])
  })
  it('a request that waited a day is not put into the workout running now', () => {
    const S = { ...base(), active: { id: 'a1', d: '2026-12-12', start: NOW + 86400e3, cur: 0, entries: [] } }
    applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Sled hack squat' }], { now: NOW })
    expect(S.active.entries).toHaveLength(0)
  })
})

describe('a routine is never lost over its details', () => {
  const make = (r, S = base()) => { const [out] = applyAiRequests(S, [{ type: 'create_routine', ...r }], { now: NOW }); expect(out).toMatchObject({ ok: true }); return { S, out, rt: S.routines.at(-1) } }
  const nameIn = (S, id) => S.customEx.find(c => c.id === id)?.n || EXIDX[id].n
  it('reads ranges, text, rests, Spanish days and names', () => {
    const { S, rt } = make({ name: 'Viaje - Circuito Sin Gimnasio', weekdays: ['Lunes', 'miércoles', 'someday'], exercises: [
      'Flexiones 4x15', { exercise: 'Squat', sets: '4', reps: '8-12', rest_sec: '1:30', weight: '20 kg' }, { name: 'Plank', sets: 3, reps: '45 seconds' },
      { exercise: 'Towel doorway something', sets: 99, reps: 500, seconds: 30 }, { exercise: 'Curls', reps: 'AMRAP' }] })
    expect(rt.ex).toHaveLength(5)
    expect(rt.ex[0]).toMatchObject({ sets: 4, reps: 15 }); expect(nameIn(S, rt.ex[0].id)).toMatch(/push-up/i)
    expect(rt.ex[1]).toMatchObject({ sets: 4, reps: 12, restSec: 90, weight: 20, repsMin: 8, prog: 'double' }); expect(rt.ex[1].note).toBeUndefined()
    expect(rt.ex[2]).toMatchObject({ mode: 'time', sec: 45 })
    expect(rt.ex[3]).toMatchObject({ sets: 20, reps: 100 }); expect(nameIn(S, rt.ex[3].id)).toBe('Towel doorway something')
    expect(S.week).toEqual({ 1: [rt.id], 3: [rt.id] })
  })
  it('cardio with reps, a taken name, no name and no exercises all still make a routine', () => {
    const S = make({ name: 'A', exercises: [{ exercise: 'Run', sets: 1, reps: 10 }] }).S
    expect(make({ name: 'a', exercises: ['Crunch'] }, S).rt.name).toBe('a 2')
    expect(make({ exercises: ['Crunch'] }, S).rt.name).toBe('New routine')
    expect(make({ name: 'Empty' }, S).rt.ex).toEqual([])
    expect(S.routines).toHaveLength(4)
    make({ name: 'Empty', exercises: ['Crunch'] }, S)   // fills the empty one
    expect(S.routines).toHaveLength(4); expect(S.routines[3].ex).toHaveLength(1)
  })
  it('changes one by part of its name, and takes exercises out', () => {
    const { S } = make({ name: 'Leg Day', exercises: ['Barbell squat', 'Leg curl'] })
    const [r] = applyAiRequests(S, [{ type: 'update_routine', routine: 'leg', remove_exercises: ['Leg curl'], add_exercises: 'Plank 3x30s', weekdays: 'friday' }], { now: NOW })
    expect(r.ok).toBe(true); expect(S.routines[0].ex.map(e => nameIn(S, e.id)).join()).not.toMatch(/curl/i)
    expect(S.routines[0].ex).toHaveLength(2); expect(S.week[5]).toEqual([S.routines[0].id])
  })
  it('of several exercises with a name, takes the one the user trains', () => {
    const S = base(), mine = resolveExercise(S, 'band row').candidates.at(-1)
    S.routines = [{ id: 'r', name: 'Mine', ex: [{ id: mine.id }] }]
    expect(fitExercise(S, 'band row').id).toBe(mine.id)
    expect(fitExercise(base(), 'press de banca').name).toBe('barbell bench press')
  })
  it('logs sets however they are written, in the profile\'s unit', () => {
    const S = { ...base(), unit: 'lb' }
    const [r] = applyAiRequests(S, [{ type: 'log_workout', start: 'evening', exercises: [{ exercise: 'Barbell bench press', sets: ['60kg x 8', { reps: '8', weight: '60 kg' }] }, { exercise: 'Push-ups', reps: '12/12/10' }] }], { now: NOW })
    expect(r.ok, r.said).toBe(true)
    expect(S.workouts[0].entries.map(e => e.sets.length)).toEqual([2, 3])
    expect(S.workouts[0].entries[0].sets[0].w).toBeCloseTo(132.3, 0)
  })
})

describe('healthLines: the Health part of the summary', () => {
  const S = { modules: { health: true }, dayForm: { '2026-12-20': { sleep: 4, energy: 3, sore: 2, stress: 1, _ts: 1 }, '2026-12-22': { sleep: 2, energy: 2, _ts: 2 } } }
  const vitals = { days: { '2026-12-22': { sleepMin: 432, rhr: 57.6, hrv: 44.2, steps: 8231 }, '2026-12-21': { steps: 3000 } } }
  it('lists the check-ins newest first, then the phone vitals', () => {
    const l = healthLines(S, vitals)
    expect(l[0]).toMatch(/^Daily check-ins/)
    expect(l[1]).toMatch(/^- 2026-12-22: sleep 2, energy 2/)
    expect(l[2]).toBe('- 2026-12-20: sleep 4, energy 3, soreness 2, stress 1 (form 4/5)')
    expect(l).toContain('- 2026-12-22: slept 7.2 h, resting pulse 58 bpm, HRV 44 ms, 8231 steps')
    expect(l).toContain('- 2026-12-21: 3000 steps')
  })
  it('says nothing with the Health module off or no data', () => {
    expect(healthLines({ ...S, modules: { health: false } }, vitals)).toEqual([])
    expect(healthLines({ modules: { health: true } }, null)).toEqual([])
  })
  it('lands in the summary under ## Health', () => {
    expect(aiBrief(S, { vitals })).toContain('## Health')
  })
})

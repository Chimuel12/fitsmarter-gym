import { describe, it, expect } from 'vitest'
import { applyAiRequests } from './ai-link.js'
import { aiData, activeData } from './ai-data.js'
import { shapeRequest } from './ai-shape.js'
import { EXIDX } from '../lib/exercises.js'
import { isWarmupRow } from '../lib/workout-model.js'

const NOW = new Date('2026-12-11T20:00:00').getTime()   // a Friday
const base = () => ({ unit: 'kg', workouts: [], routines: [], week: {}, dayPlan: {}, bodyweight: [], customEx: [], measurements: [], dayNotes: {}, exWeights: {}, restSec: 90 })
const ask = (S, r, over = {}) => applyAiRequests(S, [r], { now: NOW, ...over })[0]
const ok = (S, r, over) => { const x = ask(S, r, over); expect(x.ok, x.said).toBe(true); return x }
const no = (S, r, over) => { const x = ask(S, r, over); expect(x.ok, x.said).toBe(false); return x }
const name = id => EXIDX[id]?.n || id
const legs = () => {
  const S = base()
  ok(S, { type: 'create_routine', name: 'Legs', weekdays: ['friday'], exercises: [{ exercise: 'barbell full squat', sets: 4, reps: 8, weight: 80 }, { exercise: 'lever leg extension', sets: 3, reps: 12, weight: 40 }, { exercise: 'front plank', sets: 3, seconds: 45 }] })
  return S
}
const work = e => e.sets.filter(s => !isWarmupRow(s))

describe('shaping', () => {
  it('shaping twice changes nothing', () => {
    for (const r of [
      { type: 'create_routine', name: 'A', supersets: ['a', 'b'], routine_type: 'tabata', exercises: [{ exercise: 'Row', reps: '8-12', technique: 'drop set', progression: 'Double progression', superset: 'A', weight: '20 kg' }, { exercise: 'Curl', sets: [{ reps: 12, weight: 10 }, { reps: 8, weight: 14 }] }] },
      { type: 'adapt_workout', changes: [{ exercise: 'squat', done_sets: ['60x8'], weight_percent: '-10%', move: 'last' }] },
      { type: 'edit_workout', date: '2026-12-01', change_exercises: [{ exercise: 'squat', sets: ['60 kg x 8'] }], remove_exercises: 'plank, curl' },
      { type: 'set_weekly_plan', days: { lunes: 'Legs', tue: 'rest' } },
    ]) { const one = shapeRequest(r); expect(shapeRequest(one)).toEqual(one) }
  })
})

describe('routines in detail', () => {
  it('ranges, pyramids, supersets, techniques, warm-ups and per side land as the editor would save them', () => {
    const S = base()
    ok(S, { type: 'create_routine', name: 'Upper', exercises: [
      { exercise: 'barbell bench press', sets: 4, reps: '8-12', weight: 60, warmup_sets: 2, superset: 'A' },
      { exercise: 'barbell curl', set_reps: [12, 10, 'max'], set_weights: [20, 25, 25] },
      { exercise: 'barbell bent over row', reps: 8, superset: 'A', technique: { type: 'dropset', count: 2, pct: 25 }, tempo: '3110' },
      { exercise: 'dumbbell lunge', reps: 10, per_side: true }] })
    const [bench, row, curl, lunge] = S.routines[0].ex
    expect(bench).toMatchObject({ sets: 4, reps: 12, repsMin: 8, prog: 'double', warmupSets: 2 })
    expect(name(row.id)).toMatch(/row/); expect(row.sg).toBe(bench.sg); expect(row.sg).toBeTruthy()
    expect(row).toMatchObject({ intensifier: { type: 'dropset', count: 2, pct: 25 }, tempo: '3-1-1-0' })
    expect(curl).toMatchObject({ pyramid: [12, 10, 'max'], pyramidWeight: [20, 25, 25], sets: 3 }); expect(curl.sg).toBeUndefined()
    expect(lunge).toMatchObject({ side: true, reps: 20 })
    const D = aiData(S, { now: NOW }).routines[0].exercises
    expect(D[0]).toMatchObject({ reps: 12, reps_min: 8, superset: 'A', warmup_sets: 2 }); expect(D[3]).toMatchObject({ reps: 10, per_side: true })
    // what is read back can be sent back
    const before = JSON.parse(JSON.stringify(S.routines[0].ex))
    ok(S, { type: 'update_routine', routine: 'Upper', exercises: D })
    expect(S.routines[0].ex.map(({ sg, ...e }) => e)).toEqual(before.map(({ sg, ...e }) => e))
  })
  it('changes, swaps, moves and reorders single exercises and leaves the rest alone', () => {
    const S = legs(), plank = { ...S.routines[0].ex[2] }
    ok(S, { type: 'update_routine', routine: 'legs', change_exercises: [{ exercise: 'squat', to: 'sled 45° leg press', sets: 5 }, { exercise: 'leg extension', weight: 45, position: 1 }] })
    const ex = S.routines[0].ex
    expect(ex.map(e => name(e.id))).toEqual(['lever leg extension', 'sled 45° leg press', 'front plank'])
    expect(ex[0]).toMatchObject({ weight: 45, sets: 3, reps: 12 }); expect(ex[1]).toMatchObject({ sets: 5, reps: 8 }); expect(ex[2]).toEqual(plank)
    ok(S, { type: 'update_routine', routine: 'legs', order: ['plank'] })
    expect(name(S.routines[0].ex[0].id)).toBe('front plank')
    ok(S, { type: 'update_routine', routine: 'legs', supersets: [['front plank', 'leg press']] })
    expect(S.routines[0].ex.filter(e => e.sg)).toHaveLength(2)
    ok(S, { type: 'update_routine', routine: 'legs', supersets: [] })
    expect(S.routines[0].ex.some(e => e.sg)).toBe(false)
    expect(no(S, { type: 'update_routine', routine: 'legs', change_exercises: [{ exercise: 'curl', sets: 2 }] }).said).toMatch(/not in "Legs"; it has/)
    expect(no(S, { type: 'update_routine', routine: 'legs' }).said).toMatch(/nothing to change/)
  })
  it('runs on the clock and back, and starts as a copy', () => {
    const S = legs()
    ok(S, { type: 'create_routine', name: 'Legs EMOM', copy_of: 'Legs', routine_type: { mode: 'emom', every_sec: 60, minutes: 12 } })
    const [a, b] = S.routines
    expect(b.id).not.toBe(a.id); expect(b.name).toBe('Legs EMOM'); expect(S.week).toEqual({ 5: [a.id] })
    expect(b.ex.every(e => e.sgCircuit?.mode === 'emom' && e.sets === 4)).toBe(true); expect(a.ex.some(e => e.sg)).toBe(false)
    ok(S, { type: 'update_routine', routine: 'Legs EMOM', routine_type: 'regular' })
    expect(S.routines[1].ex.map(e => e.sets)).toEqual([4, 3, 3]); expect(S.routines[1].ex.some(e => e.sg)).toBe(false)
  })
})

describe('the workout in progress', () => {
  it('starts from the plan, a routine, exercises or a past day; not twice, and not hours late', () => {
    let S = legs()
    ok(S, { type: 'start_workout' })
    expect(S.active).toMatchObject({ name: 'Legs', routineIds: [S.routines[0].id], d: '2026-12-11' }); expect(S.active.entries).toHaveLength(3)
    no(S, { type: 'start_workout' })
    S = legs(); no(S, { type: 'start_workout' }, { at: NOW + 3600e3 }); expect(S.active).toBeUndefined()
    S = legs()
    ok(S, { type: 'start_workout', name: 'Hotel', exercises: [{ exercise: 'push-up', sets: 4, reps: 15 }, { exercise: 'barbell curl', sets: 2, reps: 9, weight: 22.5 }] })
    expect(S.routines).toHaveLength(1); expect(S.active.entries.map(e => work(e).length)).toEqual([4, 2])
    expect(work(S.active.entries[1])[0]).toMatchObject({ w: 22.5, r: 9 })
  })
  it('swaps, resizes, reloads, ticks, moves, takes out and adds, and leaves done sets alone', () => {
    const S = legs()
    ok(S, { type: 'start_workout' })
    ok(S, { type: 'adapt_workout', changes: [{ exercise: 'squat', done_sets: [{ reps: 8, weight: 82.5, rir: 2 }] }] })
    const done = JSON.parse(JSON.stringify(work(S.active.entries[0])[0]))
    expect(done).toMatchObject({ w: 82.5, r: 8, rir: 2, done: true })
    ok(S, { type: 'adapt_workout', changes: [{ exercise: 'squat', sets: 3, weight: 70, reps: 6 }] })
    const sq = work(S.active.entries[0])
    expect(sq).toHaveLength(3); expect(sq[0]).toEqual(done); expect(sq[1]).toMatchObject({ w: 70, r: 6, done: false })
    ok(S, { type: 'adapt_workout', changes: [{ exercise: 'leg extension', to: 'lever lying leg curl' }, { exercise: 'plank', skip: true }, { exercise: 'push-up', add: true, sets: 2, reps: 20 }, { exercise: 'leg curl', weight_percent: -10, move: 'last', note: 'knee' }] })
    const names = S.active.entries.map(e => name(e.id))
    expect(names.at(-1)).toBe('lever lying leg curl'); expect(names).toContain('push-up'); expect(names).not.toContain('front plank')
    expect(S.active.entries.at(-1).note).toBe('knee')
    expect(S.routines[0].ex).toHaveLength(3)   // the routine is not touched
    expect(activeData(S).exercises[0].done).toHaveLength(1)
    // one that waited since yesterday is not for this workout
    no(S, { type: 'adapt_workout', changes: [{ exercise: 'squat', reps: 3 }] }, { now: NOW - 86400e3, at: NOW })
    no({ ...base() }, { type: 'adapt_workout', changes: [{ exercise: 'squat', reps: 3 }] })
  })
})

describe('a logged workout', () => {
  const logged = () => { const S = base(); ok(S, { type: 'log_workout', date: '2026-12-01', start: '18:00', duration_min: 60, name: 'Push', exercises: [{ exercise: 'barbell bench press', sets: [{ reps: 8, weight: 600 }] }, { exercise: 'push-up', sets: [{ reps: 20 }] }] }); return S }
  it('corrects sets, exercises, name, note, date and length, with a workout running', () => {
    const S = logged(); S.active = { id: 'live', d: '2026-12-11', start: NOW, cur: 0, entries: [] }
    const id = S.workouts[0].id
    ok(S, { type: 'edit_workout', date: '2026-12-01', new_name: 'Push A', note: 'ok', new_date: '2026-12-02', start: '07:30', duration_min: 45, change_exercises: [{ exercise: 'bench', sets: [{ reps: 8, weight: 60 }, { reps: 7, weight: 60 }] }], remove_exercises: ['push-up'], add_exercises: [{ exercise: 'barbell curl', sets: [{ reps: 10, weight: 20 }] }] })
    expect(S.active.id).toBe('live'); expect(S.workouts).toHaveLength(1)
    const w = S.workouts[0]
    expect(w).toMatchObject({ id, d: '2026-12-02', name: 'Push A', note: 'ok' }); expect(w.end - w.start).toBe(45 * 60e3); expect(new Date(w.start).getHours()).toBe(7)
    expect(w.entries.map(e => [name(e.id), e.sets.length])).toEqual([['barbell bench press', 2], ['barbell curl', 1]])
    expect(w.vol).toBe(60 * 15 + 200)
  })
  it('refuses the future, an empty workout and one that is not there', () => {
    const S = logged(), was = JSON.stringify(S.workouts)
    no(S, { type: 'edit_workout', date: '2026-12-01', new_date: '2027-01-01' }); no(S, { type: 'edit_workout', date: '2026-12-01', remove_exercises: ['bench', 'push-up'] }); no(S, { type: 'edit_workout', date: '2026-12-03', note: 'x' }); no(S, { type: 'edit_workout', date: '2026-12-01' })
    expect(JSON.stringify(S.workouts)).toBe(was)
  })
})

describe('days, weeks and blocks', () => {
  it('plans, moves and frees one day; sets the whole week', () => {
    const S = legs(), id = S.routines[0].id
    ok(S, { type: 'plan_day', date: '2026-12-13', move_from: '2026-12-11' }); expect(S.dayPlan).toEqual({ '2026-12-13': id, '2026-12-11': 'rest' })
    ok(S, { type: 'plan_day', date: '2026-12-11', back_to_weekly_plan: true }); ok(S, { type: 'plan_day', date: '2026-12-13', rest: true }); expect(S.dayPlan).toEqual({ '2026-12-13': 'rest' })
    no(S, { type: 'plan_day', date: '2026-12-01', routine: 'Legs' })
    ok(S, { type: 'set_weekly_plan', days: { monday: ['Legs'], friday: [] } }); expect(S.week).toEqual({ 1: [id] })
    expect(aiData(S, { now: NOW }).next_days.find(d => d.date === '2026-12-14').routines).toEqual(['Legs'])
    no(S, { type: 'set_weekly_plan', days: { monday: ['Nope'] } }); expect(S.week).toEqual({ 1: [id] })
  })
  it('a programme with a deload, paused, resumed and ended; a deload week by hand', () => {
    const S = legs()
    ok(S, { type: 'create_programme', name: 'Block', weeks: [{ rpe: 7 }, { targets: [{ exercise: 'barbell full squat', percent_1rm: 80 }] }, { deload: true }] })
    expect(aiData(S, { now: NOW }).programmes[0]).toMatchObject({ name: 'Block', running: true, week: 1, weeks: [{ rpe: 7 }, { targets: [{ exercise: 'barbell full squat', percent_1rm: 80 }] }, { deload: true }] })
    for (const action of ['pause', 'resume', 'end']) ok(S, { type: 'manage_programme', action })
    expect(S.programme).toBeNull(); expect(S.week).toEqual({ 5: [S.routines[0].id] })
    ok(S, { type: 'plan_deload', week_of: '2026-12-15' }); expect(S.deloadCycle.extra).toEqual(['2026-12-14'])
    no(S, { type: 'plan_deload', every_weeks: 2 })
  })
})

describe('activities, check-ins, exercises and preferences', () => {
  it('logs and deletes', () => {
    const S = base()
    ok(S, { type: 'log_activity', sport: 'surf', minutes: 90, date: '2026-12-10' }); expect(aiData(S, { now: NOW }).activities).toEqual([{ date: '2026-12-10', sport: 'other', minutes: 90, title: 'surf' }])
    ok(S, { type: 'delete_activity', date: '2026-12-10' }); expect(aiData(S, { now: NOW }).activities).toBeUndefined()
    no({ ...base(), modules: { health: false } }, { type: 'log_checkin', sleep: 4 })
    const H = { ...base(), modules: { health: true } }
    ok(H, { type: 'log_checkin', sleep: 4, soreness: 2 }); expect(aiData(H, { now: NOW }).checkins).toEqual([{ date: '2026-12-11', sleep: 4, soreness: 2 }])
  })
  it('keeps the user\'s own exercises and their history', () => {
    const S = base()
    ok(S, { type: 'save_exercise', name: 'Towel row', body_part: 'back', note: 'slow' }); const c = S.customEx[0]
    expect(c).toMatchObject({ n: 'Towel row', bp: 'back', custom: true }); expect(S.exNotes[c.id]).toBe('slow')
    ok(S, { type: 'create_routine', name: 'R', exercises: ['Towel row', 'push-up'] }); ok(S, { type: 'log_workout', exercises: [{ exercise: 'Towel row', sets: [{ reps: 8 }] }] })
    ok(S, { type: 'save_exercise', name: 'towel row', new_name: 'Door towel row' }); expect(S.customEx.map(x => x.n)).toEqual(['Door towel row'])
    ok(S, { type: 'delete_exercise', name: 'Door towel row' })
    expect(S.customEx).toEqual([]); expect(S.routines[0].ex).toHaveLength(1); expect(S.workouts[0].entries[0].n).toBe('Door towel row')
    no(S, { type: 'delete_exercise', name: 'push-up' }); ok(S, { type: 'save_exercise', name: 'push-up', note: 'elbows in' }); expect(S.customEx).toEqual([])
    ok(S, { type: 'set_preferences', workouts_per_week: 4, progression: 'double' }); expect(S).toMatchObject({ weekTarget: 4, progDefault: 'double' }); no(S, { type: 'set_preferences', rest_sec: 5 })
  })
})

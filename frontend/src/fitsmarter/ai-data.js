// FitSmarter: the AI connector's data, and the changes beyond the first five. Part of this AGPL fork.
//
// aiData(S) is everything an AI may read, as plain JSON in the user's own units and names: the
// connector (ai-worker/) keeps the latest copy so the read tools answer while the app is closed.
// applyMoreRequest(S, r) applies the newer request types (delete a routine or a workout, body
// measurements, goal weight, rest time, day notes...) with the app's own helpers, so a change an AI
// asks for is the same change as one made by hand, synced and stamped the same way.
// Pure helpers, no network.
import { EXIDX } from '../lib/exercises.js'
import { setLabel } from '../lib/history.js'
import { bestSetOf, formulaOf } from '../lib/onerm.js'
import { routineWeekdays, removeRoutine } from '../lib/routine-write.js'
import { readingsOf, removeWeighIn } from '../lib/weigh-ins.js'
import { MEASUREMENT_FIELDS, DEFAULT_MEASUREMENT_KEYS, normalizeMeasurementEntry, lengthUnitOf, measurementValue } from '../lib/measurements.js'
import { withDayNote, readDayNote, DAY_NOTE_TAGS } from '../lib/day-notes.js'
import { streakInfo } from '../lib/streak.js'
import { sameWorkout } from '../lib/workout-date.js'

const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const strip = s => String(s ?? '').replace(/[‎‏⁦-⁩]/g, '')
const r1 = n => Math.round(Number(n) * 10) / 10
const LB = 0.45359237
export const nameOf = (S, id) => {
  const c = (S.customEx || []).find(x => x && String(x.id) === String(id))
  return c?.n || c?.name || EXIDX[id]?.n || String(id)
}
const done = s => s && s.done !== false && s.phase !== 'warmup'
const ISO = /^\d{4}-\d{2}-\d{2}$/
const MAX_WORKOUTS = 1500, MAX_WEIGHINS = 2000, MAX_MEASUREMENTS = 500

/** The JSON the connector keeps. Newest first everywhere. */
export function aiData(S, { now = Date.now(), maxWorkouts = MAX_WORKOUTS } = {}) {
  S = S || {}
  const unit = S.unit === 'lb' ? 'lb' : 'kg', length = lengthUnitOf(S), formula = formulaOf(S)
  const ws = (S.workouts || []).filter(w => w && w.d).slice()
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (b.start || 0) - (a.start || 0))).slice(0, maxWorkouts)

  const workouts = ws.map(w => {
    const mins = w.end && w.start ? Math.round((w.end - w.start) / 60000) : null
    return {
      date: w.d, name: w.name || 'Workout',
      ...(w.start ? { start: new Date(w.start).toTimeString().slice(0, 5) } : {}),
      ...(mins > 0 ? { minutes: mins } : {}),
      ...(w.note ? { note: String(w.note).slice(0, 300) } : {}),
      exercises: (w.entries || []).filter(e => e && e.id).map(e => ({
        exercise: nameOf(S, e.id),
        sets: (e.sets || []).filter(s => s && s.done !== false).map(s => strip(setLabel(e.id, s, e.cfg || null)) + (s.phase === 'warmup' ? ' (warm-up)' : '')),
        ...(e.note ? { note: String(e.note).slice(0, 200) } : {}),
      })).filter(e => e.sets.length),
    }
  })

  // records per exercise: heaviest work set, best estimated 1RM, how often and when last
  const rec = new Map()
  for (const w of ws.slice().reverse()) for (const e of w.entries || []) {
    if (!e || !e.id) continue
    const k = String(e.id)
    const r = rec.get(k) || { exercise: nameOf(S, e.id), sessions: 0, first: w.d, last: w.d }
    r.sessions++; r.last = w.d
    for (const s of e.sets || []) {
      if (!done(s)) continue
      const wt = Number(s.w), reps = Math.round(Number(s.r))
      if (wt > 0 && (!r.heaviest || wt > r.heaviest.weight || (wt === r.heaviest.weight && reps > r.heaviest.reps))) r.heaviest = { weight: wt, reps: reps > 0 ? reps : null, date: w.d }
      if (!(wt > 0) && reps > 0 && (!r.mostReps || reps > r.mostReps.reps)) r.mostReps = { reps, date: w.d }
      const sec = Number(s.sec)
      if (sec > 0 && (!r.longest || sec > r.longest.seconds)) r.longest = { seconds: sec, date: w.d }
    }
    const b = bestSetOf(e, formula)
    if (b && (!r.e1rm || b.est > r.e1rm.estimate)) r.e1rm = { estimate: r1(b.est), weight: b.w, reps: b.r, date: w.d }
    rec.set(k, r)
  }

  const routines = (S.routines || []).filter(r => r && r.name).map(r => ({
    name: r.name,
    weekdays: routineWeekdays(S, r.id),
    exercises: (r.ex || []).filter(s => s && s.id).map(s => ({
      exercise: nameOf(S, s.id), sets: s.sets || 3,
      ...(s.sec ? { seconds: s.sec } : { reps: s.reps || null }),
      ...((s.weight ?? s.w) > 0 ? { weight: s.weight ?? s.w } : {}),
      ...(s.restSec ? { rest_sec: s.restSec } : {}),
      ...(s.note ? { note: s.note } : {}),
    })),
  }))

  const bodyweight = (S.bodyweight || []).filter(b => b && ISO.test(b.d) && b.w > 0).slice()
    .sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, MAX_WEIGHINS)
    .map(b => { const ins = readingsOf(b); return { date: b.d, weight: b.w, ...(ins.length > 1 ? { readings: ins.map(x => ({ time: x.at || null, weight: x.w })) } : {}) } })

  const fields = MEASUREMENT_FIELDS.map(f => f.key)
  const measurements = (S.measurements || []).filter(m => m && ISO.test(m.d)).slice()
    .sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, MAX_MEASUREMENTS)
    .map(m => {
      const out = { date: m.d }
      for (const k of fields) {
        const v = measurementValue(m, k)
        if (v == null) continue
        const f = MEASUREMENT_FIELDS.find(x => x.key === k)
        out[k] = f.kind ? v : r1(length === 'in' ? v / 2.54 : v)
      }
      for (const o of m.other || []) if (o && o.value != null) out[o.name] = o.value + (o.unit && o.unit !== 'none' ? ' ' + o.unit : '')
      if (m.note) out.note = m.note
      return out
    }).filter(m => Object.keys(m).length > 1)

  const notes = Object.entries(S.dayNotes || {}).map(([d, n]) => ({ date: d, ...readDayNote(n) })).filter(n => ISO.test(n.date) && (n.tag || n.text))
    .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 300)

  let streak = null
  try { const s = streakInfo(S, iso(now)); streak = { current_weeks: s.current, best_weeks: s.best } } catch { /* */ }

  const prog = S.programme && S.programmes?.[S.programme.id]
  return {
    // flex: this app takes any exercise name and any shape of a request (ai-shape.js), so the
    // connector can count on what it queues. tz: minutes east of UTC, for "today" while it is closed.
    v: 1, flex: 1, tz: -new Date(now).getTimezoneOffset(), updated: new Date(now).toISOString(), today: iso(now),
    units: { weight: unit, length, note: `Weights are in ${unit}, body measurements in ${length} (body fat in %, blood pressure in mmHg, pulse in bpm).` },
    profile: {
      ...(S.birthYear ? { born: S.birthYear } : {}), ...(S.sex === 'm' || S.sex === 'f' ? { sex: S.sex === 'm' ? 'male' : 'female' } : {}),
      ...(S.goal ? { goal: S.goal } : {}), ...(S.targetW ? { goal_weight: S.targetW } : {}), rest_sec: S.restSec || 90,
    },
    routines,
    ...(prog ? { programme: { name: prog.name || prog.title || 'Programme', started: S.programme.startedOn || null, ...(S.programme.pausedOn ? { paused: S.programme.pausedOn } : {}) } } : {}),
    workouts, records: [...rec.values()].sort((a, b) => b.sessions - a.sessions),
    bodyweight, measurements, day_notes: notes,
    custom_exercises: (S.customEx || []).filter(c => c && (c.n || c.name)).map(c => ({ name: c.n || c.name, ...(c.bp || c.part ? { body_part: c.bp || c.part } : {}) })),
    ...(streak ? { streak } : {}),
  }
}

/* ---------- the newer changes ---------- */

const say = (type, ok, said) => ({ type, ok, said })
/** The routine a name means: the exact one, else the only one it is part of. → routine or { problem }. */
export function routineNamed(S, ref, { loose = true } = {}) {
  const k = String(ref || '').toLowerCase().trim(), all = (S.routines || []).filter(Boolean)
  const named = r => String(r.name || '').toLowerCase().trim()
  const exact = all.find(r => r.id === ref || named(r) === k)
  if (exact) return exact
  const part = k ? all.filter(r => named(r) && (named(r).includes(k) || (loose && k.includes(named(r))))) : []
  if (part.length === 1) return part[0]
  return { problem: `no routine named "${ref ?? ''}"; the routines are: ${all.map(r => r.name).filter(Boolean).join(', ') || 'none yet'}` }
}
const toUnit = (S, v, from) => { const to = S.unit === 'lb' ? 'lb' : 'kg'; v = Number(v); return from && from !== to ? (to === 'lb' ? v / LB : v * LB) : v }

/** The request types handled here. */
export const MORE_TYPES = ['delete_routine', 'delete_workout', 'delete_weigh_in', 'log_measurements', 'delete_measurements', 'set_goal_weight', 'set_rest_time', 'day_note']

/** One request of a MORE_TYPES type on S (mutated). → { type, ok, said } */
export function applyMoreRequest(S, r, { now = Date.now() } = {}) {
  const type = String(r?.type || '')
  if (type === 'delete_routine') {
    const rt = routineNamed(S, r.routine, { loose: false })
    if (rt.problem) return say(type, false, rt.problem)
    const out = removeRoutine(S, rt.id)
    return out.problems ? say(type, false, out.problems.map(p => p.problem).join('; ')) : say(type, true, `routine "${rt.name}" deleted`)
  }
  if (type === 'delete_workout') {
    const d = String(r.date || '')
    if (!ISO.test(d)) return say(type, false, 'date must be YYYY-MM-DD')
    let hits = (S.workouts || []).filter(w => w && w.d === d)
    if (r.name) hits = hits.filter(w => String(w.name || 'Workout').toLowerCase().trim() === String(r.name).toLowerCase().trim())
    if (!hits.length) return say(type, false, `no workout on ${d}${r.name ? ` named "${r.name}"` : ''}`)
    if (hits.length > 1) return say(type, false, `${hits.length} workouts on ${d}: ${hits.map(w => '"' + (w.name || 'Workout') + '"').join(', ')}; say which by name`)
    const w = hits[0]
    S.workouts = S.workouts.filter(x => !sameWorkout(x, w))
    return say(type, true, `workout "${w.name || 'Workout'}" on ${d} deleted`)
  }
  if (type === 'delete_weigh_in') {
    const d = String(r.date || '')
    const day = (S.bodyweight || []).find(b => b && b.d === d)
    if (!day) return say(type, false, `no weigh-in on ${d}`)
    let ins = readingsOf(day)
    if (r.time) ins = ins.filter(x => x.at === r.time)
    if (!ins.length) return say(type, false, `no weigh-in at ${r.time} on ${d}`)
    for (const x of ins) removeWeighIn(S, d, x.id, now)
    return say(type, true, `${ins.length === 1 ? 'weigh-in' : ins.length + ' weigh-ins'} on ${d} deleted`)
  }
  if (type === 'log_measurements') {
    const d = String(r.date || iso(now))
    if (!ISO.test(d)) return say(type, false, 'date must be YYYY-MM-DD')
    const vals = r.values && typeof r.values === 'object' ? r.values : {}
    const len = r.unit === 'in' || r.unit === 'cm' ? r.unit : lengthUnitOf(S)
    const keys = new Map(MEASUREMENT_FIELDS.map(f => [f.key.toLowerCase(), f]))
    const set = {}, unknown = []
    for (const [k, v] of Object.entries(vals)) {
      const f = keys.get(String(k).toLowerCase().replace(/[\s_-]/g, ''))
      const n = Number(v)
      if (!f) { unknown.push(k); continue }
      if (!(n > 0)) continue
      set[f.key] = f.kind ? n : r1(len === 'in' ? n * 2.54 : n)
    }
    if (unknown.length && !Object.keys(set).length) return say(type, false, `unknown measurement: ${unknown.join(', ')}. Known: ${MEASUREMENT_FIELDS.map(f => f.key).join(', ')}`)
    if (!Object.keys(set).length && !r.note) return say(type, false, 'no values given')
    const custom = S.customMeasurements || []
    const list = Array.isArray(S.measurements) ? S.measurements : []
    const old = list.find(m => m && m.d === d)
    const entry = normalizeMeasurementEntry({ ...(old || {}), d, t: now, ...set, ...(r.note ? { note: String(r.note) } : {}) }, custom)
    S.measurements = [...list.filter(m => m && m.d !== d), entry]
    const hidden = Object.keys(set).filter(k => MEASUREMENT_FIELDS.find(f => f.key === k)?.optional)
    if (hidden.length) S.measurementEnabled = [...new Set([...(Array.isArray(S.measurementEnabled) ? S.measurementEnabled : DEFAULT_MEASUREMENT_KEYS), ...hidden])]
    return say(type, true, `measurements on ${d}: ${Object.keys(set).join(', ') || 'note'}${unknown.length ? `. Not known: ${unknown.join(', ')}` : ''}`)
  }
  if (type === 'delete_measurements') {
    const d = String(r.date || '')
    if (!(S.measurements || []).some(m => m && m.d === d)) return say(type, false, `no measurements on ${d}`)
    S.measurements = S.measurements.filter(m => m && m.d !== d)
    return say(type, true, `measurements on ${d} deleted`)
  }
  if (type === 'set_goal_weight') {
    if (r.weight == null || r.weight === 0) { S.targetW = null; return say(type, true, 'goal weight cleared') }
    const w = r1(toUnit(S, r.weight, r.unit))
    if (!(w > 20 && w < 700)) return say(type, false, 'goal weight out of range')
    S.targetW = w
    return say(type, true, `goal weight ${w} ${S.unit === 'lb' ? 'lb' : 'kg'}`)
  }
  if (type === 'set_rest_time') {
    const s = Math.round(Number(r.seconds))
    if (!(s >= 10 && s <= 900)) return say(type, false, 'rest time must be 10–900 seconds')
    S.restSec = s
    return say(type, true, `default rest ${s} s`)
  }
  if (type === 'day_note') {
    const d = String(r.date || iso(now))
    if (!ISO.test(d) || d > iso(now)) return say(type, false, 'date must be YYYY-MM-DD, today or before')
    const tag = DAY_NOTE_TAGS.includes(r.tag) ? r.tag : null
    const text = String(r.text || '').slice(0, 200)
    S.dayNotes = withDayNote(S.dayNotes, d, tag || text ? { tag, text } : null, now)
    return say(type, true, tag || text ? `note on ${d}: ${[tag, text].filter(Boolean).join(', ')}` : `note on ${d} cleared`)
  }
  return null
}

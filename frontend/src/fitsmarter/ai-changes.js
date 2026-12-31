// FitSmarter: the wider changes an AI can ask for. Part of this AGPL fork.
//
// The first request types (ai-link.js, ai-data.js) log, plan and delete. These change what is
// there: the workout running now, a workout already logged, one exercise of a routine, a single
// day or the whole week, blocks of weeks, deload weeks, activities, check-ins, the user's own
// exercises and a few settings. Each goes through the helper the matching screen uses, so what an
// AI changes is what a tap would have changed. Requests arrive shaped (ai-shape.js).
// Pure: S is the store's draft, mutated; every answer is { type, ok, said }.
import { EXIDX, isCardio, isAssisted, registerCustom } from '../lib/exercises.js'
import { modeOf, cleanupSg, liveReramp, barFloor, effectiveRoutineIds } from '../lib/history.js'
import { applyAdapt } from '../lib/coach-adapt.js'
import { createRoutine, updateRoutine, WEEKDAYS } from '../lib/routine-write.js'
import { copyRoutine, replaceSlotExercise } from '../lib/routines.js'
import { policyFor, profileRule, POLICIES_FOR } from '../lib/progression.js'
import { normalizeRepRange } from '../lib/rep-range.js'
import { normalizeTempo } from '../lib/tempo.js'
import { normalizePyramid, normalizePyramidWeight, flatFromPyramid } from '../lib/pyramid.js'
import { cleanCircuit, setCircuit, rememberRegular, restoreRegular, roundsPerStation } from '../lib/circuit.js'
import { fromSpeed, speedUnitOf } from '../lib/speed.js'
import { clampIncline, clampLevel } from '../lib/incline.js'
import { isWarmupRow, isSideSet, syncSideAggregate, hasCompletedWork } from '../lib/workout-model.js'
import { inEntryUnit, exView } from '../lib/ex-unit.js'
import { dropGrid } from '../lib/plates.js'
import { applyWidgetSet } from '../lib/widget-logger.js'
import { buildPlannedEntry, buildSessionEntry } from '../lib/session-start.js'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { repeatSessionEntries } from '../lib/session-repeat.js'
import { buildLoggedWorkout, BODY_PARTS } from '../lib/log-workout.js'
import { editCompletedSession, saveWorkoutEdit } from '../lib/session-edit.js'
import { moveWorkout, setWorkoutDuration, sameWorkout, startTimeOf, durationMinOf, endsInFuture } from '../lib/workout-date.js'
import { chooseFixedWeek } from '../lib/rotation.js'
import { newProgramme, saveProgramme, deleteProgramme, startProgramme, pauseProgramme, resumeProgramme, endProgramme, repeatProgramme, programmesOf, programmeStatus } from '../lib/programmes.js'
import { addDeload, skipDeload, pushBack, setDeloadEvery, deloadWhy } from '../lib/deload-cycle.js'
import { SPORTS, SPORT_LABEL, withActivity, activitiesOn } from '../lib/activities.js'
import { withForm, formOf } from '../lib/daily-form.js'
import { isOn } from '../lib/modules.js'
import { exerciseMuscleSnapshot } from '../lib/muscles.js'
import { weekKey, weekStartOf, uid } from '../lib/format.js'
import { fitExercise, fitNotes } from './ai-exercise.js'
import { nameOf, routineNamed } from './ai-data.js'

export const WIDE_TYPES = ['start_workout', 'adapt_workout', 'edit_workout', 'plan_day', 'set_weekly_plan', 'create_programme', 'manage_programme', 'plan_deload',
  'log_activity', 'delete_activity', 'log_checkin', 'save_exercise', 'delete_exercise', 'set_preferences']

const ISO = /^\d{4}-\d{2}-\d{2}$/
const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const realDay = d => ISO.test(String(d || '')) && iso(new Date(d + 'T12:00:00').getTime()) === d
const LB = 0.45359237
const unitOf = S => (S.unit === 'lb' ? 'lb' : 'kg')
const inOwn = (S, w, from) => (!from || from === unitOf(S) ? w : Math.round((from === 'lb' ? w * LB : w / LB) * 10) / 10)
const climbs = p => p === 'double' || p === 'steady' || p === 'triple'
const low = s => String(s || '').toLowerCase().trim()

/** Where a named exercise is in a list of { id }: the exercise the name means, else the only one
 *  whose name holds it. -1 when it is not there. */
export function placeOf(S, list, ref) {
  const id = fitExercise(S, ref, { create: false }).id, k = low(ref)
  const at = list.findIndex(e => e && e.id === id)
  if (at >= 0) return at
  const part = k ? list.map((e, i) => (low(nameOf(S, e?.id)).includes(k) ? i : -1)).filter(i => i >= 0) : []
  return part.length === 1 ? part[0] : -1
}
const listed = (S, list) => list.map(e => nameOf(S, e.id)).join(', ') || 'none'

/* ---------- a planned exercise: what it holds beyond sets, reps, weight and rest ---------- */

/** Writes the rest of a described exercise `e` (ai-shape.js shapeSlot) onto its slot. */
export function dressSlot(S, slot, e, unit, routine = null) {
  if (!slot || !e) return slot
  // Reps are said per side and stored for both ("10 per side" is 20): a one-arm lift the app
  // opens per side too. `per_side: false` counts both arms together.
  if (e.per_side === false && slot.side) { delete slot.side; if (e.reps == null && slot.reps) slot.reps = Math.max(1, Math.round(slot.reps / 2)) }
  else if (e.per_side === true && !slot.side && modeOf(slot) !== 'cardio') { slot.side = true; if (e.reps == null && slot.reps) slot.reps *= 2 }
  const stride = slot.side ? 2 : 1, mode = modeOf(slot)
  if (stride === 2 && e.reps != null && mode === 'reps') slot.reps = e.reps * 2
  if (e.progression && (POLICIES_FOR[mode] || []).includes(e.progression)) slot.prog = e.progression
  if (e.increment > 0) slot.inc = mode === 'time' ? Math.round(e.increment) : inOwn(S, e.increment, unit)
  if (mode === 'reps') {
    if (e.set_reps?.length) {
      const list = normalizePyramid(e.set_reps.map(v => (v === 'max' ? v : v * stride)), stride)
      Object.assign(slot, flatFromPyramid(list), { pyramid: list })
      const w = normalizePyramidWeight((e.set_weights || []).map(x => inOwn(S, x, unit)), list.length)
      if (w.length) { slot.pyramidWeight = w; slot.weight = Math.max(...w) } else if (e.set_weights || e.weight != null) delete slot.pyramidWeight
      delete slot.repsMin; delete slot.pyramidRest; delete slot.intensifier
    } else if (slot.pyramid && (e.reps != null || e.sets != null)) for (const k of ['pyramid', 'pyramidWeight', 'pyramidRest']) delete slot[k]
    if (!slot.pyramid) {
      const range = e.reps_min > 0 && e.reps_min < e.reps
      // A range is climbed: without a rule that does, "8-12" is double progression.
      if (range && !e.progression && !climbs(policyFor(slot, routine, mode, profileRule(S)))) slot.prog = 'double'
      if (climbs(policyFor(slot, routine, mode, profileRule(S)))) Object.assign(slot, normalizeRepRange(slot.reps, range ? e.reps_min * stride : slot.repsMin, stride))
      else delete slot.repsMin
      if (range && /^\s*\d+\s*[-–]\s*\d+\s*$/.test(slot.note || '')) delete slot.note   // the range said twice
      if (e.technique === false) delete slot.intensifier; else if (e.technique) slot.intensifier = { ...e.technique }
      if (e.to_failure === true) slot.lastToFailure = true; else if (e.to_failure === false) delete slot.lastToFailure
    }
    if (e.tempo != null) { const t = normalizeTempo(e.tempo); if (t) slot.tempo = t; else delete slot.tempo }
  }
  if (e.warmup_sets != null && mode !== 'cardio') {
    delete slot.warmupRows; delete slot.warmup; delete slot.warmupSets
    if (e.warmup_sets > 0) slot.warmupSets = e.warmup_sets; else slot.warmup = 'none'
  }
  if (mode === 'cardio') {
    if (e.minutes > 0) slot.min = e.minutes
    if (e.speed > 0) slot.speed = fromSpeed(e.speed, speedUnitOf(S))
    if (e.incline > 0) slot.incline = clampIncline(e.incline)
    if (e.level > 0) slot.level = clampLevel(e.level)
  }
  return slot
}

/** Puts the exercises at `idx` side by side, where the first of them is, as one group. */
function group(ex, idx) {
  const members = [...new Set(idx)].sort((a, b) => a - b).map(i => ex[i])
  if (members.length < 2) return ex
  const at = ex.indexOf(members[0]), rest = ex.filter(e => !members.includes(e)), sg = 'sg' + uid()
  for (const m of members) { delete m.sgName; delete m.sgRest; delete m.sgCircuit; m.sg = sg }
  const before = ex.slice(0, at).filter(e => !members.includes(e)).length
  return [...rest.slice(0, before), ...members, ...rest.slice(before)]
}

/** Order, supersets and the clock of a routine's exercises. → { ex, missing } */
export function arrange(S, ex, r, dressed = []) {
  const missing = []
  let list = ex
  const find = n => { const i = placeOf(S, list, n); if (i < 0) missing.push(n); return i }
  if (r.order?.length) {
    const first = []
    for (const n of r.order) { const left = list.filter(e => !first.includes(e)), i = placeOf(S, left, n); if (i < 0) missing.push(n); else first.push(left[i]) }
    list = [...first, ...list.filter(e => !first.includes(e))]
  }
  if (r.supersets) {   // the whole set of them: an empty list takes them all apart
    for (const e of list) if (e.sg && !e.sgCircuit) delete e.sg
    for (const names of r.supersets) { const idx = names.map(find).filter(i => i >= 0); list = group(list, idx) }
  }
  const labels = new Map()
  for (const { slot, e } of dressed) if (e?.superset) labels.set(low(e.superset), [...(labels.get(low(e.superset)) || []), slot])
  for (const slots of labels.values()) list = group(list, slots.map(s => list.indexOf(s)).filter(i => i >= 0))
  if (r.routine_type && list.length) {
    if (r.routine_type.mode === 'regular') restoreRegular(list)
    else {
      const cfg = cleanCircuit(r.routine_type), sg = 'sg' + uid()
      rememberRegular(list)
      for (const e of list) e.sg = sg
      setCircuit(list, sg, cfg)
      for (const e of list) e.sets = roundsPerStation(cfg, list.length)
    }
  }
  cleanupSg(list)
  return { ex: list, missing }
}

/** After createRoutine/updateRoutine: the details of the described exercises, then the arranging.
 *  `pairs`: [{ slot, e }] of the routine `rt` (a member of S.routines). → names not found */
export function finishRoutine(S, rt, r, pairs) {
  if (r.progression && POLICIES_FOR.reps.includes(r.progression)) rt.prog = r.progression
  for (const { slot, e } of pairs) dressSlot(S, slot, e, r.unit, rt)
  const { ex, missing } = arrange(S, rt.ex || [], r, pairs)
  rt.ex = ex
  return missing
}

const FLAT = ['sets', 'reps', 'seconds', 'weight', 'rest_sec', 'note']
/** One exercise of a routine changed and nothing else in it (S mutated). → { said } or { problem } */
export function changeSlot(S, rt, c, unit, hits) {
  const at = placeOf(S, rt.ex || [], c.exercise)
  if (at < 0) return { problem: `"${c.exercise}" is not in "${rt.name}"; it has: ${listed(S, rt.ex || [])}` }
  let ex = rt.ex.map(s => ({ ...s }))
  const was = nameOf(S, ex[at].id)
  if (c.to) {
    const h = fitExercise(S, c.to)
    if (h.problem) return { problem: h.problem }
    hits.push(h)
    ex[at] = replaceSlotExercise(ex[at], h.id, S, rt.id)
  }
  const before = rt.ex
  rt.ex = ex
  const flat = Object.fromEntries(FLAT.filter(k => c[k] != null).map(k => [k, c[k]]))
  if (isCardio(ex[at].id)) { delete flat.reps; delete flat.seconds }
  if (Object.keys(flat).length) {
    const out = updateRoutine(S, rt.id, { unit, exercises: ex.map((s, i) => (i === at ? { exercise: s.id, ...flat } : { exercise: s.id })) })
    if (out.problems) { rt.ex = before; return { problem: out.problems.map(p => `${p.field}: ${p.problem}`).join('; ') } }
    ex = out.routine.ex
  }
  dressSlot(S, ex[at], c, unit, rt)
  const slot = ex[at]
  if (c.position) { ex.splice(at, 1); ex.splice(Math.min(c.position - 1, ex.length), 0, slot) }
  cleanupSg(ex)
  const live = S.routines.find(x => x && x.id === rt.id)
  live.ex = ex
  return { said: c.to ? `${was} → ${nameOf(S, slot.id)}` : was, slot }
}

/** A routine as a copy of another, under a free name, on no day. */
export function copyOf(S, source, name) {
  const rt = { ...copyRoutine(source), name }
  S.routines = [...S.routines, rt]
  return rt
}

/* ---------- the workout running now ---------- */

const running = (S, now) => (S.active && !S.active.editingWorkoutId && !S.active.backfill && Math.abs((S.active.start || now) - now) < 12 * 3600e3 ? S.active : null)
const openRows = e => e.sets.map((s, i) => (!isWarmupRow(s) && !hasCompletedWork(s) ? i : -1)).filter(i => i >= 0)

function adaptOne(S, c, unit, hits) {
  const A = S.active, one = change => applyAdapt(S, { kind: 'adapt', activeId: A.id, changes: [{ id: 'ai', ...change }] }, ['ai']).applied.length > 0
  const w = c.weight != null ? inOwn(S, c.weight, unit) : null
  let at = placeOf(S, A.entries, c.exercise)
  if (c.add) {
    const h = fitExercise(S, c.exercise)
    if (h.problem) return { problem: h.problem }
    hits.push(h)
    if (!one({ type: 'add', to: h.id, sets: c.sets || 3, ...(c.seconds ? { sec: c.seconds } : { reps: c.reps || 10 }), ...(w > 0 ? { weight: w } : {}) })) return { problem: `${h.name} could not be added` }
    return { said: `${h.name} added` }
  }
  if (at < 0) return { problem: `"${c.exercise}" is not in the workout in progress; it has: ${listed(S, A.entries)}` }
  let entry = A.entries[at]
  const name = nameOf(S, entry.id), said = [], target = () => ({ entry: A.entries.indexOf(entry), exId: entry.id })
  if (c.skip) return one({ type: 'skip', ...target() }) ? { said: `${name}: the sets left were taken out` } : { problem: `${name} has no sets left to take out` }
  if (c.to) {
    const h = fitExercise(S, c.to)
    if (h.problem) return { problem: h.problem }
    hits.push(h)
    const had = new Set(A.entries)
    if (!one({ type: 'swap', ...target(), to: h.id, ...(c.reps ? { reps: c.reps } : {}), ...(w > 0 ? { weight: w } : {}) })) return { problem: `${name} has no sets left to swap` }
    entry = A.entries.find(e => !had.has(e)) || A.entries[at]
    said.push(`${name} → ${h.name}`)
  }
  if (c.done_sets?.length) {
    let n = 0
    for (const s of c.done_sets) {
      if (!openRows(entry).length) one0(S, entry, 1)
      const i = openRows(entry)[0], idx = A.entries.indexOf(entry)
      const both = isSideSet(entry.sets[i]) ? 2 : 1
      if (i == null || !applyWidgetSet(S, { wid: A.id, exId: entry.id, entryIdx: idx, setIdx: i, w: s.weight != null ? inOwn(S, s.weight, unit) : null, r: s.reps ? s.reps * both : null, sec: s.seconds ?? null })) break
      entry = S.active.entries[idx]
      const row = entry.sets[i]
      if (s.minutes && row.min != null) row.min = s.minutes
      for (const k of ['rir', 'rpe']) if (s[k] != null) row[k] = s[k]
      if (s.failure) row.failure = true
      n++
    }
    if (n) said.push(`${n} ${n === 1 ? 'set' : 'sets'} ticked`)
  }
  const live = S.active, idx = () => live.entries.indexOf(entry), again = change => applyAdapt(S, { kind: 'adapt', activeId: live.id, changes: [{ id: 'ai', ...change, entry: idx(), exId: entry.id }] }, ['ai']).applied.length > 0
  if (c.sets != null) {   // the total the user wants; the ones already done count
    const doneN = entry.sets.filter(s => !isWarmupRow(s) && hasCompletedWork(s)).length, left = Math.max(0, c.sets - doneN)
    if (openRows(entry).length) again({ type: 'sets', sets: left }); else if (left) one0(S, entry, left)
    said.push(`${c.sets} sets`)
  }
  if (!c.to && c.reps && again({ type: 'reps', reps: entry.sets.some(isSideSet) ? c.reps * 2 : c.reps })) said.push(`${c.reps} reps`)
  if (c.seconds) { let n = 0; for (const i of openRows(entry)) if (entry.sets[i].sec != null) { entry.sets[i] = { ...entry.sets[i], sec: c.seconds }; n++ } if (n) said.push(`${c.seconds} s`) }
  if (!c.to && w != null) {
    const put = row => (isSideSet(row) ? syncSideAggregate({ ...row, sides: { L: { ...row.sides.L, w }, R: { ...row.sides.R, w } } }) : { ...row, w })
    const open = openRows(entry)
    for (const i of open) entry.sets[i] = put(entry.sets[i])
    if (open.length) {
      inEntryUnit(S, idx(), e => {   // the warm-ups still to do follow, as they do for the Coach
        const cfg = { ...(e.target || {}), id: e.id }, V = exView(S, e.id)
        if (modeOf(cfg) === 'reps') e.sets = liveReramp(e.sets, dropGrid(V, cfg), barFloor(V, e.id), isAssisted(cfg))
      })
      said.push(`${w} ${unitOf(S)}`)
    }
  }
  if (c.weight_percent && again({ type: 'weight', pct: c.weight_percent })) said.push(`weights ${c.weight_percent > 0 ? '+' : ''}${c.weight_percent}%`)
  if (c.rest_sec != null) { const { restSec: _a, restOff: _b, ...t } = entry.target || {}; entry.target = c.rest_sec > 0 ? { ...t, restSec: c.rest_sec } : { ...t, restOff: true }; said.push(`rest ${c.rest_sec} s`) }
  if (c.note != null) { if (c.note) entry.note = c.note; else delete entry.note; said.push('note') }
  if (c.move && again({ type: 'move', place: c.move })) said.push(c.move === 'last' ? 'moved to the end' : 'moved to next')
  if (!said.length) return { problem: `nothing to change on ${name}: its sets are done, or the change does not fit it` }
  return { said: c.to ? said.join(', ') : `${name}: ${said.join(', ')}` }
}
/** More open rows on an entry whose rows are all done, like its last one. */
function one0(S, entry, n) {
  const last = entry.sets.filter(r => !isWarmupRow(r)).at(-1)
  if (!last) return
  const open = r => { const { done, rir, rpe, effort, at, drops, clusters, video, weightOrigin, failure, ...rest } = r; return { ...rest, done: false } }
  for (let i = 0; i < n && entry.sets.length < 40; i++) entry.sets.push(isSideSet(last) ? syncSideAggregate({ ...open(last), sides: { L: open(last.sides.L), R: open(last.sides.R) } }) : open(last))
}

/** The exercises described for one workout, as the entries a session opens with. */
function entriesFrom(S, r, hits) {
  const known = []
  for (const e of r.exercises) { const h = fitExercise(S, e.exercise); if (h.problem) continue; hits.push(h); known.push({ e, id: h.id }) }
  const tmp = { ...S, routines: [], week: {} }
  const list = known.map(({ e, id }) => { const o = { ...e, exercise: id }; if (isCardio(id)) { delete o.reps; delete o.seconds } return o })
  const made = createRoutine(tmp, { name: 'x', unit: r.unit, exercises: list })
  if (made.problems) return { problem: made.problems.map(p => `${p.field}: ${p.problem}`).join('; ') }
  const missing = finishRoutine(S, made.routine, r, made.routine.ex.map((slot, i) => ({ slot, e: known[i].e })))
  const said = new Map(made.routine.ex.map(s => [s, null]))
  known.forEach((k, i) => { const slot = made.routine.ex.find(s => s.id === k.id && said.get(s) === null); if (slot) said.set(slot, list[i]) })
  const entries = made.routine.ex.map(slot => {
    const e = said.get(slot) || {}, last = buildSessionEntry(S, slot.id, slot, null)
    // The numbers asked for are today's; a weight nobody gave is last time's.
    const w = last.sets.find(s => !isWarmupRow(s))?.w
    const cfg = e.weight == null && !slot.pyramidWeight && w > 0 ? { ...slot, weight: w } : slot
    return { id: slot.id, ...(slot.sg ? { sg: slot.sg } : {}), ...buildPlannedEntry({ ...S, workouts: [] }, cfg, null, { noProg: true }) }
  })
  return { entries, missing }
}

/* ---------- a workout already logged ---------- */

function editWorkout(S, r, now, hits) {
  const type = r.type, bad = said => ({ type, ok: false, said })
  if (!realDay(r.date)) return bad('date must be the workout\'s day, YYYY-MM-DD')
  let list = (S.workouts || []).filter(w => w && w.d === r.date)
  if (r.name) list = list.filter(w => low(w.name || 'Workout') === low(r.name))
  if (!list.length) return bad(`no workout on ${r.date}${r.name ? ` named "${r.name}"` : ''}`)
  if (list.length > 1) return bad(`${list.length} workouts on ${r.date}: ${list.map(w => `"${w.name || 'Workout'}"`).join(', ')}; say which by name`)
  const w = list[0], said = []
  // The editor works on its own state, so a workout running now is not touched.
  const T = { ...S, active: null, workouts: S.workouts.slice(), exWeights: { ...(S.exWeights || {}) } }
  const A = editCompletedSession(T, w)
  const rows = (id, sets, note) => {
    const b = buildLoggedWorkout(S, { date: r.date, unit: r.unit, exercises: [{ exercise: id, sets, note }] }, { now: Math.max(now, new Date(r.date + 'T23:59:00').getTime()) })
    return b.problems ? { problem: b.problems.map(p => `${p.field}: ${p.problem}`).join('; ') } : b.workout.entries[0]
  }
  const missing = [], find = n => { const i = placeOf(S, A.entries, n); if (i < 0) missing.push(n); return i }
  for (const c of r.change_exercises || []) {
    const i = find(c.exercise)
    if (i < 0) continue
    const old = A.entries[i], was = nameOf(S, old.id)
    let id = old.id
    if (c.to) { const h = fitExercise(S, c.to); hits.push(h); id = h.id }
    if (c.sets?.length) {
      const e = rows(id, c.sets, c.note ?? old.note)
      if (e.problem) return bad(e.problem)
      const { muscleSnapshot: _m, topW: _t, planned: _p, ...keep } = old
      A.entries[i] = { ...keep, ...e, target: { ...(id === old.id && modeOf({ ...old.target, id }) === modeOf({ ...e.target, id }) ? old.target : {}), ...e.target } }
      said.push(`${id === old.id ? was : `${was} → ${nameOf(S, id)}`} ${e.sets.length} sets`)
    } else {
      if (id !== old.id) { const { muscleSnapshot: _m, topW: _t, planned: _p, ...keep } = old; A.entries[i] = { ...keep, id, target: { ...(old.target || {}), id } }; said.push(`${was} → ${nameOf(S, id)}`) }
      if (c.note != null) { A.entries[i].note = c.note; said.push(`note on ${nameOf(S, id)}`) }
    }
  }
  for (const n of r.remove_exercises || []) { const i = find(n); if (i >= 0) { said.push(`${nameOf(S, A.entries[i].id)} removed`); A.entries.splice(i, 1) } }
  for (const c of r.add_exercises || []) {
    const h = fitExercise(S, c.exercise)
    hits.push(h)
    const e = rows(h.id, c.sets, c.note)
    if (e.problem) return bad(e.problem)
    A.entries.push(e); said.push(`${h.name} added`)
  }
  if (r.new_name) { A.name = String(r.new_name).trim().slice(0, 80); A.customName = true; said.push(`renamed "${A.name}"`) }
  if (r.note != null) { A.note = String(r.note).slice(0, 500); said.push('note') }
  if (!A.entries.length) return bad('that would leave no exercise in it; delete the workout instead')
  const day = r.new_date || w.d, time = r.start || startTimeOf(w), moves = day !== w.d || (r.start && r.start !== startTimeOf(w))
  if (moves && (!realDay(day) || endsInFuture(day, time, r.duration_min || durationMinOf(w), now))) return bad('the new date or time is not a real one in the past')
  if (said.length) saveWorkoutEdit(T, now)
  const cur = () => T.workouts.find(x => sameWorkout(x, w)) || w
  if (r.duration_min) { const n = setWorkoutDuration(T.workouts, cur(), r.duration_min, now); if (n) { T.workouts = n; said.push(`${r.duration_min} min`) } }
  if (moves) { const n = moveWorkout(T.workouts, cur(), day, time, now); if (n) { T.workouts = n; said.push(`moved to ${day} ${time}`) } }
  if (!said.length) return bad(missing.length ? `not in it: ${missing.join(', ')}. It has: ${listed(S, A.entries)}` : 'nothing to change was given')
  S.workouts = T.workouts; S.exWeights = T.exWeights
  return { type, ok: true, said: `workout "${w.name || 'Workout'}" on ${r.date} changed: ${said.join(', ')}${missing.length ? `. Not in it: ${missing.join(', ')}` : ''}${fitNotes(hits)}` }
}

/* ---------- blocks of weeks ---------- */

function weeksOf(S, list, n, hits) {
  return Array.from({ length: n }, (_, i) => {
    const w = list[i] && typeof list[i] === 'object' ? list[i] : {}, t = {}
    for (const x of Array.isArray(w.targets) ? w.targets : []) {
      const h = fitExercise(S, x?.exercise, { create: false })
      if (h.problem) continue
      hits.push(h); t[h.id] = { pct: Number(x.percent_1rm) || undefined, rpe: Number(x.rpe) || undefined }
    }
    return { ...(w.deload === true ? { deload: true } : {}), ...(Number(w.rpe) ? { rpe: Number(w.rpe) } : {}), ...(Object.keys(t).length ? { t } : {}) }
  })
}
const programmeNamed = (S, ref) => {
  const all = programmesOf(S), k = low(ref)
  if (!k) return programmeStatus(S)?.programme || (all.length === 1 ? all[0] : null)
  const exact = all.find(p => low(p.name) === k), part = all.filter(p => low(p.name).includes(k))
  return exact || (part.length === 1 ? part[0] : null)
}

/** One request of a WIDE_TYPES type on S (mutated). `at`: the clock now, which a change that
 *  waited (its `now` is when it was asked) may be long before. → { type, ok, said } */
export function applyWideRequest(S, r, { now = Date.now(), at = now } = {}) {
  const type = String(r?.type || ''), yes = said => ({ type, ok: true, said }), no = said => ({ type, ok: false, said }), hits = []
  const today = iso(now)
  const day = d => (d == null || d === '' ? today : realDay(d) ? d : null)

  if (type === 'start_workout') {
    if (S.active) return no('a workout is open already: finish it first, or change it')
    if (at - now > 30 * 60e3) return no('FitSmarter was not open then, so the workout was not started')
    let entries = [], ids = [], name = ''
    if (r.repeat_date) {
      const w = (S.workouts || []).filter(x => x && x.d === r.repeat_date).at(-1)
      if (!w) return no(`no workout on ${r.repeat_date}`)
      entries = repeatSessionEntries(S, w).entries; name = w.name
    } else if (r.exercises?.length) {
      const out = entriesFrom(S, r, hits)
      if (out.problem) return no(out.problem)
      entries = out.entries
    } else {
      const names = [].concat(r.routine ?? []).filter(Boolean)
      ids = names.length ? [] : effectiveRoutineIds(S, today)
      for (const n of names) { const rt = routineNamed(S, n); if (rt.problem) return no(rt.problem); ids.push(rt.id) }
      if (!ids.length) return no('nothing is planned today: name a routine, or give the exercises')
      const b = buildCombinedEntries(S, ids)
      entries = b.entries; ids = b.routineIds; name = deriveSessionName(b.routines.map(x => x.name)) || ''
    }
    if (!entries.length) return no('there is no exercise in it')
    const own = String(r.name || '').trim().slice(0, 80)
    S.active = { id: uid(), d: iso(at), start: at, routineIds: ids, name: own || name || 'Workout', ...(own ? { customName: true } : {}), bw: null, cur: 0, entries, workoutView: S.workoutView || 'cards' }
    return yes(`workout "${S.active.name}" started: ${listed(S, entries)}${fitNotes(hits)}`)
  }
  if (type === 'adapt_workout') {
    if (!running(S, now) || !running(S, at)) return no('no workout is in progress in FitSmarter')
    const done = [], bad = []
    for (const c of r.changes || []) { const o = adaptOne(S, c, r.unit, hits); (o.problem ? bad : done).push(o.problem || o.said) }
    if (!done.length) return no(bad.join('; ') || 'no changes given')
    return yes(`workout in progress: ${done.join('; ')}${bad.length ? `. Not done: ${bad.join('; ')}` : ''}${fitNotes(hits)}`)
  }
  if (type === 'edit_workout') return editWorkout(S, r, now, hits)

  if (type === 'plan_day') {
    const d = day(r.date)
    if (!d || d < today) return no('date must be today or later, YYYY-MM-DD')
    const plan = { ...(S.dayPlan || {}) }
    if (r.move_from) {
      if (!realDay(r.move_from)) return no('move_from must be YYYY-MM-DD')
      const [id] = effectiveRoutineIds(S, r.move_from)
      if (!id) return no(`nothing is planned on ${r.move_from}`)
      plan[d] = id
      if (r.move_from >= today) plan[r.move_from] = 'rest'
      S.dayPlan = plan
      return yes(`${S.routines.find(x => x.id === id)?.name} moved from ${r.move_from} to ${d}`)
    }
    if (r.back_to_weekly_plan === true) { delete plan[d]; S.dayPlan = plan; return yes(`${d} follows the weekly plan again`) }
    if (r.rest === true || low(r.routine) === 'rest') { plan[d] = 'rest'; S.dayPlan = plan; return yes(`${d} is a rest day`) }
    const rt = routineNamed(S, r.routine)
    if (rt.problem) return no(rt.problem)
    plan[d] = rt.id; S.dayPlan = plan
    return yes(`${rt.name} planned for ${d}`)
  }
  if (type === 'set_weekly_plan') {
    const next = { ...(S.week || {}) }, said = []
    for (const [d, names] of Object.entries(r.days || {})) {
      const i = WEEKDAYS.indexOf(d), ids = []
      if (i < 0) continue
      for (const n of names) { const rt = routineNamed(S, n); if (rt.problem) return no(rt.problem); if (!ids.includes(rt.id)) ids.push(rt.id) }
      if (ids.length) next[i] = ids; else delete next[i]
      said.push(`${d}: ${ids.map(id => S.routines.find(x => x.id === id).name).join(' + ') || 'rest'}`)
    }
    if (!said.length) return no('no days given')
    chooseFixedWeek(S, today)
    S.week = next
    return yes(`weekly plan set. ${said.join(', ')}`)
  }

  if (type === 'create_programme') {
    if (!(S.routines || []).length) return no('it needs routines first: create them, then the programme')
    const list = Array.isArray(r.weeks) ? r.weeks : [], n = Math.max(1, Math.min(16, list.length || Math.round(Number(r.weeks ?? r.number_of_weeks)) || 4))
    const p = saveProgramme(S, { ...newProgramme(S, String(r.name || '').trim().slice(0, 80) || 'Programme', n, now), weeks: weeksOf(S, list, n, hits) })
    if (r.start !== false) startProgramme(S, p.id, today, now)
    const off = p.weeks.map((w, i) => (w.deload ? i + 1 : 0)).filter(Boolean)
    return yes(`programme "${p.name}", ${n} weeks${off.length ? `, deload in week ${off.join(', ')}` : ''}, ${r.start !== false ? 'started today' : 'saved, not started'}${fitNotes(hits)}`)
  }
  if (type === 'manage_programme') {
    const p = programmeNamed(S, r.name), run = S.programme, does = low(r.action)
    if (!p) return no(`no such programme; there are: ${programmesOf(S).map(x => x.name).join(', ') || 'none yet'}`)
    if (does === 'start') { startProgramme(S, p.id, today, now); return yes(`programme "${p.name}" started`) }
    if (does === 'delete') { deleteProgramme(S, p.id, today); return yes(`programme "${p.name}" deleted`) }
    if (run?.id !== p.id) return no(`"${p.name}" is not running`)
    if (does === 'pause') { pauseProgramme(S, today); return yes(`programme "${p.name}" paused`) }
    if (does === 'resume') { resumeProgramme(S, today); return yes(`programme "${p.name}" goes on`) }
    if (does === 'end') { endProgramme(S, today, now); return yes(`programme "${p.name}" ended; the plan from before it is back`) }
    if (does === 'repeat') { repeatProgramme(S, today, 0, now); return yes(`programme "${p.name}" starts again from week 1`) }
    return no('action must be start, pause, resume, end, repeat or delete')
  }
  if (type === 'plan_deload') {
    const said = []
    if (r.every_weeks != null) {
      const n = Math.round(Number(r.every_weeks)) || 0
      if (n && (n < 3 || n > 12)) return no('every_weeks must be 3 to 12, or 0 for none')
      setDeloadEvery(S, n, today); said.push(n ? `a deload week every ${n} weeks` : 'no deload weeks by schedule')
    }
    if (r.week_of != null || r.action) {
      const d = day(r.week_of)
      if (!d) return no('week_of must be YYYY-MM-DD')
      const wk = weekKey(d, weekStartOf(S)), does = low(r.action) || 'add'
      if (does === 'add') { addDeload(S, wk); said.push(`the week of ${wk} is a deload week`) }
      else if (!deloadWhy(S, wk)) return no(`the week of ${wk} is not a deload week`)
      else if (does === 'skip') { skipDeload(S, wk); said.push(`the week of ${wk} trains as usual`) }
      else if (does === 'postpone') { pushBack(S, wk); said.push(`the deload of ${wk} moved back a week`) }
      else return no('action must be add, skip or postpone')
    }
    if (!said.length) return no('give week_of or every_weeks')
    return yes(said.join(', ') + (programmeStatus(S)?.current ? '. The running programme\'s own weeks come first' : ''))
  }

  if (type === 'log_activity') {
    const d = day(r.date), min = Math.round(Number(r.minutes)), sport = SPORTS.includes(low(r.sport)) ? low(r.sport) : 'other'
    if (!d || d > today) return no('date must be today or before, YYYY-MM-DD')
    if (!(min >= 1 && min <= 1440)) return no('minutes must be 1 to 1440')
    const start = /^\d{1,2}:\d{2}$/.test(r.start || '') ? new Date(`${d}T${r.start.padStart(5, '0')}:00`).getTime() : 0
    const title = r.title || (sport === 'other' && low(r.sport) !== 'other' ? r.sport : '')
    S.activities = withActivity(S.activities, 'm' + uid(), { d, sport, min, src: 'manual', ...(Number(r.distance_km) > 0 ? { km: Number(r.distance_km) } : {}), ...(start ? { at: start } : {}), ...(title ? { title: String(title) } : {}), ...(r.note ? { note: String(r.note) } : {}) }, now)
    return yes(`${title || SPORT_LABEL[sport]} on ${d}, ${min} min`)
  }
  if (type === 'delete_activity') {
    const d = day(r.date), all = d ? activitiesOn(S, d) : [], k = low(r.sport), list = k ? all.filter(a => a.sport === k || low(a.title).includes(k)) : all
    if (!list.length) return no(`no such activity on ${r.date || today}`)
    if (list.length > 1) return no(`${list.length} activities on ${d}: ${list.map(a => a.title || a.sport).join(', ')}; say which`)
    S.activities = withActivity(S.activities, list[0].id, null, now)
    return yes(`${list[0].title || SPORT_LABEL[list[0].sport]} on ${d} deleted`)
  }
  if (type === 'log_checkin') {
    if (!isOn(S, 'health')) return no('the Health module is off in FitSmarter; the user can turn it on in Settings')
    const d = day(r.date)
    if (!d || d > today) return no('date must be today or before, YYYY-MM-DD')
    const got = Object.fromEntries([['sleep', r.sleep], ['energy', r.energy], ['sore', r.soreness], ['stress', r.stress]].filter(([, v]) => Number(v) >= 1 && Number(v) <= 5).map(([k, v]) => [k, Math.round(Number(v))]))
    if (!Object.keys(got).length) return no('give sleep, energy, soreness or stress, 1 to 5')
    S.dayForm = withForm(S.dayForm, d, { ...(formOf(S, d) || {}), ...got }, now)
    return yes(`check-in on ${d}: ${Object.entries(got).map(([k, v]) => `${k === 'sore' ? 'soreness' : k} ${v}`).join(', ')}`)
  }

  if (type === 'save_exercise') {
    const name = String(r.name || '').trim().slice(0, 80)
    if (!name) return no('the exercise needs a name')
    const mine = (S.customEx || []).find(c => c && low(c.n) === low(name)), hit = mine ? { id: mine.id, name: mine.n } : fitExercise(S, name, { create: false })
    const lib = !mine && hit.id && low(hit.name) === low(name)
    const said = []
    if (lib) { if (r.note == null) return no(`${hit.name} is in the library already; only a note can be added to it`) }
    else {
      const bp = BODY_PARTS.includes(low(r.body_part)) ? low(r.body_part) : null
      let c = mine
      if (!c) { const h = fitExercise({ ...S, customEx: [] }, name, { create: false }); const made = { id: 'c' + uid(), n: name, bp: bp || (h.id && EXIDX[h.id]?.bp) || 'waist', desc: '', tg: '', sm: [], eq: 'custom', custom: true }; S.customEx = [...(S.customEx || []), made]; c = made; said.push('created') }
      if (r.new_name) { const n = String(r.new_name).trim().slice(0, 80); if (S.customEx.some(x => x !== c && low(x.n) === low(n))) return no(`"${n}" exists already`); c.n = n; said.push(`renamed "${n}"`) }
      if (bp) { c.bp = bp; if (mine) said.push(bp) }
      if (r.equipment) c.eq = low(r.equipment).slice(0, 40)
      if (r.description != null) { c.desc = String(r.description).slice(0, 1000); said.push('description') }
      hit.id = c.id
      registerCustom(S.customEx)
    }
    if (r.note != null) { const n = String(r.note).trim().slice(0, 500); S.exNotes = { ...(S.exNotes || {}) }; if (n) S.exNotes[hit.id] = n; else delete S.exNotes[hit.id]; said.push(n ? 'note' : 'note cleared') }
    return yes(`exercise "${name}": ${said.join(', ') || 'saved'}`)
  }
  if (type === 'delete_exercise') {
    const c = (S.customEx || []).find(x => x && low(x.n) === low(r.name))
    if (!c) return no(`"${r.name ?? ''}" is not one of the user's own exercises; those are: ${(S.customEx || []).map(x => x.n).join(', ') || 'none'}`)
    if (S.active?.entries?.some(e => e.id === c.id)) return no('it is in the workout in progress: finish that first')
    const snapshot = exerciseMuscleSnapshot(c)   // the history keeps its name and muscles (sheets.jsx deleteCustomEx)
    for (const w of S.workouts || []) for (const e of w.entries || []) if (e.id === c.id) { e.n = c.n; if (!e.muscleSnapshot || !Object.keys(e.muscleSnapshot).length) e.muscleSnapshot = snapshot }
    S.customEx = S.customEx.filter(x => x.id !== c.id)
    for (const rt of S.routines || []) { rt.ex = (rt.ex || []).filter(e => e.id !== c.id); cleanupSg(rt.ex) }
    if (S.exWeights) delete S.exWeights[c.id]
    if (S.favEx) S.favEx = S.favEx.filter(id => id !== c.id)
    return yes(`exercise "${c.n}" deleted; logged workouts keep their sets`)
  }

  if (type === 'set_preferences') {
    const said = [], n = v => Math.round(Number(v))
    if (r.workouts_per_week != null) { const k = n(r.workouts_per_week); if (!(k >= 0 && k <= 7)) return no('workouts_per_week must be 0 to 7'); S.weekTarget = k || null; said.push(k ? `${k} workouts per week` : 'no weekly target') }
    if (r.progression != null) { if (!POLICIES_FOR.reps.includes(r.progression)) return no(`progression must be one of ${POLICIES_FOR.reps.join(', ')}`); S.progDefault = r.progression; said.push(`progression ${r.progression}`) }
    if (r.rest_sec != null) { const k = n(r.rest_sec); if (!(k >= 10 && k <= 900)) return no('rest_sec must be 10 to 900'); S.restSec = k; said.push(`rest ${k} s`) }
    if (r.warmup_rest_sec != null) { const k = n(r.warmup_rest_sec); if (!(k >= 0 && k <= 900)) return no('warmup_rest_sec must be 0 to 900'); S.warmupRestSec = k; said.push(`warm-up rest ${k} s`) }
    const start = {}
    for (const [k, key, lo, hi] of [['new_exercise_sets', 'sets', 1, 10], ['new_exercise_reps', 'reps', 1, 50]]) if (n(r[k]) >= lo && n(r[k]) <= hi) start[key] = n(r[k])
    if (Object.keys(start).length) { S.newExDefaults = { ...(S.newExDefaults || {}), ...start }; said.push('what new exercises start with') }
    if (!said.length) return no('nothing to change was given')
    return yes(said.join(', '))
  }
  return null
}

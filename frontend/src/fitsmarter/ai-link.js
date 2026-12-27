// FitSmarter: any AI can work with your training, the one you already use (ChatGPT, Claude,
// Gemini, Copilot...). Part of this AGPL fork.
//
// Two plain files next to your data in your cloud folder, or copied and pasted by hand:
//   "FitSmarter for AI.md"   what you did and what is planned, in words an AI reads, and how to
//                            ask the app for changes.
//   "FitSmarter inbox.json"  requests an AI writes ({ "requests": [...] }). The app applies them on
//                            its next sync and empties the list.
// Pure helpers, no network: the cloud sync (cloud.js) and the AI screen call them.
import { EXIDX, isCardio } from '../lib/exercises.js'
import { setLabel } from '../lib/history.js'
import { buildLoggedWorkout, appendLoggedWorkout } from '../lib/log-workout.js'
import { shapeRequest } from './ai-shape.js'
import { fitExercise, fitNotes } from './ai-exercise.js'
import { applyAdapt } from '../lib/coach-adapt.js'
import { createRoutine, updateRoutine, routineWeekdays } from '../lib/routine-write.js'
import { addWeighIn } from '../lib/weigh-ins.js'
import { applyMoreRequest, routineNamed, MORE_TYPES } from './ai-data.js'
import { formDays, formScore } from '../lib/daily-form.js'
import { isOn } from '../lib/modules.js'

export const AI_FILE = 'FitSmarter for AI.md'
export const INBOX_FILE = 'FitSmarter inbox.json'
export const MAX_REQUESTS = 20

const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const nameOf = (S, id) => {
  const c = (S.customEx || []).find(x => x && String(x.id) === String(id))
  return c?.n || c?.name || EXIDX[id]?.n || String(id)
}
const strip = s => String(s ?? '').replace(/[‎‏⁦-⁩]/g, '')

export const INBOX_EXAMPLE = {
  requests: [
    { type: 'log_workout', date: '2026-12-11', start: '18:00', durationMin: 60, name: 'Push day', unit: 'kg',
      exercises: [{ exercise: 'Bench press', sets: [{ reps: 8, weight: 60 }, { reps: 8, weight: 60 }, { reps: 6, weight: 60, failure: true }] }] },
    { type: 'create_routine', name: 'Legs', weekdays: ['monday', 'thursday'], unit: 'kg',
      exercises: [{ exercise: 'Barbell squat', sets: 5, reps: 5, weight: 100 }, { exercise: 'Plank', sets: 3, seconds: 60 }] },
    { type: 'update_routine', routine: 'Legs', add_exercises: [{ exercise: 'Leg curl', sets: 3, reps: 12 }] },
    { type: 'weigh_in', date: '2026-12-11', weight: 80.2 },
    { type: 'add_exercise_today', exercise: 'Sled hack squat', sets: 3, reps: 10 },
  ],
}

/** How an AI asks for changes: the part of the brief that never changes. */
export function aiInstructions(unit = 'kg') {
  return [
    '## How to change things in FitSmarter',
    '',
    'If you are connected to FitSmarter as a connector, use its tools (add_exercise_today, log_workout, create_routine, ...) to change things. Otherwise write the changes as JSON and save it as the file "FitSmarter inbox.json" in this same folder (replace its content, keep the name): the app applies it on its next sync and empties the list.',
    '',
    'Request types:',
    '- `log_workout`: a session that was done. `date` (YYYY-MM-DD), optional `start` (HH:MM), `durationMin`, `name`, `note`, `unit` (kg|lb), and `exercises`: [{ `exercise` (name), `sets`: [{ `reps` or `seconds`, `weight`, optional `warmup`, `failure`, `rir`, `rpe`; cardio: `minutes` plus `speed` or `distance`, `incline` }] }].',
    '- `create_routine`: `name`, `exercises`: [{ `exercise`, `sets`, `reps` or `seconds`, `weight`, `rest_sec`, `note` }], optional `weekdays` (["monday", ...]) and `unit`. Any exercise name works: one the library does not know becomes the user\'s own exercise.',
    '- `update_routine`: `routine` (its name), and any of `name` (new name), `exercises` (the whole new list), `add_exercises`, `remove_exercises` (names), `weekdays`.',
    '- `add_exercise_today`: `exercise`, optional `sets`, `reps` or `seconds`, `weight`, `unit`. Goes into the workout in progress, or into today\'s workout when it starts.',
    '- `weigh_in`: `date`, `weight` (in ' + unit + ' unless `unit` says otherwise), optional `time` (HH:MM).',
    '',
    'Use exercise names like the ones above; the "results" of the inbox file say when a name was read as another exercise. Ask the user before adding anything they did not say.',
    '',
    'Example:',
    '```json',
    JSON.stringify(INBOX_EXAMPLE, null, 2),
    '```',
  ].join('\n')
}

/** Everything an AI needs, in Markdown: profile, plan, recent sessions, body weight, how to ask. */
/**
 * The Health module's part of the summary, so an AI can write a health report: the daily
 * check-ins (lib/daily-form.js) and the phone's vitals (lib/vitals.js store: { days: { iso:
 * { sleepMin, rhr, hrv, steps } } }), the last `days` days that have any. Nothing with the module off.
 */
export function healthLines(S, vitals = null, days = 14) {
  if (!isOn(S, 'health')) return []
  const out = []
  const forms = formDays(S).slice(-days).reverse()
  if (forms.length) {
    out.push('Daily check-ins, 1 to 5 (sleep and energy: higher is better; soreness and stress: lower is better):')
    for (const f of forms) {
      const parts = [['sleep', f.sleep], ['energy', f.energy], ['soreness', f.sore], ['stress', f.stress]].filter(([, v]) => v != null).map(([k, v]) => `${k} ${v}`)
      const sc = formScore(f)
      out.push(`- ${f.d}: ${parts.join(', ')}${sc != null ? ` (form ${sc}/5)` : ''}${f.lighter ? ', chose a lighter session' : ''}`)
    }
  }
  const vd = vitals && typeof vitals.days === 'object' && vitals.days ? vitals.days : {}
  const vk = Object.keys(vd).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse()
  const rows = []
  for (const d of vk) {
    const v = vd[d] || {}, parts = []
    if (v.sleepMin > 0) parts.push(`slept ${Math.round(v.sleepMin / 6) / 10} h`)
    if (v.rhr > 0) parts.push(`resting pulse ${Math.round(v.rhr)} bpm`)
    if (v.hrv > 0) parts.push(`HRV ${Math.round(v.hrv)} ms`)
    if (v.steps > 0) parts.push(`${Math.round(v.steps)} steps`)
    if (parts.length) rows.push(`- ${d}: ${parts.join(', ')}`)
    if (rows.length >= days) break
  }
  if (rows.length) { if (out.length) out.push(''); out.push('From the phone\'s health data:', ...rows) }
  return out
}

export function aiBrief(S, { now = Date.now(), workouts = 40, weighIns = 30, vitals = null } = {}) {
  S = S || {}
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const out = ['# FitSmarter: my training', '', `Updated ${iso(now)}. Weights are in ${unit}. Written by the FitSmarter app for an AI assistant: read it to answer questions about my training, and see the end to change things.`, '']
  const about = []
  if (S.birthYear) about.push(`born ${S.birthYear}`)
  if (S.sex === 'm' || S.sex === 'f') about.push(S.sex === 'm' ? 'male' : 'female')
  if (S.goal) about.push(`goal: ${S.goal}`)
  if (about.length) out.push('## About me', '', about.join(', '), '')

  const routines = (S.routines || []).filter(r => r && r.name)
  out.push('## My plan', '')
  if (!routines.length) out.push('No routines yet.')
  for (const r of routines) {
    const days = routineWeekdays(S, r.id)
    out.push(`### ${r.name}${days.length ? ' (' + days.join(', ') + ')' : ''}`)
    for (const s of r.ex || []) {
      if (!s || !s.id) continue
      const what = s.sec ? `${s.sets || 3} × ${s.sec} s` : `${s.sets || 3} × ${s.reps || '?'}`
      out.push(`- ${nameOf(S, s.id)}: ${what}${(s.weight ?? s.w) > 0 ? ' @ ' + (s.weight ?? s.w) + ' ' + unit : ''}`)
    }
    out.push('')
  }

  const ws = (S.workouts || []).filter(w => w && w.d).slice().sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (b.start || 0) - (a.start || 0)))
  out.push(`## Recent workouts (${Math.min(ws.length, workouts)} of ${ws.length})`, '')
  if (!ws.length) out.push('None logged yet.', '')
  for (const w of ws.slice(0, workouts)) {
    const mins = w.end && w.start ? Math.round((w.end - w.start) / 60000) : null
    out.push(`### ${w.d}: ${w.name || 'Workout'}${mins > 0 ? ` (${mins} min)` : ''}`)
    for (const e of w.entries || []) {
      if (!e || !e.id) continue
      const sets = (e.sets || []).filter(s => s && s.done !== false).map(s => strip(setLabel(e.id, s, e.cfg || null)))
      if (sets.length) out.push(`- ${nameOf(S, e.id)}: ${sets.join(', ')}`)
    }
    if (w.note) out.push(`  Note: ${String(w.note).slice(0, 300)}`)
    out.push('')
  }

  const bw = (S.bodyweight || []).filter(b => b && b.d && b.w > 0).slice().sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, weighIns)
  if (bw.length) out.push('## Body weight', '', bw.map(b => `- ${b.d}: ${b.w} ${unit}`).join('\n'), '')

  const health = healthLines(S, vitals)
  if (health.length) out.push('## Health', '', ...health, '')

  out.push(aiInstructions(unit), '')
  return out.join('\n')
}

/** The requests in a pasted or downloaded inbox: an object with `requests`, a list, or one request. */
export function parseInbox(text) {
  if (text == null || String(text).trim() === '') return { requests: [] }
  let v
  const src = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try { v = JSON.parse(src) } catch { return { error: 'This is not JSON. Ask the AI for the JSON block only.' } }
  const list = Array.isArray(v) ? v : Array.isArray(v?.requests) ? v.requests : v && typeof v === 'object' && v.type ? [v] : null
  if (!list) return { error: 'No "requests" list found.' }
  return { requests: list.slice(0, MAX_REQUESTS), done: Array.isArray(v?.results) ? v.results : [] }
}

const problemText = ps => (ps || []).map(p => [p.field, p.problem, p.candidates ? 'did you mean: ' + p.candidates.map(c => c.name).slice(0, 5).join(', ') : ''].filter(Boolean).join(': ')).join('; ')
// The described exercises with the id each one means (ai-exercise.js); cardio is planned in minutes
// in the app, so reps or seconds given for it are left out.
function fitList(S, list, hits) {
  return (list || []).map(e => {
    const h = fitExercise(S, e.exercise)
    if (h.problem) return null
    hits.push(h)
    const out = { ...e, exercise: h.id }
    if (isCardio(h.id)) { delete out.reps; delete out.seconds }
    return out
  }).filter(Boolean)
}
// A name no other routine has: "Legs" taken → "Legs 2".
const freeName = (S, name, but = null) => {
  const taken = new Set((S.routines || []).filter(r => r && r.id !== but).map(r => String(r.name || '').toLowerCase()))
  if (!taken.has(name.toLowerCase())) return name
  let i = 2
  while (taken.has(`${name} ${i}`.toLowerCase())) i++
  return `${name} ${i}`
}
// the request's camelCase or the MCP tools' snake_case, both understood
const logInput = r => ({
  date: r.date, start: r.start, durationMin: r.durationMin ?? r.duration_min, name: r.name, note: r.note, unit: r.unit,
  speedUnit: r.speedUnit ?? r.speed_unit,
  exercises: (r.exercises || []).map(ex => ({ exercise: ex.exercise, createCustom: ex.createCustom ?? ex.create_custom, bodyPart: ex.bodyPart ?? ex.body_part, note: ex.note, sets: ex.sets })),
})

/**
 * Applies the requests to S (mutated, inside the store's update). → one result per request:
 * { type, ok, said } where `said` is what happened in a line an AI (or a person) reads.
 */
export function applyAiRequests(S, requests, { now = Date.now() } = {}) {
  const results = []
  for (const raw of (requests || []).slice(0, MAX_REQUESTS)) {
    const type = String(raw?.type || '')
    try {
      const r = shapeRequest(raw), hits = []
      if (type === 'log_workout') {
        if (!r.exercises.length) { results.push({ type, ok: false, said: 'no sets given: each exercise needs at least one set with reps, seconds or minutes' }); continue }
        const input = { ...logInput({ ...r, exercises: r.exercises.map(e => { const h = fitExercise(S, e.exercise); hits.push(h); return { ...e, exercise: h.id } }) }), date: r.date || iso(now) }
        let built = buildLoggedWorkout(S, input, { now })
        // a start or length that does not fit the day is dropped rather than the whole session
        if (built.problems && built.problems.every(p => /start|duration|speed/i.test(p.field || ''))) built = buildLoggedWorkout(S, { ...input, start: undefined, durationMin: undefined, speedUnit: undefined }, { now })
        if (built.problems) { results.push({ type, ok: false, said: problemText(built.problems) }); continue }
        const added = appendLoggedWorkout(S, built, { now })
        results.push({ type, ok: added.added !== false, said: added.added === false ? 'already logged' : `logged ${built.workout.d}: ${(built.resolved || []).map(x => x.name).filter(Boolean).join(', ')}${fitNotes(hits)}` })
      } else if (type === 'create_routine') {
        const ex = fitList(S, r.exercises, hits)
        // an empty routine of that name (the app's "New routine") is the one to fill
        const same = (S.routines || []).find(x => x && String(x.name || '').toLowerCase() === r.name.toLowerCase())
        if (same && !(same.ex || []).length && ex.length) { results.push(changeRoutine(S, type, same, { ...r, name: undefined, exercises: ex }, hits, 'created')); continue }
        const input = { ...r, name: freeName(S, r.name), exercises: ex }
        if (!ex.length) {   // a routine to fill later, as the app's own "New routine" is
          const rt = { id: 'mr' + now.toString(36) + Math.random().toString(36).slice(2, 6), name: input.name, emoji: 'figureStrength', ex: [] }
          S.routines = [...(S.routines || []), rt]
          if (r.weekdays) updateRoutine(S, rt.id, { weekdays: r.weekdays })
          results.push({ type, ok: true, said: `routine "${rt.name}" created, still without exercises` }); continue
        }
        const out = createRoutine(S, input)
        results.push(out.problems ? { type, ok: false, said: problemText(out.problems) } : { type, ok: true, said: `routine "${out.routine.name}" created: ${routineText(S, out.routine)}${fitNotes(hits)}` })
      } else if (type === 'update_routine') {
        const rt = routineNamed(S, r.routine ?? r.routine_id ?? r.name)
        if (rt?.problem) { results.push({ type, ok: false, said: rt.problem }); continue }
        const patch = { ...r }
        if (r.exercises) patch.exercises = fitList(S, r.exercises, hits)
        if (r.add_exercises) patch.add_exercises = fitList(S, r.add_exercises, hits)
        results.push(changeRoutine(S, type, rt, patch, hits, 'changed'))
      } else if (type === 'weigh_in') {
        let w = Number(r.weight ?? r.kg ?? r.lb)
        const from = r.unit || (r.kg != null ? 'kg' : r.lb != null ? 'lb' : null)
        const to = S.unit === 'lb' ? 'lb' : 'kg'
        if (from && from !== to) w = to === 'lb' ? w / 0.45359237 : w * 0.45359237
        const got = addWeighIn(S, { d: r.date || iso(now), at: r.time || null, w, t: now, src: 'ai' })
        results.push(got ? { type, ok: true, said: `weigh-in ${r.date || iso(now)}: ${got.w} ${to}` } : { type, ok: false, said: 'weight or date missing' })
      } else if (type === 'add_exercise_today') {
        const hit = fitExercise(S, r.exercise)
        hits.push(hit)
        if (hit.problem) { results.push({ type, ok: false, said: problemText([{ field: 'exercise', ...hit }]) }); continue }
        const to = S.unit === 'lb' ? 'lb' : 'kg'
        let w = Number(r.weight) > 0 ? Number(r.weight) : 0
        if (w && r.unit && r.unit !== to) w = to === 'lb' ? w / 0.45359237 : w * 0.45359237
        const add = { to: hit.id, sets: clampInt(r.sets, 1, 20, 3), ...(Number(r.seconds) > 0 ? { sec: clampInt(r.seconds, 1, 3600, 45) } : { reps: clampInt(r.reps, 1, 100, 10) }), ...(w ? { weight: Math.round(w * 10) / 10 } : {}) }
        // a request that waited since another day is not for the workout running now
        if (S.active && !S.active.editingWorkoutId && Math.abs((S.active.start || now) - now) < 12 * 3600e3) {
          const ok = addToActive(S, add)
          results.push(ok ? { type, ok: true, said: `${hit.name} added to the workout in progress${fitNotes(hits)}` } : { type, ok: false, said: `${hit.name} could not be added to the workout in progress${fitNotes(hits)}` })
        } else {
          const d = iso(now)
          S.aiToday = { d, add: [...(S.aiToday?.d === d ? S.aiToday.add || [] : []), add] }
          results.push({ type, ok: true, said: `${hit.name} will be in today's workout as soon as it starts${fitNotes(hits)}` })
        }
      } else {
        const more = MORE_TYPES.includes(type) ? applyMoreRequest(S, r, { now }) : null
        results.push(more || { type, ok: false, said: 'unknown request type (log_workout, create_routine, update_routine, weigh_in, add_exercise_today, ' + MORE_TYPES.join(', ') + ')' })
      }
    } catch (e) { results.push({ type, ok: false, said: 'could not apply: ' + (e?.message || e) }) }
  }
  return results
}

const clampInt = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.max(lo, Math.min(hi, n)) : def }

const routineText = (S, rt) => (rt.ex || []).map(s => `${nameOf(S, s.id)} ${s.sets || 3} × ${s.sec ? s.sec + ' s' : s.reps || '?'}`).join(', ')
/** A routine changed by a shaped patch, exercises already resolved. → the result line. */
function changeRoutine(S, type, rt, patch, hits, did) {
  const p = { ...patch }, missing = []
  if (p.name != null) p.name = freeName(S, String(p.name).trim(), rt.id)
  if (p.remove_exercises?.length) {
    let left = p.exercises || (rt.ex || []).slice()
    for (const n of p.remove_exercises) {
      const k = String(n).toLowerCase(), id = fitExercise(S, n, { create: false }).id
      let next = left.filter(s => (s.id || s.exercise) !== id)
      if (next.length === left.length) {   // part of a name, when only one exercise has it
        const part = left.filter(s => nameOf(S, s.id || s.exercise).toLowerCase().includes(k))
        if (part.length === 1) next = left.filter(s => s !== part[0])
      }
      if (next.length === left.length) missing.push(n)
      left = next
    }
    if (p.exercises) p.exercises = left
    else if (left.length !== (rt.ex || []).length) { S.routines = S.routines.map(x => (x === rt ? { ...x, ex: left } : x)) }
  }
  for (const k of ['exercises', 'add_exercises']) if (p[k] && !p[k].length) delete p[k]
  const out = updateRoutine(S, rt.id, p)
  if (out.problems) return { type, ok: false, said: problemText(out.problems) }
  return { type, ok: true, said: `routine "${out.routine.name}" ${did}: ${routineText(S, out.routine) || 'no exercises'}${missing.length ? `. Not in it: ${missing.join(', ')}` : ''}${fitNotes(hits)}` }
}

/** One exercise into the workout running in S (mutated), the way the Coach adds one mid-session. */
export function addToActive(S, add) {
  const { applied } = applyAdapt(S, { kind: 'adapt', activeId: S.active.id, changes: [{ id: 'ai', type: 'add', ...add }] }, ['ai'])
  return applied.length > 0
}

/** A workout started today takes the exercises an AI saved for today (S mutated). → how many. */
export function takeTodayAdds(S, { now = Date.now() } = {}) {
  const t = S.aiToday
  if (!t || !S.active || S.active.editingWorkoutId) return 0
  delete S.aiToday
  if (t.d !== iso(now)) return 0
  return (t.add || []).filter(a => addToActive(S, a)).length
}

/** The inbox file the app leaves behind: an empty list, what it did last, and the format. */
export function inboxAfter(results = [], { now = Date.now() } = {}) {
  return JSON.stringify({
    about: 'Requests for the FitSmarter app. Put changes in "requests" (see "FitSmarter for AI.md" for the format); the app applies them on its next sync and empties the list.',
    requests: [],
    ...(results.length ? { results: results.slice(-MAX_REQUESTS), resultsAt: new Date(now).toISOString() } : {}),
  }, null, 2)
}

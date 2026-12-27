// FitSmarter: what an AI sends, put into the shape the app understands. Part of this AGPL fork.
//
// AI apps describe the same routine in many ways: "4x12", reps "8-12", rest "1:30", weekday
// "lunes", an exercise as a plain string. None of that is a reason to refuse it. shapeRequest()
// reads the meaning, clamps what is out of range and leaves out what makes no sense. Pure and
// without imports: the app (ai-link.js) and the connector (ai-worker/src/mcp.js) both use it.
const MAX = { sets: 20, reps: 100, logReps: 1000, sec: 3600, rest: 900, exercises: 40 }
const arr = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : typeof v === 'object' ? [v] : String(v).split(/\n|;/).map(x => x.trim()).filter(Boolean))
const first = (o, ...keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; return undefined }
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const plain = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

/** The first number in a value: 12, "12", "12,5 kg". */
export function numberIn(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? ''))
  return m ? Number(m[0].replace(',', '.')) : null
}
/** Seconds from 90, "90 s", "1:30", "2 min", "1 min 30 s". */
export function secondsIn(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = plain(v), c = /^(\d+):(\d{2})$/.exec(s)
  if (c) return +c[1] * 60 + +c[2]
  const m = /(\d+(?:[.,]\d+)?)\s*(?:m\b|min)/.exec(s)
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 60 + (Number(/(\d+)\s*s/.exec(s)?.[1]) || 0))
  return numberIn(v)
}
/** "8-12" plans the top of the range; "AMRAP" and other words plan nothing. */
const repsIn = v => { if (typeof v === 'number') return Number.isFinite(v) ? v : null; const r = /(\d+)\s*(?:-|–|—|to|a)\s*(\d+)/.exec(plain(v)); return r ? Math.max(+r[1], +r[2]) : numberIn(v) }
const looksTimed = v => typeof v === 'string' && /\d\s*(?:s|sec|secs|second|seconds|seg|segundos|min|mins|minutes|minutos)\b|\d:\d\d/.test(plain(v))
const unitIn = v => (typeof v === 'string' ? (/\blbs?\b|pound|libra/.test(plain(v).replace(/(\d)([a-z])/g, '$1 $2')) ? 'lb' : /\bkgs?\b|kilo/.test(plain(v).replace(/(\d)([a-z])/g, '$1 $2')) ? 'kg' : null) : null)
const convert = (w, from, to) => (!from || !to || from === to ? w : Math.round((to === 'lb' ? w / 0.45359237 : w * 0.45359237) * 10) / 10)

const DAY_WORDS = [['sunday', 'sun', 'domingo', 'dom', 'sonntag'], ['monday', 'mon', 'lunes', 'lun', 'montag'], ['tuesday', 'tue', 'tues', 'martes', 'mar', 'dienstag'],
  ['wednesday', 'wed', 'miercoles', 'mie', 'mittwoch'], ['thursday', 'thu', 'thur', 'thurs', 'jueves', 'jue', 'donnerstag'], ['friday', 'fri', 'viernes', 'vie', 'freitag'], ['saturday', 'sat', 'sabado', 'sab', 'samstag']]
/** Weekday names from any list or sentence of them; what is not a weekday is left out. */
export function weekdaysIn(v) {
  const words = (Array.isArray(v) ? v : [v]).flatMap(x => (typeof x === 'number' ? [x] : plain(x).split(/[^a-z0-9]+/))).filter(x => x !== '')
  const out = new Set()
  for (const w of words) {
    const n = typeof w === 'number' ? w : /^[0-7]$/.test(w) ? +w : null
    if (n != null) { if (n >= 0 && n <= 7) out.add(n % 7); continue }
    if (/^(everyday|daily|diario)$/.test(w)) for (let d = 0; d < 7; d++) out.add(d)
    const i = DAY_WORDS.findIndex(d => d.includes(w) || d.includes(w.replace(/s$/, '')))
    if (i >= 0) out.add(i)
  }
  return [...out].sort().map(i => DAY_WORDS[i][0])
}

const NAME = ['exercise', 'name', 'exercise_name', 'exerciseName', 'exercise_id', 'id', 'title']
/** "Push-ups 4x15 @ 20 kg" → its parts. A name on its own stays a name. */
function fromText(text) {
  let s = String(text).trim().replace(/^[-*•]\s*|^\d+[.)]\s+/, '')
  const out = {}
  const w = /(?:@|\ba\b|\bat\b|\bcon\b|\bwith\b)?\s*(\d+(?:[.,]\d+)?\s*(?:kgs?|lbs?))\b/i.exec(s)
  if (w) { out.weight = w[1]; s = s.replace(w[0], ' ') }
  const sr = /(\d+)\s*(?:x|×|\*|sets?\s*(?:of|x|×)|series?\s*(?:de|x|×))\s*(\d+(?:\s*[-–]\s*\d+)?(?:\s*(?:seconds|secs?|s|min)\b)?)/i.exec(s)
  if (sr) { out.sets = +sr[1]; if (looksTimed(sr[2])) out.seconds = sr[2]; else out.reps = sr[2]; s = s.replace(sr[0], ' ') }
  out.exercise = s.replace(/\b(?:reps?|repeticiones)\b/gi, ' ').replace(/\(\s*\)/g, ' ').replace(/[\s:,@–—-]+$/, '').replace(/\s+/g, ' ').trim() || String(text).trim()
  return out
}

/** One planned exercise. `unit` is the request's (null: the profile's). */
export function shapeSlot(raw, unit = null) {
  const e = raw && typeof raw === 'object' ? raw : fromText(raw)
  const named = first(e, ...NAME)
  if (named == null) return null
  const out = { exercise: String(typeof named === 'object' ? first(named, ...NAME) ?? '' : named).trim() }
  if (!out.exercise) return null
  let sets = first(e, 'sets', 'series', 'set_count'), reps = first(e, 'reps', 'repetitions', 'rep_range', 'repeticiones'), sec = first(e, 'seconds', 'sec', 'duration_sec', 'duration', 'time', 'hold')
  let weight = first(e, 'weight', 'weight_kg', 'kg', 'load')
  if (weight == null && first(e, 'weight_lb', 'lb') != null) weight = first(e, 'weight_lb', 'lb') + ' lb'
  if (e.weight == null && (e.kg != null || e.weight_kg != null)) weight = numberIn(weight) + ' kg'
  if (Array.isArray(sets)) {   // one entry per set, as log_workout takes them: the plan is their count
    const s0 = sets.find(s => s && typeof s === 'object') || {}
    reps ??= first(s0, 'reps') ?? sets.find(s => typeof s !== 'object'); sec ??= first(s0, 'seconds', 'sec'); weight ??= first(s0, 'weight', 'kg'); sets = sets.length
  }
  if (typeof sets === 'string') { const p = fromText('x ' + sets); if (p.reps != null || p.seconds != null) { reps ??= p.reps; sec ??= p.seconds; sets = p.sets } }
  if (looksTimed(reps)) { sec ??= reps; reps = undefined }
  const n = numberIn(sets), r = repsIn(reps), s = secondsIn(sec), w = numberIn(weight), rest = secondsIn(first(e, 'rest_sec', 'rest', 'restSec', 'rest_seconds', 'descanso'))
  if (n >= 1) out.sets = clamp(Math.round(n), 1, MAX.sets)
  if (r >= 1) out.reps = clamp(Math.round(r), 1, MAX.reps)
  else if (s >= 1) out.seconds = clamp(Math.round(s), 1, MAX.sec)
  if (w > 0) out.weight = Math.min(convert(w, unitIn(weight), unit), 2000)
  if (rest >= 0 && rest != null) out.rest_sec = clamp(Math.round(rest), 0, MAX.rest)
  const own = unitIn(weight)
  if (own && !unit) out.weightUnit = own
  const note = first(e, 'note', 'notes', 'comment'), extra = typeof reps === 'string' && !/^\s*\d+\s*$/.test(reps) ? reps.trim() : ''
  const text = [extra, note == null ? '' : String(note).trim()].filter(Boolean).join('. ')
  if (text) out.note = text.slice(0, 280)
  return out
}

/** One logged set: { reps | seconds | minutes, weight… } from an object, 12, "12" or "60x8". */
function shapeSet(raw, unit) {
  if (raw == null) return null
  if (typeof raw !== 'object') {
    const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kgs?|lbs?)?\s*(?:x|×|\*)\s*(\d+)\s*$/i.exec(String(raw))
    if (m) return shapeSet({ weight: m[2] ? m[1] + ' ' + m[2] : m[1], reps: m[3] }, unit)
    raw = looksTimed(raw) ? { seconds: raw } : { reps: raw }
  }
  const out = {}
  const weight = first(raw, 'weight', 'kg', 'load'), w = numberIn(weight)
  if (w > 0) out.weight = convert(w, unitIn(weight), unit)
  const r = repsIn(first(raw, 'reps', 'repetitions')), s = secondsIn(first(raw, 'seconds', 'sec'))
  if (r >= 1) out.reps = clamp(Math.round(r), 1, MAX.logReps)
  else if (s >= 1) out.seconds = Math.round(s)
  const min = numberIn(first(raw, 'minutes', 'min', 'duration_min'))
  if (min > 0) out.minutes = clamp(Math.round(min), 1, 360)
  for (const k of ['speed', 'distance', 'incline']) { const v = numberIn(raw[k]); if (v > 0) out[k] = v }
  if (out.speed && out.distance) delete out.speed
  if (raw.warmup === true) out.warmup = true
  else if (raw.failure === true) out.failure = true
  const rir = numberIn(raw.rir), rpe = numberIn(raw.rpe)
  if (out.reps && rir != null) out.rir = clamp(rir, 0, 10)
  else if (out.reps && rpe != null) out.rpe = clamp(rpe, 1, 10)
  return out.reps || out.seconds || out.minutes || out.distance ? out : null
}
function shapeLogged(raw, unit) {
  const e = raw && typeof raw === 'object' ? raw : fromText(raw)
  const name = first(e, ...NAME)
  if (name == null || !String(name).trim()) return null
  let sets = Array.isArray(e.sets) ? e.sets : null
  if (sets) sets = sets.map(s => shapeSet(s, unit)).filter(Boolean)
  else if (typeof e.sets === 'string' && /[,/]/.test(e.sets)) sets = e.sets.split(/[,/]/).map(s => shapeSet(s, unit)).filter(Boolean)
  else if (typeof e.reps === 'string' && /[,/]/.test(e.reps)) sets = e.reps.split(/[,/]/).map(r => shapeSet({ ...e, reps: r }, unit)).filter(Boolean)
  else { const one = shapeSet({ ...e, sets: undefined }, unit); sets = one ? Array.from({ length: clamp(Math.round(numberIn(e.sets)) || 1, 1, 50) }, () => ({ ...one })) : [] }
  // an exercise is counted in reps or in seconds, never both: the first set decides
  const timed = sets[0] && sets[0].seconds && !sets[0].reps
  sets = sets.filter(s => s.minutes || s.distance || (timed ? s.seconds : s.reps))
  const note = first(e, 'note', 'notes')
  return { exercise: String(name).trim(), ...(note ? { note: String(note).slice(0, 280) } : {}), sets: sets.slice(0, 50) }
}

const isoIn = v => { const m = /\d{4}-\d{2}-\d{2}/.exec(String(v ?? '')); return m ? m[0] : null }
const hhmm = v => { const m = /(\d{1,2}):(\d{2})/.exec(String(v ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null }

/** A request with everything it says in the app's own terms. Unknown types pass through. */
export function shapeRequest(q) {
  if (!q || typeof q !== 'object') return q
  const r = { ...q }
  const unit = r.unit == null ? null : unitIn('1 ' + r.unit)
  if (['log_workout', 'create_routine', 'update_routine', 'weigh_in', 'add_exercise_today', 'set_goal_weight'].includes(r.type)) { if (unit) r.unit = unit; else delete r.unit }
  if (r.date != null) { const d = isoIn(r.date); if (d) r.date = d; else if (/^(today|hoy|now)?$/i.test(String(r.date).trim())) delete r.date }
  // weights that name a unit of their own ("20 kg") while the request names none
  const settle = list => {
    const u = list.find(s => s.weightUnit)?.weightUnit
    if (u && !r.unit) r.unit = u
    return list.map(({ weightUnit, ...s }) => (weightUnit && s.weight ? { ...s, weight: convert(s.weight, weightUnit, r.unit) } : s))
  }
  if (r.type === 'create_routine' || r.type === 'update_routine') {
    const list = v => arr(v).map(x => shapeSlot(x, unit)).filter(Boolean).slice(0, MAX.exercises)
    const ex = r.exercises ?? r.items ?? r.workout, add = r.add_exercises ?? r.addExercises, days = r.weekdays ?? r.days ?? r.weekday ?? r.day
    if (ex != null) { const l = settle(list(ex)); if (l.length || r.type === 'create_routine') r.exercises = l; else delete r.exercises }
    if (add != null) { const l = settle(list(add)); if (l.length) r.add_exercises = l; else delete r.add_exercises }
    if (r.remove_exercises != null) r.remove_exercises = arr(r.remove_exercises).map(x => String(typeof x === 'object' ? first(x, ...NAME) ?? '' : x).trim()).filter(Boolean)
    if (days != null) r.weekdays = weekdaysIn(days)
    if (r.type === 'create_routine') r.name = String(first(r, 'name', 'routine', 'title') ?? '').trim().slice(0, 80) || 'New routine'
    else if (r.name != null && !String(r.name).trim()) delete r.name
  } else if (r.type === 'log_workout') {
    // the unit written beside a weight ("60 kg") counts when the request names none
    const list = arr(r.exercises), u = unit || unitIn((/\d\s*(?:kgs?|lbs?)\b/i.exec(JSON.stringify(list)) || [])[0])
    if (u) r.unit = u
    r.exercises = list.map(x => shapeLogged(x, u)).filter(x => x && x.sets.length).slice(0, MAX.exercises)
    const dur = numberIn(r.durationMin ?? r.duration_min)
    if (dur > 0) r.durationMin = clamp(dur, 1, 1440); else delete r.durationMin
    delete r.duration_min
    if (r.start != null) { const h = hhmm(r.start); if (h) r.start = h; else delete r.start }
  } else if (r.type === 'add_exercise_today') {
    const s = shapeSlot({ ...r, name: undefined, exercise: r.exercise ?? r.name }, unit)
    if (s) { const { weightUnit, ...rest } = s; delete r.reps; delete r.seconds; Object.assign(r, rest); if (weightUnit) r.unit = weightUnit }
  } else if (r.type === 'weigh_in' || r.type === 'set_goal_weight') {
    if (typeof r.weight === 'string') { const u = unitIn(r.weight); r.weight = numberIn(r.weight); if (u) r.unit = u }
    if (r.time != null) { const h = hhmm(r.time); if (h) r.time = h; else delete r.time }
  } else if (r.type === 'set_rest_time') {
    const s = secondsIn(r.seconds ?? r.rest); if (s > 0) r.seconds = clamp(Math.round(s), 10, 900)
  } else if (r.type === 'log_measurements' && r.values && typeof r.values === 'object') {
    r.values = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, numberIn(v)]).filter(([, v]) => v != null))
  }
  return r
}

// The sample account for app-directory reviewers (OpenAI, Google). A reviewer has no phone with
// FitSmarter open, so the fixed code in the REVIEW_CODE secret opens a box of its own, filled with
// made-up training. Changes are applied here, to that sample only: every answer says "sample
// account", and no user's box ever runs this code. Each sign-in gets a fresh, separate sample.
const DAY = 86400e3
const isoOf = t => new Date(t).toISOString().slice(0, 10)
const back = (now, n) => isoOf(now - n * DAY)
const loose = s => String(s || '').toLowerCase().replace(/[^a-z0-9°]+/g, ' ').trim()
const r1 = v => Math.round(v * 10) / 10
const LB = 0.45359237
const kg = (v, unit) => r1(unit === 'lb' ? Number(v) * LB : Number(v))
const say = (ok, said) => ({ ok, said })
/** A weight in the unit the training is kept in. */
const own = (D, v, unit) => (D.units?.weight === 'lb' ? r1(unit === 'kg' ? Number(v) / LB : Number(v)) : kg(v, unit))

export const CATALOGUE = ['barbell bench press', 'barbell incline bench press', 'dumbbell bench press', 'dumbbell standing overhead press', 'dumbbell lateral raise',
  'cable triceps pushdown', 'chest dip', 'pull-up', 'weighted pull-up', 'cable lat pulldown', 'barbell bent over row', 'cable seated row', 'barbell curl', 'dumbbell biceps curl',
  'dumbbell hammer curl', 'barbell full squat', 'sled hack squat', 'sled 45° leg press', 'barbell romanian deadlift', 'barbell deadlift', 'lever leg extension', 'lever lying leg curl',
  'lever standing calf raise', 'front plank']
const COMMON = { 'bench press': 'barbell bench press', squat: 'barbell full squat', 'overhead press': 'dumbbell standing overhead press', deadlift: 'barbell deadlift', plank: 'front plank', 'leg press': 'sled 45° leg press', row: 'barbell bent over row', dips: 'chest dip' }

/** A named exercise → { name }, or { problem } with the candidates, as the app answers. */
export function findExercise(ref) {
  const k = loose(ref)
  if (!k) return { problem: 'no exercise named' }
  const exact = CATALOGUE.find(n => loose(n) === k)
  if (exact) return { name: exact }
  if (COMMON[k]) return { name: COMMON[k] }
  const words = k.split(' ').map(w => w.replace(/s$/, ''))
  const hits = CATALOGUE.filter(n => words.every(w => loose(n).includes(w)))
  if (hits.length === 1) return { name: hits[0] }
  return { problem: hits.length ? `"${ref}" matches several exercises: ${hits.slice(0, 6).join(', ')}` : `no exercise matches "${ref}"` }
}

const setText = s => (s.seconds ? `${s.seconds} s` : s.minutes ? `${s.minutes} min` : `${s.weight > 0 ? s.weight + '×' : ''}${s.reps || 0}${s.weight > 0 ? '' : ' reps'}`)
function recordsOf(workouts) {
  const rec = new Map()
  for (const w of workouts.slice().sort((a, b) => (a.date < b.date ? -1 : 1))) for (const e of w.exercises) {
    const r = rec.get(e.exercise) || { exercise: e.exercise, sessions: 0, first: w.date, last: w.date }
    r.sessions++; r.last = w.date
    for (const s of e.sets) {
      const m = /^([\d.]+)×(\d+)/.exec(s), n = /^(\d+) reps/.exec(s)
      if (m && (!r.heaviest || +m[1] > r.heaviest.weight)) r.heaviest = { weight: +m[1], reps: +m[2], date: w.date }
      if (n && (!r.mostReps || +n[1] > r.mostReps.reps)) r.mostReps = { reps: +n[1], date: w.date }
    }
    rec.set(e.exercise, r)
  }
  return [...rec.values()].sort((a, b) => b.sessions - a.sessions)
}

/** The sample training, dated back from `now`. */
export function demoData(now = Date.now()) {
  const slot = (exercise, sets, reps, weight) => ({ exercise, sets, reps, ...(weight ? { weight } : {}) })
  const routines = [
    { name: 'Push Day', weekdays: ['monday'], exercises: [slot('barbell bench press', 4, 8, 60), slot('dumbbell standing overhead press', 3, 10, 16), slot('dumbbell lateral raise', 3, 12, 8), slot('cable triceps pushdown', 3, 12, 25)] },
    { name: 'Pull Day', weekdays: ['wednesday'], exercises: [slot('pull-up', 3, 8), slot('barbell bent over row', 4, 8, 50), slot('dumbbell hammer curl', 3, 12, 12)] },
    { name: 'Leg Day', weekdays: ['friday'], exercises: [slot('barbell full squat', 4, 8, 80), slot('barbell romanian deadlift', 3, 10, 70), slot('lever standing calf raise', 4, 15, 40)] },
  ]
  const workouts = []
  for (let i = 0; i < 18; i++) {
    const r = routines[i % 3], week = Math.floor(i / 3)
    workouts.push({ date: back(now, 2 + week * 7 + (i % 3) * 2), name: r.name, start: '18:00', minutes: 50 + (i % 4) * 5,
      exercises: r.exercises.map(e => ({ exercise: e.exercise, sets: Array.from({ length: e.sets }, (_, k) => setText({ weight: e.weight ? e.weight - week * 2.5 > 0 ? e.weight - week * 2.5 : e.weight : 0, reps: e.reps - (k === e.sets - 1 ? 1 : 0) })) })) })
  }
  const bodyweight = Array.from({ length: 12 }, (_, i) => ({ date: back(now, 1 + i * 5), weight: r1(78 + i * 0.2) }))
  const D = { v: 1, sample: true, units: { weight: 'kg', length: 'cm', note: 'Sample account. Weights are in kg, body measurements in cm (body fat in %, blood pressure in mmHg, pulse in bpm).' },
    profile: { goal: 'strength', goal_weight: 76, rest_sec: 90 }, routines, workouts, bodyweight,
    measurements: [{ date: back(now, 6), waist: 83, chest: 101, bodyFat: 16.5, pulse: 58 }], day_notes: [{ date: back(now, 9), tag: 'travel' }], custom_exercises: [],
    checkins: Array.from({ length: 7 }, (_, i) => ({ date: back(now, i + 1), sleep: [4, 3, 5, 4, 2, 4, 4][i], energy: [4, 3, 4, 4, 2, 3, 4][i], soreness: [2, 3, 1, 2, 4, 3, 2][i], stress: [2, 2, 1, 3, 4, 2, 2][i] })),
    today: [], streak: { current_weeks: 6, best_weeks: 6 } }
  return refresh(D)
}
const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
function refresh(D) {
  D.workouts.sort(newest); D.bodyweight.sort(newest); D.measurements.sort(newest); D.day_notes.sort(newest)
  if (D.sample) D.records = recordsOf(D.workouts)   // a user's own records come from the app
  return D
}

/** The overview get_my_training reads. */
export function demoBrief(D) {
  const out = ['# FitSmarter: sample account', '', 'Made-up training to try FitSmarter with. Weights are in kg.', '', '## My plan', '']
  for (const r of D.routines) out.push(`### ${r.name}${r.weekdays?.length ? ` (${r.weekdays.join(', ')})` : ''}`, ...r.exercises.map(e => `- ${e.exercise}: ${e.sets} × ${e.seconds ? e.seconds + ' s' : e.reps}${e.weight ? ` @ ${e.weight} kg` : ''}`), '')
  if (D.today.length) out.push('## Added to today', '', ...D.today.map(x => '- ' + x), '')
  out.push('## Recent workouts', '')
  for (const w of D.workouts.slice(0, 10)) out.push(`### ${w.date}: ${w.name}${w.minutes ? ` (${w.minutes} min)` : ''}`, ...w.exercises.map(e => `- ${e.exercise}: ${e.sets.join(', ')}`), '')
  out.push('## Body weight', '', ...D.bodyweight.slice(0, 12).map(b => `- ${b.date}: ${b.weight} kg`), '', '## Health', '',
    'Daily check-ins, 1 to 5 (sleep and energy: higher is better; soreness and stress: lower is better):',
    ...D.checkins.map(c => `- ${c.date}: sleep ${c.sleep}, energy ${c.energy}, soreness ${c.soreness}, stress ${c.stress}`))
  return out.join('\n')
}

function slots(D, list, unit, find) {
  const out = []
  for (const s of list || []) {
    const f = find(s?.exercise)
    if (f.problem) return { problem: f.problem }
    out.push({ exercise: f.name, sets: s.sets || 3, ...(s.seconds ? { seconds: s.seconds } : { reps: s.reps || 10 }), ...(s.weight > 0 ? { weight: own(D, s.weight, unit) } : {}), ...(s.rest_sec ? { rest_sec: s.rest_sec } : {}), ...(s.note ? { note: String(s.note).slice(0, 200) } : {}) })
  }
  return { out }
}
const listText = list => (list || []).map(e => `${e.exercise} ${e.sets} × ${e.seconds ? e.seconds + ' s' : e.reps || '?'}`).join(', ')
const ISO = /^\d{4}-\d{2}-\d{2}$/
const same = (a, b) => loose(a) === loose(b)

/** One request (mcp.js TYPE) applied to the sample. Changes D; → { ok, said }. */
export function applyDemo(D, q, today) {
  const r = applyTo(D, q, today)
  return r.ok ? { ...r, said: r.said + ' (sample account)' } : r
}

/** The exercise a user's request names, as well as the connector can tell without the app. */
export function findIn(D) {
  const names = [...new Set([...(D.records || []).map(r => r.exercise), ...(D.routines || []).flatMap(r => (r.exercises || []).map(e => e.exercise)), ...(D.custom_exercises || []).map(c => c.name)])].filter(Boolean)
  return ref => ({ name: names.find(n => same(n, ref)) || String(ref ?? '').trim() })
}

/** One request applied to D, the training as the app last sent it (ai-data.js aiData). */
export function applyTo(D, q, today = isoOf(Date.now()), find = findExercise) {
  for (const k of ['routines', 'workouts', 'bodyweight', 'measurements', 'day_notes', 'today']) if (!Array.isArray(D[k])) D[k] = []
  D.profile ||= {}
  const d = q.date == null ? today : String(q.date)
  if (!ISO.test(d) || Number.isNaN(Date.parse(d))) return say(false, 'the date must be YYYY-MM-DD')
  const named = (ref, loose) => {
    const hit = D.routines.find(r => same(r.name, ref)), k = loose(ref)
    if (hit || !k) return hit
    const part = D.routines.filter(r => loose(r.name).includes(k))
    return part.length === 1 ? part[0] : undefined
  }
  const routine = () => named(q.routine ?? q.routine_id ?? q.name, loose)
  const cut = (key, keep, none, done) => { const n = D[key].length; D[key] = D[key].filter(keep); if (D[key].length === n) return say(false, none); refresh(D); return say(true, done) }
  const noRoutine = () => `no routine named "${q.routine ?? ''}"; the routines are: ${D.routines.map(r => r.name).join(', ') || 'none yet'}`
  switch (q.type) {
    case 'add_exercise_today': {
      const f = find(q.exercise); if (f.problem) return say(false, f.problem)
      D.today.push(`${f.name}: ${q.sets || 3} × ${q.seconds ? q.seconds + ' s' : q.reps || 10}${q.weight > 0 ? ` @ ${own(D, q.weight, q.unit)} ${D.units?.weight || 'kg'}` : ''}`)
      return say(true, `${f.name} added to today's workout`)
    }
    case 'log_workout': {
      const list = []
      for (const e of q.exercises || []) {
        const f = find(e?.exercise); if (f.problem) return say(false, f.problem)
        if (!e.sets?.length) return say(false, `no sets given for ${f.name}`)
        list.push({ exercise: f.name, sets: e.sets.map(s => setText({ ...s, weight: s.weight > 0 ? own(D, s.weight, q.unit) : 0 }) + (s.warmup ? ' (warm-up)' : '')) })
      }
      if (!list.length) return say(false, 'no exercises given')
      D.workouts.push({ date: d, name: q.name || 'Workout', ...(q.start ? { start: q.start } : {}), ...(q.durationMin ? { minutes: Math.round(q.durationMin) } : {}), ...(q.note ? { note: String(q.note).slice(0, 300) } : {}), exercises: list })
      refresh(D); return say(true, `logged ${d}: ${list.map(e => e.exercise).join(', ')}`)
    }
    case 'create_routine': {
      const name = String(q.name || '').trim(); if (!name) return say(false, 'the routine needs a name')
      const s = slots(D, q.exercises, q.unit, find); if (s.problem) return say(false, s.problem)
      const old = D.routines.find(r => same(r.name, name))
      if (old && !old.exercises?.length && s.out.length) { old.exercises = s.out; if (q.weekdays) old.weekdays = q.weekdays; return say(true, `routine "${old.name}" created: ${listText(s.out)}`) }
      let free = name
      for (let i = 2; D.routines.some(r => same(r.name, free)); i++) free = `${name} ${i}`
      D.routines.push({ name: free, weekdays: q.weekdays || [], exercises: s.out }); return say(true, `routine "${free}" created${s.out.length ? `: ${listText(s.out)}` : ', still without exercises'}`)
    }
    case 'update_routine': {
      const r = routine(); if (!r) return say(false, noRoutine())
      const all = slots(D, q.exercises, q.unit, find), more = slots(D, q.add_exercises, q.unit, find)
      if (all.problem || more.problem) return say(false, all.problem || more.problem)
      if (q.name) r.name = String(q.name).trim()
      if (all.out.length) r.exercises = all.out
      r.exercises ||= []
      for (const n of q.remove_exercises || []) {
        const k = loose(n), exact = r.exercises.filter(e => loose(e.exercise) === k), part = r.exercises.filter(e => loose(e.exercise).includes(k)), gone = exact.length ? exact : part.length === 1 ? part : []
        r.exercises = r.exercises.filter(e => !gone.includes(e))
      }
      r.exercises.push(...more.out)
      if (q.weekdays) r.weekdays = q.weekdays
      return say(true, `routine "${r.name}" changed: ${listText(r.exercises)}`)
    }
    case 'delete_routine': { const r = named(q.routine, loose); return cut('routines', x => x !== r, noRoutine(), `routine "${r?.name}" deleted`) }
    case 'delete_workout': {
      const hits = D.workouts.filter(w => w.date === d && (!q.name || same(w.name, q.name)))
      if (hits.length > 1) return say(false, `several workouts on ${d}: ${hits.map(w => w.name).join(', ')}`)
      return cut('workouts', w => w !== hits[0], `no such workout on ${d}`, `workout "${hits[0]?.name}" on ${d} deleted`)
    }
    case 'weigh_in':
      if (!(q.weight > 0)) return say(false, 'the weight must be more than 0')
      D.bodyweight = D.bodyweight.filter(b => b.date !== d); D.bodyweight.push({ date: d, weight: own(D, q.weight, q.unit) })
      refresh(D); return say(true, `weigh-in ${d}: ${own(D, q.weight, q.unit)} ${D.units?.weight || 'kg'}`)
    case 'delete_weigh_in': return cut('bodyweight', b => b.date !== d, `no weigh-in on ${d}`, `weigh-in on ${d} deleted`)
    case 'log_measurements': {
      const vals = Object.entries(q.values || {}).filter(([, v]) => Number(v) > 0)
      if (!vals.length) return say(false, 'no measurements given')
      let m = D.measurements.find(x => x.date === d); if (!m) D.measurements.push(m = { date: d })
      for (const [k, v] of vals) m[k] = r1(q.unit === 'in' && !['bodyFat', 'bpSys', 'bpDia', 'pulse'].includes(k) ? v * 2.54 : Number(v))
      refresh(D); return say(true, `measurements ${d}: ${vals.map(([k]) => k).join(', ')}`)
    }
    case 'delete_measurements': return cut('measurements', m => m.date !== d, `no measurements on ${d}`, `measurements on ${d} deleted`)
    case 'set_goal_weight':
      if (q.weight > 0) D.profile.goal_weight = own(D, q.weight, q.unit); else delete D.profile.goal_weight
      return say(true, q.weight > 0 ? `goal weight ${D.profile.goal_weight} ${D.units?.weight || 'kg'}` : 'goal weight cleared')
    case 'set_rest_time': D.profile.rest_sec = q.seconds; return say(true, `rest ${q.seconds} s`)
    case 'day_note':
      D.day_notes = D.day_notes.filter(n => n.date !== d)
      if (q.tag || q.text) D.day_notes.push({ date: d, ...(q.tag ? { tag: q.tag } : {}), ...(q.text ? { text: String(q.text).slice(0, 200) } : {}) })
      refresh(D); return say(true, q.tag || q.text ? `day note ${d}` : `day note ${d} cleared`)
  }
  return say(false, 'unknown request type')
}

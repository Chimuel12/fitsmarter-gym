// FitSmarter: the exercise an AI means, whatever it calls it. Part of this AGPL fork.
//
// resolveExercise (lib/log-workout.js) refuses a name that fits several exercises or none, which
// cost the user a whole routine. Here every name ends in an exercise: the one it names; of several
// the one the user already trains, then a common one; in Spanish by a short word list; and a name
// the library does not know becomes one of the user's own exercises, as if they had added it.
import { EXIDX, isClassicEx, registerCustom } from '../lib/exercises.js'
import { resolveExercise } from '../lib/log-workout.js'
import { bpFromName, importId } from '../lib/import-csv.js'

const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9°]+/g, ' ').trim()
const SPANISH = {
  flexiones: 'push-up', lagartijas: 'push-up', 'flexiones de pecho': 'push-up', sentadillas: 'squat', sentadilla: 'squat', 'sentadilla bulgara': 'dumbbell single leg split squat',
  dominadas: 'pull-up', zancadas: 'dumbbell lunge', estocadas: 'dumbbell lunge', plancha: 'front plank', abdominales: 'crunch', 'press de banca': 'bench press', 'press banca': 'bench press',
  'peso muerto': 'deadlift', 'peso muerto rumano': 'romanian deadlift', 'press militar': 'overhead press', 'press de hombros': 'shoulder press', 'elevaciones laterales': 'lateral raise',
  'curl de biceps': 'biceps curl', 'curl martillo': 'hammer curl', fondos: 'triceps dip', 'jalon al pecho': 'lat pulldown', remo: 'bent over row', 'remo con barra': 'barbell bent over row',
  'prensa de piernas': 'leg press', prensa: 'leg press', 'extension de piernas': 'leg extension', 'curl femoral': 'leg curl', 'puente de gluteos': 'glute bridge', 'hip thrust': 'barbell hip thrust',
  'elevacion de talones': 'calf raise', burpees: 'burpee', escaladores: 'mountain climber', 'saltar la cuerda': 'jump rope', 'remo con mancuerna': 'dumbbell bent over row', 'reverse lunge': 'dumbbell rear lunge', 'reverse lunges': 'dumbbell rear lunge', correr: 'run', trotar: 'run',
}
const idsInUse = S => {
  const n = new Map(), add = id => id && n.set(id, (n.get(id) || 0) + 1)
  for (const r of S.routines || []) for (const e of r?.ex || []) add(e?.id)
  for (const w of (S.workouts || []).slice(-200)) for (const e of w?.entries || []) add(e?.id)
  return n
}
const words = s => plain(s).split(' ').map(w => w.replace(/s$/, '')).filter(w => w && !['the', 'a', 'with', 'of', 'on', 'and', 'or', 'de', 'con', 'en', 'at', 'home'].includes(w))

/** → { id, name, asked? (the name was read as this one), created? (now one of the user's own) }
 *  or { problem } when there is no name at all. `create: false` only looks. */
export function fitExercise(S, ref, { create = true } = {}) {
  const text = String(ref ?? '').trim()
  if (!text) return { problem: 'no exercise named' }
  const tries = [SPANISH[plain(text)], text, text.replace(/\(.*?\)/g, ' ').trim(), ...text.split(/\s+(?:or|o)\s+|\s*\/\s*/)].filter(Boolean)
  let used = null
  for (const name of new Set(tries)) {
    const hit = resolveExercise(S, name)
    if (!hit.problem) return { id: hit.id, name: hit.name, ...(name !== text ? { asked: text } : {}) }
    const list = (hit.candidates || []).filter(c => c?.id)
    if (!list.length) continue
    used ||= idsInUse(S)
    const best = list.slice().sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || Number(isClassicEx(EXIDX[b.id])) - Number(isClassicEx(EXIDX[a.id])))[0]
    if (!/no exercise in the library/.test(hit.problem)) return { id: best.id, name: best.name, asked: text }
    // candidates that only share words: taken when nearly every word asked for is in the name
    const q = words(name)
    const close = q.length >= 3 && list.find(c => { const w = new Set(words(c.name)); return q.filter(x => w.has(x)).length / q.length >= 0.75 })
    if (close) return { id: close.id, name: close.name, asked: text }
  }
  if (!create) return { problem: `no exercise matches "${text}"` }
  const n = text.slice(0, 80), c = { id: importId('mc', plain(n) || n), n, custom: true, eq: 'custom', tg: '', desc: '', bp: bpFromName(n) || bpFromName(SPANISH[plain(n)]) || '' }
  S.customEx = [...(S.customEx || []).filter(x => x?.id !== c.id), c]
  registerCustom(S.customEx)
  return { id: c.id, name: n, created: true }
}

/** What to tell the AI about names that were read as something else. */
export const fitNotes = hits => {
  const seen = new Set(), out = []
  for (const h of hits) {
    const s = h.created ? `"${h.name}" is not in the library, so it was added as the user's own exercise` : h.asked && plain(h.asked) !== plain(h.name) ? `"${h.asked}" was taken as "${h.name}"` : ''
    if (s && !seen.has(s)) { seen.add(s); out.push(s) }
  }
  return out.length ? '. ' + out.join('; ') : ''
}

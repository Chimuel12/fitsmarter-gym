// Age, body weight, sex and height, as FitSmarter's tour asks for them once (fitsmarter/TourSteps.jsx).
// They are the same values Settings, Body and the calculators use: S.sex, S.birthYear, a weigh-in,
// S.heightCm, and the height FitSmarter's Body tab keeps on the device (HEIGHT_KEY).
import { addWeighIn, timeOf } from './weigh-ins.js'
import { sexOf } from './strength-level.js'

export const HEIGHT_KEY = 'fs_height'
const heightOf = S => { let h = 0; try { h = Number(localStorage.getItem(HEIGHT_KEY)) || 0 } catch { /* private mode */ } return h || Number(S?.heightCm) || 0 }

/** True once all four are known: there is nothing left to ask. */
export const aboutKnown = S => !!sexOf(S) && Number(S.birthYear) > 0 && (S.bodyweight || []).length > 0 && heightOf(S) > 0

const num = v => (String(v ?? '').trim() ? Number(String(v).trim().replace(',', '.')) : null)
const within = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi

/**
 * What was typed, checked: { ok: { age, weight, cm, sex }, bad: [field, …] }. A blank field is
 * neither; `weight` stays in `unit`; the height comes as `cm`, or as `ft` and `inch` with pounds.
 */
export function readAbout({ age, weight, cm, ft, inch, sex }, unit = 'kg') {
  const ok = {}, bad = []
  const a = num(age), w = num(weight), lb = unit === 'lb'
  if (a !== null) { if (Number.isInteger(a) && within(a, 10, 100)) ok.age = a; else bad.push('age') }
  if (w !== null) { if (within(w, lb ? 45 : 20, lb ? 880 : 400)) ok.weight = Math.round(w * 10) / 10; else bad.push('weight') }
  const f = num(ft), i = num(inch)
  const h = lb ? (f === null && i === null ? null : within(i ?? 0, 0, 11.99) ? ((f ?? 0) * 12 + (i ?? 0)) * 2.54 : NaN) : num(cm)
  if (h !== null) { if (within(h, 120, 230)) ok.cm = Math.round(h); else bad.push('height') }
  if (sex === 'male' || sex === 'female') ok.sex = sex
  return { ok, bad }
}

/** Saves what readAbout accepted into `s`, and the height on this device too. */
export function saveAbout(s, { age, weight, cm, sex }, now = new Date()) {
  if (sex) { s.sex = sex; s.body = sex }   // the body drawn in the app follows, Settings changes it alone
  if (age) s.birthYear = now.getFullYear() - age
  if (weight) {
    const p = n => String(n).padStart(2, '0')
    addWeighIn(s, { d: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, at: timeOf(now.getTime()), w: weight })
  }
  if (cm) { s.heightCm = cm; try { localStorage.setItem(HEIGHT_KEY, String(cm)) } catch { /* private mode */ } }
}

// The first workout someone makes, on the first screen of FitSmarter's tour (fitsmarter/TourSteps.jsx):
// one of four ready ones, less what they unticked, saved as an ordinary routine and put on today, so
// Start has it waiting. The exercises are the starter plans' own (lib/starter.js).
import { buildStarterPlan } from './starter.js'

// Which routine of which starter plan each choice is. The words are in TourSteps.jsx.
const FROM = { full: ['full-body', 0], push: ['ppl', 0], legs: ['ppl', 2], home: ['home-bw', 0] }
export const FIRST_KINDS = Object.keys(FROM)

/** A fresh routine for `kind`, or null for one we do not know. */
export function firstWorkout(kind) {
  const [plan, i] = FROM[kind] || []
  return (plan && buildStarterPlan(plan)?.routines[i]) || null
}

/** Saves `routine` under `name` without the exercises in `off`, on weekday `day` when that is still
 *  free. Changes `s`; false, and nothing changed, when no exercise is left. */
export function addFirstWorkout(s, routine, { name, off = [], day = new Date().getDay() }) {
  const ex = (routine?.ex || []).filter(e => !off.includes(e.id))
  if (!ex.length) return false
  s.routines.push({ ...routine, name, ex })
  s.week = s.week || {}
  if (![].concat(s.week[day] || []).some(id => s.routines.some(r => r.id === id))) s.week[day] = [routine.id]
  return true
}

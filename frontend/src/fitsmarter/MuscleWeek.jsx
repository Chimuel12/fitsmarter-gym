// FitSmarter: the week's muscles in one view (Stats → Lifts). What the plan asks for and what is
// done, told by colour and one word, no figures. Other periods, fatigue and target ranges stay
// openGym's (views/Stats.jsx MusclesCard). Part of this AGPL fork.
import { useMemo, useState } from 'react'
import { t } from '../lib/i18n.js'
import { loadOfWorkouts, loadOfWeeklyPlan, MUSCLE_NAME } from '../lib/muscles.js'
import { TARGET_MUSCLES } from '../lib/muscle-targets.js'
import { todayISO, weekKey, weekStartOf } from '../lib/format.js'
import { workoutDay } from '../lib/history.js'
import BodyMap from '../components/BodyMap.jsx'
import { Button } from '../components/ui.jsx'

const ROWS = 5
export const WORD = { done: 'Done', part: 'Started', todo: 'To do' }
const LEVEL = { done: 4, part: 2, todo: 1 }

/**
 * Each main muscle of the week: { m, state: 'done' | 'part' | 'todo', share 0..1 }, what is left first.
 * Close to the plan is done: the last half set of an assisting muscle is not something to go back
 * for. Trained without being planned is done as well.
 */
export function weekOf(done = {}, plan = {}) {
  const order = { part: 0, todo: 1, done: 2 }
  return TARGET_MUSCLES.map(m => {
    const d = done[m] || 0, p = plan[m] || 0
    if (!(d > 0) && !(p > 0)) return null
    const share = p > 0 ? Math.min(1, d / p) : 1
    return { m, share, state: share >= 0.85 ? 'done' : d > 0 ? 'part' : 'todo', size: Math.max(d, p) }
  }).filter(Boolean).sort((a, b) => order[a.state] - order[b.state] || b.size - a.size)
}

export default function MuscleWeek({ S }) {
  const [all, setAll] = useState(false)
  const [sel, setSel] = useState(null)
  const rows = useMemo(() => {
    const ws = weekStartOf(S), wk = weekKey(todayISO(), ws)
    return weekOf(loadOfWorkouts((S.workouts || []).filter(w => workoutDay(w) && weekKey(workoutDay(w), ws) === wk)), loadOfWeeklyPlan(S))
  }, [S.workouts, S.routines, S.week, S.queue, S.weekStart]) // eslint-disable-line react-hooks/exhaustive-deps
  const levels = useMemo(() => Object.fromEntries(rows.map(r => [r.m, LEVEL[r.state]])), [rows])
  const left = rows.filter(r => r.state !== 'done').length
  const shown = sel ? rows.filter(r => r.m === sel) : all ? rows : rows.slice(0, ROWS)
  return <div className="card fs-mweek" id="weekly-volume" data-tour="stats-body" data-muscles>
    <h2>{t('Muscles this week')}</h2>
    {!rows.length ? <p className="muted small">{t('Put a routine on a weekday, or train once, and your muscles light up here.')}</p> : <>
      <div className="fs-mweek-head">{!left ? t('All done. Rest well.') : left === 1 ? t('1 muscle to go') : t('{0} muscles to go', left)}</div>
      <BodyMap className="tappable" levels={levels} body={S.body} selected={sel} onMuscle={m => setSel(s => (s === m || !levels[m] ? null : m))} />
      <div className="fs-mweek-key">{['done', 'part', 'todo'].map(k => <span key={k}><i className={k} />{t(WORD[k])}</span>)}</div>
      <div className="fs-mweek-rows">{shown.map(r => <div key={r.m} className={'fs-mweek-row ' + r.state}>
        <span>{t(MUSCLE_NAME[r.m])}</span>
        <div className="bar" aria-hidden="true"><i style={{ width: Math.round(r.share * 100) + '%' }} /></div>
        <b>{t(WORD[r.state])}</b>
      </div>)}</div>
      {!sel && rows.length > ROWS && <Button trailingIcon={all ? 'chevronUp' : 'chevronDown'} aria-expanded={all} onClick={() => setAll(a => !a)}>{t(all ? 'Show less' : 'Show more')}</Button>}
    </>}
  </div>
}

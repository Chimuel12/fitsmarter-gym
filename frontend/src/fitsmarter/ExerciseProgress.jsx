// FitSmarter: Exercise progress in one look (Stats → Lifts). The exercise, what you did last time,
// how much more that is than the first time, one line, and the last sessions in plain words. The
// other charts and the ranges stay openGym's (views/Stats.jsx). Part of this AGPL fork.
import { t } from '../lib/i18n.js'
import { fmtDate, fmtNum } from '../lib/format.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import LineChart from '../components/LineChart.jsx'

/** The change from the first session to the last. `lower`: less is better (an assistance machine). */
export function progressOf(points, lower = false) {
  if (!points || points.length < 2) return null
  const first = points[0], last = points[points.length - 1]
  const diff = Math.round((last.y - first.y) * 10) / 10
  return { diff, better: lower ? diff < 0 : diff > 0, since: first.d }
}

/** `points`: [{ t, y, d, reps }], oldest first; `reps` is null where the figure is not a weight. */
export default function ExerciseProgress({ points, unit, lower, onOpen }) {
  const last = points[points.length - 1]
  if (!last) return null
  const p = progressOf(points, lower)
  const line = x => fmtNum(x.y) + ' ' + unit + (x.reps ? ' × ' + t('{0} reps', x.reps) : '')
  return <>
    <div className="fs-prog-now">
      <b>{fmtNum(last.y)} {unit}</b>
      {p && <span className={p.better ? 'up' : 'muted'}>{p.diff === 0 ? t('Same as when you started') : t('{0} since {1}', (p.diff > 0 ? '+' : '−') + fmtNum(Math.abs(p.diff)) + ' ' + unit, fmtDate(p.since, true))}</span>}
    </div>
    <div className="small dim">{last.reps ? t('Your heaviest set last time') : t('Your best set last time')}</div>
    {points.length > 1
      ? <div className="chart"><LineChart points={points} h={150} unit={unit} /></div>
      : <p className="muted small">{t('Do it once more and your line starts here.')}</p>}
    <div className="ex-days fs-prog-days">{points.slice(-5).reverse().map(x => <div key={x.t} className="ex-day" {...tappable(onOpen)}>
      <span className="ex-day-d">{fmtDate(x.d, true)}</span><span className="ex-day-s">{line(x)}</span>
    </div>)}</div>
  </>
}

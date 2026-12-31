// FitSmarter: the top of the Streak tab: the big flame with the weeks in a row, the seven days of
// this week, and the moment the streak goes up. Part of this AGPL fork.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store/useStore.js'
import { t, tn } from '../lib/i18n.js'
import { DAYS, isoOf, todayISO, weekDayOffset, weekStartOf } from '../lib/format.js'
import { effectiveRoutineIds } from '../lib/history.js'
import { reducedMotion } from '../lib/use-swipe-row.js'
import { vibrate } from '../lib/sound.js'
import { StreakFlame, StreakMeta, StreakParty } from '../components/Streak.jsx'
import { activitiesOf, activityCountsStreak } from '../lib/activities.js'
import { iconChoice } from '../lib/streak-icons.js'
import Icon from '../components/Icon.jsx'
import { calendarSheet } from '../sheets.jsx'
import LiveFlame from './LiveFlame.jsx'
import './fitsmarter.css'

const KEY = 'fs_streak_seen', SHOW_MS = 6000
/** What to celebrate, given the weeks in a row now and the ones last shown on this device:
 *  { from, to } or null. The first time on a device nothing, unless it is the first workout ever. */
export function streakStep(now, seen, workouts) {
  if (seen === null) return now === 1 && workouts === 1 ? { from: 0, to: 1 } : null
  return now > seen ? { from: seen, to: now } : null
}
const readSeen = () => { try { const v = localStorage.getItem(KEY); return v === null ? null : Number(v) || 0 } catch { return null } }

const Flame = ({ S, lit }) => (iconChoice({ flameIcon: S.flameIcon }, 'flame') ? <span className={'fs-bigflame own' + (lit ? ' lit' : '')}><StreakFlame lit={lit} /></span> : <LiveFlame big lit={lit} />)

/** The flame in the room the rest of the screen leaves it, so the tab fits any phone without
 *  scrolling: .fs-hero-f is what is left over (fitsmarter.css .fs-fit), and this fills it. */
export const flameSize = (w, h) => Math.round(Math.max(56, Math.min(w * 0.7, h, 420)))
function FitFlame(props) {
  const box = useRef(null)
  const [size, setSize] = useState(120)
  useLayoutEffect(() => {
    const el = box.current
    const fit = () => { if (el.clientHeight) setSize(flameSize(el.clientWidth, el.clientHeight)) }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <span className="fs-hero-f" ref={box} style={{ '--flame': size + 'px' }}><Flame {...props} /></span>
}

export default function StreakHero({ S, info, tally }) {
  const sandbox = useStore(s => s.tourSandbox)
  const [up, setUp] = useState(null)
  useEffect(() => {
    if (sandbox) return
    const step = streakStep(info.current, readSeen(), S.workouts.length)
    try { localStorage.setItem(KEY, String(info.current)) } catch { /* private mode */ }
    if (step) setUp(step)
  }, [info.current, sandbox])   // eslint-disable-line react-hooks/exhaustive-deps
  const today = new Date(), first = new Date(today), ws = weekStartOf(S)
  first.setDate(today.getDate() - weekDayOffset(today.getDay(), ws))
  // Sessions from another app count here when they count for the streak above.
  const other = activityCountsStreak(S) ? activitiesOf(S) : []
  const done = new Set([...S.workouts, ...other].map(w => w.d))
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); const iso = isoOf(d); return { iso, name: t(DAYS[d.getDay()]), done: done.has(iso), plan: effectiveRoutineIds(S, iso).length > 0, today: iso === todayISO() } })
  const week = tally.done + other.filter(a => a.d >= days[0].iso && a.d <= days[6].iso).length, total = S.workouts.length + other.length
  return <div className="card fs-hero" data-tour="fs-streak">
    <button type="button" className="fs-hero-b" onClick={() => calendarSheet()} aria-haspopup="dialog" aria-label={t('{0} week streak', info.current)}>
      <FitFlame S={S} lit={info.current > 0} />
      <b className="fs-hero-n">{info.current}</b>
      <span className="fs-hero-t">{t('week streak')}</span>
    </button>
    <div className="fs-hero-week">{days.map(d => <div key={d.iso} className={(d.done ? 'done' : d.plan ? 'plan' : '') + (d.today ? ' today' : '')}>
      <span>{d.name}</span><i>{d.done ? <Icon name="check" /> : null}</i></div>)}</div>
    <div className="muted small fs-hero-s">{week}{tally.planned ? ' / ' + tally.planned : ''} {t('this week')} · {tn('{0} workout total', '{0} workouts total', total)}</div>
    {(info.best > 0 || info.freezes > 0) && <div className="muted small fs-hero-s"><StreakMeta info={info} /></div>}
    <StreakParty S={S} info={info} tally={tally} />
    {up && createPortal(<StreakUp S={S} step={up} onClose={() => setUp(null)} />, document.body)}
  </div>
}

/** Full screen for a moment: the flame bursts up, the old number burns away and the new one lands. */
export function StreakUp({ S, step, onClose }) {
  const still = reducedMotion(), [n, setN] = useState(still ? step.to : step.from)
  useEffect(() => {
    vibrate([20, 60, 40, 60, 90])
    const a = setTimeout(() => setN(step.to), still ? 0 : 1000), b = setTimeout(onClose, SHOW_MS)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" className={'fs-up' + (still ? ' still' : '')} onClick={onClose} aria-label={t('{0} week streak', step.to)}>
    <span className="fs-up-in" aria-hidden="true">
      <span className="fs-up-f">
        {!still && <><i className="rays" /><i className="ring" /><i className="ring b" /></>}
        <Flame S={S} lit />
        {!still && Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2 + (i % 3) * 0.1, d = 110 + (i * 37) % 90; return <i key={i} className="bit" style={{ '--x': Math.round(Math.cos(a) * d) + 'px', '--y': Math.round(Math.sin(a) * d - 30) + 'px', animationDelay: 1000 + (i % 5) * 35 + 'ms' }} /> })}
      </span>
      <b key={n} className={'fs-up-n' + (n === step.to ? ' new' : '')}>{n}</b>
      <span className="fs-up-t">{t('week streak')}!</span>
      <span className="fs-up-s">{step.to === 1 ? t('The fire is lit. Come back next week.') : t('Your fire keeps growing.')}</span>
    </span>
  </button>
}

// FitSmarter: the main screen's carousel: today in the middle, what you did this week to its left, the
// days ahead that have a plan to its right, smaller the further away; by name, no dates. Start begins that workout now; a tap on a day ahead changes that day.
// Part of this AGPL fork.
import { useNavigate } from 'react-router-dom'
import { effectiveRoutines, effectiveRoutineIds } from '../lib/history.js'
import { daySessionsStatus } from '../lib/day-sessions.js'
import { deriveSessionName } from '../lib/session-merge.js'
import { DAYN, isoOf } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { glyphOf } from '../lib/glyphs.js'
import { dayOverrideSheet, workoutDetailSheet } from '../sheets.jsx'
import { activitySheet } from '../components/ActivitySheet.jsx'
import { startOrPreview } from '../components/StartSheets.jsx'
import MiniBodyMap from '../components/MiniBodyMap.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { Children, useLayoutEffect, useRef } from 'react'
import './fitsmarter.css'

/** The cards: { iso, day, ids, routines, done } for today and the planned days of the next six. */
export function nextUp(S, now = new Date(), doneToday = null) {
  const out = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i)
    const iso = isoOf(d), day = i === 0 ? t('Today') : i === 1 ? t('Tomorrow') : t(DAYN[d.getDay()])
    if (i === 0) {
      const apart = daySessionsStatus(S, iso).filter(x => x.routines.length)
      if (apart.length > 1) { out.push(...apart.map(x => ({ iso, day, today: true, ids: x.ids, routines: x.routines, done: x.done }))); continue }
    }
    const routines = effectiveRoutines(S, iso)
    if (routines.length || i === 0) out.push({ iso, day, today: i === 0, ids: effectiveRoutineIds(S, iso), routines, done: i === 0 && !!doneToday })
  }
  return out
}

/** The cards beside the workout under way: today's own, when that is what is being trained, is left
 *  out, or it would show twice with a second Start. */
export function besideActive(list, a) {
  if (!a || a.editingWorkoutId || a.backfill) return list
  const on = (Array.isArray(a.routineIds) ? a.routineIds : [a.routineId]).filter(Boolean).map(String)
  return list.filter(x => !(x.today && !x.done && x.ids?.length && x.ids.every(id => on.includes(String(id)))))
}

/** The last workouts of the six days before today, the oldest first: { day, w }. */
export function justDone(S, now = new Date(), max = 3) {
  const days = new Map()
  for (let i = 1; i < 7; i++) { const d = new Date(now); d.setDate(now.getDate() - i); days.set(isoOf(d), i === 1 ? t('Yesterday') : t(DAYN[d.getDay()])) }
  return (S.workouts || []).filter(w => days.has(w.d)).slice(-max).map(w => ({ day: days.get(w.d), w }))
}

/** Slides its cards and tells each how far from the middle it is (--k, 0 to 1), for the CSS. */
function Carousel({ label, start, children }) {
  const box = useRef(null), raf = useRef(0)
  const paint = () => {
    raf.current = 0
    const el = box.current
    if (!el?.clientWidth) return
    const r = el.getBoundingClientRect(), mid = r.left + r.width / 2
    for (const c of el.children) { const x = c.offsetLeft - el.offsetLeft - Math.abs(el.scrollLeft) + c.offsetWidth / 2 + r.left; c.style.setProperty('--s', x > mid ? 1 : -1); c.style.setProperty('--k', Math.min(1, Math.abs(x - mid) / (c.offsetWidth || 1)).toFixed(3)) }
  }
  const n = Children.toArray(children).length
  useLayoutEffect(() => {
    const el = box.current, c = el?.children[start]
    if (c) el.scrollLeft = c.offsetLeft - el.offsetLeft - (el.clientWidth - c.offsetWidth) / 2
    paint()
    window.addEventListener('resize', paint)
    return () => { window.removeEventListener('resize', paint); cancelAnimationFrame(raf.current) }
  }, [n, start])
  return <div className="fs-car" ref={box} role="group" aria-label={label} onScroll={() => { raf.current ||= requestAnimationFrame(paint) }}>{children}</div>
}

export default function NextUp({ S, doneToday }) {
  const nav = useNavigate(), a = S.active, list = besideActive(nextUp(S, new Date(), doneToday), a), past = justDone(S)
  const routinesOf = w => (Array.isArray(w.routineIds) ? w.routineIds : [w.routineId]).map(id => S.routines.find(r => r.id === id)).filter(Boolean)
  return <Carousel label={t('Your next workouts')} start={past.length}>
    {past.map(({ day, w }) => <div key={w.id} className="fs-nx past" {...tappable(() => workoutDetailSheet(w))}>
      <div className="fs-nx-h"><span className="lrow-i" style={{ background: 'var(--surface-3)', color: 'var(--green)' }}><Icon name="checkCircle" /></span><div><small>{day}</small><b>{w.name}</b></div></div>
      <div className="fs-nx-m"><MiniBodyMap routines={routinesOf(w).length ? routinesOf(w) : [{ ex: w.entries || [] }]} body={S.body} /></div>
      <b className="fs-nx-ok">{t('Done')}</b>
    </div>)}
    {a && <div className="fs-nx live" {...tappable(() => nav('/workout'))}>
      <div className="fs-nx-h"><span className="lrow-i" style={{ background: 'var(--orange)' }}><Icon name={a.editingWorkoutId ? 'pencil' : 'play'} /></span><div><small>{t('Now')}</small><b>{a.name}</b></div></div>
      <div className="fs-nx-m">{a.entries?.length > 0 && <MiniBodyMap routines={routinesOf(a).length ? routinesOf(a) : [{ ex: a.entries }]} body={S.body} />}</div>
      <Button variant="primary" onClick={e => { e.stopPropagation(); nav('/workout') }}>{a.editingWorkoutId ? t('Edit') : t('Resume')}</Button>
    </div>}
    {list.map((x, i) => {
      const plan = x.routines.length > 0
      const name = plan ? deriveSessionName(x.routines.map(r => r.name)) : x.done ? doneToday?.name || t('Workout done') : t('Rest day')
      const start = e => { e?.stopPropagation?.(); if (a) nav('/workout'); else startOrPreview(x.ids) }
      const tint = x.done || !plan ? { background: 'var(--surface-3)', color: x.done ? 'var(--green)' : 'var(--label-2)' } : { background: 'var(--acc)' }
      return <div key={x.iso + i} className={'fs-nx' + (x.today ? ' today' : '')} data-tour={i ? undefined : 'today'}
        {...tappable(() => (x.done && doneToday?.activityId ? activitySheet({ id: doneToday.activityId }) : x.today && plan && !x.done ? start() : dayOverrideSheet(x.iso)))}>
        <div className="fs-nx-h">
          <span className="lrow-i" style={tint}><Icon name={x.done ? 'checkCircle' : plan ? glyphOf(x.routines[0].emoji) : 'moon'} /></span>
          <div><small>{x.day}</small><b>{name}</b></div>
        </div>
        <div className="fs-nx-m">{plan && <MiniBodyMap routines={x.routines} body={S.body} />}</div>
        {x.done && doneToday?.activityId ? <Button icon="plus" onClick={e => { e.stopPropagation(); activitySheet({ id: doneToday.activityId }) }}>{t('Add the exercises')}</Button>
          : x.done ? <b className="fs-nx-ok">{t('Done')}</b>
          : x.routines.some(r => r.ex.length) ? <Button variant={x.today ? 'primary' : 'tinted'} icon="play" onClick={start}>{t('Start')}</Button>
          : <Button icon="plus" onClick={e => { e.stopPropagation(); dayOverrideSheet(x.iso) }}>{t('Pick a workout')}</Button>}
      </div>
    })}
    <button type="button" className="fs-nx plan" onClick={() => nav('/plan/schedule')}><Icon name="calendar" /><b>{t('Weekly schedule')}</b></button>
  </Carousel>
}

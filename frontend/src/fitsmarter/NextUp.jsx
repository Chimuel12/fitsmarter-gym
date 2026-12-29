// FitSmarter: what to train next, as cards slid sideways: today first, then the days ahead that have
// a plan, by name, no dates. Start begins that workout now; a tap on a day ahead changes that day.
// Part of this AGPL fork.
import { useNavigate } from 'react-router-dom'
import { effectiveRoutines, effectiveRoutineIds } from '../lib/history.js'
import { daySessionsStatus } from '../lib/day-sessions.js'
import { deriveSessionName } from '../lib/session-merge.js'
import { DAYN, isoOf } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { glyphOf } from '../lib/glyphs.js'
import { dayOverrideSheet } from '../sheets.jsx'
import { startOrPreview } from '../components/StartSheets.jsx'
import MiniBodyMap from '../components/MiniBodyMap.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import SlideRow from './SlideRow.jsx'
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

export default function NextUp({ S, doneToday }) {
  const nav = useNavigate(), list = nextUp(S, new Date(), doneToday), a = S.active
  return <SlideRow label={t('Your next workouts')}>
    {a && <div className="fs-next live" {...tappable(() => nav('/workout'))}>
      <div className="fs-next-h"><span className="lrow-i" style={{ background: 'var(--orange)' }}><Icon name={a.editingWorkoutId ? 'pencil' : 'play'} /></span><div><small>{t('Now')}</small><b>{a.name}</b></div></div>
      <Button variant="primary" onClick={e => { e.stopPropagation(); nav('/workout') }}>{a.editingWorkoutId ? t('Edit') : t('Resume')}</Button>
    </div>}
    {list.map((x, i) => {
      const plan = x.routines.length > 0
      const name = plan ? deriveSessionName(x.routines.map(r => r.name)) : x.done ? doneToday?.name || t('Workout done') : t('Rest day')
      const start = e => { e?.stopPropagation?.(); if (a) nav('/workout'); else startOrPreview(x.ids) }
      const tint = x.done || !plan ? { background: 'var(--surface-3)', color: x.done ? 'var(--green)' : 'var(--label-2)' } : { background: 'var(--acc)' }
      return <div key={x.iso + i} className={'fs-next' + (x.today ? ' today' : '')} data-tour={i ? undefined : 'today'}
        {...tappable(() => (x.today && plan && !x.done ? start() : dayOverrideSheet(x.iso)))}>
        <div className="fs-next-h">
          <span className="lrow-i" style={tint}><Icon name={x.done ? 'checkCircle' : plan ? glyphOf(x.routines[0].emoji) : 'moon'} /></span>
          <div><small>{x.day}</small><b>{name}</b></div>
        </div>
        <div className="fs-next-m">{plan && <MiniBodyMap routines={x.routines} body={S.body} />}</div>
        {x.done ? <b className="fs-next-ok">{t('Done')}</b>
          : x.routines.some(r => r.ex.length) ? <Button variant={x.today ? 'primary' : 'tinted'} icon="play" onClick={start}>{t('Start')}</Button>
          : <Button icon="plus" onClick={e => { e.stopPropagation(); dayOverrideSheet(x.iso) }}>{t('Pick a workout')}</Button>}
      </div>
    })}
    <button type="button" className="fs-next plan" onClick={() => nav('/plan/schedule')}><Icon name="calendar" /><b>{t('Weekly schedule')}</b></button>
  </SlideRow>
}

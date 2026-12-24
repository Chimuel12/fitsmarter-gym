// FitSmarter: Workout → Explore. The ready-made plans (lib/starter.js), the programmes and the
// Coach in one place: gym plans as cards, plans for away from the gym as tiles. Choosing one
// loads it the way the starter-plan sheet does (sheets.jsx chooseStarterPlan), fitted to the
// active equipment profile when there is one.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'
import { chooseStarterPlan, starterPlanCopy } from '../sheets.jsx'
import { starterPlanOptions, AWAY_PLANS } from '../lib/starter.js'
import { activeProfile } from '../lib/equipment.js'
import { isOn } from '../lib/modules.js'
import { coachAvailable } from '../lib/coach.js'
import { DEMO } from '../lib/demo.js'
import { MOBILE } from '../lib/mobile.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { markSvg } from './mark.js'

// The words on each gym plan's card, in the app's own type. Kept as plain t() calls so every
// language gets them.
const ART = {
  ppl: () => [t('Push'), t('Pull'), t('Legs')],
  'upper-lower': () => [t('Upper'), t('Lower')],
  'full-body': () => [t('Full'), t('Body')],
  '5x5': () => ['5×5'],
}
const AWAY_ICON = { 'home-bw': 'house', dumbbells: 'dumbbell', bands: 'stretch', hotel: 'bed' }
const MARK = markSvg('fs-art-mark')

export default function Explore() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const config = useStore(s => s.config)
  const user = useStore(s => s.user)
  const coachMode = useStore(s => s.coachLocal?.mode)
  const [days, setDays] = useState(0)
  const showCoach = isOn(S, 'coach') && coachAvailable(config, user, { demo: DEMO, mobile: MOBILE, coachMode })
  const fit = activeProfile(S) || null
  const plans = starterPlanOptions()
  const gym = plans.filter(o => !AWAY_PLANS.includes(o.id) && (!days || o.days === days))
  const away = plans.filter(o => AWAY_PLANS.includes(o.id) && (!days || o.days === days))
  const counts = [...new Set(plans.map(o => o.days))].sort()
  const pick = id => chooseStarterPlan(id, fit)

  return <div className="narrow fs-explore">
    <div className="hdr fs-subhdr">
      <button className="iconbtn" onClick={() => nav('/plan')} aria-label={t('Back')} title={t('Back')}><Icon name="chevronLeft" /></button>
      <div className="grow"><h1>{t('Explore')}</h1>{fit && <div className="sub">{t('Fitted to “{0}”', fit.name)}</div>}</div>
    </div>

    <div className="fs-chips" role="group" aria-label={t('Days per week')}>
      <button type="button" className={'chip nocap' + (!days ? ' on' : '')} aria-pressed={!days} onClick={() => setDays(0)}>{t('All')}</button>
      {counts.map(n => <button key={n} type="button" className={'chip nocap' + (days === n ? ' on' : '')} aria-pressed={days === n} onClick={() => setDays(n)}>{t('{0} days per week', n)}</button>)}
    </div>

    {gym.length > 0 && <>
      <div className="fs-sec"><h2>{t('Plans')}</h2></div>
      <div className="fs-cards">{gym.map(({ id, days: n }) => {
        const { name, about } = starterPlanCopy(id)
        return <div key={id} className="card fs-prog" data-plan={id} {...tappable(() => pick(id))}>
          <div className="fs-art" aria-hidden="true">{(ART[id]?.() || [name]).map((w, i) => i % 2 ? <b key={i}>{w}</b> : <span key={i}>{w}</span>)}<i dangerouslySetInnerHTML={{ __html: MARK }} /></div>
          <div className="grow"><div className="fs-prog-t">{name}</div><div className="fs-prog-s">{t('{0} days per week', n)} · {about}</div></div>
          <Icon name="chevronRight" className="chev" />
        </div>
      })}</div>
    </>}

    <div className="fs-cards" style={{ marginTop: 12 }}>
      {showCoach && <div className="card fs-promo" {...tappable(() => nav('/coach'))}>
        <div className="grow"><div className="fs-promo-t">{t('Coach')}</div><div className="fs-prog-s">{t('A programme built around your goals.')}</div><span className="fs-promo-go">{t('Explore now')} ›</span></div>
        <i className="fs-promo-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: MARK }} />
      </div>}
      <div className="card fs-promo" {...tappable(() => nav('/plan/programmes'))}>
        <div className="grow"><div className="fs-promo-t">{t('Programmes')}</div><div className="fs-prog-s">{t('Your routines as a block of weeks, with starter programmes to try.')}</div><span className="fs-promo-go">{t('Explore now')} ›</span></div>
        <Icon name="calendar" className="fs-promo-ic" />
      </div>
    </div>

    {away.length > 0 && <>
      <div className="fs-sec"><h2>{t('Away from the gym')}</h2></div>
      <div className="fs-grid2">{away.map(({ id }) => {
        const { name, about } = starterPlanCopy(id)
        return <button key={id} type="button" className="fs-tile" data-plan={id} title={about} onClick={() => pick(id)}>
          <span>{name}</span><span className="fs-wbtn-i"><Icon name={AWAY_ICON[id] || 'dumbbell'} /></span>
        </button>
      })}</div>
    </>}
  </div>
}

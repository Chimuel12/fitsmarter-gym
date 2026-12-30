// FitSmarter: people who log their workouts in another gym app (2.16.4; asked in the first start and
// kept in Settings since 2.17, no longer on Home). The sessions reach this phone's Health Connect
// (Apple Health on iPhone) and come in by themselves whenever FitSmarter opens (lib/health-sync.js).
// Part of this AGPL fork.
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { enableRead } from '../lib/health-sync.js'
import { gymAppOf, searchGymApps, requestAppMail, GYM_APPS } from '../lib/gym-apps.js'
import { AppLogo, useAppIcons } from './logos.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import Icon from '../components/Icon.jsx'
import { Button, Row, SearchField } from '../components/ui.jsx'

const isIos = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'ios'

/** "Search your app": the ten gym apps, a search, and a mail asking for one that is missing. */
function GymAppPicker({ current, pick, close }) {
  const [q, setQ] = useState('')
  const icons = useAppIcons(GYM_APPS)
  // the ones on this phone first
  const list = searchGymApps(q).slice().sort((a, b) => Number(!!icons[b.android]) - Number(!!icons[a.android]))
  return <>
    <h3>{t('Search your app')}</h3>
    <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder={t('Search your app')} aria-label={t('Search your app')} />
    <div className="list" style={{ marginTop: 10 }}>
      {list.map(a => <div key={a.id} className="item" {...tappable(() => { close(); pick(a) })}>
        <AppLogo app={a} src={icons[a.android]} />
        <div className="grow"><div className="tt">{a.name}</div></div>
        <Icon name={current?.id === a.id ? 'checkCircle' : 'chevronRight'} className="chev" />
      </div>)}
      <div className="item" {...tappable(() => { try { window.open(requestAppMail(q), '_blank') } catch { /* no mail app */ } })}>
        <span className="lrow-i" aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 8, fontSize: 19 }}><Icon name="plus" /></span>
        <div className="grow"><div className="tt">{q.trim() && !list.length ? t('Request {0}', q.trim()) : t('Request another app')}</div></div>
        <Icon name="chevronRight" className="chev" />
      </div>
    </div>
  </>
}

/** Picks the app: reads its gym sessions (asks only for the permissions still missing), then keeps
 *  the choice. `after(ok)` once it is settled; with no permission nothing is switched on. */
function useGymApp(after) {
  const update = useStore(st => st.update)
  const app = useStore(st => gymAppOf(st.S))
  const [busy, setBusy] = useState(false)
  const toast = (m, ms = 8000) => useUI.getState().toast?.(m, { ms })
  const pick = async a => {
    setBusy(true)
    let ok = false
    try {
      const r = await enableRead('gym', () => useStore.getState().S)
      ok = r.ok
      if (ok) {
        update(s => { s.gymApp = a.id; s.activityStreak = true })   // its sessions are the training: they keep the streak
        toast(isIos() ? t('Linked. In {0}, turn on Apple Health too.', a.name)
          : a.hc === false ? t('Linked, but {0} does not say it works with Health Connect, so its workouts may not show up here.', a.name)
          : t('Linked. In {0}, turn on Health Connect too.', a.name))
      } else toast(isIos() ? t('Allow Apple Health so your gym sessions can come in.') : t('Allow Health Connect so your gym sessions can come in.'))
    } catch { toast(t('Could not read the gym sessions')) } finally { setBusy(false) }
    after?.(ok)
  }
  const choose = () => useUI.getState().openSheet(close => <GymAppPicker current={app} pick={pick} close={close} />)
  return { app, busy, choose, off: () => update(s => { s.gymApp = false }) }
}

/** The step of the first start: where do you log your workouts? */
export function GymAppStep({ next }) {
  const g = useGymApp(ok => { if (ok) next() })
  return <div className="narrow fs-gymstep">
    <div className="fs-gymstep-i"><Icon name="dumbbell" /></div>
    <h1 className="t-large">{t('Where do you log your workouts?')}</h1>
    <p className="muted">{isIos() ? t('If your gym app saves its workouts to Apple Health, they show up here by themselves.') : t('If your gym app saves its workouts to Health Connect, they show up here by themselves.')}</p>
    <Button variant="primary" disabled={g.busy} onClick={next}>{t('In FitSmarter')}</Button>
    <Button disabled={g.busy} onClick={g.choose}>{g.busy ? t('Connecting…') : t('In another gym app')}</Button>
    <p className="dim small">{t('You can change it anytime in Settings.')}</p>
  </div>
}

/** The same choice in Settings. */
export function GymAppRow() {
  const g = useGymApp()
  const open = () => useUI.getState().openSheet(close => <div className="fs-sheet">
    <h2>{g.app.name}</h2>
    <p className="muted">{!isIos() && g.app.hc === false
      ? t('{0} does not say it works with Health Connect, so its workouts may not show up here.', g.app.name)
      : t('Workouts you log there show up in History when you open FitSmarter.')}</p>
    <Button onClick={() => { close(); g.choose() }}>{t('Choose another app')}</Button>
    <div style={{ height: 10 }} />
    <Button onClick={() => { close(); g.off() }}>{t('Stop using it')}</Button>
  </div>)
  return <Row icon="dumbbell" iconTint="var(--acc)" title={t('Other gym app')} value={g.busy ? t('Connecting…') : g.app ? g.app.name : t('None')} accessory="chevron"
    onClick={() => { if (!g.busy) (g.app ? open : g.choose)() }} className="sp-root-row" />
}

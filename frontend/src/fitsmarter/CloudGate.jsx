// FitSmarter: your first workout is saved in your own cloud. A new user (nothing logged yet, no
// cloud connected) who starts a workout is asked to connect Google Drive, OneDrive or iCloud first, so a cleared
// browser, a lost phone or a second device never costs the progress. Connecting also brings back
// what an earlier install already saved there. The only other way out is to cancel the workout.
// On the iPhone there is also "Not now": Apple wants an app to work without signing in to anything
// (App Review Guideline 5.1.1(v)), and the store page says no account is needed.
import { HOME } from '../lib/home-route.js'
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { readCfg, connectCloud, PROVIDERS } from './cloud.js'
import { IOS_APP } from './Compete.jsx'

const SKIP = 'fs_cloud_later'
const readSkip = () => { try { return localStorage.getItem(SKIP) === '1' } catch { return false } }

/** True when this state starts a first workout with no cloud behind it, and "Not now" was never said. */
export const needsCloud = (S, cfg = readCfg(), skipped = readSkip()) =>
  !skipped && !!S?.active && !S.active.backfill && !S.active.editingWorkoutId && !(S.workouts || []).length && !cfg.on

export function CloudSheet({ close, cancel, later }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const connect = id => {
    setBusy(true); setErr('')
    connectCloud(id).then(() => close(), e => { setBusy(false); setErr(e?.code === 'cancelled' && !(e?.message && e.message !== 'cancelled') ? '' : e?.message || t('The cloud did not answer. Try again.')) })
  }
  return <div className="fs-sheet fs-cloud">
    <div className="fs-cloud-icon" aria-hidden="true">☁️</div>
    <h2>{t('Save your workouts in your cloud')}</h2>
    <p>{t('Before your first workout, connect your cloud. Every workout is saved there, so clearing the browser, losing your phone or switching devices never loses your progress, and your phone and computer show the same history.')}</p>
    <p className="fs-small fs-muted">{t('FitSmarter only sees its own folder in your cloud, nothing else. If you used FitSmarter before, your history comes back.')}</p>
    {err && <p className="fs-cloud-err" role="alert">{err}</p>}
    {PROVIDERS.icloud.available() && <button className="btn fs-primary fs-full" disabled={busy} onClick={() => connect('icloud')}>{busy ? t('Connecting…') : t('Continue with iCloud')}</button>}
    {!IOS_APP && <button className="btn fs-primary fs-full" disabled={busy} onClick={() => connect('google')}>{busy ? t('Connecting…') : t('Continue with Google')}</button>}
    {PROVIDERS.microsoft.available() && <button className="btn fs-primary fs-full" disabled={busy} onClick={() => connect('microsoft')}>{busy ? t('Connecting…') : t('Continue with Microsoft')}</button>}
    {later && <button className="btn fs-full" disabled={busy} onClick={later}>{t('Not now')}</button>}
    <button className="btn fs-full" disabled={busy} onClick={cancel}>{t('Cancel this workout')}</button>
  </div>
}

let watching = false, open = false
/** Watches for a first workout without a cloud and asks to connect before it goes on. */
export function watchFirstWorkout({ useStore, useUI, navigate }) {
  if (watching) return
  watching = true
  const check = () => {
    const st = useStore.getState()
    if (open || st.tourSandbox || !needsCloud(st.S)) return
    open = true
    const done = () => { open = false }
    useUI.getState().openSheet(close => <CloudSheet
      close={() => { done(); close() }}
      later={IOS_APP ? () => { try { localStorage.setItem(SKIP, '1') } catch { /* asked again next time */ } done(); close() } : null}
      cancel={() => { done(); close(); useStore.getState().update(s => { s.active = null }); useUI.getState().stopRest?.(); navigate(HOME) }} />,
    { kind: 'center', locked: true })
  }
  check()
  useStore.subscribe(check)
}

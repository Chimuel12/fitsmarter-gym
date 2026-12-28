// FitSmarter: "Connect Google Health", one button for everything the phone's health store can share
// with FitSmarter and back (Settings → Cloud & AI, and the tour). On Android the way in and out is
// Health Connect, which Google Health and the other health apps read and write; on iPhone it is
// Apple Health. The single switches stay in Settings → Integrations. Part of this AGPL fork.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { healthStatus, loadHealth, onHealthChange, connectHealth, healthOn, openHealthConnect } from '../lib/health-sync.js'
import './fitsmarter.css'

/** { ready, ios, status, on }: `status` 'available', 'update', 'missing' or 'unsupported'. */
export function useHealthLink() {
  const [s, set] = useState({ ready: false, ios: false, status: 'unsupported', on: false })
  useEffect(() => {
    let live = true
    const read = () => Promise.all([healthStatus(), loadHealth()])
      .then(([st, h]) => live && set({ ready: true, ios: st.platform === 'ios', status: st.status, on: healthOn(h) }))
      .catch(() => live && set(x => ({ ...x, ready: true })))
    read()
    const off = onHealthChange(h => live && set(x => ({ ...x, on: healthOn(h) })))
    return () => { live = false; off?.() }
  }, [])
  return s
}
export const healthName = ios => (ios ? t('Apple Health') : t('Google Health'))

export function HealthButton({ s, onDone, className = 'btn fs-full fs-primary' }) {
  const [busy, setBusy] = useState(false)
  const toast = (m, ms = 9000) => useUI.getState().toast?.(m, { ms })
  const tap = async () => {
    if (s.status !== 'available') { openHealthConnect().catch(() => {}); return }
    setBusy(true)
    try {
      const r = await connectHealth(() => useStore.getState().S)
      if (r.ok) { toast(t('{0} is connected', healthName(s.ios)), 5000); onDone?.() }
      else toast(s.ios ? t('Nothing was allowed. You can change it in Apple Health.') : t('Nothing was allowed. Allow FitSmarter in Health Connect, then tap Connect again.'))
    } catch { toast(t('Could not connect. Try again.')) } finally { setBusy(false) }
  }
  return <button type="button" className={className} disabled={busy} onClick={tap}>
    {busy ? t('Connecting…') : s.status === 'update' ? t('Update Health Connect') : s.status === 'missing' ? t('Get Health Connect') : t('Connect')}
  </button>
}

/** The card in Settings → Cloud & AI. Nothing where the phone has no health store. */
export function HealthCard() {
  const s = useHealthLink(), nav = useNavigate()
  if (!s.ready || s.status === 'unsupported') return null
  return <div className={'card fs-drive' + (s.on ? ' fs-linked' : '')}>
    <h3 style={{ margin: 0 }}>{t('Health')}</h3>
    {s.on
      ? <button type="button" className="fs-linkrow" onClick={() => nav(s.ios ? '/settings/apple-health' : '/settings/health-connect')}><span>{healthName(s.ios)}</span><b className="fs-good">{t('Connected')}</b></button>
      : <><p className="fs-muted">{s.ios
        ? t('Your workouts, weight, heart rate and sleep, shared with Apple Health.')
        : t('Your workouts, weight, heart rate and sleep, shared with Google Health through Health Connect.')}</p>
      <HealthButton s={s} /></>}
  </div>
}

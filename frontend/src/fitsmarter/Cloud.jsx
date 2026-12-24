// FitSmarter: Settings → Cloud & AI. Your data in your own cloud (Google Drive or OneDrive), and
// any AI you use reading and changing it. Part of this AGPL fork.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { copyText } from '../lib/clipboard.js'
import { IOS_APP } from './Compete.jsx'
import { cloudState, onCloud, connectCloud, cancelConnect, disconnectCloud, chooseFolder, syncNow, PROVIDERS } from './cloud.js'
import { AI_URL, turnOn, turnOff, pairCode } from './ai-connector.js'
import { calState, onCal, connectCalendar, disconnectCalendar, syncCalendar, calAvailable } from './calendar-sync.js'
import { preferredCalendar } from './calendar-events.js'
import './fitsmarter.css'

const toast = (m, o) => { try { useUI.getState().toast?.(m, o) } catch { /* */ } }
const when = ts => {
  if (!ts) return t('Not yet')
  const m = Math.round((Date.now() - ts) / 6e4)
  return m < 1 ? t('Just now') : m < 60 ? t('{0} min ago', m) : new Date(ts).toLocaleString()
}
const fail = e => toast(e?.code === 'cancelled' || e?.code === 'auth/popup-closed-by-user'
  ? (e?.message && e.message !== 'cancelled' ? e.message : t('The sign-in was closed. Try again.'))
  : e?.message || t('Sync failed'), { ms: 15000 })

export function useCloud() {
  const [s, set] = useState(cloudState)
  useEffect(() => onCloud(() => set(cloudState())), [])
  return s
}

/* What the last connection did, step by step: a screenshot of it says where it stopped. */
function Steps({ log }) {
  if (!log?.length) return null
  return <pre className="fs-small fs-muted" style={{ whiteSpace: 'pre-wrap', fontSize: 11, marginTop: 12, userSelect: 'text' }}>{log.join('\n')}</pre>
}
function CloudCard({ s }) {
  const google = !IOS_APP, microsoft = PROVIDERS.microsoft.available()
  if (!s.on) return <div className="card fs-drive">
    <p className="fs-muted">{t('Connect your cloud and FitSmarter keeps a copy of all your data in a folder there, and keeps every phone and browser with your account in sync. It sees only its own folder, never the rest of your files.')}</p>
    {google && <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCloud('google').catch(fail)}>{s.busy ? t('Connecting…') : t('Continue with Google')}</button>}
    {microsoft && <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCloud('microsoft').catch(fail)}>{s.busy ? t('Connecting…') : t('Continue with Microsoft')}</button>}
    {!google && !microsoft && <p className="fs-muted">{t('On iPhone, open FitSmarter in Safari to use Google Drive sync: chimuel12.github.io/fitsmarter-gym')}</p>}
    {s.busy && <button className="btn fs-full" onClick={cancelConnect}>{t('Cancel')}</button>}
    <Steps log={s.log} />
  </div>
  return <div className="card fs-drive">
    <div className="fs-kv"><span>{t('Cloud')}</span><b>{s.label}</b></div>
    <div className="fs-kv"><span>{t('Account')}</span><b>{s.email || '–'}</b></div>
    <div className="fs-kv"><span>{t('Folder')}</span>{s.folderUrl
      ? <a href={s.folderUrl} target="_blank" rel="noopener noreferrer"><b>{s.folderName || 'FitSmarter'}</b></a>
      : <b>{s.folderName || 'FitSmarter'}</b>}</div>
    <div className="fs-kv"><span>{t('Last sync')}</span><b>{s.busy ? t('Syncing…') : when(s.last)}</b></div>
    {s.error && <p className="fs-small fs-warn">{s.error === 'tap' ? t('Tap Sync now to reconnect {0}.', s.label) : s.error}</p>}
    <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => syncNow({ interactive: true }).then(() => toast(t('Synced'))).catch(fail)}>{t('Sync now')}</button>
    <div className="fs-two">
      {!MOBILE && s.provider === 'google' && <button className="btn" disabled={s.busy} onClick={() => chooseFolder().catch(fail)}>{t('Change folder')}</button>}
      <button className="btn fs-danger" onClick={disconnectCloud}>{t('Disconnect')}</button>
    </div>
    {s.error && <Steps log={s.log} />}
    <p className="fs-small fs-muted">{t('Syncs on its own when you open the app and after each change.')}</p>
  </div>
}

/* Gemini, Claude or ChatGPT as a connector: "add sled hack squat to today's workout" and it is there.
 * Three buttons: the address to add in the AI app, the sign-in code to type there, and Try again,
 * which forgets the old connection and makes a new one (a new link and a new code). */
function ConnectorCard() {
  const [busy, setBusy] = useState(false), [code, setCode] = useState(null), [now, setNow] = useState(Date.now())
  useEffect(() => { if (!code) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [code])
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0
  const copied = async text => toast(await copyText(text) ? t('Copied') : t('Could not copy.'))
  const fresh = async make => {
    setBusy(true)
    try { const c = await make(); setCode(c); setNow(Date.now()); await copied(c.code) } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const copyCode = () => (code && left > 0 ? copied(code.code) : fresh(pairCode))
  const retry = () => { setCode(null); fresh(async () => { await turnOff(); await turnOn(); return pairCode() }) }
  return <div className="card fs-drive fs-connector">
    <h3 style={{ margin: 0 }}>{t('Connect an AI')}</h3>
    {code && left > 0 && <div style={{ textAlign: 'center' }}>
      <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 34, fontWeight: 700, letterSpacing: 4, margin: '6px 0' }}>{code.code}</div>
      <div className="fs-small fs-muted">{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</div>
    </div>}
    <button className="btn fs-full" onClick={() => copied(`${AI_URL}/mcp`)}>{t('Copy connector address')}</button>
    <button className="btn fs-full fs-primary" disabled={busy} onClick={copyCode}>{busy ? t('Connecting…') : t('Copy sign-in code')}</button>
    <button className="btn fs-full" disabled={busy} onClick={retry}>{t('Try again')}</button>
  </div>
}

/* Your plan and workouts in Google Calendar or Outlook: a calendar of its own, "FitSmarter",
 * kept in sync by itself (calendar-sync.js). One button, for the calendar the user already uses
 * (calendar-events.js preferredCalendar); the other one is a small link under it. */
const CAL_NAME = { google: () => t('Google Calendar'), microsoft: () => t('Outlook') }
function CalendarCard({ cloud }) {
  const [s, set] = useState(calState)
  const [pick, setPick] = useState(null)
  useEffect(() => onCal(() => set(calState())), [])
  const can = { google: !IOS_APP, microsoft: calAvailable('microsoft') }
  const best = preferredCalendar({ last: s.last, cloud: cloud.provider, email: cloud.email, ios: IOS_APP, can })
  const id = pick && can[pick] ? pick : best
  const other = id === 'google' ? 'microsoft' : 'google'
  if (!id) return null
  if (!s.on) return <div className="card fs-drive fs-cal">
    <h3 style={{ margin: 0 }}>{t('Calendar')}</h3>
    <p className="fs-muted">{t('Your plan and workouts in {0}, in a calendar called FitSmarter. It keeps itself up to date.', CAL_NAME[id]())}</p>
    <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCalendar(id).then(() => toast(t('Synced'))).catch(fail)}>{s.busy ? t('Connecting…') : t('Add to {0}', CAL_NAME[id]())}</button>
    {can[other] && !s.busy && <button className="fs-textlink" onClick={() => setPick(other)}>{t('Use {0} instead', CAL_NAME[other]())}</button>}
  </div>
  const name = CAL_NAME[s.provider]?.() || s.label
  return <div className="card fs-drive fs-cal">
    <h3 style={{ margin: 0 }}>{t('Calendar')}</h3>
    <div className="fs-kv"><span>{name}</span><b>{s.busy ? t('Syncing…') : when(s.last)}</b></div>
    {s.error && <p className="fs-small fs-warn">{s.error === 'tap' ? t('Tap Sync now to reconnect {0}.', name) : s.error}</p>}
    <div className="fs-two">
      <button className="btn fs-primary" disabled={s.busy} onClick={() => syncCalendar({ interactive: true }).then(() => toast(t('Synced'))).catch(fail)}>{t('Sync now')}</button>
      <button className="btn" disabled={s.busy} onClick={() => { if (confirm(t('Turn off the calendar? The FitSmarter events are taken out of {0}.', name))) disconnectCalendar({ clear: true }).catch(fail) }}>{t('Turn off')}</button>
    </div>
  </div>
}

export default function Cloud() {
  const s = useCloud(), nav = useNavigate()
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 30e3); return () => clearInterval(i) }, [])
  return <div className="narrow">
    <div className="sp-nav"><button className="sp-back" onClick={() => nav('/settings')}><span>‹ {t('Settings')}</span></button></div>
    <div className="hdr"><div style={{ flex: 1 }}><h1>{t('Cloud & AI')}</h1><div className="sub">{t('Your data, in your own cloud, on every device')}</div></div></div>
    <CloudCard s={s} />
    <CalendarCard cloud={s} />
    <ConnectorCard />
  </div>
}

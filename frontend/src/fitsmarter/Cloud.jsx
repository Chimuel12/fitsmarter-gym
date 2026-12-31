// FitSmarter: Settings → Cloud & AI. Your data in your own cloud (Google Drive, OneDrive or iCloud), and
// any AI you use reading and changing it. Part of this AGPL fork.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { confirmSheet } from '../sheets.jsx'
import { MOBILE } from '../lib/mobile.js'
import { copyText } from '../lib/clipboard.js'
import { IOS_APP } from './Compete.jsx'
import { cloudState, onCloud, connectCloud, cancelConnect, disconnectCloud, chooseFolder, syncNow, PROVIDERS } from './cloud.js'
import { AI_URL, allowShare, turnOn, turnOff, pairCode, linkState, onLink, checkConnected } from './ai-connector.js'
import { AiList, askShare } from './AiConnect.jsx'
import { HealthCard } from './HealthLink.jsx'
import { calState, onCal, connectCalendar, disconnectCalendar, syncCalendar, calAvailable } from './calendar-sync.js'
import { preferredCalendar } from './calendar-events.js'
import './fitsmarter.css'

const toast = (m, o) => { try { useUI.getState().toast?.(m, o) } catch { /* */ } }
const fail = e => toast(e?.code === 'cancelled' || e?.code === 'auth/popup-closed-by-user'
  ? (e?.message && e.message !== 'cancelled' ? e.message : t('The sign-in was closed. Try again.'))
  : e?.message || t('Sync failed'), { ms: 15000 })

export function useCloud() {
  const [s, set] = useState(cloudState)
  useEffect(() => onCloud(() => set(cloudState())), [])
  return s
}

/* "Connected" and "Synced" in green; anything else in plain words. */
const Good = ({ children }) => <b className="fs-good">{children}</b>
const Link = ({ s }) => (s.error === 'tap' ? <b className="fs-warn">{t('Sign in again')}</b> : <Good>{t('Connected')}</Good>)
const SyncState = ({ s }) => (s.busy ? <b>{t('Syncing…')}</b> : s.error ? <b className="fs-warn">{t('Not synced')}</b> : s.last ? <Good>{t('Synced')}</Good> : <b>{t('Not yet')}</b>)
/* A connected service: its name and "Connected", nothing else. A tap opens what can be changed;
 * only a connection that needs the user says so on the card. */
function Linked({ title, name, s, again, sheet: Sheet }) {
  return <div className="card fs-drive fs-linked">
    {title && <h3 style={{ margin: 0 }}>{title}</h3>}
    <button type="button" className="fs-linkrow" aria-haspopup="dialog" onClick={() => useUI.getState().openSheet(close => <Sheet close={close} />)}><span>{name}</span><Link s={s} /></button>
    {s.error && !s.busy && <button className="btn fs-full fs-primary" onClick={again}>{s.error === 'tap' ? t('Sign in again') : t('Try again')}</button>}
  </div>
}
function CloudSheet({ close }) {
  const s = useCloud(), own = !PROVIDERS[s.provider]?.phoneAccount   // iCloud: the phone's account, no folder to open
  return <div className="fs-sheet fs-drive">
    <h2>{s.label}</h2>
    {own && <div className="fs-kv"><span>{t('Account')}</span><b>{s.email || '–'}</b></div>}
    {own && <div className="fs-kv"><span>{t('Folder')}</span>{s.folderUrl
      ? <a href={s.folderUrl} target="_blank" rel="noopener noreferrer"><b>{s.folderName || 'FitSmarter'}</b></a>
      : <b>{s.folderName || 'FitSmarter'}</b>}</div>}
    <div className="fs-kv"><span>{t('Sync')}</span><SyncState s={s} /></div>
    {s.error && s.error !== 'tap' && <p className="fs-small fs-warn">{s.error}</p>}
    <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => syncNow({ interactive: true }).then(() => toast(t('Synced'))).catch(fail)}>{t('Sync now')}</button>
    <div className="fs-two">
      {own && <button className="btn" disabled={s.busy} onClick={() => connectCloud(s.provider).then(at => at && toast(t('Synced'))).catch(fail)}>{t('Change account')}</button>}
      <button className="btn fs-danger" onClick={() => { close(); disconnectCloud() }}>{t('Disconnect')}</button>
    </div>
    {!MOBILE && s.provider === 'google' && <button className="fs-textlink" disabled={s.busy} onClick={() => chooseFolder().catch(fail)}>{t('Change folder')}</button>}
  </div>
}
function useCal() {
  const [s, set] = useState(calState)
  useEffect(() => onCal(() => set(calState())), [])
  return s
}
function CalendarSheet({ close }) {
  const s = useCal(), name = CAL_NAME[s.provider]?.() || s.label
  return <div className="fs-sheet fs-drive">
    <h2>{name}</h2>
    {s.email && <div className="fs-kv"><span>{t('Account')}</span><b>{s.email}</b></div>}
    <div className="fs-kv"><span>{t('Sync')}</span><SyncState s={s} /></div>
    {s.error && s.error !== 'tap' && <p className="fs-small fs-warn">{s.error}</p>}
    <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => syncCalendar({ interactive: true }).then(() => toast(t('Synced'))).catch(fail)}>{t('Sync now')}</button>
    <div className="fs-two">
      <button className="btn" disabled={s.busy} onClick={() => connectCalendar(s.provider).then(() => toast(t('Synced'))).catch(fail)}>{t('Change account')}</button>
      <button className="btn fs-danger" disabled={s.busy} onClick={() => { if (confirm(t('Turn off the calendar? The FitSmarter events are taken out of {0}.', name))) { close(); disconnectCalendar({ clear: true }).catch(fail) } }}>{t('Turn off')}</button>
    </div>
  </div>
}
function CloudCard({ s }) {
  const google = !IOS_APP, microsoft = PROVIDERS.microsoft.available(), icloud = PROVIDERS.icloud.available()
  if (!s.on) return <div className="card fs-drive">
    <p className="fs-muted">{t('Connect your cloud and FitSmarter keeps a copy of all your data in a folder there, and keeps every phone and browser with your account in sync. It sees only its own folder, never the rest of your files.')}</p>
    {icloud && <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCloud('icloud').catch(fail)}>{s.busy ? t('Connecting…') : t('Continue with iCloud')}</button>}
    {google && <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCloud('google').catch(fail)}>{s.busy ? t('Connecting…') : t('Continue with Google')}</button>}
    {microsoft && <button className="btn fs-full fs-primary" disabled={s.busy} onClick={() => connectCloud('microsoft').catch(fail)}>{s.busy ? t('Connecting…') : t('Continue with Microsoft')}</button>}
    {!google && !microsoft && !icloud && <p className="fs-muted">{t('On iPhone, open FitSmarter in Safari to use Google Drive sync: chimuel12.github.io/fitsmarter-gym')}</p>}
    {s.busy && <button className="btn fs-full" onClick={cancelConnect}>{t('Cancel')}</button>}
  </div>
  return <Linked name={s.label} s={s} sheet={CloudSheet} again={() => syncNow({ interactive: true }).catch(fail)} />
}

/* Gemini, ChatGPT or Claude as a connector: "add sled hack squat to today's workout" and it is there.
 * One row each (AiConnect.jsx): a tap opens that AI with everything filled in, and the row says
 * Connected once it is. */
function ConnectorCard() {
  const on = useSyncExternalStore(onLink, () => linkState().on)
  const link = useSyncExternalStore(onLink, () => linkState().connected)
  const named = useSyncExternalStore(onLink, () => linkState().appKey)
  return <div className="card fs-drive fs-connector">
    <h3 style={{ margin: 0 }}>{t('Connect an AI')}</h3>
    {link && !named && <div className="fs-ai-ok"><Good>{t('Connected')}</Good></div>}
    <AiList />
    {on && <button className="btn fs-full" onClick={() => confirmSheet({ title: t('Stop sharing?'), message: t('The copy on the connector is deleted and every connected AI loses access, on all your devices.'), confirmText: t('Stop sharing'), danger: true,
      onConfirm: () => turnOff().then(() => toast(t('Stopped. The copy is deleted and nothing more is sent to an AI.')), fail) })}>{t('Stop sharing')}</button>}
  </div>
}
/** The way by hand, for any other AI app or another computer (Settings → About & updates): the
 *  address to add there and the sign-in code to type. Start over forgets the old connections and
 *  makes a new link. */
export const byHandSheet = () => useUI.getState().openSheet(() => <div className="fs-sheet fs-drive"><h2>{t('Sign-in code for an AI')}</h2><ByHand /></div>)
function ByHand() {
  const [busy, setBusy] = useState(false), [code, setCode] = useState(null), [now, setNow] = useState(Date.now())
  useEffect(() => { if (!code) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [code])
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0
  // while a code is out, notice the AI signing in with it
  useEffect(() => {
    if (!code) return
    const i = setInterval(async () => {
      if (Date.now() > code.expires) return clearInterval(i)
      if (await checkConnected({ since: code.at })) { clearInterval(i); setCode(null); toast(t('Connected')) }
    }, 3000)
    return () => clearInterval(i)
  }, [code])
  const copied = async text => toast(await copyText(text) ? t('Copied') : t('Could not copy.'))
  const fresh = async make => {
    if (!await askShare('other')) return
    setBusy(true)
    try { const at = Date.now(), c = await make(); setCode({ ...c, at }); setNow(Date.now()); await copied(c.code) } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const copyCode = () => (code && left > 0 ? copied(code.code) : fresh(pairCode))
  const again = () => { setCode(null); fresh(async () => { await turnOff(); allowShare('other'); await turnOn(); return pairCode() }) }
  return <>
    {code && left > 0 && <div style={{ textAlign: 'center' }}>
      <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 34, fontWeight: 700, letterSpacing: 4, margin: '6px 0' }}>{code.code}</div>
      <div className="fs-small fs-muted">{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</div>
    </div>}
    <button className="btn fs-full" onClick={() => copied(`${AI_URL}/mcp`)}>{t('Copy connector address')}</button>
    <button className="btn fs-full fs-primary" disabled={busy} onClick={copyCode}>{busy ? t('Connecting…') : t('Copy sign-in code')}</button>
    <button className="btn fs-full" disabled={busy} onClick={again}>{t('Start over')}</button>
  </>
}

/* Your plan and workouts in Google Calendar or Outlook: a calendar of its own, "FitSmarter",
 * kept in sync by itself (calendar-sync.js). One button, for the calendar the user already uses
 * (calendar-events.js preferredCalendar); the other one is a small link under it. */
const CAL_NAME = { google: () => t('Google Calendar'), microsoft: () => t('Outlook') }
function CalendarCard({ cloud }) {
  const s = useCal()
  const [pick, setPick] = useState(null)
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
  return <Linked title={t('Calendar')} name={CAL_NAME[s.provider]?.() || s.label} s={s} sheet={CalendarSheet} again={() => syncCalendar({ interactive: true }).catch(fail)} />
}

export default function Cloud() {
  const s = useCloud(), nav = useNavigate()
  return <div className="narrow">
    <div className="sp-nav"><button className="sp-back" onClick={() => nav('/settings')}><span>‹ {t('Settings')}</span></button></div>
    <div className="hdr"><div style={{ flex: 1 }}><h1>{t('Cloud & AI')}</h1><div className="sub">{t('Your data, in your own cloud, on every device')}</div></div></div>
    <CloudCard s={s} />
    <CalendarCard cloud={s} />
    {MOBILE && <HealthCard />}
    <ConnectorCard />
  </div>
}

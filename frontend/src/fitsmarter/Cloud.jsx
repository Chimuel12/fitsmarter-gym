// FitSmarter: Settings → Cloud & AI. Your data in your own cloud (Google Drive or OneDrive), and
// any AI you use reading and changing it. Part of this AGPL fork.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { copyText } from '../lib/clipboard.js'
import { IOS_APP } from './Compete.jsx'
import { cloudState, onCloud, connectCloud, cancelConnect, disconnectCloud, chooseFolder, syncNow, PROVIDERS, applyPasted, aiBriefNow } from './cloud.js'
import { AI_FILE, INBOX_FILE } from './ai-link.js'
import { AI_URL, turnOn, turnOff, pairCode } from './ai-connector.js'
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
function Results({ list }) {
  if (!list?.length) return null
  return <ul className="fs-small" style={{ margin: 0, paddingInlineStart: 18 }}>
    {list.map((r, i) => <li key={i} className={r.ok ? '' : 'fs-warn'}>{r.ok ? '✓ ' : '✗ '}{r.said}</li>)}
  </ul>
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

function AiCard({ s }) {
  const [text, setText] = useState(''), [res, setRes] = useState(null)
  const copy = async () => toast(await copyText(aiBriefNow()) ? t('Copied. Paste it in your AI chat.') : t('Could not copy.'))
  const apply = () => {
    const r = applyPasted(text)
    if (r.error) { setRes([{ ok: false, said: r.error }]); return }
    setRes(r.results); if (r.results.some(x => x.ok)) setText('')
  }
  return <div className="card fs-drive">
    <h3 style={{ margin: 0 }}>{t('Or copy and paste')}</h3>
    <p className="fs-muted">{t('ChatGPT, Claude, Gemini, Copilot or any other AI can read your training, answer questions about it and make changes: log a workout, build a routine, add a weigh-in.')}</p>
    {s.on && <p className="fs-small fs-muted">{t('With your cloud connected, an AI that can open your {0} reads "{1}" in the FitSmarter folder and writes its changes in "{2}". The app applies them on its next sync.', s.label, AI_FILE, INBOX_FILE)}</p>}
    <button className="btn fs-full" onClick={copy}>{t('Copy my data for an AI')}</button>
    <p className="fs-small fs-muted">{t('Paste it in any AI chat, ask what you want, and ask for the changes as FitSmarter JSON. Paste the answer here:')}</p>
    <textarea className="input" rows={4} value={text} onChange={e => setText(e.target.value)} placeholder='{"requests": [...]}' style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
    <button className="btn fs-full fs-primary" disabled={!text.trim()} onClick={apply}>{t('Apply changes')}</button>
    <Results list={res || s.aiResults} />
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
    <ConnectorCard />
    <AiCard s={s} />
  </div>
}

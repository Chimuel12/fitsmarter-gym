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
import { AI_URL, linkState, onLink, turnOn, turnOff, pairCode } from './ai-connector.js'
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

function useLink() {
  const [l, set] = useState(linkState)
  useEffect(() => onLink(() => set(linkState())), [])
  return l
}

/* Gemini, Claude or ChatGPT as a connector: "add sled hack squat to today's workout" and it is there.
 * From the AI app's directory: a sign-in code. As a custom connector: the private link. */
function ConnectorCard() {
  const l = useLink()
  const [busy, setBusy] = useState(false), [code, setCode] = useState(null), [showLink, setShowLink] = useState(false), [now, setNow] = useState(Date.now())
  useEffect(() => { if (!code) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i) }, [code])
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0
  const getCode = () => { setBusy(true); pairCode().then(setCode, fail).finally(() => setBusy(false)) }
  const makeLink = () => { setBusy(true); turnOn().then(() => setShowLink(true), fail).finally(() => setBusy(false)) }
  const copy = async () => toast(await copyText(l.url) ? t('Link copied. Add it in your AI as a connector.') : t('Could not copy.'))
  return <div className="card fs-drive">
    <h3 style={{ margin: 0 }}>{t('Connect an AI')}</h3>
    <p className="fs-muted">{t('Talk to Gemini, Claude or ChatGPT and FitSmarter changes by itself: "add sled hack squat to today\'s workout", "log my weight, 80 kg", "what did I train this week?".')}</p>
    {l.on && <div className="fs-kv"><span>{t('Status')}</span><b>{l.live ? t('Live, changes show up at once') : t('Waiting for the app')}</b></div>}
    {code && left > 0 ? <div style={{ textAlign: 'center' }}>
      <div className="fs-small fs-muted">{t('Type this code on the FitSmarter page your AI opened')}</div>
      <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 34, fontWeight: 700, letterSpacing: 4, margin: '6px 0' }}>{code.code}</div>
      <div className="fs-small fs-muted">{t('Valid for {0}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)}</div>
    </div> : <button className="btn fs-full fs-primary" disabled={busy} onClick={getCode}>{busy ? t('Connecting…') : t('Get a sign-in code')}</button>}
    <ol className="fs-small fs-muted" style={{ margin: 0, paddingInlineStart: 18 }}>
      <li>{t('In your AI app (Gemini, Claude, ChatGPT, GitHub Copilot), find FitSmarter among its apps or connectors and tap Connect. Not listed yet? Add a custom connector with the address below.')}</li>
      <li>{t('Get a sign-in code here and type it on the page that opens.')}</li>
      <li>{t('Then just ask. With FitSmarter open the change appears at once; otherwise the next time you open it.')}</li>
    </ol>
    <div className="fs-kv"><span>{t('Connector address')}</span><b style={{ fontFamily: 'monospace', fontSize: 11, wordBreak: 'break-all' }}>{AI_URL}/mcp</b></div>
    {!showLink ? <button className="btn fs-full" disabled={busy} onClick={() => l.on ? setShowLink(true) : makeLink()}>{t('Use a private link instead')}</button> : <>
      <input className="input" readOnly value={l.url} onFocus={e => e.target.select()} style={{ width: '100%', fontFamily: 'monospace', fontSize: 11 }} />
      <button className="btn fs-full fs-primary" onClick={copy}>{t('Copy link')}</button>
      <ol className="fs-small fs-muted" style={{ margin: 0, paddingInlineStart: 18 }}>
        <li>{t('Gemini: Connectors → Create custom app, paste the link.')}</li>
        <li>{t('Claude: Settings → Connectors → Add custom connector. Name it FitSmarter and paste the link.')}</li>
        <li>{t('ChatGPT: Settings → Apps & Connectors → Advanced → Developer mode on, then Create, paste the link, no authentication.')}</li>
        <li>{t('GitHub Copilot in VS Code: Command Palette → MCP: Add Server → HTTP, paste the link.')}</li>
      </ol>
      <p className="fs-small fs-warn">{t('Keep the link private: whoever has it can read and change your training. Turn it off to make it stop working.')}</p>
    </>}
    {l.on && <button className="btn fs-full fs-danger" onClick={() => { setCode(null); setShowLink(false); turnOff() }}>{t('Turn off the connector')}</button>}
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

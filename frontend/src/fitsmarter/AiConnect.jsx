// FitSmarter: Gemini, ChatGPT and Claude, one tap each (Settings → Cloud & AI, and the tour's AI
// stop). A tap opens the AI's own "add a connector" page in the browser with FitSmarter's address
// already in it; the page after that only asks "Connect Gemini?" (ai-worker/src/oauth.js, /go).
// Part of this AGPL fork.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { AI_APPS, aiApps, allowShare, connectApp, checkConnected, linkState, mayShare, onLink } from './ai-connector.js'
import { AiMark } from './logos.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import './fitsmarter.css'

const toast = (m, o) => { try { useUI.getState().toast?.(m, o) } catch { /* */ } }
const WAIT_MS = 15 * 60e3   // as long as the browser keeps its permission

const MAKER = { gemini: 'Gemini (Google)', chatgpt: 'ChatGPT (OpenAI)', claude: 'Claude (Anthropic)' }
/** Everything ai-link.js aiBrief and ai-data.js aiData send: something new there needs its line here. */
const shared = () => [
  t('Your plan: routines, exercises, sets, reps and schedule'),
  t('Your workouts: weights, reps, times, effort and session notes'),
  t('Your body weight and goal weight'),
  t('Your body measurements and day notes'),
  t('Your year of birth, sex and goal, if you set them'),
  t('Health data: workouts and weigh-ins other apps saved and, if you use the Health module, your check-ins, sleep, resting heart rate, heart rate variability and steps'),
]
/** Asks before anything goes to an AI, once for each ('other': one added by hand). → boolean; a
 *  sheet closed any other way is a no. */
export function askShare(id) {
  if (mayShare(id)) return Promise.resolve(true)
  return new Promise(resolve => {
    let done = false, unsub = null
    const finish = v => { if (done) return; done = true; unsub?.(); if (v) allowShare(id); resolve(v) }
    const sheet = useUI.getState().openSheet(() => <ShareSheet name={MAKER[id]} answer={v => { finish(v); sheet.close() }} />)
    unsub = useUI.subscribe(s => { if (!s.sheets.some(x => x.id === sheet.id)) finish(false) })
  })
}
function ShareSheet({ name, answer }) {
  return <div className="ai-consent fs-share-ask">
    <div className="ob-eyebrow">{t('Your data, your call')}</div>
    <h3>{name ? t('Send your training to {0}?', name) : t('Connect an AI')}</h3>
    <p className="muted" style={{ lineHeight: 1.5, margin: '6px 0 12px' }}>{t('FitSmarter keeps a copy of this on its connector, a small server at Cloudflare, for the AI to read when you use it. The AI can also add, change and delete workouts, plans and weigh-ins.')}</p>
    <div className="ob-consent">
      {shared().map(line => <div key={line} className="ob-consent-row"><Icon name="check" /><div><span>{line}</span></div></div>)}
    </div>
    <div className="ob-fine"><div>{t('What the AI reads is handled under its own privacy terms. Stop any time in Settings, Cloud & AI: the copy is deleted then.')}</div></div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Button variant="primary" onClick={() => answer(true)}>{t('Allow')}</Button>
      <Button onClick={() => answer(false)}>{t('Not now')}</Button>
    </div>
  </div>
}

export function AiList() {
  const on = useSyncExternalStore(onLink, () => linkState().appKey)   // which of the three are signed in
  const [can, setCan] = useState(aiApps.last)
  const [busy, setBusy] = useState(null)          // the app being opened
  const [wait, setWait] = useState(null)          // { id, at }: out in the browser
  const live = useRef(true)
  useEffect(() => { live.current = true; aiApps().then(a => live.current && setCan(a)); checkConnected(); return () => { live.current = false } }, [])
  // Back from the browser, or still there beside the app: notice the sign-in.
  useEffect(() => {
    if (!wait) return
    const look = async () => {
      if (Date.now() - wait.at > WAIT_MS) { setWait(null); return }
      if (await checkConnected({ since: wait.at, app: wait.id }) && live.current) { setWait(null); toast(t('{0} is connected', AI_APPS[wait.id])) }
    }
    const i = setInterval(look, 3000)
    const seen = () => { if (document.visibilityState === 'visible') look() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', seen) }
  }, [wait])
  const tap = async id => {
    if (!await askShare(id)) return
    setBusy(id)
    try { const at = Date.now(); await connectApp(id); setWait({ id, at }) }
    catch (e) { toast(e?.message || t('The AI connector could not be reached. Check the internet connection and tap again.'), { ms: 10000 }) }
    finally { if (live.current) setBusy(null) }
  }
  const done = on.split(',')
  return <div className="fs-ailist">
    {['gemini', 'chatgpt', 'claude'].map(id => {
      const ok = done.includes(id), soon = !ok && !can[id]
      return <button key={id} type="button" className="fs-airow" disabled={soon || !!busy} onClick={() => tap(id)}>
        <span className="fs-aimark"><AiMark id={id} /></span>
        <b>{AI_APPS[id]}</b>
        <span className={'fs-aipill' + (ok ? ' ok' : soon ? ' soon' : '')}>{ok ? t('Connected') : soon ? t('Soon') : busy === id ? t('Opening…') : t('Connect')}</span>
      </button>
    })}
  </div>
}

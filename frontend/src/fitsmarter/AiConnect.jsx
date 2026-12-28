// FitSmarter: Gemini, ChatGPT and Claude, one tap each (Settings → Cloud & AI, and the tour's AI
// stop). A tap opens the AI's own "add a connector" page in the browser with FitSmarter's address
// already in it; the page after that only asks "Connect Gemini?" (ai-worker/src/oauth.js, /go).
// Part of this AGPL fork.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { AI_APPS, aiApps, connectApp, checkConnected, linkState, onLink } from './ai-connector.js'
import { AiMark } from './logos.jsx'
import './fitsmarter.css'

const toast = (m, o) => { try { useUI.getState().toast?.(m, o) } catch { /* */ } }
const WAIT_MS = 15 * 60e3   // as long as the browser keeps its permission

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

// FitSmarter: "Send an idea": what someone wants changed in the app, or a problem, to the developer.
// It opens an email with everything written, so it can be answered; nothing is sent from here.
// Where it goes is the build's VITE_IDEAS_TO; without one the row in Settings is not there.
// Part of this AGPL fork.
import { useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { Button, Segmented } from '../components/ui.jsx'
import './fitsmarter.css'

export const IDEAS_TO = String(import.meta.env.VITE_IDEAS_TO || '')

/** The email: subject, the text, and the app version, which is what looking into it needs. */
export function ideaMail(to, kind, text, version) {
  const what = text.trim(), subject = `FitSmarter ${kind}: ${what.split('\n')[0].slice(0, 60)}`
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${what}\n\n---\nFitSmarter ${version} (${MOBILE ? 'app' : 'web'})`)}`
}

function Idea({ close }) {
  const [kind, setKind] = useState('idea'), [text, setText] = useState('')
  const send = () => {
    const a = document.createElement('a')
    a.href = ideaMail(IDEAS_TO, kind, text, 'v' + __APP_VERSION__)
    document.body.appendChild(a); a.click(); a.remove()
    close(); useUI.getState().toast?.(t('Tap send in your email app. Thank you!'), { ms: 6000 })
  }
  return <div className="fs-sheet fs-idea">
    <h2>{t('What would you change?')}</h2>
    <Segmented options={[{ value: 'idea', label: t('Idea') }, { value: 'problem', label: t('Problem') }]} value={kind} onChange={setKind} />
    <textarea className="input" rows={6} maxLength={1500} value={text} onChange={e => setText(e.target.value)} aria-label={t('Your message')}
      placeholder={kind === 'problem' ? t('What went wrong, and on which screen?') : t('What should be new or different?')} />
    <Button variant="primary" icon="envelope" disabled={!text.trim()} onClick={send}>{t('Send')}</Button>
    <p className="fs-muted fs-small">{t('Opens your email with this already written. You can add a screenshot there.')}</p>
  </div>
}
export const ideaSheet = () => useUI.getState().openSheet(close => <Idea close={close} />)

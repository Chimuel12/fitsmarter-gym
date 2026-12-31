// FitSmarter Live: hold two phones together, say yes on both, and see each other's workouts for a
// day; then it is deleted. This is the connecting; what you see then is LiveFeed.jsx. The rules are
// lib/compete-live.js, the Bluetooth and the room lib/live-session.js, the people
// lib/live-friends.js. Part of this AGPL fork.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { Button, TextField } from '../components/ui.jsx'
import { newToken, tokenToUuid, uuidToToken, closestPeer, pairSecret, doorbellOf, sessionOf, newQrSecret, qrText, secretOfQr, takeScanned, cleanName } from '../lib/compete-live.js'
import { bluetoothStatus, listen, newSide, post, other, ring, rang } from '../lib/live-session.js'
import { renderQrToCanvas } from '../lib/qr.js'
import { webScanner, scanCode } from '../lib/scan.js'
import CameraScan from '../components/CameraScan.jsx'
import { addFriend, share, useLive } from '../lib/live-friends.js'
import LiveFeed, { Face } from './LiveFeed.jsx'
import heroImg from './compete-live.webp'
import './fitsmarter.css'

const FIND_MS = 60 * 1000     // how long to wait for the other phone before giving up
const POLL_MS = 1000
const toast = m => { try { useUI.getState().toast?.(m, { ms: 5000 }) } catch { /* no toast here */ } }

export default function CompeteLive() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [step, setStep] = useState('start')   // start | add | search | qr | wait | ask | sent
  const [peer, setPeer] = useState(null)      // { name, stats }
  const [qr, setQr] = useState('')
  const { friends, met } = useLive()
  const peerRef = useRef(null)
  peerRef.current = peer
  const run = useRef(null)                    // the session in progress: { sess, side, stop, timers }

  const name = S.liveName || ''
  const stopAll = () => {
    const r = run.current
    run.current = null
    if (!r) return
    r.stop?.()
    r.timers.forEach(clearInterval)
  }
  useEffect(() => stopAll, [])
  const reset = (msg) => { stopAll(); setPeer(null); setQr(''); setStep('start'); if (msg) toast(msg) }

  // Both phones know the secret: open the room, say hello, and wait for the other one's.
  const enter = async (secret) => {
    const r = run.current
    if (!r || r.entered) return
    r.entered = true
    try {
      const sess = await sessionOf(secret)
      r.side = newSide()
      await post(sess, r.side, 'hello', { name: cleanName(name) })
      r.sess = sess; r.secret = secret
    } catch { if (run.current === r) reset(t('Could not reach the other phone. Try again.')); return }
    setStep(s => (s === 'qr' ? 'qr' : 'wait'))
    r.timers.push(setInterval(async () => {
      const cur = run.current
      if (!cur?.sess) return
      try {
        const o = await other(cur.sess, cur.side)
        if (!o || run.current !== cur) return
        // Only now: until the other phone is in the room too, it may still need to hear this one.
        cur.stop?.(); cur.stop = null
        setPeer(o)
        if (cur.said && o.stats) { joined(o); return }
        setStep(s => (s === 'qr' || s === 'wait' ? 'ask' : s))
      } catch (e) { if (e?.status === 410 || e?.status === 409) reset(t('Could not reach the other phone. Try again.')) }
    }, POLL_MS))
  }

  const begin = () => { stopAll(); run.current = { timers: [], stop: null, sess: null, side: null }; run.current.timers.push(setTimeout(() => { if (run.current && !peerRef.current) reset(run.current.entered ? t('Could not reach the other phone. Try again.') : t('No phone found. Tap Hold phones together on both, or use a QR code.')) }, FIND_MS)) }

  // Bluetooth: broadcast my token, take the phone held against mine.
  const holdTogether = async () => {
    const bt = await bluetoothStatus()
    if (!bt.ok) { toast(bt.why === 'off' ? t('Turn on Bluetooth, or use a QR code.') : t('Bluetooth is not available here. Use a QR code.')); return }
    begin()
    const mine = newToken(), heard = [], r = run.current
    setStep('search')
    // Found, whichever phone heard the other: the same room from the two tokens.
    const found = token => { if (run.current === r && !r.entered) enter(pairSecret(mine, token)) }
    try {
      const stop = await listen(tokenToUuid(mine), ({ uuid, rssi }) => {
        const token = uuidToToken(uuid)
        if (!token || token === mine || run.current !== r || r.entered) return
        const now = Date.now()
        heard.push({ token, rssi, at: now })
        while (heard.length > 50) heard.shift()
        const near = closestPeer(heard, now)
        if (near) { ring(near, mine).catch(() => {}); found(near) }
      })
      if (run.current !== r) { stop(); return }   // cancelled while the permission was asked
      r.stop = stop
      const bell = await sessionOf(doorbellOf(mine))
      let asking = false
      r.timers.push(setInterval(async () => {
        if (asking || r.entered || run.current !== r) return
        asking = true
        const token = await rang(bell).catch(() => null)
        asking = false
        if (token && token !== mine) found(token)
      }, POLL_MS))
    } catch (e) {
      reset(e?.code === 'permission' ? t('Live needs Bluetooth permission to find the other phone.') : t('Turn on Bluetooth, or use a QR code.'))
    }
  }

  const showQr = () => { begin(); const s = newQrSecret(); setQr(qrText(s)); setStep('qr'); enter(s) }
  const scanQr = async () => {
    const got = async code => {
      const s = secretOfQr(code?.value)
      if (!s) { toast(t('That is not a Live code.')); return }
      begin(); enter(s)
    }
    if (await webScanner()) { useUI.getState().openSheet(close => <CameraScan onCancel={close} onFound={c => { close(); got(c) }} />); return }
    try { const c = await scanCode(); if (c) got(c) } catch { useUI.getState().openSheet(close => <CameraScan onCancel={close} onFound={c => { close(); got(c) }} />) }
  }

  // A Live code read by Plan's scanner lands here.
  useEffect(() => { const s = takeScanned(); if (s) { begin(); enter(s) } }, [])

  // Yes: now my numbers and workouts go to the other phone; theirs show once they said yes too.
  const accept = async () => {
    const r = run.current
    if (!r?.sess || r.said) return
    r.said = true
    setStep('sent')
    try { await share(r.sess, r.side, useStore.getState().S) } catch { reset(t('Could not reach the other phone. Try again.')); return }
    if (peerRef.current?.stats && run.current === r) joined(peerRef.current)
  }
  const joined = o => {
    const r = run.current
    if (!r?.sess) return
    addFriend({ secret: r.secret, side: r.side, o })
    toast(t('You and {0} are connected for a day.', o.name || t('the other person')))
    reset()
  }

  const known = friends.length > 0 || met.length > 0, start = step === 'add' || (step === 'start' && !known)
  return <>
    {start && <Hero />}
    {!start && <div className="hdr"><div style={{ flex: 1 }}><h1>{t('Live')}</h1><div className="sub">{friends.length ? (friends.length === 1 ? t('1 person connected') : t('{0} people connected', friends.length)) : t('Hold two phones together and see each other’s workouts')}</div></div></div>}
    {step === 'start' && known && <LiveFeed S={S} onAdd={() => setStep('add')} />}
    {start && <Start onBack={known ? () => setStep('start') : null} name={name} setName={v => update(s => { s.liveName = cleanName(v) })} onHold={holdTogether} onShowQr={showQr} onScanQr={scanQr} />}
    {step === 'search' && <Searching onCancel={() => reset()} />}
    {step === 'qr' && <ShowQr text={qr} onCancel={() => reset()} />}
    {step === 'wait' && <Waiting text={t('Connecting…')} onCancel={() => reset()} />}
    {step === 'ask' && peer && <Ask me={name} name={peer.name} onYes={accept} onNo={() => reset()} />}
    {step === 'sent' && <Waiting text={t('Waiting for {0} to say yes…', peer?.name || t('the other person'))} onCancel={() => reset()} />}
  </>
}

/** How much of the picture is left after scrolling `y` of the page's `room` to scroll: gone halfway
 *  up the picture, or at the end of a page too short for that; a page that barely moves keeps it. */
export function heroFade(y, height, room) {
  const over = Math.min(height * 0.5, room)
  return over < 60 ? 1 : Math.round(Math.max(0, Math.min(1, 1 - y / over)) * 100) / 100
}
/** The picture over the first card; it fades as the page scrolls and the card comes up. */
function Hero() {
  const ref = useRef(null)
  useEffect(() => {
    let frame = 0
    const paint = () => {
      frame = 0
      const el = ref.current
      if (el) el.style.opacity = heroFade(window.scrollY, el.offsetHeight, document.documentElement.scrollHeight - window.innerHeight)
    }
    const on = () => { frame ||= requestAnimationFrame(paint) }
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return <div className="fs-live-hero" ref={ref}>
    <h1 aria-label={t('Live')}><img src={heroImg} alt="" width="1000" height="1271" /></h1>
    <p>{t('Hold two phones together and see each other’s workouts')}</p>
  </div>
}

function Start({ name, setName, onHold, onShowQr, onScanQr, onBack }) {
  const [v, setV] = useState(name)
  return <div className="card fs-live">
    <div className="fs-live-art" aria-hidden="true"><span className="ph a" /><span className="ph b" /><span className="wave" /></div>
    <TextField value={v} maxLength={24} placeholder={t('Your name')} aria-label={t('Your name')} onChange={e => setV(e.target.value)} onBlur={() => setName(v)} />
    <Button variant="primary" icon="phoneScreen" className="fs-full" data-tour="fs-compete" onClick={() => { setName(v); onHold() }}>{t('Hold phones together')}</Button>
    <div className="fs-live-or">{t('No Bluetooth? Use a QR code')}</div>
    <div className="fs-live-two">
      <Button icon="qr" onClick={() => { setName(v); onShowQr() }}>{t('My code')}</Button>
      <Button icon="camera" onClick={() => { setName(v); onScanQr() }}>{t('Scan')}</Button>
    </div>
    {onBack && <Button variant="ghost" onClick={onBack}>{t('Back')}</Button>}
  </div>
}

function Searching({ onCancel }) {
  return <div className="card fs-live fs-live-center">
    <div className="fs-live-radar" aria-hidden="true"><i /><i /><i /><span className="ph" /></div>
    <h3>{t('Hold your phone against theirs')}</h3>
    <p className="fs-muted">{t('Tap Hold phones together on both phones, then put them back to back.')}</p>
    <Button onClick={onCancel}>{t('Cancel')}</Button>
  </div>
}

function ShowQr({ text, onCancel }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current && text) renderQrToCanvas(ref.current, text).catch(() => {}) }, [text])
  return <div className="card fs-live fs-live-center">
    <canvas ref={ref} className="fs-live-qr" aria-label={t('Show my code')} />
    <h3>{t('Let them scan this code')}</h3>
    <p className="fs-muted">{t('On their phone: Live, then Scan.')}</p>
    <Button onClick={onCancel}>{t('Cancel')}</Button>
  </div>
}

function Waiting({ text, onCancel }) {
  return <div className="card fs-live fs-live-center">
    <div className="fs-live-radar small" aria-hidden="true"><i /><i /></div>
    <h3>{text}</h3>
    <Button onClick={onCancel}>{t('Cancel')}</Button>
  </div>
}

function Ask({ me, name, onYes, onNo }) {
  const who = name || t('the other person')
  return <div className="card fs-live fs-live-center fs-live-pop">
    <div className="fs-live-vs"><Face name={me || t('You')} ring /><Face name={who} ring /></div>
    <h3>{t('Connect with {0}?', who)}</h3>
    <p className="fs-muted">{t('For one day, {0} sees your workouts of the last 7 days and the new ones, your training time, volume, streak and best lifts. Then it is deleted; only your name stays.', who)}</p>
    <div className="fs-live-two">
      <Button onClick={onNo}>{t('Not now')}</Button>
      <Button variant="primary" onClick={onYes}>{t('Connect')}</Button>
    </div>
  </div>
}

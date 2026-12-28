// FitSmarter Compete live (2.16.4): hold two phones together, say yes on both, and compare your
// training for five minutes; then it is deleted. Replaces the old Compete (groups and feed).
// The rules are lib/compete-live.js, the Bluetooth and the room lib/live-session.js. Part of this
// AGPL fork.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { Button, TextField } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { LIVE_MS, newToken, tokenToUuid, uuidToToken, closestPeer, pairSecret, doorbellOf, sessionOf, newQrSecret, qrText, secretOfQr, summaryOf, compareRows, scoreOf, clock, cleanName } from '../lib/compete-live.js'
import { bluetoothStatus, listen, newSide, post, other, ring, rang } from '../lib/live-session.js'
import { renderQrToCanvas } from '../lib/qr.js'
import { webScanner, scanCode } from '../lib/scan.js'
import CameraScan from '../components/CameraScan.jsx'
import './fitsmarter.css'

const FIND_MS = 60 * 1000     // how long to wait for the other phone before giving up
const POLL_MS = 1000
const LB = 0.45359237
const toast = m => { try { useUI.getState().toast?.(m, { ms: 5000 }) } catch { /* no toast here */ } }

export default function CompeteLive() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [step, setStep] = useState('start')   // start | search | qr | wait | ask | sent | duel | done
  const [peer, setPeer] = useState(null)      // { name, stats }
  const [qr, setQr] = useState('')
  const [endAt, setEndAt] = useState(0)
  const [me, setMe] = useState(null)         // my numbers, as sent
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
  const reset = (msg) => { stopAll(); setPeer(null); setMe(null); setQr(''); setStep('start'); if (msg) toast(msg) }

  // Both phones know the secret: open the room, say hello, and wait for the other one's.
  const enter = async (secret) => {
    const r = run.current
    if (!r || r.entered) return
    r.entered = true
    try {
      const sess = await sessionOf(secret)
      r.side = newSide()
      await post(sess, r.side, 'hello', { name: cleanName(name) })
      r.sess = sess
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
        setStep(s => (s === 'qr' || s === 'wait' ? 'ask' : s === 'sent' && o.stats ? 'duel' : s))
      } catch (e) { if (e?.status === 410 || e?.status === 409) reset(t('Could not reach the other phone. Try again.')) }
    }, POLL_MS))
  }

  const begin = () => { stopAll(); run.current = { timers: [], stop: null, sess: null, side: null }; run.current.timers.push(setTimeout(() => { if (run.current && !run.current.duel && !peerRef.current) reset(run.current.entered ? t('Could not reach the other phone. Try again.') : t('No phone found. Tap Hold phones together on both, or use a QR code.')) }, FIND_MS)) }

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
      reset(e?.code === 'permission' ? t('Compete live needs Bluetooth permission to find the other phone.') : t('Turn on Bluetooth, or use a QR code.'))
    }
  }

  const showQr = () => { begin(); const s = newQrSecret(); setQr(qrText(s)); setStep('qr'); enter(s) }
  const scanQr = async () => {
    const got = async code => {
      const s = secretOfQr(code?.value)
      if (!s) { toast(t('That is not a Compete live code.')); return }
      begin(); enter(s)
    }
    if (await webScanner()) { useUI.getState().openSheet(close => <CameraScan onCancel={close} onFound={c => { close(); got(c) }} />); return }
    try { const c = await scanCode(); if (c) got(c) } catch { useUI.getState().openSheet(close => <CameraScan onCancel={close} onFound={c => { close(); got(c) }} />) }
  }

  // Yes: now my numbers go to the other phone; the duel starts once theirs are here too.
  const accept = async () => {
    const r = run.current
    if (!r?.sess) return
    const mine = summaryOf(S, name)
    try { await post(r.sess, r.side, 'stats', mine) } catch { reset(t('Could not reach the other phone. Try again.')); return }
    setMe(mine)
    setStep(s => (s === 'ask' ? (peerRef.current?.stats ? 'duel' : 'sent') : s))
  }

  // The duel: five minutes, then everything about the other person is forgotten.
  useEffect(() => {
    if (step !== 'duel') return
    const r = run.current
    if (r) { r.duel = true; r.timers.forEach(clearInterval); r.timers = [] }
    const end = Date.now() + LIVE_MS
    setEndAt(end)
    const id = setTimeout(() => finish(), LIVE_MS)
    return () => clearTimeout(id)
  }, [step])
  const finish = () => { stopAll(); setPeer(null); setMe(null); setStep('done') }

  return <>
    <div className="hdr"><div style={{ flex: 1 }}><h1>{t('Compete live')}</h1><div className="sub">{t('Hold two phones together and compare your training')}</div></div></div>
    {step === 'start' && <Start name={name} setName={v => update(s => { s.liveName = cleanName(v) })} onHold={holdTogether} onShowQr={showQr} onScanQr={scanQr} />}
    {step === 'search' && <Searching onCancel={() => reset()} />}
    {step === 'qr' && <ShowQr text={qr} onCancel={() => reset()} />}
    {step === 'wait' && <Waiting text={t('Connecting…')} onCancel={() => reset()} />}
    {step === 'ask' && peer && <Ask me={name} name={peer.name} onYes={accept} onNo={() => reset()} />}
    {step === 'sent' && <Waiting text={t('Waiting for {0} to say yes…', peer?.name || t('the other person'))} onCancel={() => reset()} />}
    {step === 'duel' && peer?.stats && me && <Duel S={S} me={me} them={peer.stats} endAt={endAt} onEnd={finish} />}
    {step === 'done' && <Done onAgain={() => setStep('start')} />}
  </>
}

function Start({ name, setName, onHold, onShowQr, onScanQr }) {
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
    <p className="fs-muted">{t('On their phone: Compete live, then Scan.')}</p>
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
    <div className="fs-live-vs" aria-hidden="true"><span>{initials(me || t('You'))}</span><b>VS</b><span>{initials(who)}</span></div>
    <h3>{t('Compete with {0}?', who)}</h3>
    <p className="fs-muted">{t('{0} sees your workouts, training time, volume, streak and best lifts for five minutes. Then it is deleted.', who)}</p>
    <div className="fs-live-two">
      <Button onClick={onNo}>{t('Not now')}</Button>
      <Button variant="primary" onClick={onYes}>{t('Compete')}</Button>
    </div>
  </div>
}

const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?'

function Duel({ S, me, them, endAt, onEnd }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id) }, [])
  const rows = compareRows(me, them), score = scoreOf(rows)
  const left = Math.max(0, endAt - now), frac = left / LIVE_MS
  const lb = S.unit === 'lb'
  const show = (r, v) => {
    if (r.kind === 'kg') return `${Math.round(lb ? v / LB : v).toLocaleString()} ${lb ? 'lb' : 'kg'}`
    if (r.kind === 'min') return v >= 60 ? t('{0}h {1}m', Math.floor(v / 60), Math.round(v % 60)) : t('{0} min', Math.round(v))
    if (r.kind === 'kcal') return t('{0} kcal', Math.round(v).toLocaleString())
    if (r.kind === 'weeks') return t('{0} wk', v)
    return String(v)
  }
  const them1 = them.name || t('the other person')
  const lead = score.me > score.them ? t('You lead') : score.them > score.me ? t('{0} leads', them1) : t('Tied')
  return <div className="fs-duel">
    <div className="card fs-duel-head">
      <div className="who me"><span className="av">{initials(me.name || t('You'))}</span><b>{t('You')}</b></div>
      <div className="score"><div className="n"><span>{score.me}</span><i>–</i><span>{score.them}</span></div><div className="lead">{lead}</div></div>
      <div className="who them"><span className="av">{initials(them1)}</span><b>{them1}</b></div>
    </div>
    <div className="card fs-duel-rows">
      {rows.map((r, i) => {
        const total = r.a + r.b || 1, pa = Math.round((r.a / total) * 100)
        return <div key={r.key} className={'fs-duel-row win-' + r.win} style={{ '--d': `${i * 280}ms`, '--pa': `${pa}%` }}>
          <div className="lbl">{t(r.label)}</div>
          <div className="vals"><b className="a">{r.win === 'me' && <Icon name="trophy" />}{show(r, r.a)}</b><b className="b">{show(r, r.b)}{r.win === 'them' && <Icon name="trophy" />}</b></div>
          <div className="bar"><span className="a" /><span className="b" /></div>
        </div>
      })}
      {!rows.length && <p className="fs-muted">{t('No training to compare yet.')}</p>}
    </div>
    <div className="card fs-duel-foot">
      <div className="ring" style={{ '--f': frac }} role="timer" aria-label={t('Deleted in {0}', clock(left))}><span>{clock(left)}</span></div>
      <div className="grow fs-muted small">{t('Nothing about {0} is saved on this phone.', them1)}</div>
      <Button onClick={onEnd}>{t('End now')}</Button>
    </div>
  </div>
}

function Done({ onAgain }) {
  return <div className="card fs-live fs-live-center">
    <Icon name="checkCircle" className="fs-live-done" />
    <h3>{t('Compete live ended')}</h3>
    <p className="fs-muted">{t('Everything you saw is deleted from this phone.')}</p>
    <Button variant="primary" onClick={onAgain}>{t('Compete again')}</Button>
  </div>
}

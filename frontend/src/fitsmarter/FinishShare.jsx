// FitSmarter: step two of finishing a workout. The saved session as pictures to slide through, a
// background, and one tap to Instagram, WhatsApp, X, the gallery or anywhere, with a message and a
// link to the workout that opens FitSmarter (workout-link.js). Part of this AGPL fork.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { EXIDX } from '../lib/exercises.js'
import { countsWarmups, workoutDay } from '../lib/history.js'
import { streakInfo } from '../lib/streak.js'
import { speedUnitOf } from '../lib/speed.js'
import { likenessOf } from '../lib/lifetime.js'
import { shareCardModel } from '../lib/share-card.js'
import { decodePhoto } from '../components/ShareWorkout.jsx'
import { toPng, shareImage, saveImage } from '../lib/share-image.js'
import { MOBILE, shareTo } from '../lib/mobile.js'
import { copyText } from '../lib/clipboard.js'
import { W, H, BACKGROUNDS, cardsOf, drawCard, shareText, shareMessage } from './share-cards.js'
import { workoutLink } from './workout-link.js'
import { InstagramMark, WhatsAppMark, XMark } from './logos.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'

const toast = m => useUI.getState().toast?.(m)
const LB = 0.45359237
const BG_KEY = 'fs_share_bg'
const readBg = () => { try { const v = localStorage.getItem(BG_KEY); return v !== 'photo' && BACKGROUNDS.includes(v) ? v : 'clear' } catch { return 'clear' } }

export default function FinishShare({ w, onDone, children }) {
  const S = useStore(s => s.S)
  const [bg, setBg] = useState(readBg), [photo, setPhoto] = useState(null), [body, setBody] = useState(null)
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false)
  const row = useRef(null), pick = useRef(null), made = useRef(null)
  const model = useMemo(() => shareCardModel(w, { unit: S.unit, warmups: countsWarmups(S), streak: streakInfo(S, workoutDay(w)).current, state: S, speedUnit: speedUnitOf(S),
    nameOf: e => (EXIDX[e.id] ? exerciseNameFor(EXIDX[e.id]) : (e.n || e.id)) }), [w, S.unit, S.workouts])   // eslint-disable-line react-hooks/exhaustive-deps
  const kg = (Number(w.vol) || 0) * (S.unit === 'lb' ? LB : 1)
  const cards = useMemo(() => cardsOf(model, { kg }), [model, kg])
  useEffect(() => { let live = true; import('../lib/body-geometry.js').then(m => { if (live) setBody(m.default) }).catch(() => {}); return () => { live = false } }, [])
  const opts = { photo, body: body && (body[S.body] || body.male), user: S.liveName || '', like: likenessOf(kg) }
  useEffect(() => {
    for (const c of row.current?.querySelectorAll('canvas') || []) { const ctx = c.getContext?.('2d'); if (ctx) drawCard(ctx, c.dataset.card, model, { ...opts, bg }) }
  }, [model, cards, bg, photo, body, S.liveName])   // eslint-disable-line react-hooks/exhaustive-deps

  const nextBg = () => {
    const b = BACKGROUNDS[(BACKGROUNDS.indexOf(bg) + 1) % BACKGROUNDS.length]
    if (b === 'photo' && !photo) { pick.current?.click(); return }
    setBg(b); try { localStorage.setItem(BG_KEY, b) } catch { /* private mode */ }
  }
  const onFile = async e => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try { setPhoto(await decodePhoto(f)); setBg('photo') } catch { toast(t('Could not open that photo.')) }
  }
  // no photo picked: the round goes on to the start
  const png = async (solid = false) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H
    // a chat shows a see-through picture on white, where white type is gone: navy there
    drawCard(c.getContext('2d'), cards[at] || cards[0], model, { ...opts, bg: solid && bg === 'clear' ? 'dark' : bg })
    return toPng(c)
  }
  const send = (how, solid) => async () => {
    if (busy) return
    setBusy(true)
    try { const blob = await png(solid); if (blob) await how(blob, `fitsmarter-${workoutDay(w)}.png`); else toast(t('Could not create the image')) }
    catch { toast(t('Could not create the image')) } finally { setBusy(false) }
  }
  // the link is made on the first tap that shares, once for this screen; one that failed is tried again
  const link = async () => { const u = made.current || await workoutLink(S, w, model); if (/\/w\//.test(u)) made.current = u; return u }
  const to = target => async (blob, name) => {
    const url = await link(), text = shareMessage(target, model, url)
    if (target === 'instagram') {   // a story takes no message: the link waits in the clipboard for the Link sticker
      if (await copyText(url)) { toast('Link copied. Add it to your story with the Link sticker.'); if (MOBILE) await new Promise(r => setTimeout(r, 1200)) }
      if (!await shareTo(blob, name, target)) await shareImage(blob, name, 'FitSmarter', toast)
      return
    }
    if (await shareTo(blob, name, target, text)) return
    // no such app here: its website with the message, the picture saved to add; a phone's share sheet takes both
    const site = target === 'x' ? 'https://x.com/intent/post?text=' : target === 'whatsapp' && !MOBILE ? 'https://wa.me/?text=' : ''
    if (site && (MOBILE || !navigator.canShare?.({ files: [new File([blob], name, { type: 'image/png' })] }))) { window.open(site + encodeURIComponent(text), '_blank'); await saveImage(blob, name, 'FitSmarter', toast) }
    else await shareImage(blob, name, 'FitSmarter', toast, text)
  }
  const acts = [
    { id: 'bg', label: t('Background'), cls: 'bg-' + bg, icon: <Icon name="image" />, run: nextBg },
    { id: 'ig', label: 'Instagram', cls: 'ig', icon: <InstagramMark />, run: send(to('instagram')) },
    { id: 'wa', label: 'WhatsApp', cls: 'wa', icon: <WhatsAppMark />, run: send(to('whatsapp'), true) },
    { id: 'x', label: 'X', cls: 'x', icon: <XMark />, run: send(to('x'), true) },
    { id: 'more', label: t('More'), icon: <Icon name="share" />, run: send(async (b, n) => shareImage(b, n, 'FitSmarter', toast, shareMessage('more', model, await link())), true) },
    { id: 'copy', label: t('Copy text'), icon: <Icon name="copy" />, run: async () => toast(await copyText(`${shareText(model)}\n${await link()}`) ? t('Copied') : t('Could not copy.')) },
    { id: 'save', label: t('Download'), icon: <Icon name="download" />, run: send((b, n) => saveImage(b, n, 'FitSmarter', toast)) },
  ]
  const slid = () => { const el = row.current; if (el?.children.length) setAt(Math.max(0, Math.min(cards.length - 1, Math.round(Math.abs(el.scrollLeft) / (el.children[0].offsetWidth + 14))))) }
  return <div className="fs-fshare">
    <div className="fs-save-h"><span /><h3>{t('Workout saved')}</h3><button type="button" className="fs-textbtn" onClick={onDone}>{t('Done')}</button></div>
    <div className="fs-fcards" ref={row} onScroll={slid}>{cards.map((c, i) => <div key={c} className={'fs-fcard' + (bg === 'clear' ? ' clear' : '')}>
      <canvas width={W} height={H} data-card={c} role="img" aria-label={t('Picture {0} of {1}', i + 1, cards.length)} /></div>)}</div>
    <div className="fs-dots" aria-hidden="true">{cards.map((c, i) => <i key={c} className={i === at ? 'on' : ''} />)}</div>
    <div className="fs-facts" role="group" aria-label={t('Share workout')}>{acts.map(a => <button type="button" key={a.id} disabled={busy} onClick={a.run}><span className={a.cls}>{a.icon}</span>{a.label}</button>)}</div>
    <input ref={pick} type="file" accept="image/*" hidden onChange={onFile} onCancel={() => setBg('clear')} />
    {children}
    <Button variant="primary" onClick={onDone}>{t('Done')}</Button>
  </div>
}

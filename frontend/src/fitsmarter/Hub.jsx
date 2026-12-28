// FitSmarter body hub: every muscle in the tier of its best exercise, growing with the tier,
// plus the levels explainer and how to log weights. Part of this AGPL fork.
import { shareImage } from '../lib/share-image.js'
import { MOBILE } from '../lib/mobile.js'
import Media, { Thumb } from '../components/Media.jsx'
import Icon from '../components/Icon.jsx'
import { loadKindFor, baseWeightFor } from '../lib/plates.js'
import { aboutYouSheet } from '../components/StrengthLevel.jsx'
import { bwSheet } from '../sheets.jsx'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MUSCLES, INERT, MUSCLE_NAME, musclesOf } from '../lib/muscles.js'
import { CATALOGUE, exerciseOf, isClassicEx } from '../lib/exercises.js'
import { exerciseNameFor } from '../lib/i18n-core.js'
import { t } from '../lib/i18n.js'
import { TIERS, TIER_TEXT, tierFor, tierIndex, topTxt, profileOf, muscleTiers, overall, nextTier, weightAtTop, rateOf, isRepsRated, GAP } from './tiers.js'
import { changesSince, markSeen } from './progress.js'
import { SKINS, skinOf, skinLevel, skinClasses, muscleScale, nextSkin } from './skins.js'
import { LookDefs } from './looks.jsx'
import { syncOnOpen, syncNow } from './cloud.js'
import { useCloud } from './Cloud.jsx'
import { STANDALONE } from '../lib/demo.js'
import './fitsmarter.css'

const HEIGHT_KEY = 'fs_height'
const readHeight = () => { try { return Number(localStorage.getItem(HEIGHT_KEY)) || 0 } catch { return 0 } }
const LB = 0.45359237

let GEO = null, PENDING = null
function useGeometry() {
  const [g, setG] = useState(GEO)
  useEffect(() => {
    if (GEO) return
    let alive = true
    PENDING = PENDING || import('../lib/body-geometry.js').then(m => (GEO = m.default))
    PENDING.then(v => { if (alive) setG(v) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return g
}

/* ---------- gems: one shape per tier, gradients from the hub's shared <defs> ---------- */
const SHAPES = {
  iron: 'M12 2 L21 6 L21 14 Q21 20 12 23 Q3 20 3 14 L3 6 Z', bronze: 'M12 2 L21 6 L21 14 Q21 20 12 23 Q3 20 3 14 L3 6 Z',
  silver: 'M12 1.5 L22.5 12 L12 22.5 L1.5 12 Z', gold: 'M12 1.5 L22.5 9 L18.5 22 L5.5 22 L1.5 9 Z', ruby: 'M12 1.5 L20 5 L22.5 13 L17 21.5 L7 21.5 L1.5 13 L4 5 Z',
  emerald: 'M7 1.5 L17 1.5 L22.5 7 L22.5 17 L17 22.5 L7 22.5 L1.5 17 L1.5 7 Z', diamond: 'M5 4 L19 4 L23 9 L12 22.5 L1 9 Z', champion: 'M2 6 L7 10 L12 2 L17 10 L22 6 L20 21 L4 21 Z',
  olympian: 'M12 1.5 L22.5 7 L1.5 7 Z M2.5 8.2 H21.5 V10 H2.5 Z M4 11 H7 V19 H4 Z M10.5 11 H13.5 V19 H10.5 Z M17 11 H20 V19 H17 Z M2 20 H22 V22.5 H2 Z',
}
export function Gem({ tier, size = 24 }) {
  const spark = <path d="M12 8 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1z" fill="#fff" opacity=".85" />
  return <svg className="fs-gem" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    {tier.id === 'symmetric' ? <circle cx="12" cy="12" r="10.5" fill="url(#fsg-orb)" />
      : <path d={SHAPES[tier.id]} fill={`url(#fsg-${tier.id})`} stroke="rgba(255,255,255,.35)" strokeWidth=".8" />}
    {spark}
  </svg>
}
export function GemDefs() {
  return <svg className="fs-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
    {TIERS.map(tr => <linearGradient key={tr.id} id={`fsg-${tr.id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tr.c} /><stop offset="1" stopColor={tr.c2} /></linearGradient>)}
    {Object.entries(SKINS).map(([id, s]) => <linearGradient key={id} id={`fsskin-${id}`} x1="0" y1="0" x2=".6" y2="1">{s.stops.map((c, i) => <stop key={i} offset={i / (s.stops.length - 1)} stopColor={c} />)}</linearGradient>)}
    <radialGradient id="fsg-orb" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#fff" /><stop offset=".25" stopColor="#9CC2FF" /><stop offset="1" stopColor="#2F5BFF" /></radialGradient>
  </defs></svg>
}

// The skin follows your overall level (skins.js); each muscle keeps its own colour and size.
function Body({ view, map, onMuscle, skin = 'none', level = -1, moved = {} }) {
  const top = level >= 0 ? TIERS[level] : null
  return <div className="fs-figure">
    {level >= 8 && <span className="fs-halo" aria-hidden="true" />}
    <svg className="fs-body" viewBox={view.vb} role="group" aria-label={t('Muscle map')}>
      {INERT.map(slug => (view.p[slug] || []).map((d, i) => <path key={slug + i} className={slug === 'hair' ? 'fs-hair' : 'fs-skin'} d={d}
        style={slug === 'hair' ? undefined : { fill: skin === 'none' ? 'url(#fsskin-none)' : `url(#fsl-${skin})` }} />))}
      {MUSCLES.map(slug => (view.p[slug] || []).map((d, i) => {
        const r = map[slug], strong = !!r && !!top && tierIndex(r.tier.id) >= level
        return <path key={slug + i} d={d} className={'fs-mus' + (r ? ' on' : '') + (r?.capped ? ' held' : '') + (strong ? ' strong' : '') + (moved[slug] ? ' anim-' + moved[slug] : '')}
          style={{ transform: `scale(${muscleScale(r, slug, level).toFixed(3)})`, fill: r ? `url(#fsl-${r.tier.id})` : undefined }}
          onClick={() => onMuscle(slug)}><title>{t(MUSCLE_NAME[slug])}</title></path>
      }))}
    </svg>
  </div>
}

// The body in another level: the new one fades in over the old, which leaves once it is covered.
// Colours cannot slide between two gradients, so switching them in place was a hard cut.
const FADE_MS = 420
export function Fade({ k, children }) {
  const [old, setOld] = useState(null)
  const last = useRef({ k, children })
  if (last.current.k !== k) { const from = last.current; last.current = { k, children }; setOld({ ...from, at: k }) } else last.current.children = children
  useEffect(() => { if (!old) return; const id = setTimeout(() => setOld(null), FADE_MS); return () => clearTimeout(id) }, [old])
  return <div className="fs-fade">
    {old && <div key={old.k} className="fs-fade-old" aria-hidden="true">{old.children}</div>}
    <div key={k} className={old ? 'fs-fade-new' : undefined}>{children}</div>
  </div>
}

/* The body on a turntable: drag sideways to turn it (it keeps spinning a little and settles on
   the front or the back), the button turns it round, and it sways gently while left alone.
   A drag never counts as a tap on a muscle. */
function Turntable({ front, back, ratio = 1.8 }) {
  // The angle goes straight onto the element: a render for every frame of a turn was what stuttered.
  const spin = useRef(null), degR = useRef(0)
  const setDeg = v => { degR.current = v; if (spin.current) spin.current.style.transform = `rotateY(${v}deg)` }
  const [held, setHeld] = useState(false)
  const st = useRef({ x: 0, y: 0, d: 0, v: 0, t: 0, moved: false, raf: 0, id: null })
  const settle = (from, v) => {
    cancelAnimationFrame(st.current.raf)
    let d = from, vel = v
    const step = () => {
      vel *= 0.93; d += vel
      if (Math.abs(vel) < 0.4) {
        const target = Math.round(d / 180) * 180, start = d, t0 = performance.now()
        const ease = now => { const k = Math.min(1, (now - t0) / 380), e = 1 - (1 - k) ** 3; setDeg(start + (target - start) * e); if (k < 1) st.current.raf = requestAnimationFrame(ease) }
        st.current.raf = requestAnimationFrame(ease); return
      }
      setDeg(d); st.current.raf = requestAnimationFrame(step)
    }
    st.current.raf = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(st.current.raf), [])
  const down = e => {
    cancelAnimationFrame(st.current.raf)
    Object.assign(st.current, { x: e.clientX, y: e.clientY, d: degR.current, v: 0, t: performance.now(), moved: false, id: e.pointerId })
    setHeld(true)
  }
  const move = e => {
    const s = st.current
    if (s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    if (!s.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - s.y)) { s.moved = true; e.currentTarget.setPointerCapture?.(e.pointerId) }
    if (!s.moved) return
    const now = performance.now(), nd = s.d + dx * 0.7
    s.v = (nd - degR.current) / Math.max(16, now - s.t) * 16; s.t = now
    setDeg(nd)
  }
  const up = e => {
    const s = st.current
    if (s.id !== e.pointerId) return
    s.id = null; setHeld(false)
    if (s.moved) settle(degR.current, s.v)
  }
  // A drag ends with a click on whatever is under the finger: swallowed, so it opens nothing.
  const click = e => { if (st.current.moved) { e.stopPropagation(); e.preventDefault(); st.current.moved = false } }
  const turn = () => { cancelAnimationFrame(st.current.raf); const start = degR.current, target = Math.round(start / 180) * 180 + 180, t0 = performance.now()
    const ease = now => { const k = Math.min(1, (now - t0) / 650), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; setDeg(start + (target - start) * e); if (k < 1) st.current.raf = requestAnimationFrame(ease) }
    st.current.raf = requestAnimationFrame(ease) }
  return <div className="fs-turnwrap">
    <div className={'fs-turn' + (held ? ' held' : '')} style={{ '--fs-ratio': ratio }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}>
      <div className="fs-spin" ref={spin}>
        <div className="fs-face front">{front}</div>
        <div className="fs-face back">{back}</div>
      </div>
    </div>
    <button className="fs-turnbtn" onClick={turn} aria-label={t('Turn the body around')}>↻</button>
  </div>
}

// The body's height over its width, from its viewBox: the figure is sized to fit the screen's height.
const ratioOf = vb => { const [, , w, h] = String(vb || '').split(/\s+/).map(Number); return w > 0 && h > 0 ? Math.round(h / w * 1000) / 1000 : 1.8 }

/** All the skins, the ones you have and the ones still ahead. */
export function skinsSheet(level) {
  useUI.getState().openSheet(() => <div className="fs-sheet">
    <GemDefs />
    <h2>{t('Skins')}</h2>
    <p className="fs-muted">{t('Your body changes as your overall level goes up. Train every muscle group to raise it.')}</p>
    <div className="fs-skins">{TIERS.map((tr, i) => <div key={tr.id} className={'fs-skinrow' + (i <= level ? ' got' : '')}>
      <span className="fs-swatch" style={{ background: `linear-gradient(135deg, ${SKINS[tr.id].stops.join(', ')})` }} />
      <div><b>{tr.n} {i <= level ? '✓' : '🔒'}</b><small>{t(SKINS[tr.id].unlock)}</small>{i > level && <small>{t('Overall top {0}%', tr.top)}</small>}</div>
    </div>)}</div>
  </div>)
}

const SEEN_KEY = 'fs_skin_seen'
// One of the bodies on screen as a stand-alone SVG: every path keeps the fill, stroke and size it
// shows (read off the page, since the stylesheet does not travel), with the level materials'
// <defs> copied in, so it draws on a canvas exactly as you see it.
function bodySvg(face) {
  const src = document.querySelector(`.fs-face.${face} svg.fs-body`)
  if (!src) return null
  const out = src.cloneNode(true), a = src.querySelectorAll('path'), b = out.querySelectorAll('path')
  a.forEach((p, i) => {
    const cs = getComputedStyle(p), q = b[i]
    q.removeAttribute('class')
    q.setAttribute('style', [`fill:${cs.fill}`, `fill-opacity:${cs.fillOpacity}`, `stroke:${cs.stroke}`, `stroke-width:${cs.strokeWidth}`,
      `opacity:${cs.opacity}`, p.style.transform ? `transform:${p.style.transform};transform-box:fill-box;transform-origin:center` : ''].filter(Boolean).join(';'))
  })
  out.querySelectorAll('title').forEach(x => x.remove())
  const defs = [...document.querySelectorAll('svg.fs-defs defs')].map(d => d.innerHTML).join('')
  out.insertAdjacentHTML('afterbegin', `<defs>${defs}</defs>`)
  out.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const [, , w, h] = (src.getAttribute('viewBox') || '0 0 727 1280').split(/\s+/).map(Number)
  out.setAttribute('width', w); out.setAttribute('height', h)
  return { xml: new XMLSerializer().serializeToString(out), ratio: w / h }
}
const loadSvg = ({ xml }) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml) })

/** The picture to share: both sides of the body as they are now, on a story-sized card. */
export async function bodyPicture(tier, ov, map) {
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), stops = SKINS[tier?.id || 'none'].stops
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b1020'); bg.addColorStop(1, '#151b33'); g.fillStyle = bg; g.fillRect(0, 0, W, H)
  const glow = g.createRadialGradient(W / 2, H * 0.5, 40, W / 2, H * 0.5, 760); glow.addColorStop(0, stops[0] + '66'); glow.addColorStop(1, '#0000'); g.fillStyle = glow; g.fillRect(0, 0, W, H)
  g.textAlign = 'center'; g.fillStyle = '#fff'
  g.font = '800 96px -apple-system, Inter, system-ui, sans-serif'; g.fillText(tier ? tier.n : 'FitSmarter', W / 2, 200)
  g.font = '600 42px -apple-system, Inter, system-ui, sans-serif'; g.fillStyle = '#C9D4EA'
  g.fillText(ov ? t('Top {0}% of gym-goers', topTxt(ov.pct)) : t('My body, level by level'), W / 2, 268)
  // the two sides, side by side
  const faces = ['front', 'back'].map(bodySvg).filter(Boolean)
  const imgs = await Promise.all(faces.map(f => loadSvg(f).catch(() => null)))
  const bh = 1180, top = 330
  imgs.forEach((img, i) => { if (!img) return
    const bw = bh * faces[i].ratio, x = faces.length > 1 ? (i === 0 ? W / 2 - bw - 10 : W / 2 + 10) : (W - bw) / 2
    g.drawImage(img, x, top, bw, bh) })
  // the three strongest muscles
  const best = Object.entries(map || {}).sort((a, b) => b[1].pct - a[1].pct).slice(0, 3)
  g.font = '600 38px -apple-system, Inter, system-ui, sans-serif'
  best.forEach(([m, r], i) => { g.fillStyle = r.tier.c; g.fillText(`${t(MUSCLE_NAME[m])} · ${r.tier.n}`, W / 2, top + bh + 70 + i * 54) })
  g.font = '800 54px -apple-system, Inter, system-ui, sans-serif'; g.fillStyle = '#4C8DFF'; g.fillText('FitSmarter', W / 2, H - 70)
  return new Promise(r => { try { c.toBlob(r, 'image/png') } catch { r(null) } })
}
// Made before the tap: a browser opens its share sheet only straight from a tap, and drawing the
// picture first took long enough for Safari to refuse it, silently.
let READY = null
async function prepareShare(tier, ov, map) {
  const key = `${tier?.id}|${ov?.pct}|${Object.entries(map || {}).map(([m, r]) => m + r.tier.id).join()}`
  if (READY?.key === key && READY.blob) return READY.blob
  const blob = await bodyPicture(tier, ov, map)
  READY = { key, blob, tier, ov, map }
  return blob
}
function shareBody(tier) {
  const toast = (m, o) => { try { useUI.getState().toast(m, o) } catch { /* */ } }
  const name = `fitsmarter-${tier?.id || 'body'}.png`
  const send = blob => {
    if (!blob) { toast(t('Could not draw the picture.')); return }
    const file = new File([blob], name, { type: 'image/png' })
    if (!MOBILE && navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: 'FitSmarter' }).catch(e => {
        // refused for not coming straight from a tap: the picture is ready now, so one more tap shares it
        if (e?.name === 'NotAllowedError') toast(t('Picture ready. Tap Share again.'))
      })
      return
    }
    shareImage(blob, name, 'FitSmarter', toast)
  }
  if (READY?.blob && READY.tier?.id === tier?.id) send(READY.blob)
  else prepareShare(tier, READY?.ov, READY?.map).then(send)
}

function unlockSheet(tier) {
  useUI.getState().openSheet(close => <div className="fs-sheet fs-unlock" style={{ '--skin-a': SKINS[tier.id].stops[0], '--skin-b': SKINS[tier.id].stops.at(-1) }}>
    <GemDefs />
    <div className="fs-unlock-orb"><Gem tier={tier} size={84} /></div>
    <h2>{t('New skin: {0}', tier.n)}</h2>
    <p>{t(SKINS[tier.id].unlock)}</p>
    <div className="fs-two"><button className="btn fs-primary" onClick={() => shareBody(tier)}>{t('Share')}</button>
      <button className="btn" onClick={close}>{t('Nice!')}</button></div>
    <p className="fs-small fs-muted">{t('Instagram, WhatsApp or anywhere: a picture of your body at {0}.', tier.n)}</p>
  </div>, { kind: 'center' })
}

const REGION_NAME = { push: 'chest, shoulders and triceps', pull: 'back and biceps', legs: 'legs', core: 'abs and lower back' }
const nameOf = id => { const ex = exerciseOf(id); return ex ? exerciseNameFor(ex) : id }
const fmtW = (kg, unit) => { const v = unit === 'lb' ? kg / LB : kg; return `${Math.round(v * 2) / 2} ${unit}` }
const setText = (id, s, unit) => (isRepsRated(id) ? t('{0} reps', s.r) : `${+(+s.w).toFixed(1)} ${unit} × ${s.r}`)
const ARROW = { up: '▲', down: '▼', flat: '=' }
const Trend = ({ r }) => r?.trend ? <i className={'fs-trend ' + r.trend} aria-label={t(r.trend === 'up' ? 'Stronger than last time' : r.trend === 'down' ? 'Weaker than last time' : 'Same as last time')}>{ARROW[r.trend]}{r.change ? ` ${Math.abs(r.change)}%` : ''}</i> : null
// The target as you will type it: a barbell's plates per side (fitsmarter/weight-rule.js), the rest as stored.
const sideOf = (id, w) => { const base = baseWeightFor(useStore.getState().S, id); return Math.max(0, Math.round((w - base) / 2 * 100) / 100) }
const nextText = (id, n, unit) => {
  if (!n) return ''
  if (n.sec) return `${n.sec} s`
  if (isRepsRated(id) || !n.w) return t('{0} reps', n.r)
  const w = `${+(+n.w).toFixed(2)} ${unit}${n.r ? ` × ${n.r}` : ''}`
  return loadKindFor(useStore.getState().S, { id }) === 'pairs' ? `${w} (${t('{0} per side', sideOf(id, n.w))})` : w
}
const whyText = n => {
  if (n.why === 'plan') return [n.reason ? t(...n.reason) : '', n.routine ? t('{0} · {1}', n.routine, t(n.policyName || '')) : ''].filter(Boolean).join(' · ')
  return n.why === 'weight' ? t('You reached {0} reps: add weight and start again at {1}.', 12, 8) : t('Same weight, one more rep. At {0} reps you add weight.', 12)
}
const dayText = ts => (ts ? new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '')
const BENCH = () => CATALOGUE.find(e => (e.n || '').toLowerCase() === 'barbell bench press')

export function levelsSheet(prof) {
  const ex = BENCH()
  useUI.getState().openSheet(close => <div className="fs-sheet">
    <GemDefs />
    <h2>{t('Strength levels')}</h2>
    <p className="fs-muted">{t('Every set you log becomes a 10-rep equivalent and is compared with gym-goers of your sex, body weight, age and height. Each muscle takes the level of its best exercise.')}</p>
    <div className="fs-lvls">{TIERS.slice(1).map(tr => <div key={tr.id} className="fs-lvl">
      <Gem tier={tr} size={34} />
      <div><b>{tr.n} <span>{t('top {0}%', tr.top)}</span></b><small>{t(TIER_TEXT[tr.id])}</small></div>
      {ex && <em>{fmtW(weightAtTop(ex, tr.top, prof), prof.unit)}</em>}
    </div>)}</div>
    <p className="fs-muted fs-small">{prof.weight
      ? t('Right column: barbell bench press, total weight × 10 reps for each level, for you ({0}).', fmtW(prof.weight, prof.unit))
      : t('Right column: barbell bench press, total weight × 10 reps for each level, for an 80 kg man. Log your body weight for your own numbers.')} {t('Below Bronze is Iron.')}</p>
    <div className="fs-howlog"><h3>{t('Balance')}</h3><p className="fs-small">{t('A muscle can be at most {0} levels above the weakest part of your body you train: legs, back and biceps, chest, shoulders and triceps, or abs and lower back. Strong lifts need the whole body, so no Diamond chest on Iron legs. A part you have never trained holds nothing back. Muscle memory counts: a part you trained before keeps credit for one level below its record.', GAP)}</p></div>
    <div className="fs-howlog"><h3>{t('How to log weights')}</h3><ul>
      <li><b>{t('Barbell')}</b> {t('Enter the plates on ONE side. The bar is added for you.')}</li>
      <li><b>{t('Dumbbells and kettlebells')}</b> {t('Enter the weight of ONE dumbbell (20 in each hand → 20).')}</li>
      <li><b>{t('Machines and cables')}</b> {t('Enter the number shown on the weight stack.')}</li>
      <li><b>{t('Bodyweight')}</b> {t('Log your reps; add weight only if you wear a belt or vest.')}</li>
    </ul></div>
    <button className="btn fs-full" onClick={close}>{t('Got it')}</button>
  </div>)
}

function muscleSheet(slug, map, prof, nav) {
  const r = map[slug], raw = r?.raw?.pct ?? r?.pct, nx = r && !r.capped && rateOf(r.ex) ? nextTier(r.ex, r.prim ? raw : raw / 0.6, prof) : null
  const sug = CATALOGUE.filter(e => rateOf(e) && (musclesOf(e)[slug] || 0) >= 0.75).sort((a, b) => Number(isClassicEx(b)) - Number(isClassicEx(a))).slice(0, 6)
  useUI.getState().openSheet(close => <MuscleSheet slug={slug} r={r} nx={nx} sug={sug} prof={prof} close={close} nav={nav} />)
}

// The opened animation, brought into view: the last rows open below the edge of the sheet.
function OpenMedia({ ex }) {
  const ref = useRef(null)
  useEffect(() => { const id = setTimeout(() => ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 60); return () => clearTimeout(id) }, [])
  return <div className="fs-exanim" ref={ref}><Media ex={ex} /></div>
}

// The muscle's card: the exercise's animation on top (the one you trained it with last, or a
// suggestion), then the numbers, then more exercises for it, each with its animation on a tap.
function MuscleSheet({ slug, r, nx, sug, prof, close, nav }) {
  const ex = exerciseOf(r?.ex || sug[0]?.id)
  // a tap on a suggestion opens its animation right under it, and closes it again
  const [open, setOpen] = useState(null)
  return <div className="fs-sheet">
    <GemDefs />
    <h2>{t(MUSCLE_NAME[slug])}</h2>
    {ex && <div className="fs-exanim"><Media ex={ex} /><small>{exerciseNameFor(ex)}</small></div>}
    {r ? <>
      <div className="fs-mhead"><Gem tier={r.tier} size={56} /><div><b>{r.tier.n}</b><span>{t('Top {0}% of gym-goers like you', topTxt(r.raw ? r.raw.pct : r.pct))}</span></div></div>
      {r.capped && <div className="fs-held"><b>🔒 {t('Held at {0}', r.tier.n)}</b>
        <span>{t('Your lifts here are {0}, but your {1} are at {2}. A muscle can be at most {3} levels above your weakest part of the body.', r.raw.tier.n, t(REGION_NAME[r.capped.by]), r.capped.at.n, GAP)}</span>
        <small>{t('Bring your {0} to {1} to unlock {2}.', t(REGION_NAME[r.capped.by]), TIERS[Math.max(0, tierIndex(r.raw.tier.id) - GAP)].n, r.raw.tier.n)}</small></div>}
      <div className="fs-kv"><span>{t('Latest')} · {dayText(r.at)}</span><b>{nameOf(r.ex)} · {setText(r.ex, r.s, prof.unit)} <Trend r={r} /></b></div>
      {r.prev && <div className="fs-kv"><span>{t('Before')} · {dayText(r.prev.at)}</span><b>{setText(r.ex, r.prev.s, prof.unit)}</b></div>}
      {r.best && r.best.at !== r.at && r.best.at !== r.prev?.at && <div className="fs-kv"><span>{t('Record')} · {dayText(r.best.at)}</span><b>{setText(r.ex, r.best.s, prof.unit)}</b></div>}
      {r.next && <div className="fs-overload"><b>{t('Progressive overload')}</b>
        <span>{t('Next time on {0}: {1}', nameOf(r.ex), nextText(r.ex, r.next, prof.unit))}</span>
        <small>{whyText(r.next)}</small>
        {r.next.why !== 'plan' && <small>{t('Not in any routine yet: add it to a routine and your plan sets the weight.')}</small>}</div>}
      {!r.prim && <p className="fs-small fs-muted">{t('assisting muscle, counts 60%')}</p>}
      <p className="fs-small fs-muted">{t('Levels and muscle size follow your most recent session, not your all-time best.')}</p>
      {nx && <p className="fs-next"><Gem tier={nx.tier} size={18} /> {isRepsRated(r.ex) ? t('Next: {0} at {1} reps on {2}', nx.tier.n, Math.ceil(nx.value), nameOf(r.ex)) : t('Next: {0} at {1} × 10 on {2}', nx.tier.n, fmtW(nx.value, prof.unit), nameOf(r.ex))}</p>}
    </> : <p className="fs-muted">{t('Not trained yet. Log one of these to light it up:')}</p>}
    <h3 className="fs-sug-h">{t('Recommended exercises')}</h3>
    <div className="fs-sug">{sug.filter(e => e.id !== ex?.id).map(e => <div key={e.id} className={'fs-sug-i' + (e.id === open ? ' on' : '')}>
      <button aria-expanded={e.id === open} onClick={() => setOpen(e.id === open ? null : e.id)}>
        <Thumb ex={e} /><span>{exerciseNameFor(e)}</span><Icon name={e.id === open ? 'chevronUp' : 'chevronDown'} /></button>
      {e.id === open && <OpenMedia ex={e} />}
    </div>)}</div>
    <button className="btn fs-full" onClick={() => { close(); nav('/library') }}>{t('Browse exercises')}</button>
  </div>
}

/** The Body screen's line about the cloud: nothing while it syncs fine, a tap to sync when it does not. */
function DriveLine() {
  const s = useCloud()
  if (!s.on) return null
  // quiet while all is well: only a sync that needs a tap says so
  if (s.error && !s.busy) return <button className="fs-drive-line fs-drive-tap" onClick={() => syncNow({ interactive: true }).catch(() => {})}>☁ {t('Tap to sync with {0}', s.label)}</button>
  return null
}

export default function Hub() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  // every visit to Body syncs with the cloud, like the Sync now button
  useEffect(() => { if (STANDALONE) syncOnOpen() }, [])
  const geo = useGeometry()
  const [height, setHeight] = useState(readHeight)
  const prof = useMemo(() => profileOf(S, { height }), [S, height])
  const map = useMemo(() => muscleTiers(S, prof), [S, prof])
  const ov = overall(map)
  const g = geo && (geo[prof.sex === 'f' ? 'female' : 'male'] || geo.male)
  const trained = Object.entries(map).sort((a, b) => b[1].pct - a[1].pct)
  const onMuscle = slug => muscleSheet(slug, map, prof, nav)
  const saveHeight = v => { const n = Math.round(Number(v)) || 0; setHeight(n); try { n ? localStorage.setItem(HEIGHT_KEY, String(n)) : localStorage.removeItem(HEIGHT_KEY) } catch { /* private mode */ } }
  const missing = !prof.weight || !S?.birthYear || !height
  // #/body?skin=gold previews a skin without changing anything (and without the unlock sheet).
  // a level to look at instead of your own: a gem tapped in the strip, or #/body?skin=gold
  const [peek, setPeek] = useState(null)
  const preview = peek || new URLSearchParams(location.hash.split('?')[1] || '').get('skin')
  const forced = preview && TIERS.some(x => x.id === preview) ? preview : null
  const skin = forced || skinOf(ov), level = forced ? tierIndex(forced) : skinLevel(ov), upcoming = nextSkin(level)
  // A level you reach for the first time shows its new skin once.
  useEffect(() => {
    if (forced || level < 0) return   // nothing loaded yet, or nothing trained: nothing to compare
    let seen = -1
    try { seen = Number(localStorage.getItem(SEEN_KEY) ?? -1) } catch { /* private mode */ }
    if (level > seen && level >= 0) {
      const tier = TIERS[level]
      setTimeout(() => unlockSheet(tier), 400)
    }
    if (level !== seen) try { localStorage.setItem(SEEN_KEY, String(level)) } catch { /* private mode */ }
  }, [level])
  // Since you last looked: muscles that went up glow green, down glow red, and a note says which.
  const [moves, setMoves] = useState([])
  useEffect(() => {
    if (forced) return
    const c = changesSince(map)
    markSeen(map)
    if (!c.length) return
    setMoves(c)
    const tm = setTimeout(() => setMoves([]), 7000)
    return () => clearTimeout(tm)
  }, [JSON.stringify(Object.entries(map).map(([m, r]) => [m, r.tier.id]))])
  // a level being previewed: every muscle wears it
  const shown = useMemo(() => (forced ? Object.fromEntries(MUSCLES.map(m => [m, { ...map[m], pct: map[m]?.pct ?? 0, tier: TIERS[level], capped: null }])) : map), [forced, map, level])
  // The special effect when something changes: a wave of light up the body and rising sparks for
  // an improvement, a red wave down, falling shards and a shake for a drop. It plays when muscles
  // moved since you last looked, and when you switch the level you are looking at.
  const [fx, setFx] = useState(null)
  const lastLevel = useRef(level)
  const play = dir => { const id = Date.now(); setFx({ dir, id }); setTimeout(() => setFx(f => (f?.id === id ? null : f)), 2400) }
  useEffect(() => { if (level !== lastLevel.current && lastLevel.current !== null) play(level > lastLevel.current ? 'up' : 'down'); lastLevel.current = level }, [level])
  useEffect(() => { if (moves.length) play(moves.filter(x => x.dir === 'up').length >= moves.filter(x => x.dir === 'down').length ? 'up' : 'down') }, [moves])
  // only the muscles that moved glow one by one: all of them at once is too much for a phone
  const moved = Object.fromEntries(moves.map(x => [x.slug, x.dir]))
  // the share picture is drawn ahead, once the body has settled, so Share opens at once
  useEffect(() => {
    if (!g || forced) return
    const tm = setTimeout(() => prepareShare(level >= 0 ? TIERS[level] : null, ov, map).catch(() => {}), 1500)
    return () => clearTimeout(tm)
  }, [g, forced, level, JSON.stringify(Object.entries(map).map(([m, r]) => [m, r.tier.id]))])
  // Body is one screen: everything on it fits, so the page under it does not scroll.
  useLayoutEffect(() => { const c = document.documentElement.classList; c.add('fs-fit'); return () => c.remove('fs-fit') }, [])
  const profile = () => useUI.getState().openSheet(() => <ProfileSheet prof={prof} height={height} saveHeight={saveHeight} />)
  return <div className="fs-fitpage">
    <div className="hdr"><div style={{ flex: 1 }}><h1>{t('Body')}</h1>{STANDALONE && <DriveLine />}</div>
      <button className="btn fs-lvlbtn" onClick={() => nav('/stats')}>{t('Stats')}</button></div>
    <div className="fs-hub">
      <GemDefs /><LookDefs />
      <div className="fs-tiers">{TIERS.slice(1).map(tr => <button key={tr.id} className={(forced ? forced === tr.id : ov?.tier.id === tr.id) ? 'on' : ''}
        onClick={() => setPeek(p => (p === tr.id ? null : tr.id))} aria-label={t('See the body at {0}', tr.n)} aria-pressed={forced === tr.id}>
        <Gem tier={tr} size={24} /><small>{t('{0}%', tr.top)}</small></button>)}</div>
      <div className={'fs-peekbar' + (forced || missing ? '' : ' alone')}>{forced
        ? <><span>{t('Preview: {0}', TIERS[tierIndex(forced)].n)}</span><button onClick={() => { setPeek(null); if (location.hash.includes('skin=')) location.hash = '#/body' }}>{t('Back to my body')}</button></>
        : <>{missing && <button onClick={profile}>{t('For accurate levels')}</button>}<button onClick={() => levelsSheet(prof)}>{t('What the levels mean')}</button></>}</div>
      <div data-tour="fs-body" className={'fs-stage skin-' + skin + ' ' + skinClasses(level) + (fx ? ' fx-now-' + fx.dir : '')} style={{ '--skin-a': SKINS[skin].stops[0], '--skin-b': SKINS[skin].stops.at(-1) }}>
        {moves.length > 0 && <div className="fs-delta" role="status" onClick={() => setMoves([])}>{[...moves.filter(x => x.dir === 'up').slice(0, 3), ...moves.filter(x => x.dir === 'down').slice(0, 2)].map(x => <div key={x.slug} className={x.dir}>
          <i>{x.dir === 'up' ? '▲' : '▼'}</i><b>{t(MUSCLE_NAME[x.slug])}</b><span>{x.from ? x.from.n : t('Untrained')} → {x.to ? x.to.n : t('Untrained')}</span></div>)}
          {moves.length > Math.min(3, moves.filter(x => x.dir === 'up').length) + Math.min(2, moves.filter(x => x.dir === 'down').length) && <small>{t('+{0} more', moves.length - Math.min(3, moves.filter(x => x.dir === 'up').length) - Math.min(2, moves.filter(x => x.dir === 'down').length))}</small>}</div>}
        {level >= 3 && <div className="fs-aura" aria-hidden="true" />}
        {fx && <div key={fx.id} className={'fs-fx ' + fx.dir} aria-hidden="true"><span className="fs-fx-wave" />
          {Array.from({ length: 22 }, (_, i) => <i key={i} style={{ '--i': i, '--x': ((i * 37) % 100) + '%' }} />)}<b>{fx.dir === 'up' ? '▲' : '▼'}</b></div>}
        {level >= 7 && <div className="fs-particles" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>}
        <div className="fs-call tl">{ov ? <Gem tier={ov.tier} size={34} /> : null}<b>{t('Overall')}</b><small>{ov ? `${ov.tier.n} · ${t('top {0}%', topTxt(ov.pct))}` : t('No lifts yet')}</small></div>
        {g ? <Turntable ratio={ratioOf(g.front.vb)} front={<Fade k={skin + level}><Body view={g.front} map={shown} onMuscle={onMuscle} skin={skin} level={level} moved={moved} /></Fade>}
          back={<Fade k={skin + level}><Body view={g.back} map={shown} onMuscle={onMuscle} skin={skin} level={level} moved={moved} /></Fade>} /> : <div className="fs-bodies ph" />}
        {g && <button className="fs-sharebtn" onClick={() => shareBody(level >= 0 ? TIERS[level] : null)} aria-label={t('Share')}>{t('Share')}</button>}
      </div>
      <button className="fs-nextskin" onClick={() => skinsSheet(level)}>
        <span className="fs-swatch" style={{ background: `linear-gradient(135deg, ${SKINS[upcoming ? upcoming.id : skin].stops.join(', ')})` }} />
        <span>{upcoming ? <><b>{t('Next skin: {0}', upcoming.n)}</b><small>{t('{0} Reach overall top {1}%.', t(SKINS[upcoming.id].unlock), upcoming.top)}</small></>
          : <><b>{t('Every skin unlocked')}</b><small>{t('You are a Greek statue. Keep it.')}</small></>}</span>
        <i>›</i>
      </button>
      {!trained.length && <p className="fs-empty">{t('Log weights and reps: your muscles light up and grow. Tap a gem for the levels.')}</p>}
    </div>
  </div>
}

/** What the levels still need to know about you: height, body weight, sex and birth year. */
function ProfileSheet({ prof, height, saveHeight }) {
  const S = useStore(s => s.S)
  return <div className="fs-sheet">
    <h2>{t('For accurate levels')}</h2>
    <label className="fs-field">{t('Height (cm)')}<input className="input" type="number" inputMode="numeric" min="120" max="230" defaultValue={height || ''} onChange={e => { const n = Number(e.target.value); if (!e.target.value || (n >= 120 && n <= 230)) saveHeight(e.target.value) }} /></label>
    <p className="fs-small fs-muted">{t('Sex: {0} · Birth year: {1} · Body weight: {2}', prof.sex === 'f' ? t('Female') : t('Male'), S?.birthYear || '–', prof.weight ? fmtW(prof.weight, prof.unit) : '–')}</p>
    <div className="fs-two">
      {!prof.weight && <button className="btn" onClick={() => bwSheet()}>{t('Body weight')}</button>}
      {!S?.birthYear && <button className="btn" onClick={() => aboutYouSheet()}>{t('Sex and birth year')}</button>}
    </div>
  </div>
}

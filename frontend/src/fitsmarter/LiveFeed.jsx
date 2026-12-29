// FitSmarter Live, once two people are connected: everyone in a row of rings on top, their workouts
// as posts with a heart, and a profile for each to compare with. The people and the posts are
// lib/live-friends.js and lib/live-feed.js. Part of this AGPL fork.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { postsOf, postModel, span } from '../lib/live-feed.js'
import { useLive, refresh, like, disconnect } from '../lib/live-friends.js'
import { DAY_MS, summaryOf } from '../lib/compete-live.js'
import { likenessOf } from '../lib/lifetime.js'
import { menuSheet, confirmSheet } from '../sheets.jsx'
import { Button } from '../components/ui.jsx'
import { W, H, cardsOf, drawCard } from './share-cards.js'
import { IDEAS_TO, ideaMail } from './Feedback.jsx'
import Icon from '../components/Icon.jsx'
import Duel from './LiveDuel.jsx'

const POLL_MS = 20000
export const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?'
const HUES = [214, 330, 262, 24, 168, 290, 45, 190]
const hue = n => HUES[[...String(n)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length]
export const Face = ({ name, ring = false, gone = false }) => <span className={'fs-face' + (ring ? ' ring' : '') + (gone ? ' gone' : '')} aria-hidden="true"><i style={{ '--h': hue(name) }}>{initials(name)}</i></span>

function useBody(S) {
  const [b, set] = useState(null)
  useEffect(() => { let live = true; import('../lib/body-geometry.js').then(m => { if (live) set(m.default) }).catch(() => {}); return () => { live = false } }, [])
  return b && (b[S.body] || b.male)
}
/** One picture of a post, painted only while it is on screen (a full one is 6 MB of memory). */
function Card({ id, model, body, name, scale = 0.5, bg = 'dark', kg }) {
  const ref = useRef(null), [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !ref.current) return
    const io = new IntersectionObserver(es => setSeen(es.at(-1).isIntersecting), { rootMargin: '300px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = seen ? W * scale : 1; c.height = seen ? H * scale : 1
    const ctx = seen && c.getContext?.('2d')
    if (!ctx) return
    ctx.scale(scale, scale)
    drawCard(ctx, id, model, { bg, body, user: name, like: likenessOf(kg) })
  }, [seen, id, model, body, name, scale, bg, kg])
  return <canvas ref={ref} role="img" aria-label={model.title} />
}

const Heart = ({ on }) => <svg viewBox="0 0 24 24" className={'fs-heart' + (on ? ' on' : '')} aria-hidden="true"><path d="M12 20.5C7 16.8 2.8 13.2 2.8 8.9C2.8 6.1 4.9 4 7.6 4C9.3 4 11 4.9 12 6.5C13 4.9 14.7 4 16.4 4C19.1 4 21.2 6.1 21.2 8.9C21.2 13.2 17 16.8 12 20.5Z" /></svg>

function Post({ p, who, S, body, openProfile }) {
  const model = useMemo(() => postModel(p, S.unit), [p, S.unit])
  const cards = useMemo(() => cardsOf(model, { kg: p.kg }), [model, p.kg])
  const [at, setAt] = useState(0), [pop, setPop] = useState(0), tap = useRef(0)
  const mine = !who.secret, on = !mine && who.mine.includes(p.id), liked = mine ? who.likes[p.id] || [] : []
  const heart = v => { if (!mine) { like(who.secret, p.id, v); if (v) setPop(x => x + 1) } }
  const slid = e => { const el = e.currentTarget; setAt(Math.max(0, Math.min(cards.length - 1, Math.round(Math.abs(el.scrollLeft) / (el.clientWidth || 1))))) }
  const twice = () => { const n = Date.now(); if (n - tap.current < 320) { heart(true); tap.current = 0 } else tap.current = n }
  const likes = [...(on ? [t('you')] : []), ...liked]
  return <article className="fs-post">
    <header>
      <button type="button" className="fs-post-who" onClick={openProfile}><Face name={who.name} ring={!mine} /><span><b>{who.name}</b><small>{p.t}</small></span></button>
      {!mine && <button type="button" className="iconbtn" aria-label={t('Options for {0}', who.name)} onClick={() => friendMenu(who, openProfile)}><Icon name="more" /></button>}
    </header>
    <div className="fs-post-pics" onScroll={slid} onClick={twice}>{cards.map(c => <Card key={c} id={c} model={model} body={body} name={who.name} kg={p.kg} bg={mine ? 'blue' : 'dark'} />)}</div>
    {pop > 0 && <span key={pop} className="fs-post-pop" aria-hidden="true"><Heart on /></span>}
    <div className="fs-post-acts">
      {mine ? <span className="fs-post-btn"><Heart on={liked.length > 0} /></span>
        : <button type="button" className="fs-post-btn" aria-pressed={on} aria-label={t('Like')} onClick={() => heart(!on)}><Heart on={on} /></button>}
      {!mine && <button type="button" className="fs-post-btn" aria-label={t('Compare')} onClick={openProfile}><Icon name="chart" /></button>}
      {cards.length > 1 && <span className="fs-post-dots" aria-hidden="true">{cards.map((c, i) => <i key={c} className={i === at ? 'on' : ''} />)}</span>}
    </div>
    {likes.length > 0 && <p className="fs-post-likes">{t('Liked by {0}', likes.join(', '))}</p>}
    <p className="fs-post-cap"><b>{who.name}</b> {[p.t, p.dur, tn('{0} exercise', '{0} exercises', p.l.length)].filter(Boolean).join(' · ')}</p>
    <time>{t('{0} ago', span(Date.now() - p.at))}</time>
  </article>
}

function friendMenu(f, openProfile) {
  menuSheet({ title: f.name, subtitle: t('Connected for {0} more', span(f.end - Date.now())), items: [
    { icon: 'chart', label: t('Compare'), onClick: openProfile },
    ...(IDEAS_TO ? [{ icon: 'flag', label: t('Report'), onClick: () => { window.location.href = ideaMail(IDEAS_TO, 'problem', `Report about ${f.name} on Live: `, 'v' + __APP_VERSION__) } }] : []),
    { icon: 'xmark', label: t('Disconnect'), danger: true, onClick: () => confirmSheet({ title: t('Disconnect from {0}?', f.name), message: t('You both stop seeing each other’s workouts now.'), confirmText: t('Disconnect'), danger: true, onConfirm: () => disconnect(f.secret) }) },
  ] })
}

function Profile({ secret, close }) {
  const S = useStore(s => s.S), f = useLive().friends.find(x => x.secret === secret), body = useBody(S)
  const [tab, setTab] = useState('grid'), [open, setOpen] = useState(null)
  const me = useMemo(() => summaryOf(S, S.liveName || ''), [S.workouts, S.liveName])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return <div className="fs-sheet"><h2>{t('Not connected anymore')}</h2><Button onClick={close}>{t('Close')}</Button></div>
  const posts = f.feed?.posts || [], one = posts.find(p => p.id === open), st = f.stats || {}
  return <div className="fs-prof">
    <div className="fs-prof-top"><Face name={f.name} ring /><dl>
      <div><dd>{st.month || 0}</dd><dt>{t('workouts')}</dt></div><div><dd>{st.streak || 0}</dd><dt>{t('week streak')}</dt></div><div><dd>{Math.round((st.min || 0) / 60)}</dd><dt>{t('hours')}</dt></div></dl></div>
    <h2>{f.name}</h2>
    <p className="fs-muted fs-small">{t('Connected for {0} more', span(f.end - Date.now()))}</p>
    <div className="fs-prof-tabs" role="tablist">{[['grid', 'grid'], ['duel', 'chart']].map(([id, icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} aria-label={id === 'grid' ? t('Workouts') : t('Compare')} onClick={() => { setTab(id); setOpen(null) }}><Icon name={icon} /></button>)}</div>
    {tab === 'duel' ? (f.stats ? <Duel S={S} me={me} them={{ ...f.stats, name: f.name }} /> : null)
      : one ? <Post p={one} who={f} S={S} body={body} openProfile={() => setOpen(null)} />
      : posts.length ? <div className="fs-prof-grid">{posts.map(p => <button key={p.id} type="button" onClick={() => setOpen(p.id)}><Thumb p={p} unit={S.unit} body={body} /></button>)}</div>
      : <p className="fs-muted" style={{ textAlign: 'center' }}>{t('No workouts in the last days.')}</p>}
  </div>
}
const Thumb = ({ p, unit, body }) => { const m = useMemo(() => postModel(p, unit), [p, unit]); return <Card id={m.levels ? 'body' : 'lifts'} model={m} body={body} name="" scale={0.25} kg={p.kg} /> }
const openProfile = secret => useUI.getState().openSheet(close => <Profile secret={secret} close={close} />)

export default function LiveFeed({ S, onAdd }) {
  const { friends, met } = useLive(), body = useBody(S), [, turn] = useState(0)
  useEffect(() => {
    refresh()
    const id = setInterval(() => { if (!document.hidden) { refresh(); turn(x => x + 1) } }, POLL_MS)
    return () => clearInterval(id)
  }, [])
  const mine = useMemo(() => postsOf(S), [S.workouts, S.unit])   // eslint-disable-line react-hooks/exhaustive-deps
  const likes = {}
  for (const f of friends) for (const id of f.theirs) (likes[id] ||= []).push(f.name)
  const me = { name: S.liveName || t('You'), likes }
  const all = [...friends.flatMap(f => (f.feed?.posts || []).map(p => ({ p, who: f, key: f.secret + p.id }))), ...mine.map(p => ({ p, who: me, key: 'me' + p.id }))].sort((a, b) => b.p.at - a.p.at).slice(0, 40)
  return <div className="fs-ig">
    <div className="fs-stories" role="group" aria-label={t('People you are connected to')}>
      <button type="button" className="fs-story add" onClick={onAdd} data-tour="fs-compete"><span className="fs-story-f"><Face name={me.name} /><em><Icon name="plus" /></em></span><span>{t('Connect')}</span></button>
      {friends.map(f => <button key={f.secret} type="button" className="fs-story" style={{ '--left': Math.max(0, Math.min(1, (f.end - Date.now()) / DAY_MS)) }} onClick={() => openProfile(f.secret)}><Face name={f.name} ring /><span>{f.name}</span><small>{span(f.end - Date.now())}</small></button>)}
      {met.map(m => <button key={m.pid + m.name + m.at} type="button" className="fs-story met" onClick={onAdd}><Face name={m.name} gone /><span>{m.name}</span><small>{t('Reconnect')}</small></button>)}
    </div>
    {all.map(x => <Post key={x.key} p={x.p} who={x.who} S={S} body={body} openProfile={() => { if (x.who.secret) openProfile(x.who.secret) }} />)}
    {!all.length && <p className="fs-muted" style={{ textAlign: 'center', padding: 24 }}>{t('Workouts from the last 7 days show up here.')}</p>}
  </div>
}

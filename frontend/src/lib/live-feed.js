// FitSmarter Live: the workouts a phone shows the people it is connected to, as posts. Pure: what
// goes out (feedOf), what came in checked (readFeed), and a post as the picture cards draw it
// (postModel → fitsmarter/share-cards.js). Only workouts logged in FitSmarter: nothing read from
// Health Connect or Apple Health, no notes, photos or body weight. Part of this AGPL fork.
import { shareCardModel } from './share-card.js'
import { isFromHealth } from './activities.js'
import { MUSCLES } from './muscles.js'
import { EXIDX } from './exercises.js'
import { exerciseNameFor, t } from './i18n-core.js'
import { sessionVolume, countsWarmups } from './history.js'
import { fmtDate, fmtNum, isoOf } from './format.js'
import { speedUnitOf } from './speed.js'

export const FEED_DAYS = 7, FEED_MAX = 12, LIFTS_MAX = 12
const LB = 0.45359237
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '')
const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0)

/** My workouts of the last FEED_DAYS days as posts, the newest first. */
export function postsOf(S, now = Date.now()) {
  const from = isoOf(new Date(now - (FEED_DAYS - 1) * 864e5)), kg = S.unit === 'lb' ? LB : 1
  return (S.workouts || []).filter(w => w?.id && w.d >= from && w.entries?.length).slice(-FEED_MAX).reverse().map(w => {
    const m = shareCardModel(w, { unit: S.unit, warmups: countsWarmups(S), state: S, speedUnit: speedUnitOf(S), nameOf: e => (EXIDX[e.id] ? exerciseNameFor(EXIDX[e.id]) : (e.n || e.id)) })
    const val = id => { const v = m.stats.find(s => s.id === id)?.value; return v && v !== '–' ? String(v) : '' }
    // Filled in from Apple Health or Health Connect: its time and length came from there and stay on
    // the phone. The exercises and sets were typed in here.
    const health = isFromHealth(w)
    return { id: String(w.id), at: health ? Date.parse(w.d + 'T00:00') || now : Number(w.end) || Date.parse(w.d + 'T12:00') || now, t: m.title, dur: health ? '' : val('duration'), kg: Math.round(sessionVolume(w, S) * kg), sets: val('sets'),
      l: m.lifts.slice(0, LIFTS_MAX).map(l => ({ n: l.name, s: l.sets, b: l.best || '', ...(l.pr ? { pr: 1 } : {}) })),
      m: m.levels ? Object.fromEntries(Object.entries(m.levels).filter(([, v]) => v > 0)) : {} }
  })
}
/** What goes to the other phone. `pid` is this phone's own random name, to know it again. */
export const feedOf = (S, pid, now) => ({ v: 1, pid, posts: postsOf(S, now) })

const PID = /^[0-9a-f]{16}$/, ID = /^[\w.:-]{1,80}$/
function readPost(p, now) {
  if (!p || typeof p !== 'object' || !ID.test(String(p.id || ''))) return null
  const l = (Array.isArray(p.l) ? p.l : []).slice(0, LIFTS_MAX).map(x => ({ n: str(x?.n, 80), s: Math.max(1, Math.round(num(x?.s, 99))), b: str(x?.b, 40), ...(x?.pr ? { pr: 1 } : {}) })).filter(x => x.n)
  if (!l.length) return null
  const m = {}
  for (const k of MUSCLES) if (num(p.m?.[k], 4)) m[k] = Math.round(num(p.m[k], 4))
  return { id: String(p.id), at: Math.min(num(p.at, 9e15), now), t: str(p.t, 80) || t('Workout'), dur: str(p.dur, 20), kg: num(p.kg, 1e6), sets: str(p.sets, 6), l, m }
}
/** Another phone's feed, checked: odd posts are left out. null when it is none. */
export function readFeed(o, now = Date.now()) {
  if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.posts)) return null
  return { v: 1, pid: PID.test(o.pid || '') ? o.pid : '', posts: o.posts.slice(0, FEED_MAX).map(p => readPost(p, now)).filter(Boolean) }
}
/** The ids of my posts they like. */
export const readLikes = o => (Array.isArray(o) ? o.filter(x => typeof x === 'string' && ID.test(x)).slice(0, 60) : [])

/** A post as lib/share-card.js's model, in this phone's units. */
export function postModel(p, unit = 'kg') {
  const vol = p.kg ? `${fmtNum(Math.round(unit === 'lb' ? p.kg / LB : p.kg))} ${unit}` : ''
  return { title: p.t, date: fmtDate(isoOf(new Date(p.at)), true), streak: 0, levels: Object.keys(p.m || {}).length ? Object.fromEntries(MUSCLES.map(k => [k, p.m[k] || 0])) : null,
    stats: [{ id: 'duration', value: p.dur || '–' }, { id: 'volume', value: vol || '–' }, { id: 'sets', value: p.sets || '–' }, { id: 'prs', value: String(p.l.filter(l => l.pr).length || '–') }],
    lifts: p.l.map(l => ({ id: l.n, name: l.n, sets: l.s, best: l.b, pr: !!l.pr })) }
}

/** "now", "5 min", "3 h", "2 d": how long ago, or how long is left. */
export function span(ms) {
  const min = Math.max(0, Math.round(ms / 60000))
  return min < 1 ? t('now') : min < 60 ? t('{0} min', min) : min < 48 * 60 ? t('{0} h', Math.round(min / 60)) : t('{0} d', Math.round(min / 1440))
}

// FitSmarter Compete live (2.16.4): two people hold their phones together and compare their
// training for a day, then it is gone (lib/live-friends.js keeps the people). Part of this AGPL fork.
//
// How two phones find each other: each one broadcasts a random 12-byte token over Bluetooth LE,
// written into a 128-bit service UUID that starts with MAGIC, and listens for the other's
// (native LivePeer plugin, Android and iPhone). Only phones with the search open broadcast at all,
// so the strongest one heard is the one held against this one (closestPeer). Some phones hear but
// cannot be heard: whoever hears first leaves its own token in the other's doorbell room
// (doorbellOf), so hearing one way is enough. Without Bluetooth (the web, Bluetooth off) one phone shows a QR
// code with a random secret and the other scans it.
//
// What travels: both phones derive the same room name and AES-GCM key from what only they saw
// (the two tokens, or the QR secret), and pass sealed messages through a room on the FitSmarter
// push server (push-worker/src/room.js) that deletes itself after a day. The
// server only ever holds ciphertext. A phone sends its name first, and its numbers only after
// its owner says yes; the other's are on this phone for that day only.
//
// Pure helpers: WebCrypto only (the phones' WebView and every browser have it), no state.
import { activitiesOf, isFromHealth } from './activities.js'
import { bestSetOf } from './onerm.js'
import { streakWeeks } from './streak.js'
import { todayISO, weekKey, weekStartOf } from './format.js'
import { sessionVolume } from './history.js'

export const LIVE_MS = 5 * 60 * 1000         // what an app before 2.19 agreed to
export const DAY_MS = 24 * 60 * 60 * 1000
export const MAGIC = 'f17c0de5'
export const QR_PREFIX = 'FSLIVE1:'
/** RSSI in dBm at or above which a phone counts as near, and how many readings. A case, a hand and
 *  the antenna's place cost 20 dB easily, so phones held together read anywhere from -30 to -70. */
export const CLOSE_RSSI = -72
export const CLOSE_READS = 2
export const CLOSE_WINDOW_MS = 4000
/** With several phones near, how much stronger (dB) the one held against this one has to be. */
export const CLOSE_LEAD = 6

const te = new TextEncoder()
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('')
const unhex = s => new Uint8Array(String(s).match(/../g).map(h => parseInt(h, 16)))
const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const rnd = n => crypto.getRandomValues(new Uint8Array(n))

/** A fresh Bluetooth token: 24 hex characters. */
export const newToken = () => hex(rnd(12))
/** A fresh QR secret: 32 hex characters. */
export const newQrSecret = () => hex(rnd(16))

/** The service UUID a phone broadcasts for its token. */
export function tokenToUuid(token) {
  const h = MAGIC + String(token).toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(h)) throw new Error('bad token')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
/** The token in a service UUID someone else broadcasts, or null when it is not Compete live's. */
export function uuidToToken(uuid) {
  const h = String(uuid || '').toLowerCase().replace(/-/g, '')
  return /^[0-9a-f]{32}$/.test(h) && h.startsWith(MAGIC) ? h.slice(8) : null
}

/** The text a QR code carries, and back (null when it is not ours). */
export const qrText = secret => QR_PREFIX + secret
export function secretOfQr(text) {
  const s = String(text || '').trim()
  return s.startsWith(QR_PREFIX) && /^[0-9a-f]{32}$/.test(s.slice(QR_PREFIX.length)) ? s.slice(QR_PREFIX.length) : null
}

/** A Live code read by another scanner in the app (Plan > Scan a QR code), for the Live screen that opens next. */
let scanned = null
export const keepScanned = secret => { scanned = secret }
export const takeScanned = () => { const s = scanned; scanned = null; return s }

/** The secret of the room a phone listens at while it searches: whoever hears its token can ring. */
export const doorbellOf = token => '0d00' + String(token)

/** The secret two Bluetooth tokens make: the same on both phones, whichever saw which first. */
export const pairSecret = (a, b) => [a, b].sort().join('')

/**
 * Turns readings of other phones into the one held against this phone: { token, rssi, at } in,
 * the token out once it was at or above CLOSE_RSSI CLOSE_READS times within CLOSE_WINDOW_MS. With
 * two or more near, the strongest, once it leads by CLOSE_LEAD. null while nobody is close.
 */
export function closestPeer(readings, now = Date.now()) {
  const by = new Map()
  for (const r of readings || []) {
    if (!r || now - r.at > CLOSE_WINDOW_MS || !(r.rssi >= CLOSE_RSSI) || !/^[0-9a-f]{24}$/.test(r.token)) continue
    const e = by.get(r.token) || { n: 0, best: -999 }
    e.n++; e.best = Math.max(e.best, r.rssi)
    by.set(r.token, e)
  }
  const near = [...by].sort((a, b) => b[1].best - a[1].best)
  if (!near.length || near[0][1].n < CLOSE_READS) return null
  return near[1] && near[0][1].best - near[1][1].best < CLOSE_LEAD ? null : near[0][0]
}

/** The room's name and the AES key, from the shared secret. */
export async function sessionOf(secret) {
  const raw = unhex(secret)
  const room = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...te.encode('fitsmarter-live-room:'), ...raw])))).slice(0, 32)
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('fitsmarter-live'), info: te.encode('key') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { room, key }
}

export async function seal(key, obj) {
  const iv = rnd(12)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))))
  return b64(new Uint8Array([...iv, ...ct]))
}
export async function unseal(key, text) {
  const all = unb64(text)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12))
  return JSON.parse(new TextDecoder().decode(pt))
}

/* ------------------------------------------------------------------ the numbers ---- */

export const LIFTS = { bench: '0025', squat: '0043', deadlift: '0032' }
const LB = 0.45359237
const isoMinus = (iso, days) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - days); return d.toISOString().slice(0, 10) }
const minutesOf = w => (Number.isFinite(w?.start) && Number.isFinite(w?.end) && w.end > w.start ? Math.min(600, Math.round((w.end - w.start) / 60000)) : 0)

/** What one phone shares: this week, the last 30 days, the streak and the best of the big lifts
 *  in the last 90 days. Weights in kg whatever the profile shows. Sessions read from Health Connect
 *  or Apple Health stay out: that data never leaves the phone (privacy policy). */
export function summaryOf(S, name = '', today = todayISO()) {
  const kg = S?.unit === 'lb' ? LB : 1
  const ws = weekStartOf(S), wk = weekKey(today, ws)
  const from30 = isoMinus(today, 29), from90 = isoMinus(today, 89)
  const workouts = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => typeof w?.d === 'string' && w.d <= today)
  const gym = activitiesOf(S).filter(a => a.d <= today && a.src !== 'hc' && a.src !== 'ah')
  let week = 0, month = 0, min = 0, vol = 0, kcal = 0
  const lifts = {}
  for (const w of workouts) {
    if (weekKey(w.d, ws) === wk) week++
    if (w.d >= from30) { month++; if (!isFromHealth(w)) min += minutesOf(w); vol += sessionVolume(w, S) * kg }
    if (w.d >= from90) for (const e of w.entries || []) {
      const lift = Object.keys(LIFTS).find(k => LIFTS[k] === String(e?.id))
      const best = lift && bestSetOf(e)
      if (best && (!lifts[lift] || best.est * kg > lifts[lift])) lifts[lift] = best.est * kg
    }
  }
  for (const a of gym) {
    const isGym = a.sport === 'gym'
    if (isGym && weekKey(a.d, ws) === wk) week++
    if (a.d >= from30) { if (isGym) month++; min += a.min || 0; kcal += a.kcal || 0 }
  }
  const r = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d
  return {
    v: 1, name: cleanName(name), week, month, min: r(min), vol: r(vol), streak: streakWeeks(S, today) || 0, kcal: r(kcal),
    lifts: Object.fromEntries(Object.entries(lifts).map(([k, v]) => [k, r(v, 1)])),
  }
}

export const cleanName = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24) : '')
const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0)

/** Another phone's numbers, checked: anything odd becomes 0, a name too long is cut. */
export function readSummary(o) {
  if (!o || typeof o !== 'object' || o.v !== 1) return null
  const lifts = {}
  for (const k of Object.keys(LIFTS)) if (num(o.lifts?.[k], 1000)) lifts[k] = num(o.lifts[k], 1000)
  return { v: 1, name: cleanName(o.name), week: num(o.week, 50), month: num(o.month, 200), min: num(o.min, 30 * 24 * 60), vol: num(o.vol, 5e6), streak: num(o.streak, 1000), kcal: num(o.kcal, 5e5), lifts }
}

/** The rows the duel shows, in order: a row needs a number on at least one side (a lift on both). */
export function compareRows(me, them) {
  const rows = [
    { key: 'week', label: 'Workouts this week', a: me.week, b: them.week, kind: 'n' },
    { key: 'month', label: 'Workouts in 30 days', a: me.month, b: them.month, kind: 'n' },
    { key: 'min', label: 'Training time in 30 days', a: me.min, b: them.min, kind: 'min' },
    { key: 'vol', label: 'Volume in 30 days', a: me.vol, b: them.vol, kind: 'kg' },
    { key: 'streak', label: 'Streak', a: me.streak, b: them.streak, kind: 'weeks' },
    { key: 'kcal', label: 'Calories in 30 days', a: me.kcal, b: them.kcal, kind: 'kcal' },
    { key: 'bench', label: 'Bench press', a: me.lifts.bench || 0, b: them.lifts.bench || 0, kind: 'kg', lift: true },
    { key: 'squat', label: 'Squat', a: me.lifts.squat || 0, b: them.lifts.squat || 0, kind: 'kg', lift: true },
    { key: 'deadlift', label: 'Deadlift', a: me.lifts.deadlift || 0, b: them.lifts.deadlift || 0, kind: 'kg', lift: true },
  ]
  return rows.filter(r => (r.lift ? r.a > 0 && r.b > 0 : r.a > 0 || r.b > 0))
    .map(r => ({ ...r, win: r.a > r.b ? 'me' : r.b > r.a ? 'them' : 'tie' }))
}

/** Rows won by each side. */
export const scoreOf = rows => rows.reduce((s, r) => (r.win === 'tie' ? s : { ...s, [r.win]: s[r.win] + 1 }), { me: 0, them: 0 })

/** "4:59" for the time left. */
export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

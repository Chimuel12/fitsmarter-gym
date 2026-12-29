// FitSmarter Compete live (2.16.4): the phone's Bluetooth plugin and the room on the push server.
// The rules (tokens, keys, numbers) are lib/compete-live.js; the screen is fitsmarter/CompeteLive.jsx.
// Part of this AGPL fork.
import { MOBILE } from './mobile.js'
import { readFeed, readLikes } from './live-feed.js'
import { seal, unseal, readSummary, cleanName, sessionOf, doorbellOf } from './compete-live.js'

export const LIVE_URL = String(import.meta.env.VITE_LIVE_URL || import.meta.env.VITE_PUSH_URL || 'https://fitsmarter-push.fitsmarter-push.workers.dev').replace(/\/+$/, '')

// The native plugin, registered once and carried inside an object (a bare Capacitor proxy
// answers `then`, see lib/rest-alert.js). null in a browser.
let peerP = null
export const livePeer = () => peerP || (peerP = (async () => {
  if (!MOBILE) return null
  const { registerPlugin, Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform?.()) return null
  return { P: registerPlugin('LivePeer') }
})().catch(() => null))

/** Whether this phone can find another over Bluetooth now: { ok, why } with why 'web' | 'off' | 'none'. */
export async function bluetoothStatus() {
  const lp = await livePeer()
  if (!lp) return { ok: false, why: 'web' }
  try {
    const s = await lp.P.status()
    if (!s.ble) return { ok: false, why: 'none' }
    if (!s.on) return { ok: false, why: 'off' }
    return { ok: true, why: '' }
  } catch { return { ok: false, why: 'none' } }
}

/** Broadcasts `uuid` and calls onPeer({ uuid, rssi }) for every Compete live phone heard. Returns stop(). */
export async function listen(uuid, onPeer) {
  const lp = await livePeer()
  if (!lp) throw Object.assign(new Error('web'), { code: 'web' })
  const handle = await lp.P.addListener('peer', onPeer)
  try { await lp.P.start({ uuid }) } catch (e) { handle?.remove?.(); throw Object.assign(new Error(e?.code || e?.message || 'failed'), { code: e?.code || e?.message }) }
  let stopped = false
  return () => { if (stopped) return; stopped = true; handle?.remove?.(); lp.P.stop().catch(() => {}) }
}

/** A random side name for this phone in a room. */
export const newSide = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('')

async function call(method, path, body, fetchImpl = fetch) {
  const res = await fetchImpl(`${LIVE_URL}/api/live/${path}`, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  let data = {}
  try { data = await res.json() } catch { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error(data.error || 'HTTP ' + res.status), { status: res.status })
  return data
}

/** Leaves this phone's sealed name (hello), numbers (stats), workouts (feed) or likes in the room. */
export const post = (sess, side, kind, obj, fetchImpl) => postAll(sess, side, { [kind]: obj }, fetchImpl)
export async function postAll(sess, side, boxes, fetchImpl) {
  const body = {}
  for (const [k, v] of Object.entries(boxes)) body[k] = await seal(sess.key, v)
  return call('PUT', `${sess.room}/${side}`, body, fetchImpl)
}

/** Rings at the phone whose token was heard: leaves this phone's own token there, sealed. */
export async function ring(theirs, mine, fetchImpl) {
  const bell = await sessionOf(doorbellOf(theirs))
  return post(bell, newSide(), 'hello', { token: mine }, fetchImpl)
}

/** The token of a phone that rang here, or null. `bell`: sessionOf(doorbellOf(my token)). */
export async function rang(bell, fetchImpl) {
  const { sides = {} } = await call('GET', bell.room, null, fetchImpl)
  for (const s of Object.values(sides)) {
    const v = s.hello ? await unseal(bell.key, s.hello).catch(() => null) : null
    if (/^[0-9a-f]{24}$/.test(v?.token || '')) return v.token
  }
  return null
}

/** Ends a room for both phones. */
export const leave = (room, side, fetchImpl) => call('DELETE', `${room}/${side}`, null, fetchImpl)

/** The other phone in the room, opened: { side, name, stats, feed, likes, left }, stats and feed null
 *  until they said yes (an app before 2.19 never sends a feed). */
export async function other(sess, mySide, fetchImpl) {
  const { sides = {}, left = 0 } = await call('GET', sess.room, null, fetchImpl)
  const side = Object.keys(sides).find(s => s !== mySide)
  if (!side || !sides[side].hello) return null
  const hello = await unseal(sess.key, sides[side].hello).catch(() => null)
  if (!hello) return null
  const stats = sides[side].stats ? readSummary(await unseal(sess.key, sides[side].stats).catch(() => null)) : null
  const box = async k => (sides[side][k] ? unseal(sess.key, sides[side][k]).catch(() => null) : null)
  return { side, name: cleanName(hello.name), stats, feed: readFeed(await box('feed')), likes: readLikes(await box('likes')), left }
}

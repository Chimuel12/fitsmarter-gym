// FitSmarter Live: the people this phone is connected to, each for a day (lib/compete-live.js says
// how two phones meet). Kept on this device only: the room's secret, their numbers and workouts
// until the day is over, then just their name and when you met. Nothing here is synced or backed
// up. Part of this AGPL fork.
import { useSyncExternalStore } from 'react'
import { sessionOf, summaryOf, readSummary, DAY_MS, LIVE_MS } from './compete-live.js'
import { post, postAll, other, leave } from './live-session.js'
import { feedOf, readFeed, readLikes } from './live-feed.js'

const KEY = 'fs_live', MET_MAX = 60
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('')
const blank = () => ({ pid: hex(8), friends: [], met: [] })
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY))
    if (v && Array.isArray(v.friends)) return { pid: v.pid || hex(8), met: Array.isArray(v.met) ? v.met : [],
      friends: v.friends.filter(f => f?.secret && f.side && f.end).map(f => ({ ...f, stats: readSummary(f.stats), feed: readFeed(f.feed), theirs: readLikes(f.theirs), mine: readLikes(f.mine) })) }
  } catch { /* nothing kept yet */ }
  return blank()
}
let state = null
const subs = new Set()
export const liveState = () => (state ||= prune(load()))
function save(next) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* full or private: this session only */ }
  subs.forEach(fn => fn())
}
export const onLive = fn => { subs.add(fn); return () => subs.delete(fn) }
export const useLive = () => useSyncExternalStore(onLive, liveState)

const same = (a, b) => (a.pid && a.pid === b.pid) || (!a.pid && !b.pid && a.name === b.name)
const remember = (met, f) => [{ pid: f.feed?.pid || '', name: f.name, at: f.at }, ...met.filter(m => !same(m, { pid: f.feed?.pid || '', name: f.name }))].slice(0, MET_MAX)
/** Everyone whose day is over, down to their name. */
export function prune(s, now = Date.now()) {
  const over = s.friends.filter(f => now >= f.end)
  if (!over.length) return s
  return { ...s, friends: s.friends.filter(f => now < f.end), met: over.reduce(remember, s.met) }
}
export function tick() { const s = liveState(), n = prune(s); if (n !== s) save(n) }

/** Someone new: both said yes. `o` is lib/live-session.js other(). Meeting again starts a new day. */
export function addFriend({ secret, side, o, now = Date.now() }) {
  const s = liveState(), pid = o.feed?.pid || ''
  const f = { secret, side, name: o.name, at: now, end: now + (o.feed ? DAY_MS : LIVE_MS), stats: o.stats, feed: o.feed, theirs: o.likes || [], mine: [] }
  save({ ...s, friends: [f, ...s.friends.filter(x => !(pid && x.feed?.pid === pid))], met: s.met.filter(m => !same(m, { pid, name: f.name })) })
  return f
}
const drop = secret => { const s = liveState(), f = s.friends.find(x => x.secret === secret); if (f) save({ ...s, friends: s.friends.filter(x => x !== f), met: remember(s.met, f) }) }
const change = (secret, v) => { const s = liveState(); if (s.friends.some(x => x.secret === secret)) save({ ...s, friends: s.friends.map(x => (x.secret === secret ? { ...x, ...v } : x)) }) }

/** Ends it now, on both phones. The room is deleted even when this phone is the only one asking. */
export async function disconnect(secret) {
  const f = liveState().friends.find(x => x.secret === secret)
  if (!f) return
  drop(secret)
  try { await leave((await sessionOf(secret)).room, f.side) } catch { /* offline: it deletes itself */ }
}
export async function endAll() {
  const all = liveState().friends
  save(blank())
  await Promise.all(all.map(async f => { try { await leave((await sessionOf(f.secret)).room, f.side) } catch { /* it deletes itself */ } }))
}

/** What goes out when saying yes, and again whenever my training changed. */
export async function share(sess, side, S) {
  // in one go: numbers without a feed are how an older app says yes
  await postAll(sess, side, { stats: summaryOf(S, S.liveName || ''), feed: feedOf(S, liveState().pid) })
}
export async function publish(S) {
  tick()
  await Promise.all(liveState().friends.filter(f => f.feed).map(async f => { try { await share(await sessionOf(f.secret), f.side, S) } catch (e) { if (e?.status === 410) drop(f.secret) } }))
}
/** Everybody's latest. */
export async function refresh() {
  tick()
  await Promise.all(liveState().friends.map(async f => {
    try {
      const o = await other(await sessionOf(f.secret), f.side)
      if (o) change(f.secret, { name: o.name || f.name, ...(o.stats ? { stats: o.stats } : {}), ...(o.feed ? { feed: o.feed } : {}), theirs: o.likes, ...(f.feed && o.left ? { end: Date.now() + o.left } : {}) })
    } catch (e) { if (e?.status === 410 && f.feed) drop(f.secret) }   // they ended it, or the day is over
  }))
}
/** A heart on one of their posts, on or off. */
export async function like(secret, id, on) {
  const f = liveState().friends.find(x => x.secret === secret)
  if (!f) return
  const mine = on ? [...new Set([...f.mine, id])] : f.mine.filter(x => x !== id)
  change(secret, { mine })
  try { await post(await sessionOf(secret), f.side, 'likes', mine) } catch { /* sent with the next one */ }
}

/** App: keeps what the others see up to date while this phone is open. Returns stop(). */
export function startLive(useStore) {
  let timer = 0, last = useStore.getState().S.workouts
  const go = ms => { clearTimeout(timer); timer = setTimeout(() => { if (liveState().friends.length && !useStore.getState().tourSandbox) publish(useStore.getState().S) }, ms) }
  tick(); go(3000)
  const un = useStore.subscribe(s => { if (s.S.workouts !== last) { last = s.S.workouts; go(2500) } })
  const each = setInterval(tick, 60e3)
  return () => { clearTimeout(timer); clearInterval(each); un() }
}
export function _resetLiveForTests() { state = null }

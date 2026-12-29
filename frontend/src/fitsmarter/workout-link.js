// FitSmarter: the link that goes with a shared workout, https://<connector>/w/<id>: whoever taps it
// sees the workout and can do it themselves in FitSmarter (ai-worker/src/workout.js). Made only when
// the user taps a share button, from what the picture says anyway plus the routine to repeat it,
// without weights. Each link has a key kept on this device, so deleting the workout here deletes
// the link too. Part of this AGPL fork.
import { AI_URL } from './ai-connector.js'
import { routineFromSession } from '../lib/session-routines.js'
import { routineLinkBundle, encodePayload, WEB_APP } from '../lib/routine-link.js'

const KEY = 'fs_links', WAIT_MS = 5000, HOST = new URL(AI_URL).host
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private mode */ } }
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const random = n => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 224 && s.length < n) s += ABC[b % 56]; return s }
const send = (method, { i, k }, w) => fetch(`${AI_URL}/w/${i}`, { method, body: JSON.stringify({ k, w }), signal: AbortSignal.timeout?.(WAIT_MS) })

/** What the page shows: the card (`model`: lib/share-card.js) and the routine, if there is one. */
export async function linkCard(S, w, model) {
  const stat = id => { const v = model.stats.find(s => s.id === id)?.value; return v && v !== '–' ? v : '' }
  const card = { t: model.title, d: model.date, by: S.liveName || '', dur: stat('duration'), vol: stat('volume'), sets: stat('sets'),
    l: model.lifts.map(l => ({ n: l.name, s: l.sets, b: l.best || '', ...(l.pr ? { pr: 1 } : {}) })) }
  try { card.p = await encodePayload(routineLinkBundle(S, routineFromSession(w, w.name, S.routines), { from: S.liveName })) } catch { /* cardio only, or nothing to repeat */ }
  return card
}
/** Puts the workout online and returns its link; the app's own address when that fails (no
 *  internet), so nobody is ever sent a link that leads nowhere. */
export async function workoutLink(S, w, model) {
  const all = read(), id = String(w.id || '')
  const own = (id && all[id] && !all[id].gone && all[id]) || { i: random(10), k: random(32) }
  try {
    const r = await send('PUT', own, await linkCard(S, w, model))
    if (!r.ok) return WEB_APP
    if (id) write({ ...read(), [id]: own })
    return `${AI_URL}/w/${own.i}`
  } catch { return WEB_APP }
}
/** Deletes the links of deleted workouts (`ids`, or all of them), and any that could not be
 *  deleted before, say without internet. */
export async function dropLinks(ids = []) {
  const all = read(), out = ids === 'all' ? Object.keys(all) : ids.map(String)
  for (const id of out) if (all[id]) all[id].gone = true
  write(all)
  await Promise.all(Object.entries(all).filter(([, l]) => l.gone).map(async ([id, l]) => {
    try { const r = await send('DELETE', l); if (r.ok) { const now = read(); delete now[id]; write(now) } } catch { /* next time */ }
  }))
}

/** The id in a shared workout's link, or null. */
export function workoutIdFromUrl(raw) {
  let u
  try { u = new URL(String(raw).trim()) } catch { return null }
  return u.host === HOST ? (/^\/w\/([A-Za-z0-9]{10})\/?$/.exec(u.pathname)?.[1] || null) : null
}
/** The routine in a shared workout (lib/routine-link.js payload). Throws when it is gone. */
export async function fetchWorkout(id) {
  const r = await fetch(`${AI_URL}/w/${id}.json`, { cache: 'no-store', signal: AbortSignal.timeout?.(10000) })
  if (r.status === 404) throw Object.assign(new Error('gone'), { code: 'gone' })
  return (await r.json()).p || null
}

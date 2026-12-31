// FitSmarter: the AI connector, the app's side. Part of this AGPL fork.
//
// Turned on in Settings → Cloud & AI, the app makes a private link (32 random bytes) to the
// FitSmarter connector (ai-worker/, a Cloudflare Worker). Added once in Claude or ChatGPT as a
// connector, it lets the AI read the training summary and send changes: "add sled hack squat to
// today's workout". While the app is open it holds a WebSocket to the connector, so a change shows
// up at once and the AI hears what happened; closed, the change waits and is taken on the next open.
// The changes are applied with the same rules as the Drive inbox (ai-link.js).
//
// One link per account: it is kept in the synced data (`S.aiLink`), so the phone and the browser
// serve the same connector and an AI paired on one reaches the other. A device that already had a
// link of its own when it learned the shared one keeps serving that old link as well (brief, data
// and the changes waiting there), so an AI paired with it goes on working without a new sign-in.
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { aiBrief, applyAiRequests, takeTodayAdds } from './ai-link.js'
import { aiData, activeData } from './ai-data.js'
import { MOBILE } from '../lib/mobile.js'

export const AI_URL = String(import.meta.env.VITE_AI_URL || 'https://fitsmarter-ai.fitsmarter-push.workers.dev').replace(/\/+$/, '')
const KEY = 'fs_ai_link'

const subs = new Set()
let live = false
export const linkCfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {} } catch { return {} } }
const saveCfg = c => { try { c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY) } catch { /* private */ } emit() }
const MAX_OLD = 3
const okKey = k => typeof k === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(k)

/**
 * What this device should do about the link, given the synced one and its own. Pure.
 * `synced` is S.aiLink: { key, old } shared (old: links devices had before, all still served),
 * null turned off on another device, undefined never set.
 * → { cfg, share }: the device's new config (null: unchanged), and what to write into the synced
 *   data (null: nothing), or null when nothing changes at all.
 */
export function reconcileLink(synced, local = {}) {
  const uniq = (list, but) => [...new Set(list.filter(k => okKey(k) && k !== but))].slice(0, MAX_OLD)
  const sKey = okKey(synced?.key) ? synced.key : null, lKey = okKey(local.key) ? local.key : null
  const lOld = Array.isArray(local.old) ? local.old.filter(okKey) : [], sOld = Array.isArray(synced?.old) ? synced.old.filter(okKey) : []
  if (synced === null) return lKey || lOld.length ? { cfg: {}, share: null } : null              // off everywhere
  if (!sKey) return lKey ? { cfg: null, share: lOld.length ? { key: lKey, old: lOld } : { key: lKey } } : null   // share ours
  // every device serves the shared link and every old one any device had
  const old = uniq([...sOld, ...(lKey && lKey !== sKey ? [lKey] : []), ...lOld], sKey)
  const cfg = lKey === sKey && same(old, lOld) ? null : { ...local, key: sKey, old }
  const share = same(old, uniq(sOld, sKey)) ? null : { key: sKey, old }
  return cfg || share ? { cfg, share } : null
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
const emit = () => subs.forEach(f => { try { f() } catch { /* */ } })
export const linkState = () => { const c = linkCfg(); return { on: !!c.key, url: c.key ? `${AI_URL}/mcp/${c.key}` : '', live, last: c.last || null, connected: !!c.key && !!(c.ai || c.last), appKey: c.key ? Object.keys(c.apps || {}).sort().join(',') : '' } }
export function onLink(fn) { subs.add(fn); return () => subs.delete(fn) }
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const appAt = (key, path, opts = {}) => fetch(`${AI_URL}/app/${key}${path}`, { ...opts, cache: 'no-store' })
const app = (path, opts = {}) => appAt(linkCfg().key, path, opts)
const oldKeys = () => (Array.isArray(linkCfg().old) ? linkCfg().old : []).filter(okKey)
/** The same upload to the old links this device still serves; one that was turned off is dropped. */
function toOld(path, opts) {
  for (const k of oldKeys()) appAt(k, path, opts).then(r => { if (r.status === 410) dropOld(k) }).catch(() => {})
}
function dropOld(k) { const c = linkCfg(); saveCfg({ ...c, old: oldKeys().filter(x => x !== k) }) }

/** Puts the link into the synced data, or takes the synced one, whichever is needed.
 *  → true when this device moved to another link. */
function syncLink(S = useStore.getState().S) {
  const r = reconcileLink(S?.aiLink, linkCfg())
  if (!r) return false
  let moved = false
  if (r.cfg) {
    moved = r.cfg.key !== linkCfg().key
    if (moved) close()
    saveCfg(r.cfg.key ? r.cfg : null)
    lastBrief = ''; lastData = ''; lastActive = ''   // the links it serves changed: send to them all again
    if (r.cfg.key) { if (moved) open(); briefSoon(1500) }
  }
  if (r.share) useStore.getState().update(s => { s.aiLink = r.share })
  return moved
}

/** Applies a batch the AI sent, in one store update. → the results the AI gets back. */
function apply(requests, at) {
  let results = []
  // `at`: when the AI asked. A change that waited is made for that day, not for the day the app opens.
  const now = Number(at) > 0 ? Math.min(Number(at), Date.now()) : Date.now()
  useStore.getState().update(S => { results = applyAiRequests(S, requests, { now, at: Date.now() }) })
  const ok = results.filter(r => r.ok)
  if (ok.length) try { useUI.getState().toast?.(t('Your AI: {0}', ok.map(r => r.said).join(' · ')), { ms: 6000 }) } catch { /* */ }
  saveCfg({ ...linkCfg(), last: Date.now() })
  briefSoon(1500)
  return results
}

/* ---------- the summary the AI reads ---------- */
let briefTm = null, lastBrief = ''
// The phone's vitals (lib/health-sync.js), when its health data is read: they go in the summary's
// Health part (ai-link.js healthLines). Kept here, as they are not in S.
let vitalsStore = null
function watchVitals() {
  if (!MOBILE) return
  import('../lib/health-sync.js').then(m => {
    const up = () => m.loadHealth().then(h => { vitalsStore = h?.readVitals ? h.vitals : null; briefSoon(2000) }).catch(() => {})
    up()
    m.onHealthChange?.(up)
  }).catch(() => {})
}
function briefSoon(ms = 8000) {
  clearTimeout(briefTm)
  briefTm = setTimeout(() => {
    if (!linkCfg().key) return
    sendData()
    const text = aiBrief(useStore.getState().S, { vitals: vitalsStore })
    if (text === lastBrief) return
    const put = { method: 'PUT', headers: { 'Content-Type': 'text/markdown' }, body: text }
    app('/brief', put).then(r => { if (r.ok) lastBrief = text }).catch(() => {})
    toOld('/brief', put)
  }, ms)
}

/* ---------- live while the app is open ---------- */
let ws = null, retry = 0, retryTm = null, pingTm = null
/** The whole training as JSON for the connector's read tools; sent with the brief, only when it changed. */
let lastData = '', lastActive = ''
function sendData() {
  let body
  try {   // the connector keeps up to ~1.9 MB: a very long history sends its newest workouts only
    for (const maxWorkouts of [1500, 800, 400, 150]) { body = JSON.stringify(aiData(useStore.getState().S, { maxWorkouts })); if (body.length < 1800000) break }
  } catch { return }
  sendActive()
  const cmp = body.replace(/"updated":"[^"]*",/, '')
  if (cmp === lastData) return
  const put = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }
  app('/data', put).then(r => { if (r.ok) lastData = cmp }).catch(() => {})
  toOld('/data', put)
}

/** The workout in progress, small enough to send after every set; `null` once there is none. */
function sendActive() {
  const body = JSON.stringify(activeData(useStore.getState().S))
  if (body === lastActive) return
  const put = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }
  app('/active', put).then(r => { if (r.ok) lastActive = body }).catch(() => {})
  toOld('/active', put)
}

async function takePendingAt(key) {
  try {
    const r = await appAt(key, '/pending')
    if (r.status === 410 && key !== linkCfg().key) { dropOld(key); return }
    if (!r.ok) return
    for (const p of (await r.json()).pending || []) {
      const results = apply(p.requests, p.at)
      await appAt(key, '/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, results }) }).catch(() => {})
    }
  } catch { /* offline: next time */ }
}
// what came while the app was closed, on the link and on the old ones it still serves
const takePending = () => Promise.all([linkCfg().key, ...oldKeys()].filter(Boolean).map(takePendingAt))
function open() {
  if (ws || !linkCfg().key || document.visibilityState === 'hidden') return
  const sock = ws = new WebSocket(`${AI_URL.replace(/^http/, 'ws')}/app/${linkCfg().key}/ws`)
  sock.onopen = () => {
    retry = 0; live = true; emit()
    takePending()   // what came while the app was closed
    clearInterval(pingTm); pingTm = setInterval(() => { try { sock.send('{"type":"ping"}') } catch { /* */ } }, 45e3)
  }
  sock.onmessage = e => {
    let m
    try { m = JSON.parse(e.data) } catch { return }
    if (m?.type !== 'requests') return
    const results = apply(m.requests || [])
    try { sock.send(JSON.stringify({ type: 'results', id: m.id, results })) } catch { /* */ }
  }
  sock.onclose = () => {
    if (ws === sock) ws = null
    clearInterval(pingTm); live = false; emit()
    if (!linkCfg().key || document.visibilityState === 'hidden') return
    clearTimeout(retryTm); retryTm = setTimeout(open, Math.min(30e3, 1000 * 2 ** retry++))
  }
}
function close() { clearTimeout(retryTm); try { ws?.close() } catch { /* */ } ws = null; live = false; emit() }

/** What the user allowed to be sent, per AI ('other': one added by hand). Asked before anything is
 *  sent (AiConnect.jsx askShare) and forgotten when it is turned off, so the next time asks again. */
export const mayShare = id => !!linkCfg().ok?.[id]
export const allowShare = id => { const c = linkCfg(); saveCfg({ ...c, ok: { ...c.ok, [id]: Date.now() } }) }

/** From a tap: makes the private link and goes live. → the link to add in the AI. */
export async function turnOn() {
  const key = b64u(crypto.getRandomValues(new Uint8Array(32))), { ok } = linkCfg()
  saveCfg({ key, ...(ok ? { ok } : {}) })
  useStore.getState().update(s => { s.aiLink = { key } })
  lastBrief = ''; lastData = ''; lastActive = ''
  const text = aiBrief(useStore.getState().S, { vitals: vitalsStore })
  const r = await app('/brief', { method: 'PUT', headers: { 'Content-Type': 'text/markdown' }, body: text }).catch(() => null)
  if (!r?.ok) { saveCfg(null); throw new Error(t('The AI connector could not be reached. Check the internet connection and tap again.')) }
  lastBrief = text
  sendData()
  open()
  return linkState().url
}
/** A sign-in code for an AI app that lists FitSmarter (Gemini, Claude, ChatGPT): 8 characters,
 * good for 10 minutes, typed on the AI app's FitSmarter page. Turns the connector on when needed. */
export async function pairCode() {
  if (!linkCfg().key) await turnOn()
  const r = await app('/pair', { method: 'POST' }).catch(() => null)
  if (!r?.ok) throw new Error(t('The AI connector could not be reached. Check the internet connection and tap again.'))
  return r.json()   // { code: 'ABCD-2345', expires }
}
/** The AIs with a button of their own (AiConnect.jsx). */
export const AI_APPS = { gemini: 'Gemini', chatgpt: 'ChatGPT', claude: 'Claude' }
/** Which of them can be added with a tap right now: the connector knows (ChatGPT waits for its
 *  review there, so it turns on without a new version of the app). */
export async function aiApps() {
  const r = await fetch(`${AI_URL}/apps`, { cache: 'no-store' }).then(x => (x.ok ? x.json() : null)).catch(() => null)
  if (r) aiApps.last = Object.fromEntries(Object.keys(AI_APPS).map(a => [a, r[a] === true]))
  return aiApps.last
}
aiApps.last = { gemini: true, chatgpt: false, claude: true }
/** From a tap: opens that AI's "add a connector" page, filled in, in the browser. The one-use code
 *  in the link lets that browser finish with just "Allow" (ai-worker/src/oauth.js, /go). */
export async function connectApp(id) {
  // a browser only lets a tap open a tab, so it is opened before the code is there
  const tab = MOBILE ? null : window.open('', '_blank')
  try {
    const { code } = await pairCode()
    const url = `${AI_URL}/go?to=${encodeURIComponent(id)}&pair=${encodeURIComponent(code)}`
    if (MOBILE) return await openInBrowser(url)
    if (tab) { tab.opener = null; tab.location.replace(url) } else window.location.assign(url)
  } catch (e) { try { tab?.close() } catch { /* */ } throw e }
}
async function openInBrowser(url) {
  const { Capacitor, registerPlugin } = await import('@capacitor/core')
  // the phone's own browser: the AI's sign-in lives there, not in the app
  if (Capacitor.getPlatform() === 'android') { await registerPlugin('OidcBrowser').open({ url }); return }
  window.open(url, '_blank')
}
/** Asks the connector whether an AI is signed in (its answer is kept for the next start).
 *  `since`: only a sign-in after that moment counts, for a code that is out now; `app`: only one
 *  of that AI (one of AI_APPS). → boolean */
export async function checkConnected({ since = 0, app: want = null } = {}) {
  if (!linkCfg().key) return false
  const r = await app('/ai').then(x => (x.ok ? x.json() : null)).catch(() => null)
  if (!r) return false   // offline, or a connector from before it could say
  const c = linkCfg()
  const apps = r.apps && typeof r.apps === 'object' ? r.apps : {}
  if (c.key && (!!c.ai !== !!r.at || Object.keys(c.apps || {}).sort().join() !== Object.keys(apps).sort().join())) saveCfg({ ...c, apps, ai: r.at || null, ...(r.at ? {} : { last: null }) })
  const at = want ? apps[want] : r.at
  return !!at && at >= since - 5000
}
/** Turns it off: the connector forgets everything, and the old links stop working. Throws, with
 *  nothing changed here, when the connector could not be told: its copy would still be there. */
export async function turnOff() {
  const keys = [linkCfg().key, ...oldKeys()].filter(Boolean)
  const gone = await Promise.all(keys.map(k => appAt(k, '', { method: 'DELETE' }).then(r => r.ok, () => false)))
  if (gone.includes(false)) throw new Error(t('The AI connector could not be reached. Check the internet connection and tap again.'))
  lastData = ''; lastActive = ''
  saveCfg(null)
  close()
  useStore.getState().update(s => { s.aiLink = null })   // off on every device
}

let started = false
/** At start: exercises an AI saved for today join today's workout; the connector goes live. */
export function startAiLink() {
  if (started) return
  started = true
  watchVitals()
  let last = useStore.getState().S
  const check = S => { if (S?.aiToday && S.active && !S.active.editingWorkoutId) useStore.getState().update(s => { const n = takeTodayAdds(s); if (n) try { useUI.getState().toast?.(t('Added what your AI asked for today')) } catch { /* */ } }) }
  check(last)
  useStore.subscribe(st => {
    if (st.S === last) return
    const linkMoved = st.S?.aiLink !== last?.aiLink
    last = st.S; check(st.S)
    if (linkMoved && syncLink(st.S)) return
    if (linkCfg().key) briefSoon()
  })
  syncLink(last)
  if (linkCfg().key) { open(); briefSoon(3000) }
  // a long-open tab still hears what came to the old links (they have no live socket here)
  setInterval(() => { if (oldKeys().length && document.visibilityState === 'visible') oldKeys().forEach(takePendingAt) }, 60e3)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') open(); else close() })
}

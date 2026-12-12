// FitSmarter: the AI connector, the app's side. Part of this AGPL fork.
//
// Turned on in Settings → Cloud & AI, the app makes a private link (32 random bytes) to the
// FitSmarter connector (ai-worker/, a Cloudflare Worker). Added once in Claude or ChatGPT as a
// connector, it lets the AI read the training summary and send changes: "add sled hack squat to
// today's workout". While the app is open it holds a WebSocket to the connector, so a change shows
// up at once and the AI hears what happened; closed, the change waits and is taken on the next open.
// The changes are applied with the same rules as the inbox and the paste box (ai-link.js).
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { aiBrief, applyAiRequests, takeTodayAdds } from './ai-link.js'
import { aiData } from './ai-data.js'

export const AI_URL = String(import.meta.env.VITE_AI_URL || 'https://fitsmarter-ai.fitsmarter-push.workers.dev').replace(/\/+$/, '')
const KEY = 'fs_ai_link'

const subs = new Set()
let live = false
export const linkCfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {} } catch { return {} } }
const saveCfg = c => { try { c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY) } catch { /* private */ } emit() }
const emit = () => subs.forEach(f => { try { f() } catch { /* */ } })
export const linkState = () => { const c = linkCfg(); return { on: !!c.key, url: c.key ? `${AI_URL}/mcp/${c.key}` : '', live, last: c.last || null } }
export function onLink(fn) { subs.add(fn); return () => subs.delete(fn) }

const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const app = (path, opts = {}) => fetch(`${AI_URL}/app/${linkCfg().key}${path}`, { ...opts, cache: 'no-store' })

/** Applies a batch the AI sent, in one store update. → the results the AI gets back. */
function apply(requests) {
  let results = []
  useStore.getState().update(S => { results = applyAiRequests(S, requests) })
  const ok = results.filter(r => r.ok)
  if (ok.length) try { useUI.getState().toast?.(t('Your AI: {0}', ok.map(r => r.said).join(' · ')), { ms: 6000 }) } catch { /* */ }
  saveCfg({ ...linkCfg(), last: Date.now() })
  briefSoon(1500)
  return results
}

/* ---------- the summary the AI reads ---------- */
let briefTm = null, lastBrief = ''
function briefSoon(ms = 8000) {
  clearTimeout(briefTm)
  briefTm = setTimeout(() => {
    if (!linkCfg().key) return
    sendData()
    const text = aiBrief(useStore.getState().S)
    if (text === lastBrief) return
    app('/brief', { method: 'PUT', headers: { 'Content-Type': 'text/markdown' }, body: text }).then(r => { if (r.ok) lastBrief = text }).catch(() => {})
  }, ms)
}

/* ---------- live while the app is open ---------- */
let ws = null, retry = 0, retryTm = null, pingTm = null
/** The whole training as JSON for the connector's read tools; sent with the brief, only when it changed. */
let lastData = ''
function sendData() {
  let body
  try {   // the connector keeps up to ~1.9 MB: a very long history sends its newest workouts only
    for (const maxWorkouts of [1500, 800, 400, 150]) { body = JSON.stringify(aiData(useStore.getState().S, { maxWorkouts })); if (body.length < 1800000) break }
  } catch { return }
  const cmp = body.replace(/"updated":"[^"]*",/, '')
  if (cmp === lastData) return
  app('/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }).then(r => { if (r.ok) lastData = cmp }).catch(() => {})
}

async function takePending() {
  try {
    const r = await app('/pending')
    if (!r.ok) return
    for (const p of (await r.json()).pending || []) {
      const results = apply(p.requests)
      await app('/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, results }) }).catch(() => {})
    }
  } catch { /* offline: next time */ }
}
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

/** From a tap: makes the private link and goes live. → the link to add in the AI. */
export async function turnOn() {
  const key = b64u(crypto.getRandomValues(new Uint8Array(32)))
  saveCfg({ key })
  lastBrief = ''; lastData = ''
  const text = aiBrief(useStore.getState().S)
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
/** Turns it off: the connector forgets everything, and the old link stops working. */
export async function turnOff() {
  lastData = ''
  const had = linkCfg().key
  close()
  if (had) await app('', { method: 'DELETE' }).catch(() => {})
  saveCfg(null)
}

let started = false
/** At start: exercises an AI saved for today join today's workout; the connector goes live. */
export function startAiLink() {
  if (started) return
  started = true
  let last = useStore.getState().S
  const check = S => { if (S?.aiToday && S.active && !S.active.editingWorkoutId) useStore.getState().update(s => { const n = takeTodayAdds(s); if (n) try { useUI.getState().toast?.(t('Added what your AI asked for today')) } catch { /* */ } }) }
  check(last)
  useStore.subscribe(st => { if (st.S === last) return; last = st.S; check(st.S); if (linkCfg().key) briefSoon() })
  if (linkCfg().key) { open(); briefSoon(3000) }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') open(); else close() })
}

// FitSmarter: your data in your own cloud (Google Drive, Microsoft OneDrive or iCloud). Part of this AGPL fork.
//
// One file, "FitSmarter data.json", in a folder of your cloud. Every device signed in with the
// same account reads it, merges it with what it has (lib/sync-merge.js mergeStates: the same
// field-by-field merge FitSmarter's own server sync uses, so a workout logged on one phone and a plan
// edited on another both survive) and writes the merged copy back. Nothing goes to any server of ours.
//
// Next to it, for any AI you use (ai-link.js): "FitSmarter for AI.md", your training in words an
// AI reads, and "FitSmarter inbox.json", where an AI leaves changes the next sync applies.
//
// The providers (cloud-google.js, cloud-onedrive.js, cloud-icloud.js) each give: label, available(), token(),
// forget(), account(), read(name) and write(name, body). Adding another cloud is one more file.
import { useStore } from '../store/useStore.js'
import { mergeStates } from '../lib/sync-merge.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { within } from './compete.js'
import * as google from './cloud-google.js'
import * as onedrive from './cloud-onedrive.js'
import * as icloud from './cloud-icloud.js'
import { aiBrief, parseInbox, applyAiRequests, inboxAfter, AI_FILE, INBOX_FILE } from './ai-link.js'

export const PROVIDERS = { google, microsoft: onedrive, icloud }
export const DATA_FILE = 'FitSmarter data.json'
export const DAMAGED_FILE = 'FitSmarter data (damaged).json'
const CFG_KEY = 'fs_drive'   // the name from when Google Drive was the only cloud: kept, so a connection stays

/* ---------- state everyone can watch ---------- */
const subs = new Set()
let status = { busy: false, error: null, log: [] }
export const readCfg = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null') || {} } catch { return {} } }
const writeCfg = c => { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)) } catch { /* private mode */ } emit() }
const emit = () => subs.forEach(f => { try { f() } catch { /* a listener */ } })
export const providerOf = (cfg = readCfg()) => PROVIDERS[cfg.provider] || google
/** The connected cloud's name ("Google Drive", "OneDrive"), or a general one when none is. */
export const cloudName = (cfg = readCfg()) => (cfg.on ? providerOf(cfg).label : t('your cloud'))
export const cloudState = () => { const c = readCfg(); return { ...c, provider: c.on ? c.provider || 'google' : null, label: cloudName(c), ...status } }
export function onCloud(fn) { subs.add(fn); return () => subs.delete(fn) }
const setStatus = s => { status = { ...status, ...s }; emit() }
/* what the last connection did, step by step, shown on the Cloud screen (to see where it stopped) */
let t0 = 0
export function trace(msg) {
  const at = t0 ? ((Date.now() - t0) / 1000).toFixed(1) + ' s' : ''
  status = { ...status, log: [...(status.log || []), (at ? at + '  ' : '') + msg].slice(-30) }
  emit()
}
const traceStart = () => { t0 = Date.now(); status = { ...status, log: [] }; emit() }

/* ---------- connect, choose a folder, disconnect ---------- */
let connecting = 0
/** Stops waiting for a connection that hangs (the button comes back; a late answer is ignored). */
export function cancelConnect() {
  if (!connecting) return
  connecting = 0
  trace('stopped by you')
  setStatus({ busy: false })
}
/** From a tap: choose an account of `id` ('google' | 'microsoft' | 'icloud'), sign in and do the first sync.
 *  Also how the account is changed: the old connection stays until the new one has answered. */
export async function connectCloud(id = 'google') {
  if (connecting) return null
  const P = PROVIDERS[id]
  if (!P || !P.available()) throw Object.assign(new Error(t('This cloud is not available yet.')), { code: 'unavailable' })
  const me = connecting = Date.now()
  const live = () => connecting === me
  traceStart()
  setStatus({ busy: true, error: null })
  const old = readCfg()
  try {
    const hint = await P.pick?.(trace) || ''
    if (!live()) return null
    trace(`asking ${P.label} for permission`)
    const tok = await P.token({ interactive: true, trace, hint, fresh: true })
    if (!live()) { P.forget(); return null }   // the new key must not meet the old connection's files
    trace(`${P.label} key received, reading your account`)
    const acc = await P.account(tok).catch(e => { trace('account check: ' + (e?.message || e)); return {} })
    if (!live()) { P.forget(); return null }
    if (running) await running.catch(() => {})   // a sync of the old connection ends before its settings go
    const email = acc.email || hint
    // the file ids belong to one account: kept only when it is the same one again
    const ctx = (old.provider || 'google') === id && email && email === old.email ? { ...old } : {}
    // another cloud before: this one takes over, with everything on this device
    if (old.on && (old.provider || 'google') !== id) providerOf(old).forget()
    writeCfg({ ...ctx, on: true, provider: id, email, folderUrl: acc.folderUrl || P.folderUrl?.(ctx) || null, folderName: acc.folderName || ctx.folderName || null })
  } catch (e) {
    if (live()) { trace('stopped: ' + (e?.message || e?.code || e)); setStatus({ busy: false }) }
    throw e
  } finally { if (live()) connecting = 0 }
  setStatus({ busy: false })
  trace('connected, first sync')
  return within(syncNow({ interactive: true }), 90e3, 'Sync').then(at => { trace('done'); return at }, e => { trace('sync: ' + (e?.message || e)); throw e })
}
export function disconnectCloud() {
  providerOf().forget()
  writeCfg({})
  setStatus({ error: null, log: [] })
}
/** Google Drive in a browser: pick another folder for the files. */
export async function chooseFolder() {
  const cfg = readCfg(), P = providerOf(cfg)
  if (!P.chooseFolder) return null
  const tok = await P.token({ interactive: true, trace, hint: cfg.email })
  const ctx = { ...cfg }
  if (!(await P.chooseFolder(tok, ctx))) return null
  writeCfg({ ...readCfg(), ...ctx, folderUrl: P.folderUrl?.(ctx) || cfg.folderUrl })
  return syncNow({ interactive: true })
}

/* ---------- the sync ---------- */
const strip = S => { const { _ts, ...rest } = S || {}; return JSON.stringify(rest) }
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return String(h >>> 0) }
const parse = text => { try { return text ? JSON.parse(text) : null } catch { return null } }
let running = null, sent = null   // sent: the state the last sync wrote
/** Read the cloud copy, merge, apply what an AI asked for, write both ways. Resolves to the time it finished. */
export function syncNow(opts = {}) {
  if (connecting) return Promise.resolve(null)   // the account is being changed: the first sync comes right after
  // "changed": another device wrote between our read and our write. Once more, with its copy merged in.
  if (!running) running = doSync(opts).catch(e => { if (e?.code !== 'changed') throw e; return doSync(opts) }).finally(() => { running = null })
  return running
}
async function doSync({ interactive = false } = {}) {
  const cfg = readCfg()
  if (!cfg.on) return null
  const P = providerOf(cfg)
  setStatus({ busy: true, error: null })
  try {
    const tok = await P.token({ interactive, trace, hint: cfg.email })
    const ctx = { ...cfg }
    const remoteText = await P.read(tok, DATA_FILE, ctx)
    const remote = parse(remoteText)
    // there, but not readable: kept under another name before this device's copy takes its place
    if (!remote && remoteText?.trim()) { trace('the cloud copy is damaged, keeping it aside'); await P.write(tok, DAMAGED_FILE, remoteText, 'application/json', ctx) }
    // what the app holds now, after the read: a change made while Drive answered (a workout the
    // AI connector sent as the app opened) is in it, and the merge keeps it
    const local = useStore.getState().S
    const merged = remote ? mergeStates(local, remote) : local
    if (strip(merged) !== strip(local)) useStore.getState().replaceState(merged, false)
    // what an AI left in the inbox
    let inboxText = null, results = []
    const ai = P.aiFiles !== false
    if (ai) try { inboxText = await P.read(tok, INBOX_FILE, ctx) } catch (e) { trace('AI inbox: ' + (e?.message || e)) }
    const inbox = parseInbox(inboxText)
    if (inbox.error) results = [{ type: 'inbox', ok: false, said: inbox.error }]
    else if (inbox.requests.length) results = applyRequests(inbox.requests)
    const S = sent = useStore.getState().S
    if (!remote || strip(remote) !== strip(S)) await P.write(tok, DATA_FILE, JSON.stringify(S), 'application/json', ctx)
    if (ai) try {
      if (inboxText == null || results.length) await P.write(tok, INBOX_FILE, inboxAfter(results), 'application/json', ctx)
      const brief = aiBrief(S), h = hash(brief)
      if (h !== cfg.aiHash) { await P.write(tok, AI_FILE, brief, 'text/markdown', ctx); ctx.aiHash = h }
    } catch (e) { trace('AI files: ' + (e?.message || e)) }
    writeCfg({ ...readCfg(), ...ctx, folderUrl: P.folderUrl?.(ctx) || cfg.folderUrl || null, folderName: ctx.folderName || cfg.folderName || 'FitSmarter', last: Date.now() })
    if (results.length) setStatus({ aiResults: results })
    setStatus({ busy: false, error: null })
    return Date.now()
  } catch (e) {
    setStatus({ busy: false, error: e.code === 'needs-tap' || e.code === 'needs-consent' ? 'tap' : (e.message || 'Sync failed') })
    throw e
  }
}

/* ---------- AI requests pasted on the AI screen, or found in the inbox ---------- */
function applyRequests(requests) {
  let results = []
  useStore.getState().update(S => { results = applyAiRequests(S, requests) })
  return results
}
/** Text an AI wrote (JSON), pasted by hand: applied now, and synced when there is a cloud. */
export function applyPasted(text) {
  const inbox = parseInbox(text)
  if (inbox.error) return { error: t(inbox.error) }
  if (!inbox.requests.length) return { error: t('No requests found.') }
  const results = applyRequests(inbox.requests)
  if (readCfg().on) syncNow().catch(() => {})
  return { results }
}
export const aiBriefNow = () => aiBrief(useStore.getState().S)

/* ---------- right after a workout is saved ---------- */
/** Sends the finished workout to the cloud at once, with a note that says it did (or what to do).
 *  `tap`: called from the Finish tap, so a key that ran out may be renewed; an automatic end only
 *  syncs with a key it still has. */
export function syncAfterFinish({ tap = true } = {}) {
  if (!readCfg().on) return Promise.resolve(null)
  const name = cloudName()
  const toast = (m, o) => { try { useUI.getState().toast(m, o) } catch { /* */ } }
  return syncNow({ interactive: tap }).then(
    at => { if (at) toast(t('Saved to {0} ✓', name)); return at },
    e => {
      const again = { action: t('Try again'), onAction: () => syncNow({ interactive: true }).then(() => toast(t('Saved to {0} ✓', name)), () => toast(t('{0} did not answer. Try Sync now in Settings.', name))), ms: 7000 }
      toast(e.code === 'needs-tap' || e.code === 'auth' ? t('Workout saved here. Tap to send it to {0}.', name) : t('Workout saved here. {0} did not answer.', name), again)
      return null
    })
}

/* ---------- opening the Body screen ---------- */
/** Opening Body syncs like the Sync now button, so the levels shown are the ones on every device.
 *  A sign-in window may open only straight after a tap; without one it syncs with the key it has. */
export function syncOnOpen() {
  if (!readCfg().on) return Promise.resolve(null)
  const tap = typeof navigator !== 'undefined' && !!navigator.userActivation?.isActive
  return syncNow({ interactive: tap }).catch(() => null)
}

/* ---------- on its own: at start, when the app comes back, a few seconds after a change ---------- */
let started = false
export function startCloudSync() {
  if (started) return
  started = true
  const quiet = () => syncNow().catch(() => {})
  if (readCfg().on) quiet()
  // Google's sign-in loaded ahead, so a key renewed from the Finish tap opens its window at once
  // (a browser lets a page open one only straight after a tap)
  if (providerOf().loadGis) providerOf().loadGis().catch(() => {})
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && readCfg().on) quiet() })
  let tm = null, last = useStore.getState().S
  const later = () => { clearTimeout(tm); tm = setTimeout(quiet, 6000) }
  useStore.subscribe(st => {
    if (st.S === last) return
    last = st.S
    if (!readCfg().on) return
    // During a sync most changes are the sync's own. One the user made after it was written goes next.
    if (running) { running.catch(() => {}).then(() => { if (useStore.getState().S !== sent) later() }); return }
    later()
  })
}

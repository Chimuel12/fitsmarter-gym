// FitSmarter: Google Drive as the cloud (cloud.js is the sync, this is the way in).
//
// Access is Google's narrowest Drive scope, drive.file: the app sees only the files it made or
// you picked for it, never the rest of your Drive. On Android the phone's Google account grants
// it once and then hands a fresh key silently (GoogleSignInPlugin.authorize), so the sync runs on
// its own. In a browser the key lasts an hour; after that a tap on "Sync now" renews it.
import { isAndroid } from '../lib/mobile.js'
import { signInGoogle, sdk, within, GOOGLE_WEB_CLIENT } from './compete.js'
import { t } from '../lib/i18n.js'

export const label = 'Google Drive'
export const available = () => true
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3'
export const FOLDER_NAME = 'FitSmarter'
const TOKEN_KEY = 'fs_drive_token'
const PICKER_KEY = 'AIzaSyBBuc37VHJW_-lMzeszrKm9vSiIiQWWhzg'   // Picker API only, this site only
const APP_ID = '935670655430'
// Each file the app keeps, by name: its tag in Drive (appProperties.fitsmarter) and where its id is kept.
const ROLE = { 'FitSmarter data.json': ['data', 'fileId'], 'FitSmarter for AI.md': ['ai', 'aiId'], 'FitSmarter inbox.json': ['inbox', 'inboxId'], 'FitSmarter data (damaged).json': ['damaged', 'damagedId'] }

/* ---------- the key to Drive ---------- */
// One key per permission: Drive's, and the calendar's (calendar-sync.js), each kept on its own.
const mem = {}
const slot = scope => (scope === DRIVE_SCOPE ? TOKEN_KEY : TOKEN_KEY + ':' + scope)
const cached = (scope = DRIVE_SCOPE) => {
  if (!mem[scope]) try { mem[scope] = JSON.parse(sessionStorage.getItem(slot(scope)) || 'null') } catch { mem[scope] = null }
  const m = mem[scope]
  return m && m.exp > Date.now() + 60e3 ? m.token : null
}
const keep = (token, secs = 3000, scope = DRIVE_SCOPE) => { mem[scope] = { token, exp: Date.now() + Math.min(secs, 3500) * 1e3 }; try { sessionStorage.setItem(slot(scope), JSON.stringify(mem[scope])) } catch { /* private */ } return token }
export function forget(scope = DRIVE_SCOPE) { mem[scope] = null; try { sessionStorage.removeItem(slot(scope)) } catch { /* */ } }
let plugin = null
// Never return the plugin itself from an async function: Capacitor's plugin proxy answers every
// property, `then` included, so `await` treats it as a promise that never settles.
const native = async () => { if (!plugin) plugin = { G: (await import('@capacitor/core')).registerPlugin('GoogleSignIn') }; return plugin }
/** The Google account to use: the one this connection was made with, else Compete's. */
async function accountEmail(hint) {
  if (hint) return hint
  try { const { auth } = await within(sdk(), 5e3, 'Firebase load'); if (auth.currentUser?.email) return auth.currentUser.email } catch { /* none */ }
  return ''
}

/** The email in a Google ID token ('' when there is none). */
export function emailOf(idToken) {
  try { return JSON.parse(atob(String(idToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || '' } catch { return '' }
}
/** On Android, before a connection: the phone's account picker, every time, so another account can
 *  be chosen. → its email ('' = not known, Google decides). Compete keeps the account it has; with
 *  none yet, this choice signs it in too, as one tap. In a browser Google's own window asks. */
export async function pick(trace = () => {}) {
  if (!(await isAndroid())) return ''
  try {
    trace('choosing your Google account')
    let auth = null
    try { auth = (await within(sdk(), 30e3, 'Firebase load')).auth; await within(auth.authStateReady?.() || Promise.resolve(), 10e3, 'Firebase') } catch (e) { trace('sign-in: ' + (e?.message || e)) }
    if (auth && !auth.currentUser) { await signInGoogle(); return auth.currentUser?.email || '' }
  } catch (e) { trace('sign-in: ' + (e?.message || e?.code || e)); if (e?.code === 'cancelled') throw e; return '' }
  // a picker that fails says so: going on would connect the same account again without a word
  const { G } = await native()
  return emailOf((await within(G.signIn({ clientId: GOOGLE_WEB_CLIENT }), 120e3, 'Google account')).idToken)
}

/** A Drive key (or, with `scope`, a key for another Google permission). interactive: may show
 *  Google's screens (only from a tap). fresh: a new connection, so a key kept from before is not used. */
export async function token({ interactive = false, trace = () => {}, hint = '', scope = DRIVE_SCOPE, fresh = false } = {}) {
  const what = scope === DRIVE_SCOPE ? 'Drive' : 'Google Calendar'
  const c = fresh ? null : cached(scope)
  if (c) return c
  if (await isAndroid()) {
    const { G } = await native()
    const sub = await Promise.resolve().then(() => G.addListener('authLog', e => trace('phone: ' + (e?.msg || '')))).catch(() => null)
    try {
      const email = await accountEmail(hint)
      const r = await within(G.authorize({ scopes: [scope], interactive, email }), interactive ? 150e3 : 40e3, what + ' permission')
        .catch(e => { if (e && e.code !== 'cancelled' && e.code !== 'needs-consent' && !e.step) e.message = what + ' permission: ' + (e.message || e.code); throw e })
      return keep(r.accessToken, 3000, scope)
    } finally { try { sub?.remove?.() } catch { /* */ } }
  }
  if (!interactive) throw Object.assign(new Error(scope === DRIVE_SCOPE ? 'Tap Sync now to reconnect Google Drive' : 'Tap Sync now to reconnect Google Calendar'), { code: 'needs-tap' })
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw Object.assign(new Error(t('No internet connection. Connect and tap again.')), { code: 'offline' })
  // Google's own window (Google Identity Services): it talks to accounts.google.com only. The
  // Firebase window it replaces needs a hidden frame from another site, which Safari and other
  // private browsers block, and then failed with "auth/network-request-failed".
  if (await loadGis().then(() => true, () => false)) {
    const r = await gisToken(hint, scope)
    return keep(r.access_token, Number(r.expires_in) || 3000, scope)
  }
  try {
    const { A } = await sdk()
    const res = await signInGoogle({ scopes: [scope], hint })
    const tok = A.GoogleAuthProvider.credentialFromResult(res)?.accessToken
    if (!tok) throw new Error('Google gave no ' + what + ' access')
    return keep(tok, 3000, scope)
  } catch (e) { throw friendly(e) }
}

/* ---------- Google Identity Services ---------- */
let gisLoad = null
/** Loads Google's sign-in script once; started early so a tap opens the window at once. */
export function loadGis() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (!gisLoad) gisLoad = new Promise((ok, no) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true
    s.onload = () => (window.google?.accounts?.oauth2 ? ok() : no(new Error('gis')))
    s.onerror = () => { gisLoad = null; no(new Error('gis')) }
    document.head.appendChild(s)
  })
  return gisLoad
}
function gisToken(hint, scope = DRIVE_SCOPE) {
  return new Promise((ok, no) => {
    const fail = (code, msg) => no(friendly(Object.assign(new Error(msg || code), { code })))
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_WEB_CLIENT, scope, hint,
      callback: r => (r?.access_token ? ok(r) : fail(r?.error || 'auth', r?.error_description)),
      error_callback: e => fail(e?.type === 'popup_closed' ? 'cancelled' : e?.type || 'auth', e?.message),
    })
    // an account Google already knows and that said yes: the window closes by itself
    client.requestAccessToken({ prompt: hint ? '' : 'select_account' })
  })
}
/** A sign-in error in words a person can act on. */
export function friendly(e) {
  const code = String(e?.code || '')
  if (code === 'cancelled' || code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return Object.assign(e, { code: 'cancelled' })
  const msg = code === 'auth/network-request-failed' || code === 'offline' ? t('Google could not be reached. Check the internet connection and tap again.')
    : code === 'popup_failed_to_open' || code === 'auth/popup-blocked' ? t('The browser blocked Google\'s window. Allow pop-ups for this site and tap again.')
      : code === 'access_denied' ? t('Google Drive access was not allowed. Tap again and allow it to keep your workouts safe.')
        : e?.message || t('Google Drive did not answer. Try again.')
  return Object.assign(new Error(msg), { code })
}

async function call(tok, url, opts = {}) {
  // a request that never answers would keep the screen on "Connecting…": 45 s is plenty
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null
  const tm = ac && setTimeout(() => ac.abort(), 45e3)
  let r
  try { r = await fetch(url, { ...opts, ...(ac ? { signal: ac.signal } : {}), headers: { Authorization: 'Bearer ' + tok, ...(opts.headers || {}) } }) }
  catch (e) { throw Object.assign(new Error(e?.name === 'AbortError' ? 'Google Drive did not answer in 45 s' : 'Google Drive could not be reached (' + (e?.message || e) + ')'), { code: 'network' }) }
  finally { clearTimeout(tm) }
  if (r.status === 401) { forget(); throw Object.assign(new Error('Google Drive asked to sign in again'), { code: 'auth' }) }
  if (!r.ok) throw Object.assign(new Error(`Google Drive ${r.status}`), { status: r.status })
  return r
}
const json = async (tok, url, opts) => (await call(tok, url, opts)).json()

/** Who signed in, and where the folder is (once there is one). */
export async function account(tok, ctx = {}) {
  let email = ''
  try { email = (await json(tok, `${API}/about?fields=user(emailAddress)`)).user?.emailAddress || '' } catch { /* */ }
  return { email, folderUrl: folderUrl(ctx) }
}
export const folderUrl = ctx => (ctx.folderId ? `https://drive.google.com/drive/folders/${ctx.folderId}` : null)

/* ---------- the app's files ---------- */
async function locate(tok, tag, key, ctx) {
  if (ctx[key]) {
    const f = await json(tok, `${API}/files/${ctx[key]}?fields=id,trashed,parents`).catch(() => null)
    if (f && !f.trashed) return f
    ctx[key] = null
  }
  const q = encodeURIComponent(`appProperties has { key='fitsmarter' and value='${tag}' } and trashed=false`)
  const r = await json(tok, `${API}/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id,parents,modifiedTime)`)
  return r.files?.[0] || null
}
async function folderOf(tok, ctx) {
  if (ctx.folderId) return ctx.folderId
  const f = await json(tok, `${API}/files?fields=id,name`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder', appProperties: { fitsmarter: 'folder' } }) })
  ctx.folderId = f.id; ctx.folderName = FOLDER_NAME
  return f.id
}

/** A file of the app by name: its text, or null when there is none. `ctx` keeps the ids (mutated). */
export async function read(tok, name, ctx) {
  const [tag, key] = ROLE[name]
  const f = await locate(tok, tag, key, ctx)
  if (!f) return null
  ctx[key] = f.id
  if (tag === 'data' && f.parents?.[0] && f.parents[0] !== ctx.folderId) {
    // the folder was moved or picked elsewhere: follow it
    ctx.folderId = f.parents[0]
    try { ctx.folderName = (await json(tok, `${API}/files/${ctx.folderId}?fields=name`)).name || ctx.folderName } catch { /* */ }
  }
  return (await call(tok, `${API}/files/${f.id}?alt=media`)).text()
}
export async function write(tok, name, body, type = 'application/json', ctx = {}) {
  const [tag, key] = ROLE[name]
  if (ctx[key]) {
    try { await call(tok, `${UP}/files/${ctx[key]}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': type }, body }); return }
    catch (e) { if (e.status !== 404) throw e; ctx[key] = null }
  }
  const parent = await folderOf(tok, ctx)
  const meta = { name, mimeType: type, parents: [parent], appProperties: { fitsmarter: tag } }
  const b = 'fs' + Math.random().toString(36).slice(2)
  const payload = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n${body}\r\n--${b}--`
  ctx[key] = (await json(tok, `${UP}/files?uploadType=multipart&fields=id,parents`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: payload })).id
}

/** Google's own folder picker (in a browser). Moves the data file there if it exists already. */
export async function chooseFolder(tok, ctx) {
  await new Promise((ok, no) => {
    if (window.google?.picker) return ok()
    const s = document.createElement('script')
    s.src = 'https://apis.google.com/js/api.js'
    s.onload = () => window.gapi.load('picker', { callback: ok, onerror: no })
    s.onerror = no
    document.head.appendChild(s)
  })
  const P = window.google.picker
  const picked = await new Promise(ok => {
    const view = new P.DocsView(P.ViewId.FOLDERS).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder')
    new P.PickerBuilder().addView(view).setOAuthToken(tok).setDeveloperKey(PICKER_KEY).setAppId(APP_ID)
      .setTitle('Choose where FitSmarter keeps your data').setOrigin(location.origin)
      .setCallback(d => { if (d.action === P.Action.PICKED) ok(d.docs[0]); else if (d.action === P.Action.CANCEL) ok(null) })
      .build().setVisible(true)
  })
  if (!picked) return false
  for (const key of ['fileId', 'aiId', 'inboxId']) {
    if (!ctx[key]) continue
    const f = await json(tok, `${API}/files/${ctx[key]}?fields=parents`).catch(() => null)
    const from = (f?.parents || []).join(',')
    if (from !== picked.id) await call(tok, `${API}/files/${ctx[key]}?addParents=${picked.id}${from ? '&removeParents=' + from : ''}`, { method: 'PATCH' })
  }
  ctx.folderId = picked.id; ctx.folderName = picked.name
  return true
}

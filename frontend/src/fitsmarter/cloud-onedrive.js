// FitSmarter: Microsoft OneDrive as the cloud (cloud.js is the sync, this is the way in).
//
// Access is OneDrive's narrowest scope, Files.ReadWrite.AppFolder: one folder, Apps/FitSmarter,
// and nothing else of the OneDrive. Sign-in is OAuth with PKCE against Microsoft directly: on the
// phones in the system browser (the OidcBrowser plugin, back on opengym://onedrive), in a browser
// in a small window. The refresh token stays on this device only; nothing goes to a server of ours.
import { MOBILE } from '../lib/mobile.js'

// The app's ID in Microsoft Entra (App registrations → FitSmarter). Empty: OneDrive is not offered.
export const MS_CLIENT_ID = '2333e3fc-3899-405e-a9ab-fccbe27ddc6e'
const AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const GRAPH = 'https://graph.microsoft.com/v1.0'
const SCOPES = 'Files.ReadWrite.AppFolder User.Read offline_access'
export const MS_RETURN = 'opengym://onedrive'
const RT_KEY = 'fs_ms_rt', TOKEN_KEY = 'fs_ms_token'

export const label = 'OneDrive'
export const available = () => !!MS_CLIENT_ID

const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = n => crypto.getRandomValues(new Uint8Array(n))
const redirect = () => (MOBILE ? MS_RETURN : location.origin + location.pathname)
const err = (code, message) => Object.assign(new Error(message), { code })

/* ---------- keys ---------- */
let mem = null
const cached = () => {
  if (!mem) try { mem = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null') } catch { mem = null }
  return mem && mem.exp > Date.now() + 60e3 ? mem.token : null
}
const keep = r => {
  mem = { token: r.access_token, exp: Date.now() + Math.min(Number(r.expires_in) || 3000, 3500) * 1e3 }
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(mem)) } catch { /* private */ }
  if (r.refresh_token) try { localStorage.setItem(RT_KEY, r.refresh_token) } catch { /* private */ }
  return mem.token
}
export function forget() {
  mem = null
  try { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(RT_KEY) } catch { /* */ }
}

// The token endpoint answers a browser page only for a "single-page app" address; the phones post
// natively (CapacitorHttp), where no browser rule applies.
async function tokenCall(form, scope = SCOPES) {
  const body = { client_id: MS_CLIENT_ID, scope, ...form }
  let status, data
  if (MOBILE) {
    const { CapacitorHttp } = await import('@capacitor/core')
    const r = await CapacitorHttp.post({ url: AUTH + '/token', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: body })
    status = r.status; data = typeof r.data === 'string' ? JSON.parse(r.data || '{}') : r.data
  } else {
    const r = await fetch(AUTH + '/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
    status = r.status; data = await r.json().catch(() => ({}))
  }
  if (status >= 400 || !data?.access_token) throw err(data?.error === 'invalid_grant' ? 'needs-tap' : 'auth', 'Microsoft: ' + (data?.error_description?.split('\r\n')[0] || data?.error || status))
  return data
}

/** Opens Microsoft's sign-in and resolves with the address it came back on. */
async function openSignIn(url) {
  if (MOBILE) {
    const { openForReturn } = await import('../lib/oidc-app.js')
    return openForReturn(url, null, MS_RETURN)
  }
  const w = window.open(url, 'fs-ms', 'width=480,height=680')
  if (!w) throw err('popup', 'The browser blocked Microsoft\'s window. Allow pop-ups for this site and tap again.')
  return new Promise((ok, no) => {
    const i = setInterval(() => {
      if (w.closed) { clearInterval(i); return no(err('cancelled', 'cancelled')) }
      let href = ''
      try { href = w.location.href } catch { return }   // still on Microsoft's site
      if (href.startsWith(redirect()) && /[?&](code|error)=/.test(href)) { clearInterval(i); w.close(); ok(href) }
    }, 250)
  })
}

/** A OneDrive key. interactive: may open Microsoft's sign-in (only from a tap). fresh: asks which account. */
export async function token({ interactive = false, trace = () => {}, fresh = false } = {}) {
  const c = fresh ? null : cached()
  if (c) return c
  let rt = null
  if (!fresh) try { rt = localStorage.getItem(RT_KEY) } catch { /* */ }
  if (rt) {
    try { return keep(await tokenCall({ grant_type: 'refresh_token', refresh_token: rt })) }
    catch (e) { trace('Microsoft key renewal: ' + e.message); if (!interactive) throw e }
  }
  if (!interactive) throw err('needs-tap', 'Tap Sync now to reconnect OneDrive')
  if (!MS_CLIENT_ID) throw err('auth', 'OneDrive is not set up in this version yet')
  const verifier = b64u(random(32))
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const state = b64u(random(16))
  const q = new URLSearchParams({ client_id: MS_CLIENT_ID, response_type: 'code', redirect_uri: redirect(), response_mode: 'query', scope: SCOPES,
    code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account' })
  trace('opening Microsoft sign-in')
  const back = new URL(await openSignIn(`${AUTH}/authorize?${q}`))
  const p = back.searchParams
  if (p.get('state') !== state) throw err('auth', 'Microsoft answered another sign-in. Tap again.')
  if (p.get('error')) throw err(p.get('error') === 'access_denied' ? 'cancelled' : 'auth', 'Microsoft: ' + (p.get('error_description') || p.get('error')))
  trace('Microsoft said yes, getting the key')
  return keep(await tokenCall({ grant_type: 'authorization_code', code: p.get('code') || '', redirect_uri: redirect(), code_verifier: verifier }))
}

async function call(tok, path, opts = {}) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 45e3)
  let r
  try { r = await fetch(path.startsWith('http') ? path : GRAPH + path, { ...opts, signal: ac.signal, headers: { Authorization: 'Bearer ' + tok, ...(opts.headers || {}) } }) }
  catch (e) { throw err('network', e?.name === 'AbortError' ? 'OneDrive did not answer in 45 s' : 'OneDrive could not be reached (' + (e?.message || e) + ')') }
  finally { clearTimeout(tm) }
  if (r.status === 401) { mem = null; try { sessionStorage.removeItem(TOKEN_KEY) } catch { /* */ } throw err('auth', 'OneDrive asked to sign in again') }
  return r
}
const item = name => `/me/drive/special/approot:/${encodeURIComponent(name)}:/content`

/** Who signed in, and where the app's folder is. */
export async function account(tok) {
  const me = await (await call(tok, '/me?$select=mail,userPrincipalName')).json().catch(() => ({}))
  const root = await (await call(tok, '/me/drive/special/approot?$select=webUrl,name')).json().catch(() => ({}))
  return { email: me.mail || me.userPrincipalName || '', folderUrl: root.webUrl || null, folderName: root.name ? 'Apps/' + root.name : 'Apps/FitSmarter' }
}

/** A file of the app's folder by name: its text, or null when there is none. */
export async function read(tok, name) {
  const r = await call(tok, item(name))
  if (r.status === 404) return null
  if (!r.ok) throw err('http', `OneDrive ${r.status}`)
  return r.text()
}
export async function write(tok, name, body, type = 'application/json') {
  const r = await call(tok, item(name), { method: 'PUT', headers: { 'Content-Type': type }, body })
  if (!r.ok) throw err('http', `OneDrive ${r.status}`)
}

/* ---------- the calendar's own key (calendar-sync.js) ---------- */
// Asked for only when you connect the calendar, so the OneDrive sign-in stays as narrow as it was.
// Its own refresh token, on this device only, like OneDrive's.
export const CAL_SCOPES = 'Calendars.ReadWrite User.Read offline_access'
const CAL_RT = 'fs_ms_cal_rt'
let calMem = null
export function forgetCalendar() { calMem = null; try { localStorage.removeItem(CAL_RT) } catch { /* */ } }
const keepCal = r => {
  calMem = { token: r.access_token, exp: Date.now() + Math.min(Number(r.expires_in) || 3000, 3500) * 1e3 }
  if (r.refresh_token) try { localStorage.setItem(CAL_RT, r.refresh_token) } catch { /* private */ }
  return calMem.token
}
/** An Outlook calendar key. interactive: may open Microsoft's sign-in (only from a tap). */
export async function calendarToken({ interactive = false, trace = () => {}, fresh = false } = {}) {
  if (!fresh && calMem && calMem.exp > Date.now() + 60e3) return calMem.token
  let rt = null
  if (!fresh) try { rt = localStorage.getItem(CAL_RT) } catch { /* */ }
  if (rt) {
    try { return keepCal(await tokenCall({ grant_type: 'refresh_token', refresh_token: rt }, CAL_SCOPES)) }
    catch (e) { trace('Microsoft key renewal: ' + e.message); if (!interactive) throw e }
  }
  if (!interactive) throw err('needs-tap', 'Tap Sync now to reconnect Outlook Calendar')
  if (!MS_CLIENT_ID) throw err('auth', 'Outlook is not set up in this version yet')
  const verifier = b64u(random(32))
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const state = b64u(random(16))
  const q = new URLSearchParams({ client_id: MS_CLIENT_ID, response_type: 'code', redirect_uri: redirect(), response_mode: 'query', scope: CAL_SCOPES,
    code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account' })
  const back = new URL(await openSignIn(`${AUTH}/authorize?${q}`))
  const p = back.searchParams
  if (p.get('state') !== state) throw err('auth', 'Microsoft answered another sign-in. Tap again.')
  if (p.get('error')) throw err(p.get('error') === 'access_denied' ? 'cancelled' : 'auth', 'Microsoft: ' + (p.get('error_description') || p.get('error')))
  return keepCal(await tokenCall({ grant_type: 'authorization_code', code: p.get('code') || '', redirect_uri: redirect(), code_verifier: verifier }, CAL_SCOPES))
}

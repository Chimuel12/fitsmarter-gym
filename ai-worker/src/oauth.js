// Sign-in for AI apps that list FitSmarter in their directory (Gemini, Claude, ChatGPT): OAuth 2.1,
// authorization code with PKCE, dynamic client registration (RFC 7591), metadata (RFC 8414, 9728).
//
// There are no accounts. The user opens FitSmarter → Settings → Cloud & AI and taps "Get a sign-in
// code"; the app asks this worker for a short code that points at its connector box for 10 minutes.
// The AI app sends the user to /authorize, they type the code, and the AI gets tokens for that box.
// Turning the connector off in the app ends every token at once (the box keeps an "off" mark).
//
// AI apps identify themselves either by registering (DCR: they get a sealed client id) or by a
// Client ID Metadata Document (CIMD: the client id is an https URL to a JSON file of theirs, as
// Claude and VS Code do). Loopback return addresses match on any port (Claude Code, VS Code).
//
// Tapping an AI in FitSmarter skips the typing: the app opens /go?to=gemini&pair=<code> in the
// browser, which takes the code, leaves a sealed cookie for 15 minutes and goes on to the AI's own
// "add a connector" page. When the AI then sends that same browser to /authorize, the page only
// asks "Connect Gemini?" with Allow. The cookie is HttpOnly and SameSite=Lax, so no other site can
// press Allow, and without it (another browser) the code form is there as before.
//
// Nothing here is stored: client ids, authorization codes and tokens are sealed (AES-GCM with the
// TOKEN_KEY secret) and carry what they need. Only the code's single use is kept, in the box.
import { NAMES, addPage, appOf, markOf } from './apps.js'
const enc = new TextEncoder(), dec = new TextDecoder()
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0))

const CODE_MS = 5 * 60e3, ACCESS_S = 3600, PAIR_MS = 10 * 60e3, GO_MS = 15 * 60e3
export const PAIR_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

let keyCache = null
async function key(env) {
  if (!env.TOKEN_KEY) throw new Error('TOKEN_KEY is not set')
  if (keyCache?.raw !== env.TOKEN_KEY) keyCache = { raw: env.TOKEN_KEY, k: await crypto.subtle.importKey('raw', unb64u(env.TOKEN_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']) }
  return keyCache.k
}
/** Seals an object into an opaque string of one kind ('c' client, 'z' code, 'a' access, 'r' refresh). */
export async function seal(env, kind, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) }, await key(env), enc.encode(JSON.stringify(obj)))
  const out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12)
  return `fs${kind}_` + b64u(out)
}
/** → the object, or null when it is not a valid sealed value of that kind. */
export async function open(env, kind, s) {
  if (typeof s !== 'string' || !s.startsWith(`fs${kind}_`)) return null
  try {
    const raw = unb64u(s.slice(4))
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: enc.encode(kind) }, await key(env), raw.slice(12))
    return JSON.parse(dec.decode(pt))
  } catch { return null }
}
const sha256u = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)))
const clientSecret = async (env, clientId) => {
  const k = await crypto.subtle.importKey('raw', enc.encode('client-secret:' + env.TOKEN_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(clientId)))
}

const base = url => url.origin
const json = (b, status = 200, extra = {}) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', ...extra } })
const oerr = (error, description, status = 400) => json({ error, error_description: description }, status)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export const metadata = url => ({
  issuer: base(url),
  authorization_endpoint: base(url) + '/authorize',
  token_endpoint: base(url) + '/token',
  registration_endpoint: base(url) + '/register',
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  scopes_supported: ['fitsmarter'],
  revocation_endpoint: base(url) + '/revoke',
  revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
  service_documentation: 'https://chimuel12.github.io/fitsmarter-gym/ai.html',
})
export const resourceMetadata = url => ({
  resource: base(url) + '/mcp',
  authorization_servers: [base(url)],
  bearer_methods_supported: ['header'],
  scopes_supported: ['fitsmarter'],
  resource_name: 'FitSmarter',
})

/** A redirect URI an AI app may register: https, or http on this computer (for tools). */
export function okRedirect(u) {
  try {
    const x = new URL(u)
    if (x.hash) return false
    if (x.protocol === 'https:') return true
    return x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)
  } catch { return false }
}

const LOOP = ['localhost', '127.0.0.1', '[::1]']
/** Is `u` one of the registered return addresses? Loopback ones match on any port (RFC 8252). */
export function matchRedirect(list, u) {
  if (list.includes(u)) return true
  try {
    const x = new URL(u)
    if (x.protocol !== 'http:' || !LOOP.includes(x.hostname)) return false
    return list.some(r => { try { const y = new URL(r); return y.protocol === 'http:' && LOOP.includes(y.hostname) && y.pathname === x.pathname && y.search === x.search } catch { return false } })
  } catch { return false }
}

const cimdCache = new Map()
/** A client id → { r: redirect uris, n: name, cimd } or null. CIMD documents are fetched (5 min cache). */
export async function getClient(env, id, fetcher = fetch) {
  if (typeof id !== 'string') return null
  if (id.startsWith('fsc_')) return open(env, 'c', id)
  let u
  try { u = new URL(id) } catch { return null }
  if (u.protocol !== 'https:' || u.hash || u.pathname === '/' || id.length > 400) return null
  const hit = cimdCache.get(id)
  if (hit && hit.at > Date.now() - 300e3) return hit.c
  try {
    const r = await fetcher(id, { headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (!r.ok) return null
    const text = await r.text()
    if (text.length > 10000) return null
    const d = JSON.parse(text)
    const uris = Array.isArray(d.redirect_uris) ? d.redirect_uris.map(String) : []
    if (d.client_id !== id || !uris.length || !uris.every(okRedirect)) return null
    // public clients only (PKCE); ChatGPT prefers private_key_jwt but lists "none" as supported too
    const auth = [d.token_endpoint_auth_method || 'none', ...(Array.isArray(d.token_endpoint_auth_methods_supported) ? d.token_endpoint_auth_methods_supported : [])]
    if (!auth.includes('none')) return null
    const c = { r: uris, n: String(d.client_name || u.hostname).slice(0, 60), cimd: true }
    cimdCache.set(id, { c, at: Date.now() })
    return c
  } catch { return null }
}

async function register(req, env) {
  const b = await req.json().catch(() => null)
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.map(String) : []
  if (!uris.length || uris.length > 10 || !uris.every(okRedirect)) return oerr('invalid_redirect_uri', 'redirect_uris must be https URLs (or http on localhost).')
  const method = ['client_secret_post', 'client_secret_basic'].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : 'none'
  const name = String(b.client_name || '').slice(0, 60)
  const client_id = await seal(env, 'c', { r: uris, n: name })
  const out = { client_id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name || undefined, redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: method }
  if (method !== 'none') { out.client_secret = await clientSecret(env, client_id); out.client_secret_expires_at = 0 }
  return json(out, 201)
}

/** Checks an /authorize request. → { client, p } or an error Response (never redirects to a bad URI). */
async function checkAuthorize(env, p) {
  const client = await getClient(env, p.client_id)
  if (!client) return { error: page('This app is not registered with FitSmarter', '<p>Go back to your AI app and try connecting again.</p>', 400) }
  if (!matchRedirect(client.r, p.redirect_uri)) return { error: page('Unknown return address', '<p>Go back to your AI app and try connecting again.</p>', 400) }
  const back = (error, d) => ({ error: redirect(p.redirect_uri, { error, error_description: d, state: p.state }) })
  if (p.response_type !== 'code') return back('unsupported_response_type', 'Only code is supported.')
  if (!p.code_challenge || p.code_challenge_method !== 'S256') return back('invalid_request', 'PKCE with S256 is required.')
  return { client }
}
function redirect(to, params) {
  const u = new URL(to)
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v)
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } })
}
const ICON = 'https://chimuel12.github.io/fitsmarter-gym/icon-180.png'
const KEEP = ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource']
function page(title, body, status = 200, { ask = false, headers = {} } = {}) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font:16px/1.45 system-ui,-apple-system,sans-serif;background:#050a18;color:#f2f2f2;display:flex;justify-content:center}
main{max-width:420px;width:100%;padding:32px 20px}h1{font-size:22px;margin:12px 0}
img{width:56px;height:56px;border-radius:14px}ol{padding-left:20px;color:#c9c9cc}
input{width:100%;box-sizing:border-box;font:600 26px/1 ui-monospace,monospace;letter-spacing:4px;text-align:center;text-transform:uppercase;padding:14px;border-radius:12px;border:1px solid #444;background:#18181b;color:#fff}
button{width:100%;margin-top:14px;padding:14px;border:0;border-radius:12px;background:#3b82f6;color:#fff;font:600 17px system-ui,sans-serif}
form+form{margin-top:0}.pair{display:flex;align-items:center;justify-content:center;gap:16px;margin:48px 0 20px;color:#7f93c4;font-size:26px}
.pair img,.pair span{width:72px;height:72px;border-radius:18px}.pair span{display:grid;place-items:center;background:#fff}.pair svg{width:46px;height:46px}.ask h1,.ask p{text-align:center}.ask h1{font-size:28px}.ask p{color:#aab8d8}
button.alt{background:none;color:#93c5fd;border:1px solid #333;margin-top:10px}
.err{background:#3b1414;color:#fca5a5;padding:10px 12px;border-radius:10px}.small{font-size:13px;color:#9a9aa0}a{color:#93c5fd}
</style></head><body><main${ask ? ' class="ask"' : ''}>${ask || `<img src="${ICON}" alt="">`}<h1>${esc(title)}</h1>${body}</main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src https:; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer', ...headers } })
}
const hidden = p => KEEP.map(k => p[k] ? `<input type="hidden" name="${k}" value="${esc(p[k])}">` : '').join('')
/** The browser FitSmarter sent here: no code to type, just the question. */
function askForm(p, client) {
  const app = appOf(p.redirect_uri), who = NAMES[app] || client.n || 'your AI app'
  return page(`Connect ${who}?`, `<p>It can read your training and save the workouts, routines and body weight you ask for.</p>
${app ? '' : `<p class="err">This is not Gemini, ChatGPT or Claude: it sends you back to <b>${esc(new URL(p.redirect_uri).host)}</b>. Allow it only if you know it.</p>`}
<form method="post" action="/authorize">${hidden(p)}<button type="submit" name="allow" value="1">Allow</button></form>
<form method="post" action="/authorize">${hidden(p)}<button type="submit" class="alt" name="allow" value="0">Not now</button></form>`, 200,
  { ask: `<div class="pair">${markOf(app) ? `<span>${markOf(app)}</span>⇄` : ''}<img src="${ICON}" alt=""></div>` })
}
function codeForm(p, client, error = '') {
  const who = client.n ? esc(client.n) : 'Your AI app'
  return page('Connect FitSmarter', `<p><b>${who}</b> wants to read your training and make changes you ask for (add exercises, log workouts, routines and body weight).</p>
<ol><li>Open FitSmarter, then <b>Settings → Cloud &amp; AI → Connect an AI</b>.</li><li>Tap <b>Use a code instead</b>, then <b>Copy sign-in code</b>, and type it here.</li></ol>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<form method="post" action="/authorize">${hidden(p)}
<input name="pair" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345" maxlength="9" required autofocus>
<button type="submit">Connect</button>
<button type="submit" class="alt" name="sample" value="1" formnovalidate>Try with sample data</button></form>
<p class="small">Sample data is a made-up account to try things on: your own training is not touched.</p>
<p class="small">No FitSmarter yet? It also works in your browser: <a href="https://chimuel12.github.io/fitsmarter-gym/" target="_blank" rel="noopener">open FitSmarter</a>. You can turn the connection off at any time in the same place.</p>`)
}

const COOKIE = '__Host-fs_go'
const setCookie = (v, age) => `${COOKIE}=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`
/** The box this browser may connect, from the cookie /go left. → its secret or null */
async function goOf(req, env) {
  const v = (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))
  const k = v ? await open(env, 'k', v.slice(COOKIE.length + 1)) : null
  return k && k.e > Date.now() ? k.s : null
}
/** GET /go?to=<app>&pair=<code>, opened by FitSmarter. */
async function go(env, url) {
  const app = url.searchParams.get('to'), to = addPage(app, base(url) + '/mcp', env)
  if (!to) return page('Not available yet', '<p>Go back to FitSmarter and choose another AI.</p>', 404)
  const got = await internal(pairBox(env, normPair(url.searchParams.get('pair')) || '-'), 'pair-take')
  if (!got?.s) return page('This link has expired', `<p>Go back to FitSmarter and tap ${esc(NAMES[app])} again.</p>`, 410)
  const k = await seal(env, 'k', { s: got.s, e: Date.now() + GO_MS })
  return new Response(null, { status: 302, headers: { Location: to, 'Set-Cookie': setCookie(k, GO_MS / 1000), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}
export const normPair = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Box helpers (index.js gives them): the box for a secret, and the box behind a pairing code. */
const boxOf = (env, secret) => env.BOX.get(env.BOX.idFromName(secret))
const pairBox = (env, code) => env.BOX.get(env.BOX.idFromName('pair:' + code))
const internal = (stub, path, body, method = 'POST') => stub.fetch(new Request('https://box/internal/' + path, { method, body: body == null ? undefined : JSON.stringify(body) })).then(r => r.json())

/** POST /app/<secret>/pair from the app: a fresh 8-character code for 10 minutes. */
export async function makePair(env, secret) {
  const alive = await internal(boxOf(env, secret), 'alive', null, 'GET')
  if (alive.off) return json({ error: 'off' }, 410)
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const code = [...bytes].map(b => PAIR_ALPHABET[b % PAIR_ALPHABET.length]).join('')
  const exp = Date.now() + PAIR_MS
  await internal(pairBox(env, code), 'pair', { s: secret, e: exp }, 'PUT')
  return json({ code: code.slice(0, 4) + '-' + code.slice(4), expires: exp })
}

// The fixed code for app-directory reviewers (a Worker secret; unset: there is none). Each sign-in
// opens a new box with sample training (demo.js). Its name has a colon, so no link can reach it.
const isReview = (env, code) => normPair(env.REVIEW_CODE).length === 8 && code === normPair(env.REVIEW_CODE)
async function reviewBox(env) {
  const s = 'review:' + crypto.randomUUID()
  await internal(boxOf(env, s), 'seed-demo')
  return { s }
}

async function authorizePost(req, env, url) {
  const f = await req.formData().catch(() => null)
  if (!f) return page('Something went wrong', '<p>Go back to your AI app and try connecting again.</p>', 400)
  const p = Object.fromEntries(KEEP.map(k => [k, f.get(k) ? String(f.get(k)) : '']))
  const c = await checkAuthorize(env, p)
  if (c.error) return c.error
  const sample = f.get('sample') === '1'   // the button: a made-up account, no code needed
  const ask = f.get('allow')
  if (ask === '0') return redirect(p.redirect_uri, { error: 'access_denied', state: p.state, iss: base(url) })
  const mine = ask === '1' ? await goOf(req, env) : null
  if (ask === '1' && !mine) return codeForm(p, c.client, 'This took too long. Tap your AI in FitSmarter again, or type a code.')
  const code = normPair(f.get('pair'))
  if (!sample && !mine && code.length !== 8) return codeForm(p, c.client, 'The code has 8 letters and numbers, like ABCD-2345.')
  const got = mine ? { s: mine } : sample || isReview(env, code) ? await reviewBox(env) : await internal(pairBox(env, code), 'pair-take')
  if (!got?.s) return codeForm(p, c.client, 'That code is not valid or has expired. Get a new one in FitSmarter.')
  const z = await seal(env, 'z', { s: got.s, h: await sha256u(p.client_id), ru: p.redirect_uri, cc: p.code_challenge, e: Date.now() + CODE_MS, j: crypto.randomUUID() })
  const res = redirect(p.redirect_uri, { code: z, state: p.state, iss: base(url) })
  if (mine) res.headers.append('Set-Cookie', setCookie('', 0))   // one Allow per tap in the app
  return res
}

async function token(req, env) {
  let f
  const type = req.headers.get('Content-Type') || ''
  if (type.includes('application/json')) f = await req.json().catch(() => ({}))
  else f = Object.fromEntries((await req.formData().catch(() => new FormData())).entries())
  let clientId = f.client_id, secret = f.client_secret
  const basic = /^Basic (.+)$/i.exec(req.headers.get('Authorization') || '')
  if (basic) { try { const [i, s] = atob(basic[1]).split(':').map(decodeURIComponent); clientId = clientId || i; secret = s } catch { return oerr('invalid_client', 'Bad Authorization header.', 401) } }
  const client = await getClient(env, clientId)
  if (!client) return oerr('invalid_client', 'Unknown client.', 401)
  if (secret && !client.cimd && secret !== await clientSecret(env, clientId)) return oerr('invalid_client', 'Wrong client secret.', 401)
  const hash = await sha256u(clientId)

  if (f.grant_type === 'authorization_code') {
    const z = await open(env, 'z', f.code)
    if (!z || z.h !== hash || z.e < Date.now()) return oerr('invalid_grant', 'The code is not valid or has expired.')
    if (f.redirect_uri && f.redirect_uri !== z.ru) return oerr('invalid_grant', 'redirect_uri does not match.')
    if (!f.code_verifier || await sha256u(f.code_verifier) !== z.cc) return oerr('invalid_grant', 'PKCE check failed.')
    const used = await internal(boxOf(env, z.s), 'use', { j: z.j, h: hash, who: appOf(z.ru) })
    if (!used.ok) return oerr('invalid_grant', 'The code was already used, or the connector is off.')
    return json(await tokens(env, z.s, hash, await seal(env, 'r', { s: z.s, h: hash })))
  }
  if (f.grant_type === 'refresh_token') {
    const r = await open(env, 'r', f.refresh_token)
    if (!r || r.h !== hash) return oerr('invalid_grant', 'The refresh token is not valid.')
    const alive = await internal(boxOf(env, r.s), 'check', { h: hash, who: appOf(client.r[0]) })
    if (alive.off) return oerr('invalid_grant', 'The connector was turned off in FitSmarter.')
    if (alive.revoked) return oerr('invalid_grant', 'This sign-in was revoked. Connect again with a new code.')
    return json(await tokens(env, r.s, hash, f.refresh_token))   // the same refresh token, as Google asks
  }
  return oerr('unsupported_grant_type', 'Use authorization_code or refresh_token.')
}
async function tokens(env, s, h, refresh) {
  return { access_token: await seal(env, 'a', { s, h, e: Date.now() + ACCESS_S * 1000 }), token_type: 'Bearer', expires_in: ACCESS_S, refresh_token: refresh, scope: 'fitsmarter' }
}

/**
 * POST /revoke (RFC 7009): an AI app unlinking FitSmarter. The token's client loses access to that
 * connector at once (its access tokens and its refresh token); a new sign-in with a code from the
 * app gives it back. Answers 200 for any token, as the RFC asks.
 */
async function revoke(req, env) {
  const type = req.headers.get('Content-Type') || ''
  const f = type.includes('application/json') ? await req.json().catch(() => ({})) : Object.fromEntries((await req.formData().catch(() => new FormData())).entries())
  const tok = String(f.token || '')
  const t = (await open(env, 'r', tok)) || (await open(env, 'a', tok))
  if (t?.s && t?.h) await internal(boxOf(env, t.s), 'revoke', { h: t.h }).catch(() => null)
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
}

/** Bearer token on /mcp → { s: the box secret, h: the client }, or a 401 Response that tells the client where to sign in. */
export async function bearer(req, env, url) {
  const m = /^Bearer (\S+)$/i.exec(req.headers.get('Authorization') || '')
  const a = m ? await open(env, 'a', m[1]) : null
  if (a && a.e > Date.now()) return { s: a.s, h: a.h }
  return unauthorized(url, m ? 'invalid_token' : null)
}
export function unauthorized(url, error) {
  const h = `Bearer resource_metadata="${base(url)}/.well-known/oauth-protected-resource"${error ? `, error="${error}"` : ''}`
  return json({ error: error || 'unauthorized', error_description: 'Sign in to FitSmarter first.' }, 401, { 'WWW-Authenticate': h })
}

/** The sign-in routes. → a Response, or null when the path is not one of them. */
export async function oauthRoute(req, env, url) {
  const p = url.pathname
  if (req.method === 'OPTIONS' && (p.startsWith('/.well-known/') || p === '/register' || p === '/token' || p === '/revoke'))
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Protocol-Version', 'Access-Control-Max-Age': '86400' } })
  if (req.method === 'GET' && (p === '/.well-known/oauth-authorization-server' || p === '/.well-known/openid-configuration' || p === '/.well-known/oauth-authorization-server/mcp')) return json(metadata(url))
  if (req.method === 'GET' && (p === '/.well-known/oauth-protected-resource' || p === '/.well-known/oauth-protected-resource/mcp')) return json(resourceMetadata(url))
  // OpenAI's plugin portal checks the domain: the exact token, as plain text
  if (req.method === 'GET' && p === '/.well-known/openai-apps-challenge') {
    const t = String(env.OPENAI_VERIFICATION || '').trim()
    return t ? new Response(t, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }) : new Response('not found', { status: 404 })
  }
  if (req.method === 'GET' && p === '/.well-known/google-connected-apps') {
    const t = String(env.GOOGLE_VERIFICATION || '').split(',').map(s => s.trim()).filter(Boolean)
    return t.length ? json({ verification_tokens: t }) : json({ error: 'not set' }, 404)
  }
  if (p === '/register' && req.method === 'POST') return register(req, env)
  if (p === '/token' && req.method === 'POST') return token(req, env)
  if (p === '/revoke' && req.method === 'POST') return revoke(req, env)
  if (p === '/go' && req.method === 'GET') return go(env, url)
  // which of the three can be added with a tap right now (the app asks: ChatGPT waits for its review)
  if (p === '/apps' && req.method === 'GET') return json(Object.fromEntries(Object.keys(NAMES).map(a => [a, !!addPage(a, base(url), env)])))
  if (p === '/authorize' && req.method === 'GET') {
    const q = Object.fromEntries(KEEP.map(k => [k, url.searchParams.get(k) || '']))
    const c = await checkAuthorize(env, q)
    return c.error || (await goOf(req, env) ? askForm(q, c.client) : codeForm(q, c.client))
  }
  if (p === '/authorize' && req.method === 'POST') return authorizePost(req, env, url)
  return null
}

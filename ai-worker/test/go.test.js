import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { Box } from '../src/index.js'
import { appOf, addPage } from '../src/apps.js'

function fakeEnv(extra = {}) {
  const boxes = new Map()
  const storage = () => { const m = new Map(); return {
    get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), deleteAll: async () => m.clear(),
    setAlarm: async () => {}, deleteAlarm: async () => {} } }
  const BOX = { idFromName: n => n, get: id => {
    if (!boxes.has(id)) boxes.set(id, new Box({ storage: storage(), getWebSockets: () => [], acceptWebSocket() {} }))
    const b = boxes.get(id); return { fetch: r => b.fetch(r) } } }
  return { BOX, TOKEN_KEY: Buffer.alloc(32, 7).toString('base64url'), ALLOWED_ORIGINS: 'http://localhost:5199', ...extra }
}
const W = 'https://fitsmarter-ai.example.workers.dev'
const call = (env, path, init) => worker.fetch(new Request(W + path, init), env)
const sha = async s => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('base64url')
const GOOGLE = 'https://oauth-redirect.googleusercontent.com/r/abc', verifier = 'v'.repeat(50), secret = 'S'.repeat(43)
const pair = async env => (await (await call(env, `/app/${secret}/pair`, { method: 'POST' })).json()).code
async function client(env, redirect = GOOGLE, name = 'Gemini') {
  const reg = await (await call(env, '/register', { method: 'POST', body: JSON.stringify({ client_name: name, redirect_uris: [redirect] }) })).json()
  return new URLSearchParams({ client_id: reg.client_id, redirect_uri: redirect, response_type: 'code', code_challenge: await sha(verifier), code_challenge_method: 'S256', state: 'xyz' })
}
const post = (env, q, more, cookie) => call(env, '/authorize', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) }, body: new URLSearchParams([...q, ...Object.entries(more)]) })
async function tap(env, to = 'gemini') {
  const r = await call(env, `/go?to=${to}&pair=${await pair(env)}`, { redirect: 'manual' })
  return { r, cookie: (r.headers.get('Set-Cookie') || '').split(';')[0] }
}

test('a tap on Gemini: its form filled in, then only Allow, and the app knows who is connected', async () => {
  const env = fakeEnv()
  const { r, cookie } = await tap(env)
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('Location'), 'https://gemini.google.com/customize/connectors?mcp_url=' + encodeURIComponent(W + '/mcp'))
  const set = r.headers.get('Set-Cookie')
  for (const flag of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(set.includes(flag), flag)
  assert.ok(!set.includes(secret), 'the link itself is sealed')
  const q = await client(env)
  const ask = await (await call(env, '/authorize?' + q, { headers: { Cookie: cookie } })).text()
  assert.match(ask, /Connect Gemini\?/); assert.match(ask, />Allow</); assert.doesNotMatch(ask, /name="pair"/)
  const ok = await post(env, q, { allow: '1' }, cookie)
  assert.equal(ok.status, 302); assert.match(ok.headers.get('Set-Cookie'), /Max-Age=0/)
  const back = new URL(ok.headers.get('Location'))
  assert.equal(back.origin + back.pathname, GOOGLE)
  assert.deepEqual((await (await call(env, `/app/${secret}/ai`)).json()), { at: null, apps: {} }, 'not before the AI has its token')
  const tok = await call(env, '/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: q.get('client_id'), code: back.searchParams.get('code'), redirect_uri: GOOGLE, code_verifier: verifier }) })
  assert.equal(tok.status, 200)
  const ai = await (await call(env, `/app/${secret}/ai`)).json()
  assert.deepEqual(Object.keys(ai.apps), ['gemini']); assert.equal(ai.apps.gemini, ai.at)
})

test('without the cookie of that browser Allow does nothing, and the code form is there', async () => {
  const env = fakeEnv(), q = await client(env)
  await tap(env)
  assert.match(await (await call(env, '/authorize?' + q)).text(), /name="pair"/)
  for (const c of [null, '__Host-fs_go=junk', '__Host-fs_go=fsk_AAAA']) {
    const r = await post(env, q, { allow: '1' }, c)
    assert.equal(r.status, 200); assert.match(await r.text(), /took too long/)
  }
})

test('Not now goes back to the AI with a refusal', async () => {
  const env = fakeEnv(), q = await client(env), { cookie } = await tap(env)
  const u = new URL((await post(env, q, { allow: '0' }, cookie)).headers.get('Location'))
  assert.equal(u.searchParams.get('error'), 'access_denied'); assert.equal(u.searchParams.get('state'), 'xyz')
})

test('a /go link works once, and only for a known AI', async () => {
  const env = fakeEnv(), code = await pair(env)
  assert.equal((await call(env, `/go?to=claude&pair=${code}`, { redirect: 'manual' })).status, 302)
  const again = await call(env, `/go?to=claude&pair=${code}`, { redirect: 'manual' })
  assert.equal(again.status, 410); assert.equal(again.headers.get('Set-Cookie'), null)
  assert.equal((await call(env, `/go?to=evil&pair=${await pair(env)}`)).status, 404)
  assert.equal((await call(env, '/go?to=gemini')).status, 410)
})

test('ChatGPT waits for its listing', async () => {
  const env = fakeEnv()
  assert.deepEqual(await (await call(env, '/apps')).json(), { gemini: true, chatgpt: false, claude: true })
  assert.equal((await call(env, `/go?to=chatgpt&pair=${await pair(env)}`)).status, 404)
  const on = fakeEnv({ CHATGPT_URL: 'https://chatgpt.com/plugins/plugin_x' })
  assert.equal((await (await call(on, '/apps')).json()).chatgpt, true)
  assert.equal((await tap(on, 'chatgpt')).r.headers.get('Location'), 'https://chatgpt.com/plugins/plugin_x')
  assert.equal(addPage('chatgpt', W, { CHATGPT_URL: 'https://evil.example/' }), null)
})

test('the name on the page comes from where the sign-in returns to, not from what the client says', async () => {
  assert.equal(appOf('https://claude.ai/api/mcp/auth_callback'), 'claude')
  assert.equal(appOf('https://chatgpt.com/connector_platform_oauth_redirect'), 'chatgpt')
  assert.equal(appOf('https://evilgoogle.com/x'), ''); assert.equal(appOf('http://localhost:1/x'), '')
  const env = fakeEnv(), q = await client(env, 'https://evil.example/cb', 'Gemini <b>'), { cookie } = await tap(env)
  const html = await (await call(env, '/authorize?' + q, { headers: { Cookie: cookie } })).text()
  assert.match(html, /Gemini &lt;b&gt;/)
  assert.doesNotMatch(html, /class="pair"><span>/); assert.match(html, /This is not Gemini.*evil\.example/)
})

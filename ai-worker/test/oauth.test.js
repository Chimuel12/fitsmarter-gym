import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { Box } from '../src/index.js'

// A fake Durable Object namespace with real Box objects on in-memory storage.
function fakeEnv() {
  const boxes = new Map()
  const storage = () => { const m = new Map(); return {
    get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), deleteAll: async () => m.clear(),
    setAlarm: async () => {}, deleteAlarm: async () => {} } }
  const BOX = { idFromName: n => n, get: id => {
    if (!boxes.has(id)) boxes.set(id, new Box({ storage: storage(), getWebSockets: () => [], acceptWebSocket() {} }))
    const b = boxes.get(id); return { fetch: r => b.fetch(r) } } }
  return { BOX, TOKEN_KEY: Buffer.alloc(32, 7).toString('base64url'), ALLOWED_ORIGINS: 'http://localhost:5199', GOOGLE_VERIFICATION: 'tok123', OPENAI_VERIFICATION: 'oa-tok' }
}
const W = 'https://fitsmarter-ai.example.workers.dev'
const call = (env, path, init) => worker.fetch(new Request(W + path, init), env)
const b64u = b => Buffer.from(b).toString('base64url')
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const rpc = (method, params = {}, id = 1) => JSON.stringify({ jsonrpc: '2.0', id, method, params })

test('metadata, domain file, and /mcp without a token points to sign-in', async () => {
  const env = fakeEnv()
  const m = await (await call(env, '/.well-known/oauth-authorization-server')).json()
  assert.equal(m.issuer, W); assert.deepEqual(m.code_challenge_methods_supported, ['S256']); assert.ok(m.registration_endpoint)
  assert.equal((await (await call(env, '/.well-known/oauth-protected-resource')).json()).resource, W + '/mcp')
  assert.deepEqual(await (await call(env, '/.well-known/google-connected-apps')).json(), { verification_tokens: ['tok123'] })
  assert.equal(await (await call(env, '/.well-known/openai-apps-challenge')).text(), 'oa-tok')
  assert.equal((await call({ ...env, OPENAI_VERIFICATION: '' }, '/.well-known/openai-apps-challenge')).status, 404)
  const r = await call(env, '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: rpc('tools/list') })
  assert.equal(r.status, 401)
  assert.match(r.headers.get('WWW-Authenticate'), /resource_metadata=".+\/.well-known\/oauth-protected-resource"/)
})

test('the whole sign-in: register, app code, authorize, token, MCP, refresh, turn off', async () => {
  const env = fakeEnv(), secret = 'S'.repeat(43), redirect = 'https://oauth-redirect.googleusercontent.com/r/fitsmarter'
  await call(env, `/app/${secret}/brief`, { method: 'PUT', body: '# FitSmarter: my training' })
  const reg = await (await call(env, '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Gemini', redirect_uris: [redirect], token_endpoint_auth_method: 'client_secret_post' }) })).json()
  assert.ok(reg.client_id && reg.client_secret)
  assert.equal((await call(env, '/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['http://evil.com/cb'] }) })).status, 400)

  const verifier = 'v'.repeat(50), q = new URLSearchParams({ client_id: reg.client_id, redirect_uri: redirect, response_type: 'code', code_challenge: await sha(verifier), code_challenge_method: 'S256', state: 'xyz' })
  const form = await call(env, '/authorize?' + q)
  assert.equal(form.status, 200); assert.match(await form.text(), /Gemini<\/b> wants/)
  // without PKCE the user is sent back with an error, a foreign redirect is refused outright
  const noPkce = new URLSearchParams(q); noPkce.delete('code_challenge')
  assert.match((await call(env, '/authorize?' + noPkce, { redirect: 'manual' })).headers.get('Location'), /error=invalid_request/)
  const bad = new URLSearchParams(q); bad.set('redirect_uri', 'https://evil.com/')
  assert.equal((await call(env, '/authorize?' + bad)).status, 400)

  const { code } = await (await call(env, `/app/${secret}/pair`, { method: 'POST' })).json()
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  const post = pair => { const f = new URLSearchParams(q); f.set('pair', pair); return call(env, '/authorize', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: f, redirect: 'manual' }) }
  const wrong = await post('ZZZZ-ZZZZ'); assert.equal(wrong.status, 200); assert.match(await wrong.text(), /not valid or has expired/)
  const ok = await post(code.toLowerCase()); assert.equal(ok.status, 302)
  const back = new URL(ok.headers.get('Location'))
  assert.equal(back.origin + back.pathname, redirect); assert.equal(back.searchParams.get('state'), 'xyz')
  assert.equal((await post(code)).status, 200, 'a pairing code works once')

  const tok = body => call(env, '/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: reg.client_id, client_secret: reg.client_secret, ...body }) })
  assert.equal((await tok({ grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: redirect, code_verifier: 'wrong'.repeat(10) })).status, 400)
  const t = await (await tok({ grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: redirect, code_verifier: verifier })).json()
  assert.ok(t.access_token && t.refresh_token); assert.equal(t.token_type, 'Bearer')
  assert.equal((await tok({ grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: redirect, code_verifier: verifier })).status, 400, 'a code works once')

  const mcp = (access, body) => call(env, '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + access }, body })
  const r = await (await mcp(t.access_token, rpc('tools/call', { name: 'get_my_training', arguments: {} }))).json()
  assert.match(r.result.content[0].text, /^# FitSmarter: my training/)
  const ref = await (await tok({ grant_type: 'refresh_token', refresh_token: t.refresh_token })).json()
  assert.equal(ref.refresh_token, t.refresh_token, 'the same refresh token comes back')

  // the AI app unlinks (RFC 7009): its tokens stop at once; a new sign-in with a fresh code undoes it
  const meta = await (await call(env, '/.well-known/oauth-authorization-server')).json()
  assert.equal(meta.revocation_endpoint, W + '/revoke')
  const rv = await call(env, '/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh_token, client_id: reg.client_id }) })
  assert.equal(rv.status, 200)
  assert.equal((await mcp(ref.access_token, rpc('tools/list'))).status, 401, 'access tokens of a revoked client stop')
  assert.equal((await tok({ grant_type: 'refresh_token', refresh_token: t.refresh_token })).status, 400, 'its refresh token too')
  assert.equal((await call(env, '/revoke', { method: 'POST', body: new URLSearchParams({ token: 'junk' }) })).status, 200, 'any token answers 200')
  const { code: code2 } = await (await call(env, `/app/${secret}/pair`, { method: 'POST' })).json()
  const back2 = new URL((await post(code2)).headers.get('Location'))
  const t2 = await (await tok({ grant_type: 'authorization_code', code: back2.searchParams.get('code'), redirect_uri: redirect, code_verifier: verifier })).json()
  assert.equal((await mcp(t2.access_token, rpc('tools/list'))).status, 200, 'signing in again gives access back')

  // turning the connector off in the app ends the link and every sign-in
  await call(env, `/app/${secret}`, { method: 'DELETE' })
  assert.equal((await mcp(t2.access_token, rpc('tools/list'))).status, 401)
  assert.equal((await tok({ grant_type: 'refresh_token', refresh_token: t2.refresh_token })).status, 400)
  assert.equal((await call(env, `/mcp/${secret}`, { method: 'POST', body: rpc('tools/list') })).status, 404)
  assert.equal((await call(env, `/app/${secret}/pair`, { method: 'POST' })).status, 410)
})

test('CIMD clients (Claude, VS Code) and loopback ports', async () => {
  const { getClient, matchRedirect } = await import('../src/oauth.js')
  const env = { TOKEN_KEY: Buffer.alloc(32, 7).toString('base64url') }
  const id = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
  const doc = { client_id: id, client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], token_endpoint_auth_method: 'none' }
  const f = body => async () => new Response(JSON.stringify(body))
  assert.deepEqual(await getClient(env, id, f(doc)), { r: doc.redirect_uris, n: 'Claude', cimd: true })
  assert.equal(await getClient(env, 'https://evil.example/x', f(doc)), null, 'client_id must match the document URL')
  assert.equal(await getClient(env, 'http://claude.ai/x', f(doc)), null)
  const gpt = { client_id: 'https://chatgpt.com/oauth/client.json', client_name: 'ChatGPT', redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'], token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'] }
  assert.equal((await getClient(env, gpt.client_id, f(gpt)))?.n, 'ChatGPT', 'prefers a key but supports none')
  const only = 'https://key.example/client.json'
  assert.equal(await getClient(env, only, f({ ...gpt, client_id: only, token_endpoint_auth_methods_supported: undefined })), null, 'a key-only client is refused')
  assert.ok(matchRedirect(['http://127.0.0.1:3118/callback'], 'http://127.0.0.1:50211/callback'))
  assert.ok(!matchRedirect(['http://127.0.0.1:3118/callback'], 'http://127.0.0.1:50211/other'))
  assert.ok(!matchRedirect(['https://a.com/cb'], 'https://a.com:444/cb'))
})

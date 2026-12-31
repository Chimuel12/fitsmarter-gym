import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { Box } from '../src/index.js'
import { cleanCard } from '../src/workout.js'

function fakeEnv(extra = {}) {
  const boxes = new Map(), alarms = new Map()
  const BOX = { idFromName: n => n, get: id => {
    if (!boxes.has(id)) { const m = new Map(); boxes.set(id, new Box({ getWebSockets: () => [], storage: { get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), deleteAll: async () => m.clear(), setAlarm: async t => { alarms.set(id, t) }, deleteAlarm: async () => { alarms.delete(id) } } })) }
    return { fetch: r => boxes.get(id).fetch(r) }
  } }
  return { BOX, boxes, alarms, ALLOWED_ORIGINS: 'https://localhost,https://chimuel12.github.io', TOKEN_KEY: 'A'.repeat(43), ...extra }
}
const W = 'https://fitsmarter-ai.example.workers.dev', ID = 'Ab3dE9xK2m', K = 'k'.repeat(24)
const card = { t: 'Back <b>', d: 'Tue, Dec 29', by: 'Paolo', dur: '45 min', vol: '3,780 kg', sets: '12', l: [{ n: 'Pull Up', s: 4, b: '12 reps', pr: true }], p: '1.d.abc-_1' }
const call = (env, path, init = {}) => worker.fetch(new Request(W + path, init), env)
const put = (env, w = card, k = K, origin = 'https://localhost', method = 'PUT') => call(env, '/w/' + ID, { method, headers: { Origin: origin }, body: JSON.stringify({ k, w }) })

test('a shared workout: the page, the app\'s copy, and only its maker changes or deletes it', async () => {
  const env = fakeEnv()
  assert.equal((await call(env, '/w/' + ID)).status, 404)
  const ok = await put(env)
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://localhost')
  assert.ok(env.alarms.get('w:' + ID) > Date.now() + 364 * 86400e3)
  const html = await (await call(env, '/w/' + ID)).text()
  for (const s of ['Paolo lifted 3,780 kg', 'Pull Up', '12 reps', 'og:title', 'https://chimuel12.github.io/fitsmarter-gym/#/r/1.d.abc-_1', 'noindex']) assert.ok(html.includes(s), s)
  assert.ok(!html.includes('<b>,') && html.includes('Back &lt;b&gt;')); assert.ok(!html.includes(K))
  const j = await call(env, `/w/${ID}.json`)
  assert.equal(j.headers.get('Access-Control-Allow-Origin'), '*'); assert.equal((await j.json()).p, card.p)
  assert.equal((await put(env, card, 'x'.repeat(24))).status, 403)
  assert.equal((await put(env, card, 'x'.repeat(24), undefined, 'DELETE')).status, 403)
  assert.equal((await put(env, card, K, undefined, 'DELETE')).status, 200)
  assert.equal((await call(env, '/w/' + ID)).status, 404)
})
test('on Android the button opens the app, or the browser version, or Play once it is public', async () => {
  const env = fakeEnv(); await put(env)
  const get = e => call(e, '/w/' + ID, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 15)' } }).then(r => r.text())
  const a = await get(env)
  assert.ok(a.includes(`intent://fitsmarter-ai.example.workers.dev/w/${ID}#Intent;scheme=https;package=com.fitsmarter.app;S.browser_fallback_url=https%3A%2F%2Fchimuel12.github.io`))
  assert.ok(a.includes('Use it in the browser'))
  env.STORE_URL = 'https://play.google.com/store/apps/details?id=com.fitsmarter.app'
  assert.ok((await get(env)).includes('S.browser_fallback_url=https%3A%2F%2Fplay.google.com'))
})
test('refuses other sites, junk, big bodies and too many', async () => {
  const env = fakeEnv()
  assert.equal((await put(env, card, K, 'https://evil.example')).status, 403)
  assert.equal((await put(env, { t: 'x' })).status, 400)
  assert.equal((await put(env, card, 'short')).status, 400)
  assert.equal((await put(env, { ...card, note: 'x'.repeat(30000) })).status, 413)
  assert.equal((await put(fakeEnv({ SHARE_LIMIT: { limit: async () => ({ success: false }) } }))).status, 429)
  assert.equal((await call(env, '/w/nope')).status, 404)
  assert.deepEqual(Object.keys(cleanCard({ ...card, note: 'private', p: 'javascript:1' })).sort(), ['by', 'd', 'dur', 'l', 'sets', 't', 'vol'])
})
test('on iPhone the links belong to the app once the team id is set', async () => {
  const at = '/.well-known/apple-app-site-association'
  assert.equal((await call(fakeEnv(), at)).status, 404)
  const r = await call({ ...fakeEnv(), APPLE_TEAM_ID: 'ABCDE12345' }, at)
  assert.deepEqual((await r.json()).applinks.details, [{ appIDs: ['ABCDE12345.com.fitsmarter.app'], components: [{ '/': '/w/*' }] }])
})
test('links older than a year go, and the app is named for Android', async () => {
  const env = fakeEnv(); await put(env)
  const b = env.boxes.get('w:' + ID); await b.alarm()
  assert.equal((await call(env, '/w/' + ID)).status, 200)
  const now = Date.now; Date.now = () => now() + 366 * 86400e3
  try { await b.alarm() } finally { Date.now = now }
  assert.equal((await call(env, '/w/' + ID)).status, 404)
  const [a] = await (await call(env, '/.well-known/assetlinks.json')).json()
  assert.equal(a.target.package_name, 'com.fitsmarter.app'); assert.equal(a.target.sha256_cert_fingerprints.length, 4)
})

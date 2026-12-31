import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { Box } from '../src/index.js'
import { TOOLS } from '../src/mcp.js'
import { findExercise } from '../src/demo.js'

const W = 'https://fitsmarter-ai.example.workers.dev', REDIRECT = 'https://chatgpt.com/connector/cb'
function fakeEnv(over = {}) {
  const boxes = new Map()
  const storage = () => { const m = new Map(); return { get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, delete: async k => m.delete(k), deleteAll: async () => m.clear(), setAlarm: async () => {}, deleteAlarm: async () => {} } }
  const BOX = { idFromName: n => n, get: id => { if (!boxes.has(id)) boxes.set(id, new Box({ storage: storage(), getWebSockets: () => [], acceptWebSocket() {} })); return { fetch: r => boxes.get(id).fetch(r) } } }
  return { BOX, boxes, TOKEN_KEY: Buffer.alloc(32, 7).toString('base64url'), ALLOWED_ORIGINS: '', REVIEW_CODE: 'TEST-2345', ...over }
}
const call = (env, path, init) => worker.fetch(new Request(W + path, init), env)
async function signIn(env, code, extra = {}) {
  const verifier = 'v'.repeat(50), cc = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url')
  const reg = await (await call(env, '/register', { method: 'POST', body: JSON.stringify({ client_name: 'ChatGPT', redirect_uris: [REDIRECT] }) })).json()
  const f = new URLSearchParams({ client_id: reg.client_id, redirect_uri: REDIRECT, response_type: 'code', code_challenge: cc, code_challenge_method: 'S256', pair: code, ...extra })
  const r = await call(env, '/authorize', { method: 'POST', body: f, redirect: 'manual' })
  if (r.status !== 302) return null
  const t = await (await call(env, '/token', { method: 'POST', body: new URLSearchParams({ client_id: reg.client_id, grant_type: 'authorization_code', code: new URL(r.headers.get('Location')).searchParams.get('code'), redirect_uri: REDIRECT, code_verifier: verifier }) })).json()
  return async (name, args = {}) => (await (await call(env, '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result
}
const today = () => new Date().toISOString().slice(0, 10)

test('the review code works more than once, each time with a sample of its own; without the secret there is none', async () => {
  const env = fakeEnv(), a = await signIn(env, 'test2345'), b = await signIn(env, 'TEST-2345')
  assert.match((await a('delete_routine', { routine: 'Push Day' })).content[0].text, /^Done in FitSmarter: .*sample account/)
  assert.doesNotMatch((await a('get_plan')).content[0].text, /Push Day/)
  assert.match((await b('get_plan')).content[0].text, /Push Day/)
  assert.equal(await signIn(env, 'TEST-9999'), null)
  for (const REVIEW_CODE of [undefined, '', 'SHORT']) assert.equal(await signIn(fakeEnv({ REVIEW_CODE }), 'TEST-2345'), null)
  const review = [...env.boxes.keys()].find(k => k.startsWith('review:'))
  assert.equal((await call(env, '/mcp/' + review, { method: 'POST', body: '{}' })).status, 404, 'no link reaches a sample box')
})

test('every tool works on the sample account, and changes show in the next read', async () => {
  const c = await signIn(fakeEnv(), 'TEST-2345'), D = today(), used = new Set()
  const ok = async (name, args, re) => { used.add(name); const r = await c(name, args); assert.ok(!r.isError, name + ': ' + r.content[0].text); if (re) assert.match(r.content[0].text, re, name); return r }
  await ok('get_my_training', {}, /## Health/); await ok('get_stats', {}, /"workouts": 1[0-9]/)
  await ok('get_personal_records', {}, /barbell bench press/); await ok('get_exercise_history', { exercise: 'barbell bench press' }, /"total_sessions": 6/)
  await ok('create_routine', { name: 'Upper Body', exercises: [{ exercise: 'bench press', sets: 4, reps: 8 }, { exercise: 'pull up', sets: 3, reps: 8 }] })
  await ok('update_routine', { routine: 'upper body', weekdays: ['sunday'], add_exercises: [{ exercise: 'plank', seconds: 40 }] })
  await ok('get_plan', {}, /Upper Body[\s\S]*sunday[\s\S]*front plank/)
  await ok('add_exercise_today', { exercise: 'sled hack squat', sets: 3, reps: 10 }); await ok('get_my_training', {}, /Added to today[\s\S]*sled hack squat/)
  await ok('log_workout', { name: 'Upper Body', exercises: [{ exercise: 'bench press', sets: [{ reps: 8, weight: 60 }] }] }); await ok('get_workouts', { from: D }, /60×8/)
  await ok('delete_workout', { date: D, name: 'Upper Body' }); await ok('get_workouts', { from: D }, /"total": 0/)
  await ok('log_weigh_in', { weight: 77.5 }); await ok('get_body', {}, /77\.5/); await ok('delete_weigh_in', { date: D })
  await ok('log_measurements', { values: { waist: 82 } }); await ok('delete_measurements', { date: D })
  await ok('update_routine', { routine: 'Upper Body', change_exercises: [{ exercise: 'pull-up', to: 'cable lat pulldown', reps: '8-12' }], supersets: [['barbell bench press', 'cable lat pulldown']] }); await ok('get_plan', {}, /cable lat pulldown[\s\S]*"superset": "A"/)
  await ok('start_workout', { routine: 'Upper Body' }); await ok('adapt_workout', { changes: [{ exercise: 'bench', to: 'dumbbell bench press', weight: 20 }, { exercise: 'dumbbell bench press', done_sets: [{ reps: 8, weight: 20 }] }] })
  await ok('get_current_workout', {}, /dumbbell bench press[\s\S]*20×8/)
  await ok('log_workout', { name: 'Fix me', exercises: [{ exercise: 'bench press', sets: [{ reps: 8, weight: 60 }] }] }); await ok('edit_workout', { date: D, name: 'Fix me', change_exercises: [{ exercise: 'bench', sets: [{ reps: 9, weight: 62.5 }] }] }); await ok('get_workouts', { from: D }, /62\.5×9/)
  await ok('plan_day', { date: D, rest: true }); await ok('set_weekly_plan', { days: { monday: ['Upper Body'], tuesday: [] } }); await ok('create_programme', { name: 'Block', weeks: [{}, {}, {}, { deload: true }] }); await ok('manage_programme', { action: 'pause' }); await ok('plan_deload', { every_weeks: 6 })
  await ok('log_activity', { sport: 'run', minutes: 30 }); await ok('log_checkin', { sleep: 4 }); await ok('get_activities', { from: D }, /"run"[\s\S]*"sleep": 4/); await ok('delete_activity', { date: D })
  await ok('save_exercise', { name: 'Towel row', body_part: 'back' }); await ok('get_exercise_library', { query: 'towel row' }, /"own": true/); await ok('delete_exercise', { name: 'Towel row' }); await ok('set_preferences', { workouts_per_week: 4 })
  await ok('set_goal_weight', { weight: 75 }); await ok('set_rest_time', { seconds: 120 }); await ok('add_day_note', { tag: 'rest' }); await ok('delete_routine', { routine: 'Upper Body' })
  assert.deepEqual(TOOLS.map(t => t.name).filter(n => !used.has(n)), [])
})

test('an unclear exercise asks which one, and an unknown one is refused', async () => {
  assert.match(findExercise('curls').problem, /several exercises/); assert.match(findExercise('zercher frob').problem, /no exercise/)
  const c = await signIn(fakeEnv(), 'TEST-2345')
  assert.equal((await c('log_workout', { exercises: [{ exercise: 'curls', sets: [{ reps: 8 }] }] })).isError, true)
})

test('"Try with sample data" opens a sample account without a code, even with no review code set', async () => {
  const env = fakeEnv({ REVIEW_CODE: undefined }), c = await signIn(env, '', { sample: '1' })
  assert.match((await c('get_my_training')).content[0].text, /sample account/)
  assert.ok([...env.boxes.keys()].every(k => k.startsWith('review:')))
  assert.equal(await signIn(env, '', { sample: '0' }), null)
})

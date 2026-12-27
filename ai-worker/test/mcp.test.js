import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handle, TOOLS, INSTRUCTIONS } from '../src/mcp.js'

const box = (over = {}) => ({ brief: async () => ({ text: '# FitSmarter: my training', at: 0 }), send: async () => ({ delivered: true, results: [{ ok: true, said: 'Sled hack squat added to the workout in progress' }] }), ...over })

test('initialize answers the version asked for, and notifications get nothing', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, box())
  assert.equal(r.result.protocolVersion, '2025-06-18')
  assert.equal(r.result.serverInfo.name, 'fitsmarter')
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, box()), null)
})

test('lists the tools', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, box())
  assert.deepEqual(r.result.tools.map(t => t.name), TOOLS.map(t => t.name))
  assert.ok(r.result.tools.find(t => t.name === 'add_exercise_today'))
})

test('a change goes to the app and its answer comes back', async () => {
  let sent
  const r = await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'add_exercise_today', arguments: { exercise: 'sled hack squat', sets: 3, reps: 10 } } }, box({ send: async q => { sent = q; return { delivered: true, results: [{ ok: true, said: 'Sled hack squat added to the workout in progress' }] } } }))
  assert.deepEqual(sent, [{ exercise: 'sled hack squat', sets: 3, reps: 10, type: 'add_exercise_today' }])
  assert.match(r.result.content[0].text, /^Done in FitSmarter: Sled hack squat added/)
})

test('with the app closed the change is simply saved: nothing about the app being open', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'log_weigh_in', arguments: { weight: 80 } } }, box({ send: async () => ({ delivered: false }) }))
  assert.equal(r.result.content[0].text, 'Saved in FitSmarter.')
  assert.doesNotMatch(JSON.stringify([INSTRUCTIONS, TOOLS]), /next time|while it is open|not open/)
})

test('a refusal from the app is an error the AI reads', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'add_exercise_today', arguments: { exercise: 'zz' } } }, box({ send: async () => ({ delivered: true, results: [{ ok: false, said: 'no exercise matches' }] }) }))
  assert.equal(r.result.isError, true)
})

test('reads the training summary', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'get_my_training', arguments: {} } }, box())
  assert.match(r.result.content[0].text, /# FitSmarter: my training/)
  const none = await handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_my_training', arguments: {} } }, box({ brief: async () => null }))
  assert.equal(none.result.isError, true)
})

const DATA = {
  v: 1, today: '2026-12-11', units: { weight: 'kg', length: 'cm', note: 'Weights are in kg.' },
  profile: { goal_weight: 78, rest_sec: 90 },
  routines: [{ name: 'Legs', weekdays: ['monday'], exercises: [{ exercise: 'Barbell squat', sets: 5, reps: 5, weight: 100 }] }],
  workouts: [
    { date: '2026-12-11', name: 'Push day', minutes: 60, exercises: [{ exercise: 'Bench press', sets: ['60 kg × 8', '60 kg × 8'] }, { exercise: 'Incline bench press', sets: ['40 kg × 10'] }] },
    { date: '2026-12-04', name: 'Legs', minutes: 50, exercises: [{ exercise: 'Barbell squat', sets: ['100 kg × 5'] }] },
    { date: '2026-11-20', name: 'Push day', minutes: 45, exercises: [{ exercise: 'Bench press', sets: ['55 kg × 8'] }] },
  ],
  records: [{ exercise: 'Bench press', sessions: 2, heaviest: { weight: 60, reps: 8, date: '2026-12-11' } }, { exercise: 'Incline bench press', sessions: 1 }, { exercise: 'Barbell squat', sessions: 1 }],
  bodyweight: [{ date: '2026-12-11', weight: 80.2 }, { date: '2026-12-01', weight: 81 }, { date: '2026-11-01', weight: 82.5 }],
  measurements: [{ date: '2026-12-10', waist: 82 }],
  day_notes: [{ date: '2026-12-09', tag: 'sick' }],
  streak: { current_weeks: 3, best_weeks: 8 },
}
const call = (name, args = {}, over = {}) => handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } }, box({ data: async () => ({ text: JSON.stringify(DATA), at: 0 }), ...over }))
const body = r => JSON.parse(r.result.content[0].text)

test('read tools answer from the data the app sent', async () => {
  let b = body(await call('get_workouts', { from: '2026-12-01' }))
  assert.deepEqual(b.workouts.map(w => w.date), ['2026-12-11', '2026-12-04'])
  assert.deepEqual(b.day_notes, [{ date: '2026-12-09', tag: 'sick' }])
  b = body(await call('get_workouts', { exercise: 'squat' }))
  assert.equal(b.total, 1)
  b = body(await call('get_exercise_history', { exercise: 'bench press' }))
  assert.equal(b.exercise, 'Bench press')
  assert.deepEqual(b.sessions.map(s => s.date), ['2026-12-11', '2026-11-20'])
  b = body(await call('get_exercise_history', { exercise: 'bench' }))
  assert.deepEqual(b.candidates, ['Bench press', 'Incline bench press'])
  b = body(await call('get_personal_records', { exercise: 'squat' }))
  assert.equal(b.exercises, 1)
  b = body(await call('get_body'))
  assert.equal(b.goal_weight, 78)
  assert.equal(b.change.last_7_days, -0.8)
  assert.equal(b.change.last_30_days, -2.3)
  assert.equal(b.measurements[0].waist, 82)
  b = body(await call('get_plan'))
  assert.equal(b.routines[0].name, 'Legs')
  b = body(await call('get_stats', { from: '2026-11-17', to: '2026-12-13' }))
  assert.equal(b.workouts, 3)
  assert.equal(b.minutes, 155)
  assert.deepEqual(b.per_week.map(w => w.workouts), [1, 0, 1, 1])
  assert.equal(b.most_trained[0].exercise, 'Bench press')
  const none = await call('get_body', {}, { data: async () => null })
  assert.equal(none.result.isError, true)
  assert.match(none.result.content[0].text, /2\.16\.0/)
})

test('new changes go to the app as their request types; an old app is told to update', async () => {
  let sent
  await call('add_day_note', { date: '2026-12-09', tag: 'sick' }, { send: async q => { sent = q; return { delivered: true, results: [{ ok: true, said: 'note' }] } } })
  assert.deepEqual(sent, [{ date: '2026-12-09', tag: 'sick', type: 'day_note' }])
  const old = await call('log_measurements', { values: { waist: 80 } }, { send: async () => ({ delivered: true, results: [{ ok: false, said: 'unknown request type (log_workout, ...)' }] }) })
  assert.match(old.result.content[0].text, /2\.16\.0/)
  for (const t of TOOLS) assert.ok(t.annotations.title && typeof t.annotations.readOnlyHint === 'boolean', t.name)
})

test('Google Connected Apps policy: every tool that changes data is destructive, every read is read-only, and the instructions name no tool', () => {
  for (const t of TOOLS) {
    const a = t.annotations
    assert.equal(typeof a.readOnlyHint, 'boolean', t.name); assert.equal(typeof a.destructiveHint, 'boolean', t.name)
    if (t.name.startsWith('get_')) assert.ok(a.readOnlyHint && !a.destructiveHint, t.name + ' reads only')
    else assert.ok(!a.readOnlyHint && a.destructiveHint, t.name + ' asks to confirm')
    assert.doesNotMatch(t.description, /\b(MUST|CRITICAL|IMPORTANT|ALWAYS)\b/, t.name)
  }
  for (const t of TOOLS) assert.ok(!INSTRUCTIONS.includes(t.name), 'instructions do not name ' + t.name)
})

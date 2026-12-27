import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box } from '../src/box.js'

const D = { v: 1, flex: 1, tz: -300, units: { weight: 'kg', note: 'kg' }, profile: {}, records: [{ exercise: 'hip abduction', sessions: 2 }], custom_exercises: [], bodyweight: [], measurements: [], day_notes: [],
  routines: [{ name: 'New routine', weekdays: [], exercises: [] }, { name: 'Leg Day', weekdays: ['friday'], exercises: [{ exercise: 'barbell squat', sets: 5, reps: 5 }] }],
  workouts: [{ date: '2026-12-26', name: 'Workout', minutes: 60, exercises: [{ exercise: 'push-up', sets: ['100 reps'] }] }] }
async function box(data = D) {
  const m = new Map(), b = new Box({ getWebSockets: () => [], storage: { get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, setAlarm: async () => {} } })
  m.set('data', { text: JSON.stringify(data), at: 1 }); m.set('brief', { text: '# FitSmarter: my training', at: 1 })
  const call = async (name, args = {}) => (await (await b.fetch(new Request('https://x/mcp/k', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }))).json()).result
  return { call, queue: () => m.get('queue') || [], text: async (n, a) => (await call(n, a)).content[0].text }
}

test('app closed: a deleted workout is confirmed, waits for the app and is gone from the next read', async () => {
  const b = await box()
  assert.equal(await b.text('delete_workout', { date: '2026-12-26' }), 'Saved in FitSmarter: workout "Workout" on 2026-12-26 deleted.')
  assert.equal(b.queue().length, 1)
  assert.equal(JSON.parse(await b.text('get_workouts')).total, 0)
  assert.match(await b.text('get_my_training'), /Changed since:\n- workout "Workout" on 2026-12-26 deleted/)
})
test('app closed: what cannot work is refused at once and does not wait', async () => {
  const b = await box(), r = await b.call('delete_workout', { date: '2026-12-25' })
  assert.equal(r.isError, true); assert.equal(b.queue().length, 0)
  assert.match((await b.call('update_routine', { routine: 'Nope', name: 'X' })).content[0].text, /the routines are: New routine, Leg Day/)
})
test('app closed: a routine written any way is created and read back', async () => {
  const b = await box()
  const said = await b.text('create_routine', { name: 'Viaje', weekdays: 'lunes y jueves', exercises: ['Push-ups 4x15', { name: 'Hip abduction', sets: '4', reps: '12-15', rest: '30 s' }, { exercise: 'Plank', reps: '45 s' }] })
  assert.match(said, /^Saved in FitSmarter: routine "Viaje" created: Push-ups 4 × 15, hip abduction 4 × 15, Plank 3 × 45 s/)
  const plan = JSON.parse(await b.text('get_plan')).routines.find(r => r.name === 'Viaje')
  assert.deepEqual(plan.weekdays, ['monday', 'thursday']); assert.equal(plan.exercises[1].rest_sec, 30)
})
test('an app from before any name was accepted: only "sent" for an exercise', async () => {
  const { flex, ...old } = D, b = await box(old)
  assert.equal(await b.text('create_routine', { name: 'A', exercises: ['Zzz'] }), 'Sent to FitSmarter.')
  assert.match(await b.text('log_weigh_in', { weight: '80,5 kg' }), /^Saved in FitSmarter: weigh-in .*80\.5 kg/)
})

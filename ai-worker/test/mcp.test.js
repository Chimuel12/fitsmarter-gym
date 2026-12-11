import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handle, TOOLS } from '../src/mcp.js'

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

test('with the app closed it says the change waits', async () => {
  const r = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'log_weigh_in', arguments: { weight: 80 } } }, box({ send: async () => ({ delivered: false }) }))
  assert.match(r.result.content[0].text, /next time the user opens FitSmarter/)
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

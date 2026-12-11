// The FitSmarter connector's MCP side: what Claude, ChatGPT or any MCP client sees. Plain JSON-RPC
// over Streamable HTTP (one JSON answer per POST), no SDK. The work itself happens in the app:
// every change is a request handed to the phone or browser (box.js), which applies it with the
// app's own rules (frontend/src/fitsmarter/ai-link.js) and answers what it did.
export const VERSION = '1.0.0'
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

export const INSTRUCTIONS = [
  'FitSmarter is the user\'s gym and body-weight tracker. Use get_my_training first to see their plan, recent workouts and body weight (names, units).',
  'Changes go to the app on their phone: they show up at once when FitSmarter is open, otherwise the next time it opens.',
  'Use the user\'s words for exercises ("sled hack squat"); when a name matches several exercises the answer lists candidates: ask the user which one, then call again.',
  'Only change what the user asked for.',
].join(' ')

const ex = { type: 'string', description: 'Exercise name as the user said it, e.g. "sled hack squat", or an id from an earlier answer.' }
const unit = { type: 'string', enum: ['kg', 'lb'], description: 'Unit of the weights given; defaults to the profile\'s.' }
const weekdays = { type: 'array', items: { type: 'string', enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] } }
const slot = { type: 'object', required: ['exercise'], properties: { exercise: ex, sets: { type: 'integer', minimum: 1 }, reps: { type: 'integer', minimum: 1 }, seconds: { type: 'integer', minimum: 1 }, weight: { type: 'number', minimum: 0 }, rest_sec: { type: 'integer', minimum: 0 }, note: { type: 'string' } } }
const loggedSet = { type: 'object', properties: { reps: { type: 'integer', minimum: 1 }, seconds: { type: 'number', minimum: 1 }, weight: { type: 'number', minimum: 0 }, warmup: { type: 'boolean' }, failure: { type: 'boolean' }, rir: { type: 'number' }, rpe: { type: 'number' }, minutes: { type: 'integer' }, speed: { type: 'number' }, distance: { type: 'number' }, incline: { type: 'number' } } }
const ro = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const rw = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const rwReplace = { ...rw, destructiveHint: true }   // can replace a routine's exercises

export const TOOLS = [
  { name: 'get_my_training', title: 'Read my training', annotations: ro,
    description: 'The user\'s FitSmarter data: profile, routines and weekly plan, recent workouts with every set, body weight.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'add_exercise_today', title: 'Add an exercise to today\'s workout', annotations: rw,
    description: 'Adds an exercise to the workout in progress in FitSmarter, or, when none is running, to today\'s workout as soon as it starts. E.g. "add sled hack squat to today\'s workout, 3 x 10".',
    inputSchema: { type: 'object', required: ['exercise'], properties: { exercise: ex, sets: { type: 'integer', minimum: 1, maximum: 20 }, reps: { type: 'integer', minimum: 1 }, seconds: { type: 'integer', minimum: 1, description: 'For a hold (plank) instead of reps.' }, weight: { type: 'number', minimum: 0 }, unit } } },
  { name: 'log_workout', title: 'Log a workout', annotations: rw,
    description: 'Logs a finished session the user describes into their history. One entry per set: "curls 12 kg 12/12/10" is three sets.',
    inputSchema: { type: 'object', required: ['exercises'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, start: { type: 'string', description: 'HH:MM' }, duration_min: { type: 'number' }, name: { type: 'string' }, note: { type: 'string' }, unit,
      exercises: { type: 'array', minItems: 1, items: { type: 'object', required: ['exercise', 'sets'], properties: { exercise: ex, note: { type: 'string' }, sets: { type: 'array', minItems: 1, items: loggedSet } } } } } } },
  { name: 'create_routine', title: 'Create a routine', annotations: rw,
    description: 'Creates a routine in the user\'s plan, optionally on weekdays.',
    inputSchema: { type: 'object', required: ['name', 'exercises'], properties: { name: { type: 'string' }, exercises: { type: 'array', minItems: 1, items: slot }, weekdays, unit } } },
  { name: 'update_routine', title: 'Change a routine', annotations: rwReplace,
    description: 'Changes a routine by its name: rename it, replace its exercises (the whole new list), add exercises, or move it to other weekdays.',
    inputSchema: { type: 'object', required: ['routine'], properties: { routine: { type: 'string', description: 'The routine\'s current name' }, name: { type: 'string' }, exercises: { type: 'array', items: slot }, add_exercises: { type: 'array', items: slot }, weekdays, unit } } },
  { name: 'log_weigh_in', title: 'Log body weight', annotations: rw,
    description: 'Logs a body-weight reading.',
    inputSchema: { type: 'object', required: ['weight'], properties: { weight: { type: 'number', exclusiveMinimum: 0 }, unit, date: { type: 'string', description: 'YYYY-MM-DD, default today' }, time: { type: 'string', description: 'HH:MM' } } } },
]
// The title also as annotations.title (MCP ToolAnnotations): directories list it from there.
for (const t of TOOLS) t.annotations = { title: t.title, ...t.annotations }

const TYPE = { add_exercise_today: 'add_exercise_today', log_workout: 'log_workout', create_routine: 'create_routine', update_routine: 'update_routine', log_weigh_in: 'weigh_in' }

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) })
const ok = (id, result) => ({ jsonrpc: '2.0', id, result })
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })

/**
 * One JSON-RPC message → its answer (null for a notification). `box`: { brief() → {text, at} | null,
 * send(requests, { today }) → { delivered, results } } (box.js).
 */
export async function handle(msg, box, { today = new Date().toISOString().slice(0, 10) } = {}) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id ?? null, -32600, 'Invalid request')
  const { id, method, params } = msg
  if (id === undefined || id === null) return null   // a notification (initialized, cancelled)
  if (method === 'initialize') {
    const want = params?.protocolVersion
    return ok(id, { protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[1], capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'fitsmarter', title: 'FitSmarter', version: VERSION }, instructions: INSTRUCTIONS })
  }
  if (method === 'ping') return ok(id, {})
  if (method === 'tools/list') return ok(id, { tools: TOOLS })
  if (method === 'resources/list') return ok(id, { resources: [] })
  if (method === 'prompts/list') return ok(id, { prompts: [] })
  if (method !== 'tools/call') return fail(id, -32601, 'Method not found: ' + method)
  const name = params?.name, args = params?.arguments || {}
  if (name === 'get_my_training') {
    const b = await box.brief()
    if (!b?.text) return ok(id, text('No training data yet: open FitSmarter on the phone once (Settings → Cloud & AI → connector on), then ask again.', true))
    return ok(id, text(`${b.text}\n\n(Read from FitSmarter, last updated ${new Date(b.at).toISOString()}. Today is ${today}.)`))
  }
  if (!TYPE[name]) return fail(id, -32602, 'Unknown tool: ' + name)
  const request = { ...args, type: TYPE[name] }
  if (name === 'log_workout' && args.duration_min != null) request.durationMin = args.duration_min
  const r = await box.send([request])
  if (!r.delivered) return ok(id, text('Sent to FitSmarter. The app is not open right now: the change appears the next time the user opens FitSmarter.'))
  const res = (r.results || [])[0]
  if (!res) return ok(id, text('FitSmarter got it but did not answer what it did. It may still apply.'))
  return ok(id, text(res.ok ? `Done in FitSmarter: ${res.said}.` : `FitSmarter could not do it: ${res.said}.`, !res.ok))
}

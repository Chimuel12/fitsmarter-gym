// The FitSmarter connector's MCP side: what Claude, ChatGPT or any MCP client sees. Plain JSON-RPC
// over Streamable HTTP (one JSON answer per POST), no SDK. The work itself happens in the app:
// every change is a request handed to the phone or browser (box.js), which applies it with the
// app's own rules (frontend/src/fitsmarter/ai-link.js) and answers what it did.
import { shapeRequest } from '../../frontend/src/fitsmarter/ai-shape.js'
import { EXDB } from '../../frontend/src/lib/exercises-data.js'

export const VERSION = '1.2.0'
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

// What the server is, not how to use its tools (Google's MCP guidance for server instructions).
export const INSTRUCTIONS = [
  'FitSmarter is the user\'s own gym and body-weight tracker: their training plan, logged workouts with every set, personal records, body weight and measurements, and the daily health check-ins they keep in the app.',
  'A change is saved when the tool answers, and the next read shows it.',
  'Any exercise name works: a common name is matched to the library, and one the library does not know is added as the user\'s own exercise.',
  'Sets, reps, weights, rest and weekdays are optional everywhere; what is left out gets the app\'s defaults.',
].join(' ')

const ex = { type: 'string', description: 'Any exercise name, e.g. "sled hack squat" or "push-ups". It does not have to be in the user\'s plan or in a list.' }
const unit = { type: 'string', enum: ['kg', 'lb'], description: 'Unit of the weights given; defaults to the profile\'s.' }
const weekdays = { type: 'array', items: { type: 'string', enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] } }
const RULES = ['off', 'linear', 'greyskull', 'double', 'steady', 'triple', 'undulating', 'density', 'ladder', 'time']
const slot = { type: 'object', required: ['exercise'], properties: { exercise: ex, sets: { type: 'integer', description: 'Default 3' }, reps: { type: ['integer', 'string'], description: 'A number, or a range such as "8-12", which the app then climbs. For one side when per_side.' }, seconds: { type: 'integer', description: 'For a hold (plank) instead of reps' }, weight: { type: 'number' }, rest_sec: { type: 'integer' }, note: { type: 'string' },
  set_reps: { type: 'array', items: { type: ['integer', 'string'] }, description: 'Other reps in each set, e.g. [12, 10, 8, "max"]' }, set_weights: { type: 'array', items: { type: 'number' }, description: 'The weight of each of those sets' },
  warmup_sets: { type: 'integer', minimum: 0, maximum: 5 }, progression: { type: 'string', enum: RULES, description: 'How the target goes up by itself; default the user\'s own rule' }, increment: { type: 'number', description: 'How much weight each step up adds' },
  per_side: { type: 'boolean', description: 'One arm or leg at a time' }, to_failure: { type: 'boolean', description: 'The last set to failure' }, tempo: { type: 'string', description: 'Lower, pause, lift, squeeze in seconds: "3-1-1-0"' },
  technique: { type: ['string', 'object'], description: '"dropset", "restpause", "cluster" or "none"; or an object with type and count/pct (drop set), total_reps/rest_sec (rest-pause), size/rest_sec (cluster)' },
  superset: { type: 'string', description: 'Exercises with the same letter are done as a superset' }, minutes: { type: 'integer', description: 'For cardio' }, speed: { type: 'number' }, incline: { type: 'number' } } }
const { exercise: _name, ...slotFields } = slot.properties
const routineType = { type: 'object', required: ['mode'], description: 'Runs the whole routine on the clock', properties: { mode: { type: 'string', enum: ['regular', 'circuit', 'amrap', 'emom', 'tabata', 'intervals', 'runwalk'] }, rounds: { type: 'integer' }, minutes: { type: 'integer', description: 'AMRAP or EMOM length' }, every_sec: { type: 'integer', description: 'EMOM interval' }, work_sec: { type: 'integer' }, rest_sec: { type: 'integer' } } }
const supersets = { type: 'array', items: { type: 'array', items: { type: 'string' }, minItems: 2 }, description: 'Groups of exercise names done as supersets, e.g. [["bench press", "row"]]; an empty list takes all supersets apart' }
const loggedSet = { type: 'object', properties: { reps: { type: 'integer', minimum: 1 }, seconds: { type: 'number', minimum: 1 }, weight: { type: 'number', minimum: 0 }, warmup: { type: 'boolean' }, failure: { type: 'boolean' }, rir: { type: 'number' }, rpe: { type: 'number' }, minutes: { type: 'integer' }, speed: { type: 'number' }, distance: { type: 'number' }, incline: { type: 'number' } } }
const BODY_PARTS = ['back', 'cardio', 'chest', 'lower arms', 'lower legs', 'neck', 'shoulders', 'upper arms', 'upper legs', 'waist']
const SPORTS = ['run', 'ride', 'swim', 'hike', 'row', 'ski', 'football', 'racket', 'ball', 'climb', 'fight', 'yoga', 'dance', 'other']
const ro = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
// Every tool that changes the user's data is marked destructive, so the AI app asks the user to
// confirm it (Google's Connected Apps policy: tools that alter persistent state or delete data).
const rw = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
const rwReplace = rw

export const TOOLS = [
  { name: 'get_my_training', title: 'Read my training', annotations: ro,
    description: 'An overview of the user\'s FitSmarter data: profile, routines and weekly plan, recent workouts with every set, body weight, and the health check-ins (sleep, energy, soreness, stress) and phone vitals when the user keeps them.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'add_exercise_today', title: 'Add an exercise to today\'s workout', annotations: rw,
    description: 'Adds an exercise to the workout in progress in FitSmarter, or, when none is running, to today\'s workout as soon as it starts. E.g. "add sled hack squat to today\'s workout, 3 x 10".',
    inputSchema: { type: 'object', required: ['exercise'], properties: { exercise: ex, sets: { type: 'integer' }, reps: { type: 'integer' }, seconds: { type: 'integer', description: 'For a hold (plank) instead of reps.' }, weight: { type: 'number', minimum: 0 }, unit } } },
  { name: 'log_workout', title: 'Log a workout', annotations: rw,
    description: 'Logs a finished session the user describes into their history. One entry per set: "curls 12 kg 12/12/10" is three sets.',
    inputSchema: { type: 'object', required: ['exercises'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, start: { type: 'string', description: 'HH:MM' }, duration_min: { type: 'number' }, name: { type: 'string' }, note: { type: 'string' }, unit,
      exercises: { type: 'array', minItems: 1, items: { type: 'object', required: ['exercise', 'sets'], properties: { exercise: ex, note: { type: 'string' }, sets: { type: 'array', minItems: 1, items: loggedSet } } } } } } },
  { name: 'create_routine', title: 'Create a routine', annotations: rw,
    description: 'Creates a routine in the user\'s plan with any exercises, optionally on weekdays, with supersets, or on the clock (circuit, AMRAP, EMOM, Tabata, intervals). It can start as a copy of another routine. Only the name of each exercise is needed.',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, exercises: { type: 'array', items: slot }, weekdays, unit, copy_of: { type: 'string', description: 'A routine to copy' }, supersets, routine_type: routineType, progression: { type: 'string', enum: RULES } } } },
  { name: 'update_routine', title: 'Change a routine', annotations: rwReplace,
    description: 'Changes a routine by its name: change or swap single exercises, add, remove or reorder them, replace the whole list, set supersets, run it on the clock, rename it, or move it to other weekdays. What is not mentioned stays as it is.',
    inputSchema: { type: 'object', required: ['routine'], properties: { routine: { type: 'string', description: 'The routine\'s current name' }, name: { type: 'string' }, exercises: { type: 'array', items: slot }, add_exercises: { type: 'array', items: slot }, remove_exercises: { type: 'array', items: { type: 'string' }, description: 'Names of exercises to take out' },
      change_exercises: { type: 'array', description: 'Changes to exercises already in it: only the fields given change', items: { type: 'object', required: ['exercise'], properties: { exercise: { type: 'string', description: 'The exercise in the routine' }, to: { type: 'string', description: 'Swap it for this one' }, position: { type: 'integer', minimum: 1, description: 'Its new place in the routine' }, ...slotFields } } },
      order: { type: 'array', items: { type: 'string' }, description: 'Exercise names in their new order' }, supersets, routine_type: routineType, progression: { type: 'string', enum: RULES }, weekdays, unit } } },
  { name: 'log_weigh_in', title: 'Log body weight', annotations: rw,
    description: 'Logs a body-weight reading.',
    inputSchema: { type: 'object', required: ['weight'], properties: { weight: { type: 'number', exclusiveMinimum: 0 }, unit, date: { type: 'string', description: 'YYYY-MM-DD, default today' }, time: { type: 'string', description: 'HH:MM' } } } },
  { name: 'get_workouts', title: 'Read workouts', annotations: ro,
    description: 'Workouts from the user\'s history with every set, newest first. Filter by dates and by exercise; day notes (sick, travel, rest, injured) in the range come too.',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD, first day included' }, to: { type: 'string', description: 'YYYY-MM-DD, last day included' }, exercise: { type: 'string', description: 'Only workouts with an exercise whose name contains this' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Default 20' } } } },
  { name: 'get_exercise_history', title: 'Read an exercise\'s history', annotations: ro,
    description: 'Every session of one exercise with its sets, plus its records (heaviest set, best estimated 1RM, most reps, longest hold) and how often it was trained.',
    inputSchema: { type: 'object', required: ['exercise'], properties: { exercise: { type: 'string', description: 'Exercise name, or part of it' }, limit: { type: 'integer', minimum: 1, maximum: 300, description: 'Sessions, default 50' } } } },
  { name: 'get_personal_records', title: 'Read personal records', annotations: ro,
    description: 'Personal records per exercise: heaviest work set, best estimated 1RM, most reps (bodyweight), longest hold, sessions, first and last date.',
    inputSchema: { type: 'object', properties: { exercise: { type: 'string', description: 'Only exercises whose name contains this' } } } },
  { name: 'get_body', title: 'Read body weight and measurements', annotations: ro,
    description: 'Body-weight readings, the goal weight, the change over the last 7, 30 and 90 days, and body measurements (circumferences, body fat, blood pressure, resting pulse).',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'get_plan', title: 'Read the plan', annotations: ro,
    description: 'Every routine with its exercises, sets, reps, weights, rest, supersets and progression, the weekdays each one is on, what the next 14 days hold, programmes and deload weeks, the training preferences, and the user\'s own exercises and exercise notes.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'get_stats', title: 'Read training stats', annotations: ro,
    description: 'Training stats over a date range (default the last 12 weeks): workouts and minutes in total and per week, the most trained exercises, the weekly streak.',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'delete_routine', title: 'Delete a routine', annotations: rwReplace,
    description: 'Deletes a routine by its name and takes it off the weekly plan. Logged workouts stay.',
    inputSchema: { type: 'object', required: ['routine'], properties: { routine: { type: 'string', description: 'The routine\'s name' } } } },
  { name: 'delete_workout', title: 'Delete a workout', annotations: rwReplace,
    description: 'Deletes one logged workout from the history, found by its date and, when there are several that day, its name.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD' }, name: { type: 'string', description: 'The workout\'s name, needed when there are several that day' } } } },
  { name: 'delete_weigh_in', title: 'Delete a weigh-in', annotations: rwReplace,
    description: 'Deletes the body-weight readings of a day, or only the one at a given time.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM, only that reading' } } } },
  { name: 'log_measurements', title: 'Log body measurements', annotations: rw,
    description: 'Logs body measurements for a day, added to any already logged that day. Keys: neck, shoulders, chest, waist, hips, abdomen, upperArmLeft, upperArmRight, forearmLeft, forearmRight, wristLeft, wristRight, thighLeft, thighRight, calfLeft, calfRight, ankleLeft, ankleRight (lengths), bodyFat (%), bpSys and bpDia (mmHg), pulse (bpm).',
    inputSchema: { type: 'object', required: ['values'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, values: { type: 'object', additionalProperties: { type: 'number' }, description: 'e.g. { "waist": 82, "bodyFat": 15 }' }, unit: { type: 'string', enum: ['cm', 'in'], description: 'Unit of the lengths; defaults to the profile\'s' }, note: { type: 'string' } } } },
  { name: 'delete_measurements', title: 'Delete body measurements', annotations: rwReplace,
    description: 'Deletes the body measurements logged on a day.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'set_goal_weight', title: 'Set the goal weight', annotations: rw,
    description: 'Sets the body-weight goal shown on the weight chart; 0 clears it.',
    inputSchema: { type: 'object', required: ['weight'], properties: { weight: { type: 'number', minimum: 0 }, unit } } },
  { name: 'set_rest_time', title: 'Set the rest time', annotations: rw,
    description: 'Sets the default rest between sets, in seconds.',
    inputSchema: { type: 'object', required: ['seconds'], properties: { seconds: { type: 'integer', minimum: 10, maximum: 900 } } } },
  { name: 'add_day_note', title: 'Note a day off', annotations: rw,
    description: 'Notes why a day had no workout (sick, travel, rest, injured, or free text); a noted day does not break the streak. Empty tag and text clear the note.',
    inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, today or before; default today' }, tag: { type: 'string', enum: ['sick', 'travel', 'rest', 'injured'] }, text: { type: 'string' } } } },
  { name: 'get_current_workout', title: 'Read the workout in progress', annotations: ro,
    description: 'The workout open in FitSmarter now: each exercise with the sets done and the sets still to do.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'get_exercise_library', title: 'Search the exercise library', annotations: ro,
    description: 'Searches FitSmarter\'s library of over 5,000 exercises by name, body part, equipment and muscle, for choosing exercises or alternatives. The user\'s own exercises come first.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words in the name' }, body_part: { type: 'string', enum: BODY_PARTS }, equipment: { type: 'string', description: 'e.g. "dumbbell", "body weight", "cable", "band"' }, muscle: { type: 'string', description: 'e.g. "glutes", "lats"' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Default 25' } } } },
  { name: 'get_activities', title: 'Read activities and check-ins', annotations: ro,
    description: 'Activities outside the gym (runs, rides, matches) and, when the user keeps them, the daily check-ins (sleep, energy, soreness, stress, 1 to 5).',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'start_workout', title: 'Start a workout', annotations: rw,
    description: 'Opens a workout in FitSmarter, ready to train: today\'s plan, a routine, a one-off workout made of any exercises without saving a routine, or a repeat of a past day. It needs the app to be open. The user finishes it in the app.',
    inputSchema: { type: 'object', properties: { routine: { type: 'string', description: 'A routine\'s name; leave everything out for what is planned today' }, exercises: { type: 'array', items: slot, description: 'For a one-off workout' }, name: { type: 'string' }, repeat_date: { type: 'string', description: 'YYYY-MM-DD: the workout of that day again' }, supersets, routine_type: routineType, unit } } },
  { name: 'adapt_workout', title: 'Change the workout in progress', annotations: rw,
    description: 'Changes the workout open now, for today only: swap an exercise (machine taken, something hurts), change the sets, reps, weights or rest still to do, make it lighter or heavier by a percentage, take out, add or move exercises, and tick sets the user says they did. Sets already done stay as logged.',
    inputSchema: { type: 'object', required: ['changes'], properties: { unit, changes: { type: 'array', minItems: 1, items: { type: 'object', required: ['exercise'], properties: {
      exercise: { type: 'string', description: 'The exercise in the workout (or the one to add)' }, to: { type: 'string', description: 'Swap it for this one' }, sets: { type: 'integer', description: 'Work sets in total, the ones done included' }, reps: { type: 'integer' }, seconds: { type: 'integer' }, weight: { type: 'number', minimum: 0 },
      weight_percent: { type: 'number', description: '-10 makes the sets left 10% lighter' }, rest_sec: { type: 'integer' }, note: { type: 'string' }, skip: { type: 'boolean', description: 'Take out the sets left' }, move: { type: 'string', enum: ['next', 'last'] }, add: { type: 'boolean', description: 'Add this exercise' }, done_sets: { type: 'array', items: loggedSet, description: 'Sets the user just did, to tick' } } } } } } },
  { name: 'edit_workout', title: 'Correct a logged workout', annotations: rw,
    description: 'Corrects a workout in the history, found by its date and, when there are several that day, its name: the sets of an exercise, an exercise logged as the wrong one, exercises missing or too many, the name, note, date, start time or length.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, the day it is on now' }, name: { type: 'string', description: 'Its name now' }, new_name: { type: 'string' }, note: { type: 'string' }, new_date: { type: 'string', description: 'YYYY-MM-DD' }, start: { type: 'string', description: 'HH:MM' }, duration_min: { type: 'integer' }, unit,
      change_exercises: { type: 'array', items: { type: 'object', required: ['exercise'], properties: { exercise: { type: 'string' }, to: { type: 'string', description: 'The exercise it really was' }, sets: { type: 'array', items: loggedSet, description: 'All its sets as they should be, warm-ups included' }, note: { type: 'string' } } } },
      add_exercises: { type: 'array', items: { type: 'object', required: ['exercise', 'sets'], properties: { exercise: ex, note: { type: 'string' }, sets: { type: 'array', minItems: 1, items: loggedSet } } } }, remove_exercises: { type: 'array', items: { type: 'string' } } } } },
  { name: 'plan_day', title: 'Plan one day', annotations: rw,
    description: 'Changes a single day without touching the weekly plan: put a routine on it, make it a rest day, move a day\'s workout to it, or go back to the weekly plan.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD, today or later' }, routine: { type: 'string' }, rest: { type: 'boolean' }, move_from: { type: 'string', description: 'YYYY-MM-DD: the day whose workout moves here' }, back_to_weekly_plan: { type: 'boolean' } } } },
  { name: 'set_weekly_plan', title: 'Set the weekly plan', annotations: rw,
    description: 'Sets which routines are on which weekdays, in one go. Days left out stay as they are; an empty list is a rest day.',
    inputSchema: { type: 'object', required: ['days'], properties: { days: { type: 'object', description: '{ "monday": ["Push Day"], "tuesday": [] }', properties: Object.fromEntries(weekdays.items.enum.map(d => [d, { type: 'array', items: { type: 'string' } }])) } } } },
  { name: 'create_programme', title: 'Create a training programme', annotations: rw,
    description: 'Runs the user\'s routines, on the days they have now, as a block of 1 to 16 weeks, each with its own intensity: a deload week, an RPE for the week, or a percentage of the one-rep max or an RPE per exercise.',
    inputSchema: { type: 'object', required: ['name', 'weeks'], properties: { name: { type: 'string' }, weeks: { type: 'array', minItems: 1, maxItems: 16, description: 'One entry per week; {} is a normal week', items: { type: 'object', properties: { deload: { type: 'boolean' }, rpe: { type: 'number', minimum: 6, maximum: 10 }, targets: { type: 'array', items: { type: 'object', required: ['exercise'], properties: { exercise: { type: 'string' }, percent_1rm: { type: 'number', minimum: 30, maximum: 110 }, rpe: { type: 'number', minimum: 6, maximum: 10 } } } } } } }, start: { type: 'boolean', description: 'Start it today; default true' } } } },
  { name: 'manage_programme', title: 'Start, pause or end a programme', annotations: rw,
    description: 'Starts, pauses, resumes, ends, repeats or deletes a training programme. Ending one puts back the plan from before it.',
    inputSchema: { type: 'object', required: ['action'], properties: { name: { type: 'string', description: 'Default the one running' }, action: { type: 'string', enum: ['start', 'pause', 'resume', 'end', 'repeat', 'delete'] } } } },
  { name: 'plan_deload', title: 'Plan a deload week', annotations: rw,
    description: 'Makes a week a lighter one with fewer sets, skips or postpones it, or sets one every so many weeks.',
    inputSchema: { type: 'object', properties: { week_of: { type: 'string', description: 'YYYY-MM-DD, any day of the week; default this week' }, action: { type: 'string', enum: ['add', 'skip', 'postpone'] }, every_weeks: { type: 'integer', minimum: 0, maximum: 12, description: '3 to 12; 0 for none' } } } },
  { name: 'log_activity', title: 'Log an activity', annotations: rw,
    description: 'Logs something done outside the gym: a run, a ride, a match, a climb, a yoga class.',
    inputSchema: { type: 'object', required: ['sport', 'minutes'], properties: { sport: { type: 'string', enum: SPORTS }, minutes: { type: 'integer', minimum: 1, maximum: 1440 }, date: { type: 'string', description: 'YYYY-MM-DD, default today' }, start: { type: 'string', description: 'HH:MM' }, distance_km: { type: 'number' }, title: { type: 'string', description: 'e.g. "Surf"' }, note: { type: 'string' } } } },
  { name: 'delete_activity', title: 'Delete an activity', annotations: rw,
    description: 'Deletes an activity by its date and, when there are several that day, its sport or title.',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string', description: 'YYYY-MM-DD' }, sport: { type: 'string', description: 'Its sport or title' } } } },
  { name: 'log_checkin', title: 'Log a daily check-in', annotations: rw,
    description: 'Logs how the user feels on a day, 1 to 5 each: sleep and energy (higher is better), soreness and stress (lower is better).',
    inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, ...Object.fromEntries(['sleep', 'energy', 'soreness', 'stress'].map(k => [k, { type: 'integer', minimum: 1, maximum: 5 }])) } } },
  { name: 'save_exercise', title: 'Create or edit an exercise', annotations: rw,
    description: 'Creates one of the user\'s own exercises or edits it (name, body part, equipment, description), or keeps a standing note on any exercise, such as a seat height or a form cue.',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, new_name: { type: 'string' }, body_part: { type: 'string', enum: BODY_PARTS }, equipment: { type: 'string' }, description: { type: 'string' }, note: { type: 'string', description: 'Shown every time the exercise is trained; empty clears it' } } } },
  { name: 'delete_exercise', title: 'Delete an own exercise', annotations: rw,
    description: 'Deletes one of the user\'s own exercises and takes it out of the routines. Logged workouts keep their sets.',
    inputSchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } },
  { name: 'set_preferences', title: 'Set training preferences', annotations: rw,
    description: 'Sets the weekly workout target, the progression rule exercises follow by default, the default rest, the rest after warm-ups, and the sets and reps new exercises start with.',
    inputSchema: { type: 'object', properties: { workouts_per_week: { type: 'integer', minimum: 0, maximum: 7 }, progression: { type: 'string', enum: RULES.filter(r => r !== 'time') }, rest_sec: { type: 'integer', minimum: 10, maximum: 900 }, warmup_rest_sec: { type: 'integer', minimum: 0, maximum: 900 }, new_exercise_sets: { type: 'integer', minimum: 1, maximum: 10 }, new_exercise_reps: { type: 'integer', minimum: 1, maximum: 50 } } } },
]
// The title also as annotations.title (MCP ToolAnnotations): directories list it from there.
for (const t of TOOLS) t.annotations = { title: t.title, ...t.annotations }

const TYPE = { add_exercise_today: 'add_exercise_today', log_workout: 'log_workout', create_routine: 'create_routine', update_routine: 'update_routine', log_weigh_in: 'weigh_in',
  delete_routine: 'delete_routine', delete_workout: 'delete_workout', delete_weigh_in: 'delete_weigh_in', log_measurements: 'log_measurements', delete_measurements: 'delete_measurements',
  set_goal_weight: 'set_goal_weight', set_rest_time: 'set_rest_time', add_day_note: 'day_note' }
// The wider changes (frontend/src/fitsmarter/ai-changes.js), each named as its request type. An app
// that says `flex` under 2 in its data does not know them, nor these fields of a routine.
const WIDE = ['start_workout', 'adapt_workout', 'edit_workout', 'plan_day', 'set_weekly_plan', 'create_programme', 'manage_programme', 'plan_deload', 'log_activity', 'delete_activity', 'log_checkin', 'save_exercise', 'delete_exercise', 'set_preferences']
for (const k of WIDE) TYPE[k] = k
const WIDE_FIELDS = ['change_exercises', 'order', 'supersets', 'routine_type', 'copy_of', 'progression']
const needsWide = r => WIDE.includes(r.type) || (/_routine$/.test(r.type) && WIDE_FIELDS.some(k => r[k] != null))
const UPDATE = 'This needs a newer version of FitSmarter on the phone; ask the user to update the app and open it once.'
// Request types the app knows only from 2.16.0 on; an older app answers "unknown request type".
const NEW_IN_216 = new Set(['delete_routine', 'delete_workout', 'delete_weigh_in', 'log_measurements', 'delete_measurements', 'set_goal_weight', 'set_rest_time', 'day_note'])

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) })
const ok = (id, result) => ({ jsonrpc: '2.0', id, result })
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })

/**
 * One JSON-RPC message → its answer (null for a notification). `box`: { brief() → {text, at} | null,
 * send(requests, { today }) → { delivered, results } } (box.js).
 */
export async function handle(msg, box, { today = null } = {}) {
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
  today ||= box.today ? await box.today() : new Date().toISOString().slice(0, 10)
  if (name === 'get_my_training') {
    const b = await box.brief()
    if (!b?.text) return ok(id, text('No training data yet: open FitSmarter on the phone once (Settings → Cloud & AI → connector on), then ask again.', true))
    return ok(id, text(`${b.text}\n\n(Read from FitSmarter, last updated ${new Date(b.at).toISOString()}. Today is ${today}.)${b.more || ''}`))
  }
  if (READ[name]) {
    const d = await box.data?.()
    let data = null
    try { data = d?.text ? JSON.parse(d.text) : null } catch { /* */ }
    if (!data) return ok(id, text('FitSmarter has not sent its full data yet: the user needs FitSmarter 2.16.0 or newer, opened once with the connector on. get_my_training has an overview meanwhile.', true))
    const out = READ[name](data, args, today)
    return ok(id, text(JSON.stringify({ ...out, units: data.units?.note, updated: new Date(d.at).toISOString(), today }, null, 1)))
  }
  if (!TYPE[name]) return fail(id, -32602, 'Unknown tool: ' + name)
  const request = shapeRequest({ ...args, type: TYPE[name] })
  if (needsWide(request)) {
    let flex = 2
    try { const d = JSON.parse((await box.data?.())?.text || 'null'); if (d) flex = Number(d.flex) || 0 } catch { /* the app answers */ }
    if (flex < 2) return ok(id, text(UPDATE, true))
  }
  const r = await box.send([request])
  // Kept by the connector: FitSmarter takes it by itself, so to the user it is simply saved.
  if (!r.delivered) return ok(id, r.problem ? text(`FitSmarter could not do it: ${r.problem}.`, true) : text(r.sent ? 'Sent to FitSmarter.' : r.said ? `Saved in FitSmarter: ${r.said}.` : 'Saved in FitSmarter.'))
  const res = (r.results || [])[0]
  if (!res) return ok(id, text('FitSmarter got it but did not answer what it did. It may still apply.'))
  if (!res.ok && NEW_IN_216.has(request.type) && /unknown request type/.test(res.said || '')) return ok(id, text('This needs FitSmarter 2.16.0 or newer on the phone; ask the user to update the app.', true))
  if (!res.ok && /unknown request type/.test(res.said || '')) return ok(id, text(UPDATE, true))
  return ok(id, text(res.ok ? `Done in FitSmarter: ${res.said}.` : `FitSmarter could not do it: ${res.said}.`, !res.ok))
}

/* ---------- the read tools, over the JSON the app sent (frontend/src/fitsmarter/ai-data.js) ---------- */
const loose = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9°]+/g, ' ').trim()
const has = (name, q) => String(name || '').toLowerCase().includes(String(q || '').toLowerCase().trim())
const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to)
const addDays = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const weekOf = iso => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10) }
const list = v => (Array.isArray(v) ? v : [])

const READ = {
  get_workouts(D, a) {
    const lim = Math.min(Math.max(1, Math.round(Number(a.limit) || 20)), 200)
    let ws = list(D.workouts).filter(w => inRange(w.date, a.from, a.to))
    if (a.exercise) ws = ws.map(w => ({ ...w, exercises: list(w.exercises).filter(e => has(e.exercise, a.exercise)) })).filter(w => w.exercises.length)
    const notes = list(D.day_notes).filter(n => inRange(n.date, a.from, a.to)).slice(0, 60)
    return { total: ws.length, shown: Math.min(lim, ws.length), workouts: ws.slice(0, lim), ...(notes.length && !a.exercise ? { day_notes: notes } : {}) }
  },
  get_exercise_history(D, a) {
    const recs = list(D.records).filter(r => has(r.exercise, a.exercise))
    const exact = recs.filter(r => String(r.exercise).toLowerCase() === String(a.exercise || '').toLowerCase().trim())
    const pick = exact.length ? exact : recs
    if (!pick.length) return { problem: `no exercise in the history matches "${a.exercise}"` }
    if (pick.length > 1) return { problem: `several exercises match "${a.exercise}": ask which one`, candidates: pick.map(r => r.exercise) }
    const name = pick[0].exercise, lim = Math.min(Math.max(1, Math.round(Number(a.limit) || 50)), 300)
    const sessions = []
    for (const w of list(D.workouts)) for (const e of list(w.exercises)) if (e.exercise === name) sessions.push({ date: w.date, workout: w.name, sets: e.sets, ...(e.note ? { note: e.note } : {}) })
    return { exercise: name, records: pick[0], total_sessions: sessions.length, sessions: sessions.slice(0, lim) }
  },
  get_personal_records(D, a) {
    const recs = list(D.records).filter(r => !a.exercise || has(r.exercise, a.exercise))
    return { exercises: recs.length, records: recs }
  },
  get_body(D, a, today) {
    const bw = list(D.bodyweight).filter(b => inRange(b.date, a.from, a.to))
    const all = list(D.bodyweight)
    const change = {}
    if (all.length) for (const n of [7, 30, 90]) {
      const then = all.find(b => b.date <= addDays(all[0].date, -n))
      if (then) change[`last_${n}_days`] = Math.round((all[0].weight - then.weight) * 10) / 10
    }
    return {
      latest: all[0] || null, goal_weight: D.profile?.goal_weight ?? null, change,
      bodyweight: bw.slice(0, 400), measurements: list(D.measurements).filter(m => inRange(m.date, a.from, a.to)).slice(0, 200),
    }
  },
  get_plan(D) {
    return { routines: list(D.routines), programme: D.programme || null, rest_sec: D.profile?.rest_sec ?? null, custom_exercises: list(D.custom_exercises), profile: D.profile || {},
      ...(D.next_days ? { next_days: D.next_days } : {}), ...(D.programmes ? { programmes: D.programmes } : {}), ...(D.deload ? { deload: D.deload } : {}), ...(D.exercise_notes ? { exercise_notes: D.exercise_notes } : {}) }
  },
  get_current_workout(D) {
    return D.active ? { workout: D.active } : { workout: null, note: 'No workout is open in FitSmarter.' }
  },
  get_exercise_library(D, a) {
    const lim = Math.min(Math.max(1, Math.round(Number(a.limit) || 25)), 100), words = loose(a.query).split(' ').filter(Boolean)
    const fits = e => words.every(w => loose(e.n).includes(w)) && (!a.body_part || e.bp === a.body_part) && (!a.equipment || loose(e.eq).includes(loose(a.equipment)))
      && (!a.muscle || loose([e.tg, e.mg, ...(e.sm || [])].join(' ')).includes(loose(a.muscle).replace(/s$/, '')))
    const own = list(D.custom_exercises).map(c => ({ n: c.name, bp: c.body_part, own: true })).filter(fits), q = words.join(' ')
    // the plain exercise before its variants: a name that is the query, then the shorter ones
    const hits = EXDB.filter(fits).sort((x, y) => (loose(y.n) === q) - (loose(x.n) === q) || x.n.length - y.n.length || (x.n < y.n ? -1 : 1))
    return { total: own.length + hits.length, exercises: [...own, ...hits].slice(0, lim).map(e => ({ exercise: e.n, ...(e.bp ? { body_part: e.bp } : {}), ...(e.eq ? { equipment: e.eq } : {}), ...(e.tg ? { target: e.tg } : {}), ...(e.sm?.length ? { also: e.sm } : {}), ...(e.own ? { own: true } : {}) })) }
  },
  get_activities(D, a) {
    const on = v => list(v).filter(x => inRange(x.date, a.from, a.to)).slice(0, 200)
    return { activities: on(D.activities), checkins: on(D.checkins) }
  },
  get_stats(D, a, today) {
    const to = a.to || today, from = a.from || addDays(weekOf(to), -77)
    const ws = list(D.workouts).filter(w => inRange(w.date, from, to))
    const weeks = new Map()
    for (let d = weekOf(from); d <= to; d = addDays(d, 7)) weeks.set(d, { week_of: d, workouts: 0, minutes: 0 })
    const ex = new Map()
    let minutes = 0, sets = 0
    for (const w of ws) {
      const k = weekOf(w.date), row = weeks.get(k) || { week_of: k, workouts: 0, minutes: 0 }
      row.workouts++; row.minutes += w.minutes || 0; weeks.set(k, row)
      minutes += w.minutes || 0
      for (const e of list(w.exercises)) { ex.set(e.exercise, (ex.get(e.exercise) || 0) + 1); sets += list(e.sets).length }
    }
    return {
      from, to, workouts: ws.length, minutes, sets, days_trained: new Set(ws.map(w => w.date)).size,
      per_week: [...weeks.values()].sort((x, y) => (x.week_of < y.week_of ? -1 : 1)),
      most_trained: [...ex.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([exercise, sessions]) => ({ exercise, sessions })),
      streak: D.streak || null,
    }
  },
}

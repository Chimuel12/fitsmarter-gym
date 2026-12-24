// FitSmarter: what goes into your Google or Outlook calendar (calendar-sync.js puts it there).
// Pure, so the tests can feed it a state and a clock.
//
// Planned sessions from a week ago to eight weeks ahead are all-day events named after the routine,
// with its exercises in the description; the day's plan is the app's own (history.js
// effectiveRoutineIds: a pinned or moved session, a rest day, the weekday plan, a coach week).
// Workouts finished in the last 30 days are timed events ("✓ Push"), and a day that has its
// workout shows that instead of the plan. Every event has a stable key, so a change updates the
// event in place instead of adding a second one.
import { effectiveRoutineIds, workoutAt } from '../lib/history.js'
import { exName } from '../lib/trainer-api.js'

export const PAST_DAYS = 7
export const AHEAD_DAYS = 56
export const DONE_DAYS = 30
const MAX_EVENTS = 300
const NAME_MAX = 80

const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)) : [])
const isoLocal = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const doneSets = w => list(w.entries).reduce((a, e) => a + list(e.sets).filter(s => s.done === true || s.sides?.L?.done || s.sides?.R?.done).length, 0)

/** A short fingerprint of what an event shows: the same one means nothing to send. */
export function hashOf(ev) {
  const s = JSON.stringify([ev.title, ev.notes, ev.date, ev.start, ev.end])
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/**
 * The events, as { key, title, notes, date } (all day, `date` is YYYY-MM-DD) or
 * { key, title, notes, date, start, end } (timed, epoch ms). `today` is the local date.
 */
export function calendarEvents(S, { now = Date.now(), today = isoLocal(now) } = {}) {
  const out = []
  const add = ev => { if (out.length < MAX_EVENTS) out.push({ ...ev, hash: hashOf(ev) }) }
  const names = ids => ids.map(id => exName(id, S?.customEx)).slice(0, 40)
  const doneDays = new Set()
  const since = now - DONE_DAYS * 864e5
  for (const w of list(S?.workouts)) {
    const at = workoutAt(w)
    if (!Number.isFinite(at) || at < since || at > now + 864e5 || w.id == null) continue
    const start = Number(w.start) || at, end = Number(w.end) > start ? Number(w.end) : start + 36e5
    const date = typeof w.d === 'string' ? w.d.slice(0, 10) : isoLocal(start)
    doneDays.add(date)
    const n = doneSets(w)
    add({
      key: 'done-' + String(w.id).slice(0, 60), date, start, end,
      title: '✓ ' + (String(w.name || '').slice(0, NAME_MAX) || 'Workout'),
      notes: [`${n} ${n === 1 ? 'set' : 'sets'}`, ...names(list(w.entries).map(e => e.id))].join('\n'),
    })
  }
  if (!S || !Array.isArray(S.routines) || !S.dayPlan || !S.week) return out
  for (let i = -PAST_DAYS; i <= AHEAD_DAYS; i++) {
    const iso = addDays(today, i)
    if (iso <= today && doneDays.has(iso)) continue
    // a past day without a workout keeps what was planned, a skipped session stays visible
    let ids = []
    try { ids = effectiveRoutineIds(S, iso, today) } catch { ids = [] }
    for (const id of ids) {
      const r = S.routines.find(x => x.id === id)
      if (!r) continue
      add({
        key: `plan-${iso}-${String(id).slice(0, 60)}`, date: iso,
        title: [r.emoji, String(r.name || 'Workout').slice(0, NAME_MAX)].filter(Boolean).join(' '),
        notes: names(list(r.ex).map(e => e.id)).join('\n'),
      })
    }
  }
  return out
}

/**
 * What to send, given the events now and what was sent before (`sent`: key → { id, hash, date }).
 * Events of the window that are gone are deleted; ones that fell out of the window are only
 * forgotten here, so the past stays in the calendar.
 */
export function planChanges(events, sent = {}, { today, from = addDays(today, -PAST_DAYS) } = {}) {
  const want = new Map(events.map(e => [e.key, e]))
  const create = [], update = [], remove = [], forget = []
  for (const ev of events) {
    const was = sent[ev.key]
    if (!was?.id) create.push(ev)
    else if (was.hash !== ev.hash) update.push({ ...ev, id: was.id })
  }
  for (const [key, was] of Object.entries(sent)) {
    if (want.has(key)) continue
    if (was?.id && (was.date || '') >= from) remove.push({ key, id: was.id })
    else forget.push(key)
  }
  return { create, update, remove, forget }
}

const MS_MAIL = /@(outlook|hotmail|live|msn)\.[a-z.]+$/i
const G_MAIL = /@(gmail|googlemail)\.com$/i
/**
 * Which calendar to offer first: the one the user already lives in. In order: the calendar they
 * used here before, the cloud they connected (Google Drive → Google, OneDrive → Outlook), their
 * account's email, then the phone (an iPhone has no Google sign-in here), else Google.
 * `can`: which providers this build offers, { google, microsoft }.
 */
export function preferredCalendar({ last, cloud, email, ios = false, can = { google: true, microsoft: true } } = {}) {
  const ok = id => !!can[id]
  if (ok(last)) return last
  if (ok(cloud)) return cloud
  if (MS_MAIL.test(email || '') && ok('microsoft')) return 'microsoft'
  if (G_MAIL.test(email || '') && ok('google')) return 'google'
  if (ios && ok('microsoft')) return 'microsoft'
  return ok('google') ? 'google' : ok('microsoft') ? 'microsoft' : null
}

// FitSmarter: your plan and workouts in your own Google Calendar or Outlook calendar.
// Settings → Cloud & AI → Calendar. calendar-events.js decides what goes in; this puts it there.
//
// The app makes a calendar of its own, "FitSmarter", in your account and writes only there: Google's
// narrowest calendar permission (calendar.app.created) lets it see nothing else of your calendar.
// Outlook's is Calendars.ReadWrite, asked for only when you connect the calendar. It syncs on its
// own when the app opens and a few seconds after a change; what was sent is remembered on this
// device (event ids and a fingerprint each), so only what changed is sent again.
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import * as google from './cloud-google.js'
import * as onedrive from './cloud-onedrive.js'
import { calendarEvents, planChanges } from './calendar-events.js'

export const GOOGLE_CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
const CFG_KEY = 'fs_calendar'
const CAL_NAME = 'FitSmarter'
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }
const err = (code, message, status) => Object.assign(new Error(message), { code, status })

/* ---------- settings and status ---------- */
export const readCal = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null') || {} } catch { return {} } }
const writeCal = c => { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)) } catch { /* private */ } }
let status = { busy: false, error: null }
const subs = new Set()
const setStatus = p => { status = { ...status, ...p }; subs.forEach(f => { try { f() } catch { /* */ } }) }
export const calState = () => ({ ...readCal(), ...status })
export function onCal(fn) { subs.add(fn); return () => subs.delete(fn) }

/* ---------- Google Calendar ---------- */
const G = 'https://www.googleapis.com/calendar/v3'
async function gCall(tok, path, opts = {}) {
  let r
  try { r = await fetch(G + path, { ...opts, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(opts.headers || {}) } }) }
  catch (e) { throw err('network', 'Google Calendar could not be reached (' + (e?.message || e) + ')') }
  if (r.status === 401) { google.forget(GOOGLE_CAL_SCOPE); throw err('needs-tap', 'Google Calendar asked to sign in again', 401) }
  if (r.status === 204) return null
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw err('http', `Google Calendar ${r.status}${body?.error?.message ? ': ' + body.error.message : ''}`, r.status)
  return body
}
const gTime = ev => (ev.start ? { start: { dateTime: new Date(ev.start).toISOString(), timeZone: tz() }, end: { dateTime: new Date(ev.end).toISOString(), timeZone: tz() } }
  : { start: { date: ev.date }, end: { date: nextDay(ev.date) } })
const gBody = ev => ({ summary: ev.title, description: ev.notes || '', ...gTime(ev), transparency: 'transparent', extendedProperties: { private: { fitsmarter: ev.key } } })
const GOOGLE = {
  label: 'Google Calendar',
  seen: '',   // the account, as Google names it on an event it made (this permission tells no more)
  pick: () => google.pick(),
  token: o => google.token({ ...o, scope: GOOGLE_CAL_SCOPE }),
  forget: () => google.forget(GOOGLE_CAL_SCOPE),
  async calendar(tok, cfg) {
    if (cfg.calId && await gCall(tok, `/calendars/${encodeURIComponent(cfg.calId)}`).then(() => true, e => (e.status === 404 || e.status === 403 ? false : Promise.reject(e)))) return cfg.calId
    const c = await gCall(tok, '/calendars', { method: 'POST', body: JSON.stringify({ summary: CAL_NAME, timeZone: tz() }) })
    return c.id
  },
  async create(tok, cal, ev) {
    const r = await gCall(tok, `/calendars/${encodeURIComponent(cal)}/events`, { method: 'POST', body: JSON.stringify(gBody(ev)) })
    const who = r.creator?.email || ''
    if (who && !who.endsWith('calendar.google.com')) GOOGLE.seen = who
    return r.id
  },
  update: (tok, cal, ev) => gCall(tok, `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body: JSON.stringify(gBody(ev)) }),
  remove: (tok, cal, id) => gCall(tok, `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  email: async () => '',
}

/* ---------- Outlook (Microsoft Graph) ---------- */
const M = 'https://graph.microsoft.com/v1.0'
async function mCall(tok, path, opts = {}) {
  let r
  try { r = await fetch(M + path, { ...opts, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(opts.headers || {}) } }) }
  catch (e) { throw err('network', 'Outlook could not be reached (' + (e?.message || e) + ')') }
  if (r.status === 401) throw err('needs-tap', 'Outlook asked to sign in again', 401)
  if (r.status === 204) return null
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw err('http', `Outlook ${r.status}${body?.error?.message ? ': ' + body.error.message : ''}`, r.status)
  return body
}
const local = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00` }
const mBody = ev => ({
  subject: ev.title, body: { contentType: 'text', content: ev.notes || '' }, showAs: 'free', isReminderOn: false,
  ...(ev.start ? { isAllDay: false, start: { dateTime: local(ev.start), timeZone: tz() }, end: { dateTime: local(ev.end), timeZone: tz() } }
    : { isAllDay: true, start: { dateTime: ev.date + 'T00:00:00', timeZone: tz() }, end: { dateTime: nextDay(ev.date) + 'T00:00:00', timeZone: tz() } }),
})
const MICROSOFT = {
  label: 'Outlook',
  token: o => onedrive.calendarToken(o),
  forget: () => onedrive.forgetCalendar(),
  async calendar(tok, cfg) {
    if (cfg.calId && await mCall(tok, `/me/calendars/${encodeURIComponent(cfg.calId)}`).then(() => true, e => (e.status === 404 ? false : Promise.reject(e)))) return cfg.calId
    const found = (await mCall(tok, `/me/calendars?$filter=name eq '${CAL_NAME}'&$select=id,name`).catch(() => null))?.value?.[0]
    return found?.id || (await mCall(tok, '/me/calendars', { method: 'POST', body: JSON.stringify({ name: CAL_NAME }) })).id
  },
  create: async (tok, cal, ev) => (await mCall(tok, `/me/calendars/${encodeURIComponent(cal)}/events`, { method: 'POST', body: JSON.stringify(mBody(ev)) })).id,
  update: (tok, cal, ev) => mCall(tok, `/me/events/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body: JSON.stringify(mBody(ev)) }),
  remove: (tok, cal, id) => mCall(tok, `/me/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  email: async tok => { const me = await mCall(tok, '/me?$select=mail,userPrincipalName').catch(() => ({})); return me?.mail || me?.userPrincipalName || '' },
}

export const CALENDARS = { google: GOOGLE, microsoft: MICROSOFT }
export const calAvailable = id => (id === 'microsoft' ? onedrive.available() : true)
function nextDay(iso) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

/* ---------- the sync ---------- */
let running = null, connecting = false
/** Brings the calendar in line with the app. interactive: may show a sign-in (only from a tap). */
export function syncCalendar({ interactive = false } = {}) {
  const cfg = readCal()
  if (!cfg.on || connecting) return Promise.resolve(null)
  if (running) return running
  running = run(cfg, interactive).finally(() => { running = null })
  return running
}
async function run(cfg, interactive) {
  const P = CALENDARS[cfg.provider] || GOOGLE
  setStatus({ busy: true, error: null })
  try {
    const tok = await P.token({ interactive, hint: cfg.email || '' })
    const calId = await P.calendar(tok, cfg)
    // a new calendar (made again after it was deleted) has none of the old events
    const sent = calId === cfg.calId ? { ...(cfg.sent || {}) } : {}
    const now = Date.now()
    const events = calendarEvents(useStore.getState().S, { now })
    const today = new Date(now); const iso = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0')
    const ch = planChanges(events, sent, { today: iso })
    const save = () => writeCal({ ...readCal(), calId, sent })
    for (const key of ch.forget) delete sent[key]
    for (const r of ch.remove) {
      try { await P.remove(tok, calId, r.id) } catch (e) { if (e.status !== 404 && e.status !== 410) throw e }
      delete sent[r.key]
    }
    for (const ev of ch.update) {
      try { await P.update(tok, calId, ev); sent[ev.key] = { id: ev.id, hash: ev.hash, date: ev.date } }
      catch (e) { if (e.status !== 404 && e.status !== 410) throw e; ch.create.push(ev) }   // deleted by hand: made again
    }
    let n = 0
    for (const ev of ch.create) {
      sent[ev.key] = { id: await P.create(tok, calId, ev), hash: ev.hash, date: ev.date }
      if (++n % 20 === 0) save()   // a long first sync that stops halfway keeps what it made
    }
    writeCal({ ...readCal(), calId, sent, email: readCal().email || P.seen || '', last: Date.now() })
    setStatus({ busy: false, error: null })
    return Date.now()
  } catch (e) {
    setStatus({ busy: false, error: e.code === 'needs-tap' || e.code === 'needs-consent' ? 'tap' : (e.message || t('Sync failed')) })
    throw e
  }
}

async function removeAll(P, tok, cfg) {
  for (const was of Object.values(cfg.sent || {})) { try { await P.remove(tok, cfg.calId, was.id) } catch { /* gone already */ } }
}
/** Connects a calendar (from a tap), asking which account, and fills it. With one connected already
 *  this changes the account: the old one stays until the new one answered, then its events go. */
export async function connectCalendar(id = 'google') {
  const P = CALENDARS[id] || GOOGLE
  if (running) await running.catch(() => {})
  connecting = true
  setStatus({ busy: true, error: null })
  const old = readCal(), O = CALENDARS[old.provider] || GOOGLE
  try {
    const oldTok = old.on ? await O.token({ hint: old.email || '' }).catch(() => null) : null
    const hint = await P.pick?.() || ''
    const tok = await P.token({ interactive: true, hint, fresh: true })
    const email = await P.email(tok).catch(() => '') || hint
    if (oldTok) await removeAll(O, oldTok, old)
    if (old.on && O !== P) O.forget()
    P.seen = ''
    writeCal({ on: true, provider: id, label: P.label, email, sent: {} })
  } catch (e) { setStatus({ busy: false, error: null }); throw e } finally { connecting = false }
  setStatus({ busy: false })
  return syncCalendar({ interactive: true })
}

/** Stops the sync. `clear`: also deletes the FitSmarter events it made (from a tap). */
export async function disconnectCalendar({ clear = false } = {}) {
  const cfg = readCal(), P = CALENDARS[cfg.provider] || GOOGLE
  if (clear && cfg.on) {
    setStatus({ busy: true })
    try {
      await removeAll(P, await P.token({ interactive: true, hint: cfg.email || '' }), cfg)
    } catch { /* leave them: the calendar can be deleted by hand */ }
  }
  P.forget()
  writeCal(cfg.provider ? { last: cfg.provider } : {})   // offered first next time (calendar-events.js preferredCalendar)
  setStatus({ busy: false, error: null })
}

/* ---------- on its own: at start, when the app comes back, a few seconds after a change ---------- */
let started = false
export function startCalendarSync() {
  if (started || typeof document === 'undefined') return
  started = true
  const quiet = () => syncCalendar().catch(() => {})
  if (readCal().on) quiet()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && readCal().on) quiet() })
  let tm = null, last = useStore.getState().S
  useStore.subscribe(st => {
    if (st.S === last) return
    last = st.S
    if (!readCal().on) return
    clearTimeout(tm)
    tm = setTimeout(quiet, 8000)
  })
}

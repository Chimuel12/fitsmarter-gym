// @vitest-environment happy-dom
/* FitSmarter's own tour: starts by itself for someone new, once; its stops and the health one only
   on a phone that has a health store; and the AI rows, one tap each. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const h = vi.hoisted(() => { vi.stubEnv('VITE_STANDALONE', '1'); return { health: 'unsupported', tips: false, net: [], apps: { gemini: true, chatgpt: false, claude: true }, ai: { at: null, apps: {} } } })
vi.mock('../lib/health-sync.js', async orig => ({ ...(await orig()), healthStatus: async () => ({ status: h.health, platform: 'android' }) }))
vi.mock('../lib/tips.js', async orig => ({ ...(await orig()), TIPS_ON: true, tipWay: () => 'store', tipsReady: async () => h.tips, loadTips: async () => [{ id: 'fitsmarter_tip_small', price: '1,99 €' }] }))

import { useStore, DEF } from '../store/useStore.js'
import { FLOWS, FS_STEPS, openTour, closeTour, readTour, tourState } from '../lib/tour.js'
import { offerDue } from '../lib/tour-offer.js'
import Tour, { _setAnchorWait } from '../components/Tour.jsx'
import { isoOf } from '../lib/format.js'
import StreakHero from './StreakHero.jsx'
import Modals from '../components/Modals.jsx'
import { AiList } from './AiConnect.jsx'
import { linkState, mayShare, turnOff } from './ai-connector.js'

let root, host, where
function Where() { where = useLocation().pathname; return ['fs-week', 'fs-streak', 'fs-routines', 'fs-body', 'fs-compete', 'settings-cloud'].map(a => <div key={a} data-tour={a}>{a}</div>) }
const show = async el => { await act(async () => { root.render(<MemoryRouter initialEntries={['/home']}><Where />{el}</MemoryRouter>) }); await tick() }
const tick = (ms = 80) => act(async () => { await new Promise(r => setTimeout(r, ms)) })
const button = l => [...document.querySelectorAll('button')].find(b => b.textContent === l)
const step = () => document.querySelector('.tour')?.dataset.step

beforeEach(() => {
  localStorage.clear(); closeTour(); _setAnchorWait(60)
  h.health = 'unsupported'; h.tips = false; h.net = []; h.ai = { at: null, apps: {} }; h.apps = { gemini: true, chatgpt: false, claude: true }
  useStore.setState({ S: JSON.parse(JSON.stringify(DEF)), user: null })
  globalThis.fetch = vi.fn(async (u, o = {}) => {
    h.net.push([o.method || 'GET', String(u)])
    const body = /\/apps$/.test(u) ? h.apps : /\/pair$/.test(u) ? { code: 'ABCD-2345', expires: Date.now() + 6e5 } : /\/ai$/.test(u) ? h.ai : { ok: true }
    return new Response(JSON.stringify(body), { status: 200 })
  })
  globalThis.WebSocket = class { close() {} send() {} }
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); closeTour() })

describe('the first tour', () => {
  it('is FitSmarter’s, and starts by itself only for someone new', () => {
    expect(FLOWS.tour).toBe(FS_STEPS)
    expect(offerDue()).toEqual({ kind: 'run', at: null })
    useStore.setState({ S: { ...useStore.getState().S, workouts: [{ id: 'w', d: '2026-12-01', entries: [] }] } })
    expect(offerDue()).toBeNull()
  })
  it('walks the screens with Next alone, ends on Start and never comes back', async () => {
    openTour({ kind: 'run', at: null }); await show(<Tour />)
    const seen = []
    for (let i = 0; i < 9; i++) { seen.push(step() + ' ' + where); await act(async () => (button('Next') || button('Done')).click()); await tick() }
    expect(seen).toEqual(['fs-about /home', 'fs-first /home', 'fs-week /start', 'fs-streak /home', 'fs-share /home', 'fs-body /body', 'fs-compete /compete', 'fs-ai /compete', 'fs-settings /settings'])
    expect(tourState()).toBeNull(); expect(where).toBe('/start')
    expect(readTour().done).toBeTruthy(); expect(offerDue()).toBeNull()
  })
  it('Skip counts as seen; one the phone cut off goes on where it was', async () => {
    openTour({ kind: 'run', at: null }); await show(<Tour />)
    await act(async () => button('Next').click()); await tick()
    act(() => closeTour())
    expect(offerDue()).toEqual({ kind: 'run', at: 'fs-first' })
    act(() => openTour(offerDue())); await tick()
    expect(step()).toBe('fs-first')
    await act(async () => button('Skip tour').click())
    expect(offerDue()).toBeNull()
  })
  it('does not ask for the health store again once the first start did', async () => {
    h.health = 'available'
    const next = async () => { openTour({ kind: 'run', at: 'fs-compete' }); await show(<Tour />); await act(async () => button('Next').click()); await tick(); return step() }
    expect(await next()).toBe('fs-health')
    localStorage.setItem('gym_onboard_perms_seen', '["appleHealth"]')
    await act(async () => closeTour()); await tick()
    expect(await next()).toBe('fs-ai')
  })
  it('has the health stop on a phone with Health Connect', async () => {
    h.health = 'available'
    openTour({ kind: 'run', at: 'fs-health' }); await show(<Tour />)
    expect(document.querySelectorAll('.tour-dots i')).toHaveLength(10)
    expect(document.querySelector('.tour h2').textContent).toBe('Connect Google Health')
    expect(button('Connect')).toBeTruthy()
  })
  const S = () => useStore.getState().S
  const input = l => document.querySelector(`input[aria-label="${l}"]`)
  const type = (l, v) => act(async () => { const el = input(l); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })
  it('ends on supporting FitSmarter only where a tip can be given, and asks for nothing', async () => {
    h.tips = true
    openTour({ kind: 'run', at: 'fs-settings' }); await show(<Tour />)
    await act(async () => button('Next').click()); await tick()
    expect(step()).toBe('fs-support')
    expect(document.querySelector('.tour h2').textContent).toBe('Support FitSmarter')
    expect(document.querySelector('.tour').textContent).toContain('1,99 €')
    expect(button('Skip tour')).toBeUndefined()
    await act(async () => button('Done').click()); await tick()
    expect(tourState()).toBeNull(); expect(where).toBe('/start')
  })
  it('asks age, weight, sex and height once; a wrong number stays on the screen', async () => {
    openTour({ kind: 'run', at: null }); await show(<Tour />)
    expect(button('Save').disabled).toBe(true)
    await act(async () => button('Female').click())
    await type('Age', '31'); await type('Body weight (kg)', '64,5'); await type('Height (cm)', '16')
    await act(async () => button('Save').click()); await tick()
    expect(step()).toBe('fs-about'); expect(input('Height (cm)').getAttribute('aria-invalid')).toBe('true')
    expect(S().sex).toBeUndefined()
    await type('Height (cm)', '165')
    await act(async () => button('Save').click()); await tick()
    expect(step()).toBe('fs-first')
    expect(S()).toMatchObject({ sex: 'female', body: 'female', birthYear: new Date().getFullYear() - 31, heightCm: 165 })
    expect(S().bodyweight[0].w).toBe(64.5)
    act(() => closeTour()); openTour({ kind: 'run', at: null }); await tick()
    expect(step()).toBe('fs-first')
  })
  it('makes the first workout, less what was unticked, and puts it on today', async () => {
    openTour({ kind: 'run', at: 'fs-first' }); await show(<Tour />)
    await act(async () => button('Push').click())
    const rows = () => [...document.querySelectorAll('.tour-pick')]
    const n = rows().length
    await act(async () => rows()[0].click())
    expect(S().routines).toHaveLength(0)
    await act(async () => button('Create workout').click()); await tick()
    expect(S().routines).toHaveLength(1)
    expect(S().routines[0]).toMatchObject({ name: 'Push' }); expect(S().routines[0].ex).toHaveLength(n - 1)
    expect(S().week[new Date().getDay()]).toEqual([S().routines[0].id])
    expect(step()).toBe('fs-week')
  })
  it('someone from another app brings the history in from here, over the tour, and stays to make a routine', async () => {
    openTour({ kind: 'run', at: 'fs-first' }); await show(<><Tour /><Modals /></>)
    const input = document.querySelector('.tour input[type=file]')
    expect(button('Import from another app')).toBeTruthy()
    const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n'
      + '2026-12-01 18:00:00,"Push",45m,"Bench Press (Barbell)",1,60,8,0,0,"","",\n2026-12-08 18:00:00,"Push",45m,"Bench Press (Barbell)",1,62.5,8,0,0,"","",\n'
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([csv], 'strong.csv')] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true }))); await tick(200)
    expect(document.querySelector('.tour').className).toContain('tour-under')
    const go = [...document.querySelectorAll('#modal-root button, .sheet button')].find(b => /^Import/.test(b.textContent))
    await act(async () => go.click()); await tick(400)
    expect(S().workouts).toHaveLength(2)
    expect(step()).toBe('fs-first'); expect(document.querySelector('.tour').className).not.toContain('tour-under')
  })
  it('someone who logs in another gym app is not asked to make a workout here', async () => {
    useStore.setState({ S: { ...S(), gymApp: 'hevy' } })
    openTour({ kind: 'run', at: null }); await show(<Tour />)
    expect(step()).toBe('fs-about')
    const seen = []
    for (let i = 0; i < 5; i++) { seen.push(step()); await act(async () => (button('Next') || button('Done')).click()); await tick() }
    expect(seen).toEqual(['fs-about', 'fs-streak', 'fs-compete', 'fs-ai', 'fs-settings'])
  })
  it('the streak card counts the sessions of another app like its own', async () => {
    const d = isoOf(new Date())
    const card = async activityStreak => {
      const s = { ...S(), activityStreak, activities: { 'ah-1': { d, sport: 'gym', min: 58, src: 'ah', _ts: 1 } } }
      await show(<StreakHero S={s} info={{ current: 1, best: 1, freezes: 0, badges: [] }} tally={{ done: 0, planned: 0 }} />)
      return [document.querySelector('.fs-hero-s').textContent, document.querySelectorAll('.fs-hero-week .done').length]
    }
    expect(await card(true)).toEqual(['1 this week · 1 workout total', 1])
    expect(await card(undefined)).toEqual(['0 this week · 0 workouts total', 0])
  })
  it('someone with routines is shown where they are instead', async () => {
    useStore.setState({ S: { ...S(), routines: [{ id: 'r', name: 'Mine', ex: [] }] } })
    openTour({ kind: 'run', at: 'fs-share' }); await show(<Tour />)
    await act(async () => button('Next').click()); await tick()
    expect(step()).toBe('fs-routines')
  })
})

describe('Connect an AI', () => {
  const row = n => [...document.querySelectorAll('.fs-airow')].find(b => b.textContent.startsWith(n))
  const tap = async n => { await act(async () => row(n).click()); await tick() }
  const allow = async () => { await act(async () => button('Allow').click()); await tick() }
  it('asks first: nothing leaves, and no link is made, before Allow; then never again for that AI', async () => {
    window.open = vi.fn(() => ({ location: { replace: vi.fn() }, close: vi.fn() }))
    await show(<><AiList /><Modals /></>); h.net = []
    await tap('Gemini')
    expect(document.body.textContent).toContain('Send your training to Gemini (Google)?')
    await act(async () => button('Not now').click()); await tick()
    expect(h.net).toEqual([]); expect(window.open).not.toHaveBeenCalled(); expect(linkState().on).toBe(false)
    await tap('Gemini'); await allow()
    expect(h.net.some(([m, u]) => m === 'PUT' && /brief$/.test(u))).toBe(true)
    await tap('Gemini')
    expect(button('Allow')).toBeUndefined(); expect(window.open).toHaveBeenCalledTimes(2)
    await tap('Claude')                                    // another company: asked again
    expect(document.body.textContent).toContain('Send your training to Claude (Anthropic)?')
    await act(async () => button('Not now').click()); await tick()
  })
  it('stopping deletes the copy and forgets the yes; when the connector cannot be told, nothing changes', async () => {
    localStorage.setItem('fs_ai_link', JSON.stringify({ key: 'k'.repeat(43), old: ['o'.repeat(43)], ok: { gemini: 1 } }))
    const net = globalThis.fetch
    globalThis.fetch = vi.fn(async () => { throw new Error('offline') })
    await expect(turnOff()).rejects.toThrow(); expect(linkState().on).toBe(true); expect(mayShare('gemini')).toBe(true)
    globalThis.fetch = net; h.net = []
    await turnOff()
    expect(h.net.filter(([m]) => m === 'DELETE')).toHaveLength(2)
    expect(linkState().on).toBe(false); expect(mayShare('gemini')).toBe(false)
  })
  it('a tap opens the browser on that AI with a one-use code; ChatGPT waits', async () => {
    const tab = { location: { replace: vi.fn() }, close: vi.fn(), opener: 1 }
    window.open = vi.fn(() => tab)
    await show(<><AiList /><Modals /></>)
    expect(row('ChatGPT').disabled).toBe(true); expect(row('ChatGPT').textContent).toContain('Soon')
    await tap('Gemini'); await allow()
    expect(tab.location.replace).toHaveBeenCalledWith(expect.stringMatching(/\/go\?to=gemini&pair=ABCD-2345$/))
    expect(tab.opener).toBeNull()
  })
  it('says Connected for the one that signed in, and ChatGPT opens up when the connector says so', async () => {
    localStorage.setItem('fs_ai_link', JSON.stringify({ key: 'k'.repeat(43) }))
    h.ai = { at: 5, apps: { claude: 5 } }; h.apps = { gemini: true, chatgpt: true, claude: true }
    await show(<AiList />)
    expect(row('Claude').textContent).toContain('Connected')
    expect(row('Gemini').textContent).toContain('Connect'); expect(row('Gemini').textContent).not.toContain('Connected')
    expect(row('ChatGPT').disabled).toBe(false)
  })
  it('closes the empty tab when the connector cannot be reached', async () => {
    const tab = { location: { replace: vi.fn() }, close: vi.fn() }
    window.open = vi.fn(() => tab); globalThis.fetch = vi.fn(async () => { throw new Error('offline') })
    await show(<><AiList /><Modals /></>)
    await tap('Gemini'); await allow()
    expect(tab.close).toHaveBeenCalled(); expect(row('Gemini').textContent).toContain('Connect')
  })
})

// @vitest-environment happy-dom
/* FitSmarter's own tour: starts by itself for someone new, once; its stops and the health one only
   on a phone that has a health store; and the AI rows, one tap each. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const h = vi.hoisted(() => { vi.stubEnv('VITE_STANDALONE', '1'); return { health: 'unsupported', net: [], apps: { gemini: true, chatgpt: false, claude: true }, ai: { at: null, apps: {} } } })
vi.mock('../lib/health-sync.js', async orig => ({ ...(await orig()), healthStatus: async () => ({ status: h.health, platform: 'android' }) }))

import { useStore, DEF } from '../store/useStore.js'
import { FLOWS, FS_STEPS, openTour, closeTour, readTour, tourState } from '../lib/tour.js'
import { offerDue } from '../lib/tour-offer.js'
import Tour, { _setAnchorWait } from '../components/Tour.jsx'
import { AiList } from './AiConnect.jsx'

let root, host, where
function Where() { where = useLocation().pathname; return ['fs-week', 'fs-routines', 'fs-body', 'fs-compete', 'settings-cloud'].map(a => <div key={a} data-tour={a}>{a}</div>) }
const show = async el => { await act(async () => { root.render(<MemoryRouter initialEntries={['/home']}><Where />{el}</MemoryRouter>) }); await tick() }
const tick = (ms = 80) => act(async () => { await new Promise(r => setTimeout(r, ms)) })
const button = l => [...document.querySelectorAll('button')].find(b => b.textContent === l)
const step = () => document.querySelector('.tour')?.dataset.step

beforeEach(() => {
  localStorage.clear(); closeTour(); _setAnchorWait(60)
  h.health = 'unsupported'; h.net = []; h.ai = { at: null, apps: {} }; h.apps = { gemini: true, chatgpt: false, claude: true }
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
    for (let i = 0; i < 7; i++) { seen.push(step() + ' ' + where); await act(async () => (button('Next') || button('Done')).click()); await tick() }
    expect(seen).toEqual(['fs-week /start', 'fs-streak /home', 'fs-routines /plan', 'fs-body /body', 'fs-compete /compete', 'fs-ai /compete', 'fs-settings /settings'])
    expect(tourState()).toBeNull(); expect(where).toBe('/start')
    expect(readTour().done).toBeTruthy(); expect(offerDue()).toBeNull()
  })
  it('Skip counts as seen; one the phone cut off goes on where it was', async () => {
    openTour({ kind: 'run', at: null }); await show(<Tour />)
    await act(async () => button('Next').click()); await tick()
    act(() => closeTour())
    expect(offerDue()).toEqual({ kind: 'run', at: 'fs-streak' })
    act(() => openTour(offerDue())); await tick()
    await act(async () => button('Skip tour').click())
    expect(offerDue()).toBeNull()
  })
  it('has the health stop on a phone with Health Connect', async () => {
    h.health = 'available'
    openTour({ kind: 'run', at: 'fs-health' }); await show(<Tour />)
    expect(document.querySelectorAll('.tour-dots i')).toHaveLength(8)
    expect(document.querySelector('.tour h2').textContent).toBe('Connect Google Health')
    expect(button('Connect')).toBeTruthy()
  })
})

describe('Connect an AI', () => {
  const row = n => [...document.querySelectorAll('.fs-airow')].find(b => b.textContent.startsWith(n))
  it('a tap opens the browser on that AI with a one-use code; ChatGPT waits', async () => {
    const tab = { location: { replace: vi.fn() }, close: vi.fn(), opener: 1 }
    window.open = vi.fn(() => tab)
    await show(<AiList />)
    expect(row('ChatGPT').disabled).toBe(true); expect(row('ChatGPT').textContent).toContain('Soon')
    await act(async () => row('Gemini').click()); await tick()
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
    await show(<AiList />)
    await act(async () => row('Gemini').click()); await tick()
    expect(tab.close).toHaveBeenCalled(); expect(row('Gemini').textContent).toContain('Connect')
  })
})

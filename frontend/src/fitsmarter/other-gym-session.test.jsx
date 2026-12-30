// @vitest-environment happy-dom
// A session Technogym saved through Apple Health: Start says today is done, and its exercises can
// be added to it, which turns it into a workout.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
vi.mock('react-router-dom', async o => ({ ...(await o()), useNavigate: () => () => {} }))
vi.mock('../lib/demo.js', async o => ({ ...(await o()), STANDALONE: true }))
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { activitiesOf } from '../lib/activities.js'
import { finishWorkoutNow, finishWorkoutSheet, logActivityExercises } from '../sheets.jsx'
import { activitySheet } from '../components/ActivitySheet.jsx'
import Home from '../views/Home.jsx'

const roots = []
const mount = async el => { const host = document.body.appendChild(document.createElement('div')), root = createRoot(host); roots.push(root); await act(async () => root.render(el)); return host }
const S = () => useStore.getState().S
let at
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 30, 21, 0))
  at = new Date(2026, 11, 30, 9, 44).getTime()
  useUI.setState({ sheets: [], toasts: [] })
  useStore.setState(s => ({ user: null, S: { ...s.S, active: null, routines: [], workouts: [], week: {}, dayPlan: {}, weighIn: false, activityStreak: true,
    activities: { ah1: { d: todayISO(), sport: 'gym', min: 60, at, kcal: 420, src: 'ah', _ts: 1 } } } }))
})
afterEach(async () => { await act(async () => roots.splice(0).forEach(r => r.unmount())); document.body.innerHTML = ''; vi.useRealTimers() })

describe('a session from another gym app', () => {
  it('makes today done on Start, with the way to add its exercises', async () => {
    const host = await mount(<Home part="start" />), card = host.querySelector('.fs-nx.today')
    expect(card.textContent).not.toContain('Rest day')
    expect(card.textContent).toContain('Gym')
    expect(card.textContent).toContain('Add the exercises')
  })
  it('leaves a planned day on offer', async () => {
    const r = [{ id: 'r1', name: 'Push', ex: [{ id: '0025' }] }]
    useStore.setState(s => ({ S: { ...s.S, routines: r, week: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, ['r1']])) } }))
    const card = (await mount(<Home part="start" />)).querySelector('.fs-nx.today')
    expect(card.textContent).toContain('Push')
    expect(card.textContent).not.toContain('Add the exercises')
  })
  it('opens at its own time and length, and becomes one workout when saved', async () => {
    activitySheet({ id: 'ah1' })
    const host = await mount(useUI.getState().sheets.at(-1).render(() => {}))
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Add the exercises')).click())
    expect(S().active).toMatchObject({ d: todayISO(), start: at, name: 'Gym', backfill: { durationMin: 60, activityId: 'ah1' } })
    expect(activitiesOf(S())).toHaveLength(1)   // still there until it is saved
    // Nothing ticked: not saved over the session.
    const n = useUI.getState().sheets.length
    finishWorkoutSheet(); expect(useUI.getState().sheets).toHaveLength(n)
    useStore.getState().update(s => { s.active.entries = [{ id: '0025', sets: [{ w: 60, r: 8, done: true }] }] })
    await act(async () => finishWorkoutNow())
    expect(S().active).toBeNull()
    expect(activitiesOf(S())).toHaveLength(0)
    expect(S().workouts).toHaveLength(1)
    expect(S().workouts[0]).toMatchObject({ start: at, end: at + 60 * 60e3, activity: { id: 'ah1', src: 'ah', kcal: 420 } })
  })
  it('stays as it is when the exercises are discarded, and waits for a running workout', () => {
    logActivityExercises('ah1')
    expect(logActivityExercises('ah1')).toBe(false)
    useStore.getState().update(s => { s.active = null })
    expect(activitiesOf(S())).toHaveLength(1)
  })
})

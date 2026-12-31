// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const health = vi.hoisted(() => ({ status: 'available', ok: true }))
vi.mock('../lib/demo.js', async o => ({ ...(await o()), STANDALONE: true }))
vi.mock('../lib/health-sync.js', async o => ({ ...(await o()), healthStatus: async () => ({ status: health.status, platform: 'android' }), enableRead: async () => ({ ok: health.ok }) }))
import { progressOf } from './ExerciseProgress.jsx'
import { GymAppStep } from './GymApp.jsx'
import { weekOf } from './MuscleWeek.jsx'
import { nearest } from './ExerciseWheel.jsx'
import { STEPS } from '../lib/onboarding-perms.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mount = async el => { const host = document.body.appendChild(document.createElement('div')), root = createRoot(host); await act(async () => root.render(el)); return host }
const button = (h, text) => [...h.querySelectorAll('button')].find(b => b.textContent.includes(text))

describe('Exercise progress in one look', () => {
  it('compares the last session with the first; less is better on an assistance machine', () => {
    const p = [{ y: 40, d: '2026-11-17' }, { y: 38, d: '2026-11-20' }, { y: 42.5, d: '2026-12-01' }]
    expect(progressOf(p)).toEqual({ diff: 2.5, better: true, since: '2026-11-17' })
    expect(progressOf(p, true).better).toBe(false)
    expect(progressOf(p.slice(0, 1))).toBeNull()
  })
})

describe('another gym app, asked in the first start', () => {
  beforeEach(() => { health.status = 'available'; health.ok = true; useStore.getState().update(s => { s.gymApp = false }) })
  const state = () => STEPS.find(s => s.id === 'gymApp').state()
  it('is asked only on a phone that can bring the sessions in, and once chosen no more', async () => {
    expect(await state()).toBe('prompt')
    health.status = 'unsupported'; expect(await state()).toBe('unsupported')
    health.status = 'available'; useStore.getState().update(s => { s.gymApp = 'technogym' }); expect(await state()).toBe('granted')
  })
  it('goes on with FitSmarter, or picks Technogym and goes on when it is allowed', async () => {
    const next = vi.fn(), host = await mount(<GymAppStep next={next} />)
    await act(async () => button(host, 'In FitSmarter').click())
    expect(next).toHaveBeenCalledTimes(1)
    const open = vi.spyOn(useUI.getState(), 'openSheet')
    const pick = async () => {
      await act(async () => button(host, 'In another gym app').click())
      const sheet = await mount(open.mock.calls.at(-1)[0](() => {}))
      await act(async () => [...sheet.querySelectorAll('.item')].find(i => i.textContent.includes('Technogym')).click())
    }
    health.ok = false; await pick()
    expect(next).toHaveBeenCalledTimes(1); expect(useStore.getState().S.gymApp).toBeFalsy()
    health.ok = true; await pick()
    expect(next).toHaveBeenCalledTimes(2); expect(useStore.getState().S.gymApp).toBe('technogym')
    expect(useStore.getState().S.activityStreak).toBe(true)   // or the streak would stay at 0
  })
})

describe('the week\'s muscles and the exercise roulette', () => {
  it('says done, started or to do against the plan, what is left first', () => {
    const r = weekOf({ chest: 9, biceps: 2, calves: 3 }, { chest: 10, biceps: 8, quadriceps: 6 })
    expect(r.map(x => [x.m, x.state])).toEqual([['biceps', 'part'], ['quadriceps', 'todo'], ['chest', 'done'], ['calves', 'done']])
    expect(weekOf()).toEqual([])
  })
  it('the picture nearest the middle wins', () => {
    expect(nearest([{ left: 0, width: 100 }, { left: 100, width: 100 }, { left: 200, width: 100 }], 160)).toBe(1)
  })
})

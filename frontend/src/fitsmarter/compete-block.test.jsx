// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useUI } from '../store/useUI.js'
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) })
const POSTS = [
  { id: 'p1', uid: 'u2', name: 'Bob', start: Date.now() - 3600e3, durationS: 3000, sets: 12, volume: 4000, points: 40, unit: 'kg', title: 'Legs', lifts: [], kudos: [] },
  { id: 'p2', uid: 'u1', name: 'Ana', start: Date.now() - 7200e3, durationS: 2400, sets: 10, volume: 3000, points: 30, unit: 'kg', title: 'Push', lifts: [], kudos: [] },
]
vi.mock('./compete.js', async o => {
  const real = await o()
  const user = { uid: 'u1', displayName: 'Ana', providerData: [{ providerId: 'google.com' }] }
  return { ...real, watchUser: async cb => { cb(user); return () => {} }, getConsent: async () => ({ v: 1, at: 0 }),
    saveProfile: async () => {}, watchGroups: async (uid, cb) => { cb([{ id: 'G', name: 'Crew', members: ['u1', 'u2'] }]); return () => {} },
    watchFeed: async (g, s, cb) => { cb(POSTS); return () => {} }, syncWorkouts: async () => 0,
    profilesOf: async () => ({ u1: { uid: 'u1', name: 'Ana' }, u2: { uid: 'u2', name: 'Bob' } }) }
})
import Compete from './Compete.jsx'

describe('report and block in the friends feed', () => {
  it('offers report and block on other people’s posts only, and blocking hides them everywhere', async () => {
    localStorage.clear()
    let sheet = null
    useUI.setState({ openSheet: f => { sheet = f } })
    const div = document.createElement('div'); document.body.append(div)
    await act(async () => { createRoot(div).render(<Compete />) })
    await flush()
    const more = [...div.querySelectorAll('.fs-more')]
    expect(more).toHaveLength(1)                         // Bob's post, not my own
    expect(div.querySelector('.fs-board').textContent).toContain('Bob')
    await act(async () => { more[0].click() })
    const sd = document.createElement('div'); document.body.append(sd)
    await act(async () => { createRoot(sd).render(sheet(() => {})) })
    const report = [...sd.querySelectorAll('a')].find(a => a.textContent === 'Report this post')
    expect(report.getAttribute('href')).toMatch(/^mailto:.*post%3A%20p1/)
    await act(async () => { [...sd.querySelectorAll('button')].find(b => b.textContent === 'Block Bob').click() })
    await flush()
    expect(div.querySelectorAll('.fs-more')).toHaveLength(0)
    expect(div.querySelector('.fs-feed').textContent).not.toContain('Legs')
    expect(div.querySelector('.fs-board').textContent).not.toContain('Bob')
    expect(div.querySelector('.fs-blocked').textContent).toContain('Bob')
    await act(async () => { [...div.querySelectorAll('.fs-blocked button')][0].click() })
    expect(div.querySelector('.fs-feed').textContent).toContain('Legs')
  })
})

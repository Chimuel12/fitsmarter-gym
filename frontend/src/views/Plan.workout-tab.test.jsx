// @vitest-environment happy-dom
// FitSmarter: the Workout tab (Plan.jsx WorkoutHub). Start empty, New routine and Explore up top,
// then the routines as cards under "My routines" and their folders, each card with its exercises,
// its days and a Start button.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import Plan from './Plan.jsx'
import { startFlow, menuSheet } from '../sheets.jsx'
import { startOrPreview } from '../components/StartSheets.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
vi.mock('../sheets.jsx', () => ({
  dayAssignSheet: vi.fn(), starterPlanSheet: vi.fn(), confirmSheet: vi.fn(), menuSheet: vi.fn(), startFlow: vi.fn(),
  planHasRoutines: () => true, exportPlanFile: vi.fn(), printWholePlan: vi.fn(), importPlanFile: vi.fn(),
}))
vi.mock('../components/StartSheets.jsx', () => ({ startOrPreview: vi.fn() }))

const routine = (id, name, folder, ex = [{ id: '0025' }]) => ({ id, name, emoji: null, ex, ...(folder ? { folder } : {}) })
let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear(); nav.mockClear(); startFlow.mockClear(); startOrPreview.mockClear(); menuSheet.mockClear()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  useStore.setState(s => ({ S: { ...s.S, routines: [routine('a', 'Push A', 'Block 2'), routine('b', 'Back'), routine('c', 'Empty', null, [])], week: { 1: ['b'], 4: ['b'] }, dayPlan: {} }, user: null }))
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const mount = () => act(() => root.render(<Plan />))
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const btn = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const card = name => [...host.querySelectorAll('.fs-rcard')].find(c => c.querySelector('.fs-rname').textContent === name)

describe('the Workout tab', () => {
  it('lists the loose routines under My routines, then each folder', () => {
    mount()
    expect([...host.querySelectorAll('.fs-fold')].map(b => b.textContent)).toEqual(['My routines (2)', 'Block 2 (1)'])
    expect([...host.querySelectorAll('.fs-rname')].map(e => e.textContent)).toEqual(['Back', 'Empty', 'Push A'])
  })

  it('shows a routine’s weekdays, and starts it from its card', () => {
    mount()
    expect(card('Back').querySelector('.fs-rtags').textContent).toBe('Mo · Th')
    click(card('Back').querySelector('.fs-rstart'))
    expect(startOrPreview).toHaveBeenCalledWith(['b'])
  })

  it('cannot start a routine with no exercises', () => {
    mount()
    expect(card('Empty').querySelector('.fs-rstart').disabled).toBe(true)
  })

  it('starts an empty workout, and opens Explore', () => {
    mount()
    click(btn('Start empty workout'))
    expect(startFlow).toHaveBeenCalledWith([])
    click(btn('Explore'))
    expect(nav).toHaveBeenCalledWith('/plan/explore')
  })

  it('folds a folder away and remembers it', () => {
    mount()
    const fold = [...host.querySelectorAll('.fs-fold')].find(b => b.textContent.startsWith('Block 2'))
    click(fold)
    expect(card('Push A')).toBeUndefined()
    act(() => root.unmount()); root = createRoot(host); mount()
    expect(card('Push A')).toBeUndefined()
  })

  it('holding a card edits, duplicates, moves and deletes the routine', () => {
    mount()
    expect(card('Back').querySelector('.fs-rmore')).toBeNull()
    act(() => { card('Back').querySelector('.fs-rtop').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })) })
    expect(menuSheet.mock.calls.at(-1)[0].items.map(i => i.label)).toEqual(['Edit routine', 'Duplicate', 'Move to folder', 'Delete routine'])
  })
})

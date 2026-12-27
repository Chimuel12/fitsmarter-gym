// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
vi.mock('../lib/demo.js', async o => ({ ...(await o()), STANDALONE: true }))
import SaveWorkout from './SaveWorkout.jsx'
import { cardsOf, shareText } from './share-cards.js'
import { useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const model = { title: 'Back', date: 'Sat', stats: [{ id: 'duration', value: '45 min' }, { id: 'volume', value: '3,780 kg' }, { id: 'sets', value: '4' }], lifts: [{ name: 'Pull Up', sets: 4, best: '12 reps', pr: false }], levels: {}, streak: 1 }

describe('finishing a workout', () => {
  it('step one hands over the name, the note and a corrected date, and saves nothing by itself', async () => {
    useStore.getState().update(s => { s.active = { id: 'a', d: '2026-12-20', start: new Date('2026-12-20T18:00').getTime(), name: 'Pull', entries: [] } })
    const onSave = vi.fn(), host = document.body.appendChild(document.createElement('div'))
    await act(async () => createRoot(host).render(<SaveWorkout stats={{ duration: '1', volume: '2', sets: '3', left: 1 }} close={() => {}} onSave={onSave} onDiscard={() => {}} />))
    expect(host.textContent).toContain('Sets not checked off: 1')
    const type = (el, v) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })
    await type(host.querySelector('.fs-save-name input'), ' Back ')
    await type(host.querySelector('textarea'), 'Good one')
    await type(host.querySelector('input[type=datetime-local]'), '2026-12-19T17:30')
    expect(useStore.getState().S.active.name).toBe('Pull')
    await act(async () => host.querySelector('.fs-savebtn').click())
    expect(onSave).toHaveBeenCalledWith({ name: 'Back', note: 'Good one', media: [], date: '2026-12-19', time: '17:30' })
  })
  it('shows only the cards with something on them, and copies the workout as text', () => {
    expect(cardsOf(model, { kg: 3780 })).toEqual(['lifts', 'stats', 'body', 'volume'])
    expect(cardsOf({ ...model, levels: null, streak: 3, lifts: [{ ...model.lifts[0], pr: true }] })).toEqual(['lifts', 'stats', 'records', 'streak'])
    expect(shareText(model)).toBe('Back\n45 min · 3,780 kg · 4 sets\n\n4x Pull Up (12 reps)\n\nFitSmarter')
  })
})

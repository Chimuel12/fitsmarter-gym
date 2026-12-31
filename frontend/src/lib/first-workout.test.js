import { describe, expect, it } from 'vitest'
import { FIRST_KINDS, addFirstWorkout, firstWorkout } from './first-workout.js'
import { EXIDX } from './exercises.js'

const blank = () => ({ routines: [], week: {} })

describe('the first workout', () => {
  it('has real exercises for every choice, and nothing for an unknown one', () => {
    for (const k of FIRST_KINDS) {
      const r = firstWorkout(k)
      expect(r.ex.length, k).toBeGreaterThan(2)
      expect(r.ex.every(e => EXIDX[e.id] && e.sets > 0), k).toBe(true)
    }
    expect(firstWorkout('nope')).toBeNull()
  })
  it('the one for home needs no equipment', () => {
    expect(firstWorkout('home').ex.every(e => EXIDX[e.id].eq === 'body weight')).toBe(true)
  })
  it('saves what is left ticked, on today', () => {
    const s = blank(), r = firstWorkout('push')
    expect(addFirstWorkout(s, r, { name: 'Empuje', off: [r.ex[0].id], day: 3 })).toBe(true)
    expect(s.routines).toHaveLength(1)
    expect(s.routines[0]).toMatchObject({ id: r.id, name: 'Empuje' })
    expect(s.routines[0].ex.map(e => e.id)).toEqual(r.ex.slice(1).map(e => e.id))
    expect(s.week).toEqual({ 3: [r.id] })
  })
  it('leaves a day that already has a workout alone, but not one whose routine is gone', () => {
    const s = { routines: [{ id: 'mine', ex: [] }], week: { 3: ['mine'], 4: ['gone'] } }
    addFirstWorkout(s, firstWorkout('full'), { name: 'a', day: 3 })
    expect(s.week[3]).toEqual(['mine'])
    const b = firstWorkout('legs')
    addFirstWorkout(s, b, { name: 'b', day: 4 })
    expect(s.week[4]).toEqual([b.id])
  })
  it('changes nothing with everything unticked', () => {
    const s = blank(), r = firstWorkout('full')
    expect(addFirstWorkout(s, r, { name: 'x', off: r.ex.map(e => e.id), day: 1 })).toBe(false)
    expect(s).toEqual(blank())
  })
})

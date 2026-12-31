// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { HEIGHT_KEY, aboutKnown, readAbout, saveAbout } from './about-you.js'

beforeEach(() => localStorage.clear())
const NOW = new Date(2026, 11, 30, 9, 5)

describe('about you', () => {
  it('reads kilos and centimetres, a comma included', () => {
    expect(readAbout({ age: '31', weight: '72,5', cm: '178', sex: 'female' })).toEqual({ ok: { age: 31, weight: 72.5, cm: 178, sex: 'female' }, bad: [] })
  })
  it('reads pounds, feet and inches', () => {
    expect(readAbout({ weight: '160', ft: '5', inch: '11' }, 'lb')).toEqual({ ok: { weight: 160, cm: 180 }, bad: [] })
    expect(readAbout({ ft: '6' }, 'lb').ok).toEqual({ cm: 183 })
    expect(readAbout({ ft: '5', inch: '14' }, 'lb').bad).toEqual(['height'])
  })
  it('a blank is skipped, a number that cannot be is named', () => {
    expect(readAbout({ age: '', weight: ' ', cm: undefined })).toEqual({ ok: {}, bad: [] })
    expect(readAbout({ age: '7', weight: '5', cm: '17' }).bad).toEqual(['age', 'weight', 'height'])
    expect(readAbout({ age: 'x' }).bad).toEqual(['age'])
  })
  it('saves all four where the app reads them, and then there is nothing left to ask', () => {
    const s = { bodyweight: [] }
    expect(aboutKnown(s)).toBe(false)
    saveAbout(s, { age: 31, weight: 72.5, cm: 178, sex: 'female' }, NOW)
    expect(s).toMatchObject({ sex: 'female', body: 'female', birthYear: 1995, heightCm: 178 })
    expect(s.bodyweight).toHaveLength(1)
    expect(s.bodyweight[0]).toMatchObject({ d: '2026-12-30', w: 72.5 })
    expect(localStorage.getItem(HEIGHT_KEY)).toBe('178')
    expect(aboutKnown(s)).toBe(true)
  })
  it('what was left blank stays as it was', () => {
    const s = { bodyweight: [], birthYear: 1990, body: 'male' }
    saveAbout(s, { cm: 170 }, NOW)
    expect(s).toEqual({ bodyweight: [], birthYear: 1990, body: 'male', heightCm: 170 })
  })
})

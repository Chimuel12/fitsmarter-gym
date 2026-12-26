// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { question } from './JumpSheet.jsx'
describe('the unusual-number question', () => {
  it('says the number the way it was typed', () => {
    expect(question({ f: 'r', typed: 80 }, { kind: 'bw', base: 0 }, 'kg')).toMatchObject({ value: '80', after: 'reps?' })
    expect(question({ f: 'w', typed: 220 }, { kind: 'side', base: 20 }, 'kg')).toMatchObject({ value: '100 kg', after: 'per side?' })
    expect(question({ f: 'w', typed: 90 }, { kind: 'stack', base: 0 }, 'lb')).toMatchObject({ value: '90 lb', after: '?' })
  })
})

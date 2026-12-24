import { describe, it, expect } from 'vitest'
import { aiBrief, healthLines, parseInbox, applyAiRequests, inboxAfter, INBOX_EXAMPLE } from './ai-link.js'

const NOW = new Date('2026-12-11T20:00:00').getTime()
const base = () => ({ unit: 'kg', workouts: [], routines: [], week: {}, bodyweight: [], customEx: [] })

describe('AI link', () => {
  it('applies the example requests and the brief reads them back', () => {
    const S = base()
    const res = applyAiRequests(S, INBOX_EXAMPLE.requests, { now: NOW })
    expect(res.map(r => [r.type, r.ok])).toEqual([['log_workout', true], ['create_routine', true], ['update_routine', true], ['weigh_in', true], ['add_exercise_today', true]])
    expect(S.workouts).toHaveLength(1)
    expect(S.routines[0].name).toBe('Legs')
    expect(S.routines[0].ex).toHaveLength(3)
    const md = aiBrief(S, { now: NOW })
    expect(md).toContain('### Legs (monday, thursday)')
    expect(md).toContain('2026-12-11: Push day')
    expect(md).toContain('- 2026-12-11: 80.2 kg')
    expect(md).toContain('"requests"')
  })
  it('says what it could not do and changes nothing for it', () => {
    const S = base()
    const res = applyAiRequests(S, [{ type: 'update_routine', routine: 'Nope', name: 'X' }, { type: 'dance' }], { now: NOW })
    expect(res.every(r => !r.ok)).toBe(true)
    expect(S.routines).toEqual([])
  })
  it('reads a pasted inbox in its usual shapes', () => {
    expect(parseInbox('```json\n{"requests":[{"type":"weigh_in","weight":80}]}\n```').requests).toHaveLength(1)
    expect(parseInbox('[{"type":"weigh_in","weight":80}]').requests).toHaveLength(1)
    expect(parseInbox('{"type":"weigh_in","weight":80}').requests).toHaveLength(1)
    expect(parseInbox('hello').error).toBeTruthy()
    expect(parseInbox('').requests).toEqual([])
    expect(JSON.parse(inboxAfter([{ type: 'x', ok: true, said: 'y' }], { now: NOW })).requests).toEqual([])
  })
})

describe('add an exercise to today', () => {
  it('goes into the workout in progress', () => {
    const S = { ...base(), active: { id: 'a1', d: '2026-12-11', start: NOW - 600e3, cur: 0, entries: [] } }
    const [r] = applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Sled hack squat', sets: 4, reps: 8, weight: 60 }], { now: NOW })
    expect(r.ok).toBe(true)
    expect(S.active.entries).toHaveLength(1)
    expect(S.active.entries[0].sets.filter(s => !s.warmup).length).toBeGreaterThanOrEqual(4)
  })
  it('waits for today\'s workout when none is running, and only today', async () => {
    const { takeTodayAdds } = await import('./ai-link.js')
    const S = base()
    const [r] = applyAiRequests(S, [{ type: 'add_exercise_today', exercise: 'Sled hack squat' }], { now: NOW })
    expect(r).toMatchObject({ ok: true })
    expect(S.aiToday.add).toHaveLength(1)
    S.active = { id: 'a2', d: '2026-12-11', start: NOW, cur: 0, entries: [] }
    expect(takeTodayAdds(S, { now: NOW })).toBe(1)
    expect(S.active.entries).toHaveLength(1)
    expect(S.aiToday).toBeUndefined()
    const T = base(); applyAiRequests(T, [{ type: 'add_exercise_today', exercise: 'Sled hack squat' }], { now: NOW })
    T.active = { id: 'a3', d: '2026-12-12', start: NOW + 86400e3, cur: 0, entries: [] }
    expect(takeTodayAdds(T, { now: NOW + 86400e3 })).toBe(0)
  })
  it('asks back when the name is unclear', () => {
    const [r] = applyAiRequests(base(), [{ type: 'add_exercise_today', exercise: 'Zzzz lift' }], { now: NOW })
    expect(r.ok).toBe(false)
  })
})

describe('healthLines: the Health part of the summary', () => {
  const S = { modules: { health: true }, dayForm: { '2026-12-20': { sleep: 4, energy: 3, sore: 2, stress: 1, _ts: 1 }, '2026-12-22': { sleep: 2, energy: 2, _ts: 2 } } }
  const vitals = { days: { '2026-12-22': { sleepMin: 432, rhr: 57.6, hrv: 44.2, steps: 8231 }, '2026-12-21': { steps: 3000 } } }
  it('lists the check-ins newest first, then the phone vitals', () => {
    const l = healthLines(S, vitals)
    expect(l[0]).toMatch(/^Daily check-ins/)
    expect(l[1]).toMatch(/^- 2026-12-22: sleep 2, energy 2/)
    expect(l[2]).toBe('- 2026-12-20: sleep 4, energy 3, soreness 2, stress 1 (form 4/5)')
    expect(l).toContain('- 2026-12-22: slept 7.2 h, resting pulse 58 bpm, HRV 44 ms, 8231 steps')
    expect(l).toContain('- 2026-12-21: 3000 steps')
  })
  it('says nothing with the Health module off or no data', () => {
    expect(healthLines({ ...S, modules: { health: false } }, vitals)).toEqual([])
    expect(healthLines({ modules: { health: true } }, null)).toEqual([])
  })
  it('lands in the summary under ## Health', () => {
    expect(aiBrief(S, { vitals })).toContain('## Health')
  })
})

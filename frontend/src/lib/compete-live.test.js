import { describe, it, expect } from 'vitest'
import { newToken, tokenToUuid, uuidToToken, qrText, secretOfQr, newQrSecret, pairSecret, closestPeer, sessionOf, seal, unseal, summaryOf, readSummary, compareRows, scoreOf, clock, CLOSE_RSSI } from './compete-live.js'

describe('finding the phone held against this one', () => {
  it('writes a token into a service UUID and reads it back, ignoring other UUIDs', () => {
    const t = newToken()
    const u = tokenToUuid(t)
    expect(u).toMatch(/^f17c0de5-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(uuidToToken(u.toUpperCase())).toBe(t)
    expect(uuidToToken('0000180d-0000-1000-8000-00805f9b34fb')).toBeNull()
  })
  it('needs a strong signal twice, recently, and picks the strongest', () => {
    const now = 10000, a = 'a'.repeat(24), b = 'b'.repeat(24)
    expect(closestPeer([{ token: a, rssi: -40, at: now }], now)).toBeNull()
    expect(closestPeer([{ token: a, rssi: -80, at: now }, { token: a, rssi: -82, at: now }], now)).toBeNull()
    expect(closestPeer([{ token: a, rssi: -60, at: now }, { token: a, rssi: -64, at: now }], now)).toBe(a)   // a phone in a case
    expect(closestPeer([{ token: a, rssi: -50, at: now }, { token: a, rssi: -50, at: now }, { token: b, rssi: -52, at: now }], now)).toBeNull()   // two alike: neither
    expect(closestPeer([{ token: a, rssi: -40, at: now - 5000 }, { token: a, rssi: -40, at: now - 4000 }], now)).toBeNull()
    expect(closestPeer([{ token: a, rssi: CLOSE_RSSI, at: now }, { token: a, rssi: -45, at: now }, { token: b, rssi: -30, at: now }, { token: b, rssi: -31, at: now }], now)).toBe(b)
  })
  it('makes the same secret on both phones and reads a QR code back', () => {
    const a = newToken(), b = newToken()
    expect(pairSecret(a, b)).toBe(pairSecret(b, a))
    const s = newQrSecret()
    expect(secretOfQr(qrText(s))).toBe(s)
    expect(secretOfQr('https://example.com')).toBeNull()
  })
})

describe('the sealed room', () => {
  it('derives the same room and key on both sides; another secret cannot read it', async () => {
    const secret = pairSecret(newToken(), newToken())
    const one = await sessionOf(secret), two = await sessionOf(secret)
    expect(one.room).toBe(two.room)
    const box = await seal(one.key, { hi: 'Ana' })
    expect(box).not.toContain('Ana')
    expect(await unseal(two.key, box)).toEqual({ hi: 'Ana' })
    const other = await sessionOf(newQrSecret())
    await expect(unseal(other.key, box)).rejects.toBeTruthy()
  })
})

describe('the numbers', () => {
  const today = '2026-12-14'
  const S = {
    unit: 'lb',
    workouts: [
      { d: '2026-12-14', start: 0, end: 45 * 60000, vol: 1000, entries: [{ id: '0025', sets: [{ w: 225, r: 1, done: true }] }] },
      { d: '2026-11-20', start: 0, end: 30 * 60000, vol: 500 },
      { d: '2026-08-01', vol: 9999 },
    ],
    activities: { i1: { d: '2026-12-12', sport: 'gym', min: 50, kcal: 400, src: 'import' }, i2: { d: '2026-12-10', sport: 'run', min: 20, src: 'manual' }, hc_1: { d: '2026-12-13', sport: 'gym', min: 70, kcal: 900, src: 'hc' }, ah_1: { d: '2026-12-13', sport: 'gym', min: 70, kcal: 900, src: 'ah' } },
  }
  it('counts this week, 30 days and imported gym sessions, in kg, nothing from Health Connect', () => {
    const m = summaryOf(S, '  Paolo  ', today)
    expect(m.name).toBe('Paolo')
    expect(m.week).toBe(1)          // Monday's workout; Saturday's session was last week
    expect(m.month).toBe(3)         // two workouts and the gym session; the run is not a workout
    expect(m.min).toBe(45 + 30 + 50 + 20)
    expect(m.kcal).toBe(400)
    expect(m.lifts.bench).toBeCloseTo(102.1, 1)
  })
  it('reads another phone\'s numbers defensively', () => {
    expect(readSummary({ v: 2 })).toBeNull()
    const r = readSummary({ v: 1, name: 'x'.repeat(50), week: -3, month: 'a', min: 1e12, vol: 10, streak: 2, kcal: NaN, lifts: { bench: 100, curl: 50 } })
    expect(r.name).toHaveLength(24)
    expect([r.week, r.month, r.min, r.kcal]).toEqual([0, 0, 30 * 24 * 60, 0])
    expect(r.lifts).toEqual({ bench: 100 })
  })
  it('compares row by row, a lift only when both have it, and keeps the score', () => {
    const me = { week: 3, month: 10, min: 400, vol: 0, streak: 4, kcal: 0, lifts: { bench: 100, squat: 140 } }
    const them = { week: 2, month: 10, min: 500, vol: 0, streak: 4, kcal: 0, lifts: { bench: 90 } }
    const rows = compareRows(me, them)
    expect(rows.map(r => r.key)).toEqual(['week', 'month', 'min', 'streak', 'bench'])
    expect(rows.map(r => r.win)).toEqual(['me', 'tie', 'them', 'tie', 'me'])
    expect(scoreOf(rows)).toEqual({ me: 2, them: 1 })
    expect(clock(299001)).toBe('5:00')
    expect(clock(61000)).toBe('1:01')
  })
})

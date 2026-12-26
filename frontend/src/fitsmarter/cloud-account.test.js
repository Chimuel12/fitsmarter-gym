// @vitest-environment happy-dom
// Changing the account: always the picker, never the account used before without asking.
import { describe, it, expect, beforeEach, vi } from 'vitest'
const h = vi.hoisted(() => ({ android: true, auth: { currentUser: { email: 'old@x.com' } }, G: null }))
vi.mock('./compete.js', () => ({ signInGoogle: vi.fn(), sdk: async () => ({ auth: h.auth }), within: p => p, GOOGLE_WEB_CLIENT: 'client-id' }))
vi.mock('../lib/mobile.js', async o => ({ ...(await o()), isAndroid: async () => h.android }))
vi.mock('@capacitor/core', async o => ({ ...(await o()), registerPlugin: () => h.G }))
h.G = { signIn: vi.fn(), authorize: vi.fn(), addListener: async () => ({ remove() {} }) }
import { connectCloud, disconnectCloud, readCfg, syncNow, cloudState } from './cloud.js'
import { connectCalendar, disconnectCalendar, readCal, syncCalendar } from './calendar-sync.js'
import { emailOf, forget } from './cloud-google.js'

const idToken = email => 'h.' + btoa(JSON.stringify({ email })) + '.s'
let calls
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); forget(); calls = []
  h.G.signIn.mockReset(); h.G.authorize.mockReset()
  h.G.authorize.mockImplementation(async ({ email }) => ({ accessToken: 'key:' + email }))
  let n = 0
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const u = new URL(url), m = o.method || 'GET', who = String(o.headers.Authorization).replace('Bearer key:', ''), ok = b => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) })
    calls.push(`${m} ${u.pathname} ${who}`)
    if (u.pathname.endsWith('/about')) return ok({ user: { emailAddress: who } })
    if (u.pathname.endsWith('/files') && m === 'GET') return ok({ files: [] })
    if (m === 'DELETE') return { ok: true, status: 204, json: async () => ({}) }
    return ok({ id: who + '-' + ++n })
  })
})

describe('the account', () => {
  it('reads the email of an ID token', () => { expect(emailOf(idToken('a@b.c'))).toBe('a@b.c'); expect(emailOf('x')).toBe('') })

  it('Drive: the picker opens on every connection and the chosen account is used, then kept', async () => {
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('one@x.com') })
    await connectCloud('google')
    expect(readCfg()).toMatchObject({ on: true, email: 'one@x.com' })
    const file = readCfg().fileId
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('two@x.com') })
    await connectCloud('google')
    expect(readCfg()).toMatchObject({ on: true, email: 'two@x.com' })
    expect(readCfg().fileId).not.toBe(file)
    forget(); await syncNow()
    expect(h.G.authorize.mock.calls.at(-1)[0]).toMatchObject({ email: 'two@x.com', interactive: false })
    disconnectCloud()
    expect(cloudState().log).toEqual([])
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('one@x.com') })
    await connectCloud('google')
    expect(readCfg().email).toBe('one@x.com')
    expect(h.G.signIn).toHaveBeenCalledTimes(3)
  })

  it('Drive: closing the picker, or a picker that fails, keeps the connection there was', async () => {
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('one@x.com') })
    await connectCloud('google')
    const before = readCfg()
    h.G.signIn.mockRejectedValueOnce(Object.assign(new Error('closed'), { code: 'cancelled' }))
    await expect(connectCloud('google')).rejects.toMatchObject({ code: 'cancelled' })
    h.G.signIn.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'failed' }))
    await expect(connectCloud('google')).rejects.toMatchObject({ code: 'failed' })
    expect(readCfg()).toEqual(before)
    await syncNow(); expect(readCfg().email).toBe('one@x.com')
  })

  it('calendar: changes the account and takes its events out of the old one', async () => {
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('one@x.com') })
    await connectCalendar('google')
    expect(readCal()).toMatchObject({ on: true, email: 'one@x.com' })
    localStorage.setItem('fs_calendar', JSON.stringify({ ...readCal(), sent: { a: { id: 'ev1', hash: 'h', date: '2020-01-01' } } }))
    h.G.signIn.mockResolvedValueOnce({ idToken: idToken('two@x.com') })
    await connectCalendar('google')
    expect(readCal()).toMatchObject({ on: true, email: 'two@x.com' })
    expect(calls.some(c => c.startsWith('DELETE') && c.endsWith('/ev1 one@x.com'))).toBe(true)
    expect(calls.some(c => c.startsWith('DELETE') && c.endsWith('two@x.com'))).toBe(false)
    await syncCalendar()
    await disconnectCalendar({ clear: true })
    expect(readCal().on).toBeUndefined()
  })
})

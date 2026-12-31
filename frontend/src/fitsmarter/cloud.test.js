// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
vi.mock('./compete.js', () => ({ within: p => p, signInGoogle: vi.fn(), sdk: vi.fn(), GOOGLE_WEB_CLIENT: 'client-id' }))
vi.mock('../lib/mobile.js', async o => ({ ...(await o()), isAndroid: async () => false }))
import { useStore } from '../store/useStore.js'
import { syncNow, readCfg, syncOnOpen, disconnectCloud, cloudState, PROVIDERS } from './cloud.js'
import { token as driveToken, friendly } from './cloud-google.js'

// A tiny Google Drive: files by id, with the calls drive.js makes.
function fakeDrive() {
  const files = {}
  let n = 0
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const u = new URL(url), m = o.method || 'GET', ok = b => ({ ok: true, status: 200, json: async () => b, text: async () => (typeof b === 'string' ? b : JSON.stringify(b)) })
    if (u.pathname.endsWith('/files') && m === 'GET') { const tag = /value='(\w+)'/.exec(u.searchParams.get('q'))?.[1]; return ok({ files: Object.values(files).filter(f => f.app === tag).map(f => ({ id: f.id, parents: f.parents })) }) }
    if (u.pathname.endsWith('/files') && m === 'POST' && !u.pathname.includes('upload')) { const meta = JSON.parse(o.body); const id = 'F' + ++n; files[id] = { id, ...meta, app: meta.appProperties?.fitsmarter }; return ok({ id, name: meta.name }) }
    if (u.pathname.includes('/upload/') && m === 'POST') { const [, metaPart, bodyPart] = o.body.split(/--fs\w+\r\n/); const meta = JSON.parse(metaPart.split('\r\n\r\n')[1]); const id = 'F' + ++n; files[id] = { id, ...meta, app: meta.appProperties?.fitsmarter, body: bodyPart.split('\r\n\r\n')[1].split('\r\n--')[0] }; return ok({ id, parents: meta.parents }) }
    const id = u.pathname.split('/').pop()
    if (u.pathname.includes('/upload/') && m === 'PATCH') { files[id].body = o.body; return ok({}) }
    if (u.searchParams.get('alt') === 'media') return ok(files[id].body)
    if (files[id]) return ok({ id, name: files[id].name, parents: files[id].parents, trashed: false })
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' }
  })
  return files
}

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear()
  sessionStorage.setItem('fs_drive_token', JSON.stringify({ token: 'T', exp: Date.now() + 3600e3 }))
  localStorage.setItem('fs_drive', JSON.stringify({ on: true }))
})

describe('Google Drive sync', () => {
  it('makes the FitSmarter folder and the data file on the first sync', async () => {
    const files = fakeDrive()
    useStore.getState().replaceState({ ...useStore.getState().S, workouts: [{ id: 'w1', date: '2026-11-10', entries: [] }] })
    await syncNow()
    const data = Object.values(files).find(f => f.app === 'data'), folder = Object.values(files).find(f => f.app === 'folder')
    expect(folder.name).toBe('FitSmarter')
    expect(data.parents).toEqual([folder.id])
    expect(JSON.parse(data.body).workouts.map(w => w.id)).toContain('w1')
    expect(readCfg()).toMatchObject({ fileId: data.id, folderId: folder.id, folderName: 'FitSmarter' })
  })
  it('keeps the workouts of both devices', async () => {
    const files = fakeDrive()
    files.F9 = { id: 'F9', name: 'FitSmarter data.json', parents: ['P'], app: 'data',
      body: JSON.stringify({ ...useStore.getState().S, _ts: 1, workouts: [{ id: 'phone', date: '2026-11-11', entries: [] }] }) }
    useStore.getState().replaceState({ ...useStore.getState().S, workouts: [{ id: 'laptop', date: '2026-11-12', entries: [] }] })
    await syncNow()
    const ids = useStore.getState().S.workouts.map(w => w.id).sort()
    expect(ids).toEqual(['laptop', 'phone'])
    expect(JSON.parse(files.F9.body).workouts.map(w => w.id).sort()).toEqual(['laptop', 'phone'])
    expect(readCfg().fileId).toBe('F9')
  })
})

describe('any AI', () => {
  it('writes the AI brief and an empty inbox, then applies what an AI left there', async () => {
    const files = fakeDrive()
    await syncNow()
    const ai = Object.values(files).find(f => f.app === 'ai'), inbox = Object.values(files).find(f => f.app === 'inbox')
    expect(ai.name).toBe('FitSmarter for AI.md')
    expect(ai.body).toContain('# FitSmarter: my training')
    expect(JSON.parse(inbox.body).requests).toEqual([])
    inbox.body = JSON.stringify({ requests: [{ type: 'weigh_in', date: '2026-12-01', weight: 81 }] })
    await syncNow()
    expect(useStore.getState().S.bodyweight.some(b => b.d === '2026-12-01' && b.w === 81)).toBe(true)
    const after = JSON.parse(inbox.body)
    expect(after.requests).toEqual([])
    expect(after.results[0]).toMatchObject({ type: 'weigh_in', ok: true })
    expect(JSON.parse(Object.values(files).find(f => f.app === 'data').body).bodyweight.some(b => b.d === '2026-12-01')).toBe(true)
  })
})

describe('OneDrive', () => {
  it('keeps the files in the app folder by name', async () => {
    localStorage.setItem('fs_drive', JSON.stringify({ on: true, provider: 'microsoft' }))
    sessionStorage.setItem('fs_ms_token', JSON.stringify({ token: 'M', exp: Date.now() + 3600e3 }))
    const files = {}
    globalThis.fetch = vi.fn(async (url, o = {}) => {
      const name = decodeURIComponent(/approot:\/(.+):\/content/.exec(url)?.[1] || '')
      expect(o.headers.Authorization).toBe('Bearer M')
      if ((o.method || 'GET') === 'PUT') { files[name] = o.body; return { ok: true, status: 201, text: async () => '' } }
      return name in files ? { ok: true, status: 200, text: async () => files[name] } : { ok: false, status: 404, text: async () => '' }
    })
    files['FitSmarter data.json'] = JSON.stringify({ ...useStore.getState().S, workouts: [{ id: 'other', date: '2026-11-20', entries: [] }] })
    useStore.getState().replaceState({ ...useStore.getState().S, workouts: [{ id: 'here', date: '2026-11-21', entries: [] }] })
    await syncNow()
    expect(JSON.parse(files['FitSmarter data.json']).workouts.map(w => w.id).sort()).toEqual(['here', 'other'])
    expect(Object.keys(files).sort()).toEqual(['FitSmarter data.json', 'FitSmarter for AI.md', 'FitSmarter inbox.json'])
  })
})

describe('iCloud', () => {
  // the phone's side (ICloudPlugin.swift): what is stored, and what the next calls answer
  const phone = { files: {}, writes: [], fail: null }
  beforeEach(async () => {
    Object.assign(phone, { files: {}, writes: [], fail: null })
    const no = code => Promise.reject(Object.assign(new Error(code), { code }))
    vi.doMock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios' }, registerPlugin: () => ({
      ready: async () => (phone.fail === 'no-account' ? no('no-account') : {}),
      read: async ({ name }) => (phone.fail === 'network' ? no('network') : name in phone.files ? { text: phone.files[name] } : {}),
      write: async ({ name, text }) => {
        if (phone.fail === 'changed') { phone.fail = null; phone.files[name] = phone.newer; return no('changed') }
        phone.writes.push(name); phone.files[name] = text
      },
    }) }))
    localStorage.setItem('fs_drive', JSON.stringify({ on: true, provider: 'icloud' }))
    globalThis.fetch = vi.fn()
  })
  const log = id => JSON.stringify({ ...useStore.getState().S, workouts: [{ id, date: '2026-12-20', entries: [] }] })
  const here = id => useStore.getState().replaceState({ ...useStore.getState().S, workouts: [{ id, date: '2026-12-21', entries: [] }] })
  const ids = text => JSON.parse(text).workouts.map(w => w.id).sort()

  it('is offered only in an iPhone build signed for it', () => {
    expect(PROVIDERS.icloud.available()).toBe(false)
    window.__fsICloud = true
    expect(PROVIDERS.icloud.available()).toBe(true)
    delete window.__fsICloud
  })
  it('keeps the workouts of both devices, in one file and with no web request', async () => {
    phone.files['FitSmarter data.json'] = log('ipad'); here('iphone')
    await syncNow()
    expect(ids(phone.files['FitSmarter data.json'])).toEqual(['ipad', 'iphone'])
    expect(phone.writes).toEqual(['FitSmarter data.json'])
    expect(fetch).not.toHaveBeenCalled()
  })
  it('another device saved in between: reads again and loses neither', async () => {
    phone.newer = log('ipad'); phone.fail = 'changed'; here('iphone')
    await syncNow()
    expect(ids(phone.files['FitSmarter data.json'])).toEqual(['ipad', 'iphone'])
    expect(cloudState().error).toBe(null)
  })
  it('a read that fails never writes over what is there', async () => {
    phone.files['FitSmarter data.json'] = log('ipad'); phone.fail = 'network'; here('iphone')
    await expect(syncNow()).rejects.toThrow()
    expect(phone.writes).toEqual([])
  })
  it('a damaged copy is kept under another name, not lost', async () => {
    phone.files['FitSmarter data.json'] = '{"workouts":[{"id":"ip'; here('iphone')
    await syncNow()
    expect(phone.files['FitSmarter data (damaged).json']).toBe('{"workouts":[{"id":"ip')
    expect(ids(phone.files['FitSmarter data.json'])).toEqual(['iphone'])
  })
  it('says so when the phone is not signed in to iCloud', async () => {
    phone.fail = 'no-account'
    await expect(syncNow()).rejects.toThrow('not signed in to iCloud')
  })
})

describe('opening Body', () => {
  it('pulls what another device saved to Drive', async () => {
    const files = fakeDrive()
    files.F9 = { id: 'F9', app: 'data', parents: ['P'], body: JSON.stringify({ ...useStore.getState().S, workouts: [{ id: 'phone', date: '2026-11-20', entries: [] }] }) }
    await syncOnOpen()
    expect(useStore.getState().S.workouts.map(w => w.id)).toContain('phone')
  })
  it('does nothing without Drive and never throws', async () => {
    localStorage.setItem('fs_drive', JSON.stringify({ on: false }))
    globalThis.fetch = vi.fn()
    expect(await syncOnOpen()).toBe(null)
    expect(fetch).not.toHaveBeenCalled()
    localStorage.setItem('fs_drive', JSON.stringify({ on: true })); sessionStorage.clear()
    expect(await syncOnOpen()).toBe(null)   // key ran out, no tap: quiet
  })
})

describe('renewing the Drive key in a browser', () => {
  it('asks Google directly (no Firebase window) for the remembered account and keeps the key', async () => {
    disconnectCloud()   // no key kept
    localStorage.setItem('fs_drive', JSON.stringify({ on: true, email: 'me@example.com' }))
    let asked
    window.google = { accounts: { oauth2: { initTokenClient: c => ({ requestAccessToken: o => { asked = { hint: c.hint, scope: c.scope, prompt: o.prompt }; c.callback({ access_token: 'NEW', expires_in: 3599 }) } }) } } }
    expect(await driveToken({ interactive: true, hint: 'me@example.com' })).toBe('NEW')
    expect(asked).toEqual({ hint: 'me@example.com', scope: 'https://www.googleapis.com/auth/drive.file', prompt: '' })
    expect(await driveToken()).toBe('NEW')   // kept: no second window
    delete window.google
  })
  it('turns sign-in errors into words to act on', () => {
    expect(friendly({ code: 'auth/network-request-failed' }).message).toMatch(/internet connection/)
    expect(friendly({ code: 'popup_failed_to_open' }).message).toMatch(/pop-ups/)
    expect(friendly({ code: 'auth/popup-closed-by-user' }).code).toBe('cancelled')
  })
})

describe('a change that lands while Drive is read', () => {
  it('keeps a routine an AI added during the sync (it is not overwritten by the older copy)', async () => {
    const files = fakeDrive()
    files.F9 = { id: 'F9', name: 'FitSmarter data.json', parents: ['P'], app: 'data',
      body: JSON.stringify({ ...useStore.getState().S, _ts: 1, workouts: [{ id: 'phone', date: '2026-11-11', entries: [] }] }) }
    useStore.getState().replaceState({ ...useStore.getState().S, routines: [], workouts: [] })
    const drive = globalThis.fetch
    let first = true
    globalThis.fetch = vi.fn(async (url, o) => {
      // the first Drive read: the AI connector's change arrives while it is on the way
      if (first && new URL(url).searchParams.get('alt') === 'media') {
        first = false
        useStore.getState().update(S => { S.routines = [...(S.routines || []), { id: 'from-ai', name: 'Gemini push day', days: [] }] })
      }
      return drive(url, o)
    })
    await syncNow()
    const S = useStore.getState().S
    expect(S.routines.map(r => r.id)).toContain('from-ai')
    expect(S.workouts.map(w => w.id)).toContain('phone')
    expect(JSON.parse(files.F9.body).routines.map(r => r.id)).toContain('from-ai')
  })
})

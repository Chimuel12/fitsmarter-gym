import { describe, it, expect } from 'vitest'
import { GYM_APPS, gymAppOf, searchGymApps, requestAppMail, REQUEST_TO } from './gym-apps.js'
import { readFileSync } from 'node:fs'

describe('gym apps', () => {
  it('lists ten apps with an Android package and an App Store id, Technogym and Hevy among them', () => {
    expect(GYM_APPS).toHaveLength(10)
    for (const a of GYM_APPS) { expect(a.android).toMatch(/^[A-Za-z0-9_.]+$/); expect(a.ios).toBeGreaterThan(0) }
    expect(GYM_APPS.map(a => a.id)).toEqual(expect.arrayContaining(['technogym', 'hevy']))
  })
  it('every package can be opened: Android lists it in <queries>', () => {
    const manifest = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8')
    for (const a of GYM_APPS) expect(manifest).toContain(`<package android:name="${a.android}" />`)
  })
  it('reads the choice, and the old on switch as Technogym', () => {
    expect(gymAppOf({ gymApp: 'hevy' }).name).toBe('Hevy')
    expect(gymAppOf({ gymApp: true }).id).toBe('technogym')
    expect(gymAppOf({ gymApp: false })).toBeNull()
    expect(gymAppOf({ gymApp: 'gone' })).toBeNull()
  })
  it('searches by name, ignoring case and dashes', () => {
    expect(searchGymApps('basicfit').map(a => a.id)).toEqual(['basicfit'])
    expect(searchGymApps('TECHNO').map(a => a.id)).toEqual(['technogym'])
    expect(searchGymApps('')).toHaveLength(10)
    expect(searchGymApps('strava')).toEqual([])
  })
  it('asks for another app by mail, with what was typed', () => {
    const url = requestAppMail('Strava')
    expect(url.startsWith(`mailto:${REQUEST_TO}?`)).toBe(true)
    expect(decodeURIComponent(url)).toContain('App name: Strava')
  })
})

// @vitest-environment happy-dom
// lib/scan.js in the iPhone app: Apple's reader (CodeScannerPlugin.swift), never Google's ML Kit.
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const ph = vi.hoisted(() => ({ answer: {}, error: null, calls: [], mlkit: 0 }))
vi.mock('./mobile.js', () => ({ MOBILE: true }))
vi.mock('./channel.js', () => ({ nativeScanner: async () => true, getChannel: async () => 'appstore' }))
vi.mock('@capacitor/core', () => ({ registerPlugin: name => ({
  scan: async () => { ph.calls.push([name, 'scan']); if (ph.error) throw ph.error; return ph.answer },
  read: async o => { ph.calls.push([name, 'read', o]); return ph.answer },
}) }))
vi.mock('@capacitor-mlkit/barcode-scanning', () => { ph.mlkit++; return { BarcodeScanner: {} } })

import { scanCode, importCodeFromImage, fromApple } from './scan.js'

beforeEach(() => { ph.answer = {}; ph.error = null; ph.calls = [] })

describe('the iPhone reads codes with Apple’s reader', () => {
  it('scans with the camera', async () => {
    ph.answer = { value: 'https://opengym.ch/r#x', format: 'QR_CODE' }
    expect(await scanCode()).toEqual({ value: 'https://opengym.ch/r#x', fmt: 'qrcode' })
    expect(ph.calls).toEqual([['CodeScanner', 'scan']])
  })
  it('closing the camera is no code, and an error reaches the caller', async () => {
    expect(await scanCode()).toBeNull()
    ph.error = new Error('permission-denied')
    await expect(scanCode()).rejects.toThrow('permission-denied')
  })
  it('reads a photo, handing over the bytes', async () => {
    ph.answer = { value: 'MEMBER-1', format: 'CODE_128' }
    expect(await importCodeFromImage(new Blob(['abc']))).toEqual({ value: 'MEMBER-1', fmt: 'code128' })
    expect(ph.calls).toEqual([['CodeScanner', 'read', { data: 'YWJj' }]])
    ph.answer = {}
    expect(await importCodeFromImage(new Blob(['abc']))).toBeNull()
  })
  it('gives a UPC-A its 12 digits back, and leaves a real EAN-13 alone', () => {
    expect(fromApple({ value: '0036000291452', format: 'EAN_13' })).toEqual({ value: '036000291452', fmt: 'upca' })
    expect(fromApple({ value: '5901234123457', format: 'EAN_13' })).toEqual({ value: '5901234123457', fmt: 'ean13' })
  })
  it('never loads Google’s library', () => expect(ph.mlkit).toBe(0))
})

describe('what goes into the iPhone app', () => {
  const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
  it('every native plugin except Google’s ML Kit', () => {
    const native = Object.keys(JSON.parse(read('package.json')).dependencies)
      .filter(d => /capacitor/.test(d) && !['@capacitor/core', '@capacitor/ios', '@capacitor/android', '@capacitor-mlkit/barcode-scanning'].includes(d))
    expect(JSON.parse(read('capacitor.config.json')).ios.includePlugins.sort()).toEqual(native.sort())
    expect(read('ios/App/Podfile')).not.toMatch(/mlkit/i)
  })
  it('registers the reader', () => {
    expect(read('ios/App/App/MainViewController.swift')).toContain('registerPluginInstance(CodeScannerPlugin())')
    expect(read('ios/App/App.xcodeproj/project.pbxproj')).toContain('CodeScannerPlugin.swift in Sources')
  })
})

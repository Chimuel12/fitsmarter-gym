// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { reconcileLink } from './ai-connector.js'

const A = 'a'.repeat(43), B = 'b'.repeat(43), C = 'c'.repeat(43), D = 'd'.repeat(43), E = 'e'.repeat(43)

describe('reconcileLink: one connector link for every device', () => {
  it('shares this device\'s link when the account has none yet', () => {
    expect(reconcileLink(undefined, { key: A })).toEqual({ cfg: null, share: { key: A } })
    expect(reconcileLink(undefined, { key: A, old: [B] })).toEqual({ cfg: null, share: { key: A, old: [B] } })
  })
  it('does nothing when both agree, or neither has one', () => {
    expect(reconcileLink({ key: A }, { key: A })).toBeNull()
    expect(reconcileLink({ key: A, old: [B] }, { key: A, old: [B] })).toBeNull()
    expect(reconcileLink(undefined, {})).toBeNull()
  })
  it('takes the shared link, and shares its own old one so every device serves it', () => {
    expect(reconcileLink({ key: B }, { key: A, last: 5 })).toEqual({ cfg: { key: B, last: 5, old: [A] }, share: { key: B, old: [A] } })
  })
  it('a device on the shared link learns the old links another device added', () => {
    expect(reconcileLink({ key: B, old: [A] }, { key: B })).toEqual({ cfg: { key: B, old: [A] }, share: null })
  })
  it('a device without a link takes the shared one with its old links', () => {
    expect(reconcileLink({ key: B, old: [A] }, {})).toEqual({ cfg: { key: B, old: [A] }, share: null })
  })
  it('keeps a few old links, never the shared one among them', () => {
    const r = reconcileLink({ key: B, old: [B, A] }, { key: C, old: [D, E] })
    expect(r.cfg.old).toEqual([A, C, D])
    expect(r.share).toEqual({ key: B, old: [A, C, D] })
  })
  it('turned off on another device: off here too', () => {
    expect(reconcileLink(null, { key: A })).toEqual({ cfg: {}, share: null })
    expect(reconcileLink(null, {})).toBeNull()
  })
  it('ignores a malformed key in the synced data', () => {
    expect(reconcileLink({ key: 'short' }, { key: A })).toEqual({ cfg: null, share: { key: A } })
  })
  it('settles: applying the answer on both sides gives nothing more to do', () => {
    const r = reconcileLink({ key: B }, { key: A })
    expect(reconcileLink(r.share, r.cfg)).toBeNull()
  })
})

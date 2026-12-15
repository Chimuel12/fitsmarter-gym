// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { reconcileLink } from './ai-connector.js'

const A = 'a'.repeat(43), B = 'b'.repeat(43), C = 'c'.repeat(43)

describe('reconcileLink: one connector link for every device', () => {
  it('shares this device\'s link when the account has none yet', () => {
    expect(reconcileLink(undefined, { key: A })).toEqual({ cfg: null, share: { key: A } })
  })
  it('does nothing when both agree, or neither has one', () => {
    expect(reconcileLink({ key: A }, { key: A })).toBeNull()
    expect(reconcileLink(undefined, {})).toBeNull()
  })
  it('takes the shared link and keeps serving its own old one', () => {
    expect(reconcileLink({ key: B }, { key: A, last: 5 })).toEqual({ cfg: { key: B, last: 5, old: [A] }, share: null })
  })
  it('a device without a link takes the shared one', () => {
    expect(reconcileLink({ key: B }, {})).toEqual({ cfg: { key: B, old: [] }, share: null })
  })
  it('keeps a few old links, never the shared one among them', () => {
    const r = reconcileLink({ key: B }, { key: C, old: [B, A, 'x'.repeat(43), 'y'.repeat(43)] })
    expect(r.cfg.old).toEqual([C, A, 'x'.repeat(43)])
  })
  it('turned off on another device: off here too', () => {
    expect(reconcileLink(null, { key: A })).toEqual({ cfg: {}, share: null })
    expect(reconcileLink(null, {})).toBeNull()
  })
  it('ignores a malformed key in the synced data', () => {
    expect(reconcileLink({ key: 'short' }, { key: A })).toEqual({ cfg: null, share: { key: A } })
  })
})

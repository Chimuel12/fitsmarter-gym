import { afterEach, describe, expect, it, vi } from 'vitest'
import { TIPS, TIPS_ON, giveTip, loadTips, pickTips, tipWay } from './tips.js'

const native = vi.hoisted(() => ({ products: vi.fn(), buy: vi.fn() }))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native }))
afterEach(() => vi.clearAllMocks())

describe('tips', () => {
  it('are off unless the build says so', () => {
    expect(TIPS_ON).toBe(false)
    for (const c of ['play', 'appstore', 'web', 'sideload']) expect(tipWay(c, { url: 'https://x.example' })).toBe(null)
  })
  it('go through the store in store builds, never through a link there', () => {
    for (const c of ['play', 'appstore']) expect(tipWay(c, { on: true, url: 'https://x.example' })).toBe('store')
    for (const c of ['web', 'sideload']) {
      expect(tipWay(c, { on: true, url: 'https://x.example' })).toBe('link')
      expect(tipWay(c, { on: true, url: '' })).toBe(null)
    }
    for (const c of ['fdroid', 'offline']) expect(tipWay(c, { on: true, url: 'https://x.example' })).toBe(null)
  })
  it('show in our order, only what the store sells with a price', () => {
    const got = pickTips([{ id: TIPS[2].id, price: '9,99 €' }, { id: 'other', price: '1 €' }, { id: TIPS[1].id }, { id: TIPS[0].id, price: '1,99 €' }])
    expect(got.map(x => [x.id, x.price])).toEqual([[TIPS[0].id, '1,99 €'], [TIPS[2].id, '9,99 €']])
    expect(pickTips(undefined)).toEqual([])
  })
  it('a store that cannot answer sells nothing', async () => {
    native.products.mockRejectedValue(new Error('x'))
    expect(await loadTips()).toEqual([])
  })
  it('reports how the payment ended, and anything unknown as failed', async () => {
    for (const s of ['done', 'pending', 'cancelled']) { native.buy.mockResolvedValue({ status: s }); expect(await giveTip('a')).toBe(s) }
    native.buy.mockResolvedValue({}); expect(await giveTip('a')).toBe('failed')
    native.buy.mockRejectedValue(new Error('x')); expect(await giveTip('a')).toBe('failed')
  })
})

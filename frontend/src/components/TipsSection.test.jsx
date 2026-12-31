// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ channel: 'play', products: vi.fn(), buy: vi.fn() }))
vi.mock('../lib/channel.js', () => ({ getChannel: async () => m.channel }))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ products: m.products, buy: m.buy }) }))

let host, root, useUI
async function mount(env) {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  useUI = (await import('../store/useUI.js')).useUI
  useUI.setState({ toast: vi.fn() })
  const { default: TipsSection } = await import('./TipsSection.jsx')
  await act(async () => { root.render(<TipsSection />); await new Promise(r => setTimeout(r, 20)) })
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host)
  m.channel = 'play'
  m.products.mockReset().mockResolvedValue({ products: [{ id: 'fitsmarter_tip_small', price: '1,99 €' }] })
  m.buy.mockReset().mockResolvedValue({ status: 'done' })
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('shows nothing and asks the store nothing while tips are off', async () => {
  await mount({ VITE_TIPS: '', VITE_TIP_URL: 'https://tip.example' })
  expect(host.textContent).toBe('')
  expect(m.products).not.toHaveBeenCalled()
})
it('store build: the price is the store’s, a tap pays once and says thank you', async () => {
  await mount({ VITE_TIPS: '1', VITE_TIP_URL: 'https://tip.example' })
  const rows = [...host.querySelectorAll('button.lrow')]
  expect(rows).toHaveLength(1)
  expect(rows[0].textContent).toContain('1,99 €')
  await act(async () => { rows[0].click(); rows[0].click(); await new Promise(r => setTimeout(r, 20)) })
  expect(m.buy).toHaveBeenCalledTimes(1)
  expect(useUI.getState().toast).toHaveBeenCalledWith('Thank you for your tip!')
})
it('a store without the products shows no section', async () => {
  m.products.mockResolvedValue({ products: [] })
  await mount({ VITE_TIPS: '1' })
  expect(host.textContent).toBe('')
})
it('the web opens the donation page', async () => {
  m.channel = 'web'
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  await mount({ VITE_TIPS: '1', VITE_TIP_URL: 'https://tip.example' })
  act(() => host.querySelector('button.lrow').click())
  expect(open).toHaveBeenCalledWith('https://tip.example', '_blank', 'noopener')
  expect(m.products).not.toHaveBeenCalled()
})

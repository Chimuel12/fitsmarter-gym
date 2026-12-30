// "Support FitSmarter": a tip, paid through the store the app came from. It unlocks nothing and can
// be given again and again. OFF unless the build is made with VITE_TIPS=1 (docs/TIPS.md): without
// it no screen shows it, and the Play build carries no billing library at all (app/build.gradle).
//   Google Play → Play Billing (src/playTips TipsPlugin.java)
//   App Store   → In-App Purchase (ios/App/App/TipsPlugin.swift)
//   APK, web    → a link to a donation page, when VITE_TIP_URL names one. Never in the store builds.
export const TIPS_ON = import.meta.env.VITE_TIPS === '1'
const HTTPS = /^https:\/\/[^\s]+$/
export const TIP_URL = HTTPS.test(import.meta.env.VITE_TIP_URL || '') ? import.meta.env.VITE_TIP_URL : ''

// The same product ids in Play Console and App Store Connect. The store sets the prices.
export const TIPS = [
  { id: 'fitsmarter_tip_small', label: 'Small tip' },
  { id: 'fitsmarter_tip_medium', label: 'Medium tip' },
  { id: 'fitsmarter_tip_large', label: 'Big tip' },
]

/** How this build takes a tip: 'store', 'link' or null for not at all. */
export function tipWay(channel, { on = TIPS_ON, url = TIP_URL } = {}) {
  if (!on) return null
  if (channel === 'play' || channel === 'appstore') return 'store'
  if (channel === 'web' || channel === 'sideload') return url ? 'link' : null
  return null
}

/** The store's answer in our order, without products it does not sell or gave no price for. */
export function pickTips(products) {
  const price = new Map((Array.isArray(products) ? products : []).filter(p => p?.id && p.price).map(p => [p.id, String(p.price)]))
  return TIPS.filter(x => price.has(x.id)).map(x => ({ ...x, price: price.get(x.id) }))
}

// Wrapped in an object: an async function must not return the bare plugin proxy (it looks thenable).
const native = async () => {
  const { registerPlugin } = await import('@capacitor/core')
  return { Tips: registerPlugin('Tips') }
}

/** The tips this store sells right now; [] when it can't say. */
export async function loadTips() {
  try {
    const { Tips } = await native()
    return pickTips((await Tips.products({ ids: TIPS.map(x => x.id) }))?.products)
  } catch { return [] }
}

/** Whether there is a tip to offer right now: the first tour's last stop is there only then. */
export async function tipsReady(channel) {
  const way = tipWay(channel)
  return way === 'link' || (way === 'store' && (await loadTips()).length > 0)
}

/** Opens the store's own payment sheet: 'done', 'pending', 'cancelled' or 'failed'. */
export async function giveTip(id) {
  try {
    const { Tips } = await native()
    const s = (await Tips.buy({ id }))?.status
    return s === 'done' || s === 'pending' || s === 'cancelled' ? s : 'failed'
  } catch { return 'failed' }
}

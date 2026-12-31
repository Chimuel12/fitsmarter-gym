// A finished workout someone shared from FitSmarter: https://<worker>/w/<id>, the link that goes with
// the picture. Whoever taps it lands in the app (Android App Links, /.well-known/assetlinks.json),
// or on a page with the workout and a button to do it themselves, in the app or the browser.
//
//   PUT    /w/<id>        the app, when its user taps a share button: { k: owner key, w: the card }
//   DELETE /w/<id>        the app, when that workout is deleted: { k }
//   GET    /w/<id>        the page       GET /w/<id>.json   the same for the app
//
// Only what the shared picture says is kept (title, date, totals, best set of each exercise, the
// name on the card) plus the routine to repeat it, without weights. The app picks the id (10 random
// characters); a link goes after a year, or at once when its workout is deleted. It lives in a Box
// of its own, "w:<id>" (box.js).
import { SPIDER } from './marks.js'

export const LINK_MS = 365 * 86400e3
export const WEB = 'https://chimuel12.github.io/fitsmarter-gym/'
const PACKAGE = 'com.fitsmarter.app', PATH = /^\/w\/([A-Za-z0-9]{10})(\.json)?\/?$/, MAX = 24000
// Google Play's signing keys for the app, and the upload key (an APK installed by hand). Public.
const CERTS = ['CC:F1:85:23:E3:05:95:35:A4:A5:D9:7D:51:F1:2D:71:E5:5C:F7:0A:A5:65:19:E1:A9:23:F5:54:D9:B7:2E:4B',
  '2A:67:D2:87:42:30:EC:2E:A0:B7:13:F1:76:E8:7B:FF:EB:9E:DD:B6:D0:2A:1F:8C:0C:F5:13:1A:20:28:08:1D',
  '9B:C0:2B:F2:5E:BC:11:C5:A4:D3:BF:4B:68:06:0F:74:CF:8C:87:D0:85:21:0A:9F:23:D0:3A:22:38:5C:65:0D',
  'E5:F3:04:4E:0A:7D:9D:C6:B5:B0:EB:63:8A:7E:87:38:8F:04:A8:14:B0:20:20:4B:DA:10:B6:D3:AE:53:16:FC']
const json = (b, status = 200, extra = {}) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } })
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// eslint-disable-next-line no-control-regex
const str = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f\u200b\u202a-\u202e]/g, ' ').trim().slice(0, n) : '')

/** The card as it is kept: known fields only, short plain text. null when it is no workout. */
export function cleanCard(w) {
  if (!w || typeof w !== 'object') return null
  const lifts = (Array.isArray(w.l) ? w.l : []).slice(0, 40).map(l => ({ n: str(l?.n, 80), s: Math.max(1, Math.min(99, Math.round(Number(l?.s)) || 1)), b: str(l?.b, 40), ...(l?.pr ? { pr: 1 } : {}) })).filter(l => l.n)
  const card = { t: str(w.t, 80) || 'Workout', d: str(w.d, 40), by: str(w.by, 40), dur: str(w.dur, 20), vol: str(w.vol, 20), sets: str(w.sets, 6), l: lifts }
  if (typeof w.p === 'string' && w.p.length <= 12000 && /^\d{1,2}\.[dj]\.[A-Za-z0-9_-]+$/.test(w.p)) card.p = w.p
  return lifts.length || card.dur ? card : null
}

/** The storage side, inside the link's own Box. */
export async function workoutBox(st, req) {
  const now = await st.get('w')
  if (req.method === 'GET') return now ? json(now.card) : json({ error: 'not found' }, 404)
  const { k, card } = await req.json()
  if (now && now.k !== k) return json({ error: 'taken' }, 403)
  if (req.method === 'DELETE') { await st.deleteAll(); await st.deleteAlarm(); return json({ ok: true }) }
  await st.put('w', { k, card, at: Date.now() })
  await st.setAlarm(Date.now() + LINK_MS)
  return json({ ok: true })
}

const headline = c => `${c.by || 'I'} ${c.vol && !/^0\b/.test(c.vol) ? `lifted ${c.vol}` : `finished ${c.t}`}`
const LOGO = `<svg viewBox="71 19 370 470" aria-hidden="true"><path d="${SPIDER}" fill="#fff" fill-rule="evenodd"/></svg>`
function html(title, body, { status = 200, head = '' } = {}) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#060b18">
<title>${esc(title)}</title><link rel="icon" href="${WEB}icon-180.png">${head}<style>
*{box-sizing:border-box}body{margin:0;font:17px/1.4 system-ui,-apple-system,sans-serif;background:linear-gradient(160deg,#111a33,#060b18 60%) fixed #060b18;color:#fff}
main{max-width:460px;margin:0 auto;padding:22px 20px 190px}.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px}.brand span{display:grid;place-items:center;width:38px;height:38px;border-radius:10px;background:#0f74ff}.brand svg{height:26px}
h1{font-size:36px;line-height:1.1;letter-spacing:-.5px;margin:34px 0 8px;overflow-wrap:anywhere}.sub{color:#aab8d8;margin:0 0 22px}
.stats{display:flex;gap:10px;margin:0 0 22px;padding:0}.stats div{flex:1;background:#ffffff12;border-radius:16px;padding:12px 14px}.stats dt{color:#8fb8ff;font-size:13px;font-weight:600}.stats dd{margin:2px 0 0;font-weight:800;font-size:19px}
ul{list-style:none;margin:0;padding:0;background:#ffffff0d;border-radius:18px}li{display:flex;gap:12px;align-items:baseline;padding:13px 16px;border-top:1px solid #ffffff14}li:first-child{border:0}li b{color:#8fb8ff;min-width:28px}li span{flex:1;font-weight:600;overflow-wrap:anywhere}li em{font-style:normal;color:#aab8d8;font-size:15px;white-space:nowrap}
.pr{background:#ffd60a;color:#241c00;border-radius:6px;font-size:11px;font-weight:800;padding:2px 5px;margin-inline-start:7px}
.go{position:fixed;inset:auto 0 0;padding:34px 20px calc(18px + env(safe-area-inset-bottom));background:linear-gradient(transparent,#060b18 30%);text-align:center}.go>*{max-width:420px;margin-inline:auto}
.btn{display:block;padding:17px;border-radius:16px;background:#1f7bff;color:#fff;font-weight:700;font-size:18px;text-decoration:none}.alt{display:block;margin-top:12px;color:#8fb8ff;text-decoration:none;font-size:15px}.go p{margin:10px auto 0;color:#8494b8;font-size:13px}
</style></head><body><main><div class="brand"><span>${LOGO}</span>FitSmarter</div>${body}</main></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src https:; frame-ancestors 'none'" } })
}
/** Where the button goes. On Android the app itself when it is there, else Play (STORE_URL, once
 *  anyone can install it from there) or the browser version, all with the workout to add. */
export function goTo(url, card, ua, env) {
  const web = card.p ? `${WEB}#/r/${card.p}` : WEB, store = String(env.STORE_URL || '').trim()
  if (!/Android/i.test(ua || '')) return { main: web }
  return { main: `intent://${url.host}${url.pathname}#Intent;scheme=https;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(store || web)};end`, web }
}
function page(url, card, ua, env) {
  const { main, web } = goTo(url, card, ua, env), title = headline(card), about = [card.t, card.dur, card.sets && `${card.sets} sets`].filter(Boolean).join(' · ')
  const og = { title: `${title} 💪`, description: `${about}. See the workout and try it yourself on FitSmarter.`, image: `${WEB}icon-512.png`, url: url.origin + url.pathname, site_name: 'FitSmarter', type: 'website' }
  const head = Object.entries(og).map(([k, v]) => `<meta property="og:${k}" content="${esc(v)}">`).join('') + '<meta name="twitter:card" content="summary">'
  const stats = [['Time', card.dur], ['Volume', card.vol], ['Sets', card.sets]].filter(x => x[1])
  return html(`${title} · FitSmarter`, `<h1>${esc(title)}</h1><p class="sub">${esc([card.t, card.d].filter(Boolean).join(' · '))}</p>
<dl class="stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
<ul>${card.l.map(l => `<li><b>${l.s}x</b><span>${esc(l.n)}${l.pr ? '<i class="pr">PR</i>' : ''}</span><em>${esc(l.b)}</em></li>`).join('')}</ul>
<div class="go"><a class="btn" href="${esc(main)}">Try this workout</a>${web ? `<a class="alt" href="${esc(web)}">Use it in the browser</a>` : ''}<p>FitSmarter is a free workout tracker. No ads.</p></div>`, { head })
}
const gone = () => html('This workout is not here anymore', `<h1>This workout is not here anymore</h1><p class="sub">The link has expired or the workout was deleted.</p><div class="go"><a class="btn" href="${WEB}">Open FitSmarter</a></div>`, { status: 404 })

/** `fromApp`: the request comes from one of the app's own origins (index.js). */
export async function workoutRoute(req, env, url, fromApp) {
  if (url.pathname === '/.well-known/assetlinks.json') return json([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: CERTS } }], 200, { 'Cache-Control': 'max-age=3600' })
  if (url.pathname === '/.well-known/apple-app-site-association' && /^[A-Z0-9]{10}$/.test(env.APPLE_TEAM_ID || '')) return json({ applinks: { details: [{ appIDs: [`${env.APPLE_TEAM_ID}.${PACKAGE}`], components: [{ '/': '/w/*' }] }] } }, 200, { 'Cache-Control': 'max-age=3600' })
  const m = PATH.exec(url.pathname)
  if (!m) return url.pathname.startsWith('/w/') ? gone() : null
  const box = (method, body) => env.BOX.get(env.BOX.idFromName('w:' + m[1])).fetch(new Request('https://box/internal/w', { method, body: body && JSON.stringify(body) }))
  if (req.method === 'GET' || req.method === 'HEAD') {
    const r = await box('GET'), card = r.ok ? await r.json() : null
    if (m[2]) return json(card || { error: 'not found' }, card ? 200 : 404, { 'Access-Control-Allow-Origin': '*' })
    return card ? page(url, card, req.headers.get('User-Agent'), env) : gone()
  }
  if (m[2] || !['PUT', 'DELETE'].includes(req.method)) return json({ error: 'not allowed' }, 405)
  if (!fromApp) return json({ error: 'origin not allowed' }, 403)
  if (env.SHARE_LIMIT && !(await env.SHARE_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') || 'x' })).success) return json({ error: 'slow down' }, 429)
  const text = await req.text()
  if (text.length > MAX) return json({ error: 'too big' }, 413)
  let b
  try { b = JSON.parse(text) } catch { return json({ error: 'not JSON' }, 400) }
  if (!/^[A-Za-z0-9]{24,64}$/.test(b?.k || '')) return json({ error: 'no key' }, 400)
  const card = req.method === 'PUT' ? cleanCard(b.w) : null
  if (req.method === 'PUT' && !card) return json({ error: 'not a workout' }, 400)
  return box(req.method, { k: b.k, card })
}

// FitSmarter AI connector (Cloudflare Worker): lets Gemini, Claude, ChatGPT or any MCP client read the
// user's training and send changes to the FitSmarter app ("add sled hack squat to today's workout").
//
//   POST /mcp/<secret>        the MCP endpoint an AI connects to (the link the app shows)
//   POST /mcp                 the same with a sign-in token (AI app directories: oauth.js)
//   /app/<secret>/...         the app's side: ws, brief, pending, results, pair, DELETE
//   /w/<id>                   a workout shared from the app: the page behind its link (workout.js)
//   /go, /apps                a tap on Gemini or Claude in the app, straight to its form (oauth.js)
//   /authorize, /token, /register, /revoke, /.well-known/...   sign-in with a code from the app (oauth.js)
//
// The secret in the link is the only key: the app makes it (32 random bytes), and whoever has
// the link can use the connector, so the app says to keep it private. Each secret is its own
// Durable Object (box.js); this file only routes and answers CORS for the app's origins.
export { Box } from './box.js'
import { oauthRoute, bearer, unauthorized, makePair } from './oauth.js'
import { workoutRoute } from './workout.js'

const KEY = /^\/(mcp|app)\/([A-Za-z0-9_-]{40,64})(\/.*)?$/
const origins = env => String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
function cors(req, env) {
  const o = req.headers.get('Origin') || ''
  return origins(env).includes(o)
    ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Mcp-Protocol-Version, Mcp-Session-Id', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : null
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    const c = cors(req, env)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c || {} })
    const o = await oauthRoute(req, env, url)
    if (o) return o
    const w = await workoutRoute(req, env, url, !!c)
    if (w) { const out = new Response(w.body, w); if (c && req.method !== 'GET') for (const [k, v] of Object.entries(c)) out.headers.set(k, v); return out }
    let fwd = req, via = 'link', m
    if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
      const who = await bearer(req, env, url)
      if (who instanceof Response) return who
      const u = new URL(req.url); u.pathname = '/mcp/' + who.s
      fwd = new Request(u, req)
      fwd.headers.set('X-FS-Via', 'oauth')
      fwd.headers.set('X-FS-Client', String(who.h || ''))   // the box refuses a revoked client
      m = [null, 'mcp', who.s]; via = 'oauth'
    } else {
      m = KEY.exec(url.pathname)
      if (!m) return new Response(url.pathname === '/' ? 'FitSmarter AI connector. Turn it on in FitSmarter → Settings → Cloud & AI.' : 'not found', { status: url.pathname === '/' ? 200 : 404 })
      // the app's side only from the app's own pages (or no browser at all); MCP from anywhere
      if (m[1] === 'app' && req.headers.get('Origin') && !c) return new Response('{"error":"origin not allowed"}', { status: 403 })
      fwd = new Request(req); fwd.headers.delete('X-FS-Via'); fwd.headers.delete('X-FS-Client')
    }
    let res
    if (m[1] === 'app' && m[3] === '/pair' && req.method === 'POST') res = await makePair(env, m[2])
    else res = await env.BOX.get(env.BOX.idFromName(m[2])).fetch(fwd)
    if (res.status === 101) return res
    if (via === 'oauth' && res.status === 401) return unauthorized(url, 'invalid_token')
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(c || {})) out.headers.set(k, v)
    out.headers.set('Cache-Control', 'no-store')
    return out
  },
}

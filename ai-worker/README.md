# FitSmarter AI connector

A remote MCP server (Cloudflare Worker, free plan) that lets Gemini, Claude, ChatGPT or any MCP client read
a user's FitSmarter training and send changes to the app: "add sled hack squat to today's workout",
"log my weight, 80 kg", "make a Legs routine on Mondays", "the leg press is taken, swap it",
"make today 10% lighter", "plan me 5 weeks with a deload".

The app makes a private link in Settings → Cloud & AI → Connect Claude or ChatGPT:
`https://fitsmarter-ai.<subdomain>.workers.dev/mcp/<secret>`. The user adds it once as a custom
connector (Claude: Settings → Connectors → Add custom connector; ChatGPT: Developer mode → Create).

- `src/mcp.js` the MCP tools (JSON-RPC over Streamable HTTP, no SDK).
- `src/oauth.js` sign-in for AI app directories (Gemini, Claude, ChatGPT): OAuth 2.1 with PKCE and
  dynamic client registration; the user types a code from the app. LISTING.md has the listing texts.
- `src/box.js` one Durable Object per link: the training summary the app last sent and the changes
  waiting for the app. While the app is open it holds a WebSocket here, so a change is applied at
  once and the AI hears what happened. The app applies changes with its own rules
  (frontend/src/fitsmarter/ai-link.js); the server never edits training data.
- Turning the connector off in the app deletes the box; an unused box deletes itself after 120 days.

```bash
cd ai-worker
node --test test/*.test.js
npx wrangler@4.168.0 deploy
```

# FitSmarter in AI app directories

What to paste where, so FitSmarter can be found and connected inside Gemini (Google Connected
Apps), and later Claude and ChatGPT. The server side is ready: OAuth 2.1 with PKCE and dynamic client
registration (src/oauth.js), tool titles and annotations (src/mcp.js).

## Server

| Field | Value |
| --- | --- |
| MCP server URL (Streamable HTTP) | `https://fitsmarter-ai.fitsmarter-push.workers.dev/mcp` |
| Authorization | Yes, user-delegated (authorization code), dynamic client registration |
| Authorization server metadata | `https://fitsmarter-ai.fitsmarter-push.workers.dev/.well-known/oauth-authorization-server` |
| Protected resource metadata | `https://fitsmarter-ai.fitsmarter-push.workers.dev/.well-known/oauth-protected-resource` |
| Redirect URIs | Any https URI the client registers (Google's `oauth-redirect*.googleusercontent.com/r/...` included) |
| Refresh tokens | Yes, never rotated (the same one comes back), valid until the user turns the connector off |
| Domain verification | `GOOGLE_VERIFICATION` var in wrangler.toml → served at `/.well-known/google-connected-apps` |

## Listing (Google Connected Console)

- **Name:** FitSmarter
- **Category:** Productivity
- **Icon:** `frontend/public/icon-512.png` (512 × 512 PNG, 133 KB)
- **Description (under 30 words):** Your gym log in Gemini: see your training, add exercises to today's workout, log sessions, routines and body weight in the free FitSmarter app.
- **Capabilities:**
  - Read your training plan, recent workouts and body weight
  - Add an exercise to today's workout, live while the app is open
  - Log a finished workout with every set
  - Create or change a routine and its weekdays
  - Log a body-weight reading
- **Example prompts:**
  - @FitSmarter add sled hack squat to today's workout, 3 sets of 10
  - @FitSmarter what did I train this week
  - Log my weight in FitSmarter, 80.5 kg
  - @FitSmarter make a Legs routine on Mondays with squats and leg press
- **Terms of Service URL:** https://chimuel12.github.io/fitsmarter-gym/terms.html
- **Privacy policy URL:** https://chimuel12.github.io/fitsmarter-gym/privacy.html
- **Website:** https://chimuel12.github.io/fitsmarter-gym/ai.html
- **Countries:** all where Gemini apps are available (at least Germany, EU, US). **Languages:** English (the tools understand any language the AI speaks).
- **User confirmation:** not needed: no tool is destructive (every change can be edited or undone in the app).

## Reviewer test account and instructions

No account or password exists in FitSmarter, so there is nothing to seed and no 2FA:

1. Open https://chimuel12.github.io/fitsmarter-gym/ in a browser (desktop or phone). It works without signing in. Optionally tap Plan → add a routine, or log a weigh-in, so there is data to read.
2. Go to Settings → Cloud & AI → Connect an AI → **Get a sign-in code**.
3. In Gemini, connect FitSmarter; on the FitSmarter page that opens, type the code.
4. Keep the FitSmarter tab open and try the example prompts: changes appear in the tab at once.

## Still needed

1. **Access to Google Connected Console**: the interest form at https://connected.google.com/console/help/?apply (the developer applies; it asks for contact details and accepting Google's terms).
2. **Domain**: Google verifies the MCP server's domain with a file. Whether a `*.workers.dev` subdomain is accepted is not documented; if not, the worker needs a custom domain (a few euros a year) added in Cloudflare.
3. **Web app with the connector online**: the GitHub Pages site serves the FitSmarter web app the reviewers use; it gets the connector and these pages with the next push to `main`.
4. **Testers** for the unpublished version: Gmail accounts added in the console.
5. Claude's directory (claude.ai/directory/manage, paid Claude plan) and ChatGPT's app directory accept the same server.

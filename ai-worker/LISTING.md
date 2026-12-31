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
| Client identification | DCR (`/register`) or CIMD (client id = https URL of the client's metadata, as Claude and VS Code use) |
| Redirect URIs | Any https URI the client registers (Google's `oauth-redirect*.googleusercontent.com/r/...`, Claude's `https://claude.ai/api/mcp/auth_callback`); loopback on any port |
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
  - Create or change a routine, exercise by exercise, with supersets, circuits and progression
  - Change the workout in progress: swap an exercise, make it lighter, tick sets
  - Correct a workout already logged
  - Move a day, set the week, run a programme of several weeks with deloads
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
- **User confirmation:** needed for every tool that changes data (all are marked destructive); the read tools are marked read-only.

## Reviewer test account and instructions

No account or password exists in FitSmarter, so there is nothing to seed and no 2FA:

1. Open https://chimuel12.github.io/fitsmarter-gym/ in a browser (desktop or phone). It works without signing in. Optionally tap Plan → add a routine, or log a weigh-in, so there is data to read.
2. Go to Settings → Cloud & AI → Connect an AI → **Get a sign-in code**.
3. In Gemini, connect FitSmarter; on the FitSmarter page that opens, type the code.
4. Keep the FitSmarter tab open and try the example prompts: changes appear in the tab at once.

## Claude (Connectors Directory)

Submit at claude.ai/directory/manage → Submit new → MCP connector (needs a paid Claude plan; listed as
a Community connector after an automatic scan).

- **Server URL:** `https://fitsmarter-ai.fitsmarter-push.workers.dev/mcp`, auth: OAuth (CIMD/DCR, detected)
- **Name:** FitSmarter
- **One-liner (≤200):** Your gym log in Claude: read your training and add exercises to today's workout, log sessions, routines and body weight in the free FitSmarter app.
- **Description (≤2000):** FitSmarter is a free, non-commercial gym and body-weight tracker for Android and the web. Connect it and manage your training by talking to Claude: "add sled hack squat to today's workout, 3 x 10" puts the exercise into the workout running on your phone within a second; "what did I train this week?" reads your plan, recent workouts with every set and your body weight; Claude can also log a finished session, create or change routines and their weekdays, and log a weigh-in. There is no account or password: tap "Get a sign-in code" in FitSmarter (Settings → Cloud & AI → Connect an AI) and type it on the sign-in page. Turn the connector off in the app to end every connection at once. The server keeps only your latest training summary and pending changes, no name or email.
- **Categories:** Health & fitness, Productivity
- **Docs:** https://chimuel12.github.io/fitsmarter-gym/ai.html · **Privacy:** .../privacy.html · **Support:** the contact in the privacy policy
- **Icon:** `frontend/public/icon-512.png`

## ChatGPT (apps directory)

Submitted as a plugin at platform.openai.com (Apps SDK). Needs a verified OpenAI organization first,
screenshots, test prompts with expected answers, and both web and mobile passing. The server already
publishes protected-resource and authorization-server metadata, PKCE and the `iss` parameter.

## Copilot

- **GitHub Copilot (VS Code):** works today as an HTTP MCP server with the address above (OAuth with a code). No directory to submit to beyond the public MCP registry.
- **Microsoft 365 Copilot (work accounts):** admins add MCP servers in Copilot Studio; a public listing is the "federated connector" partner program (learn.microsoft.com/microsoft-365/copilot/connectors/submit-federated-connector).
- **Copilot app (consumer):** no custom connectors yet.

## Still needed

1. **Access to Google Connected Console**: the interest form at https://connected.google.com/console/help/?apply (the developer applies; it asks for contact details and accepting Google's terms).
2. **Domain**: Google verifies the MCP server's domain with a file. Whether a `*.workers.dev` subdomain is accepted is not documented; if not, the worker needs a custom domain (a few euros a year) added in Cloudflare.
3. **Web app with the connector online**: the GitHub Pages site serves the FitSmarter web app the reviewers use; it gets the connector and these pages with the next push to `main`.
4. **Testers** for the unpublished version: Gmail accounts added in the console.
5. Claude's directory (claude.ai/directory/manage, paid Claude plan) and ChatGPT's app directory accept the same server.

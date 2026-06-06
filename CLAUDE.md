# Stagehand Browser Agent

A Node.js browser automation sub-agent using [Stagehand](https://github.com/browserbase/stagehand) + [Browserbase](https://browserbase.com). All browser sessions run remotely in the cloud — no local browser required. Designed to be called by other Claude agents to perform web browsing tasks on behalf of any user.

## Vision

This project is being built incrementally as a reusable sub-agent. Each new task adds a script and optionally a skill. Over time the skill library grows to cover a wide range of web automation capabilities. When mature, the whole repo (minus `sessions/` and `.env`) will be published to GitHub and wired up as a callable sub-agent.

**Development pattern:**
- New capability → new script in the project root
- Complex capability → new script + new skill in `.claude/skills/`
- New API quirks or gotchas → update CLAUDE.md and the relevant skill
- User-specific data (cookies, downloaded files, scraped output) → always in gitignored directories (`sessions/`, `output/`, etc.)
- Before any GitHub push → audit the full repo for sensitive data

## Stack

- **Stagehand v3** — browser automation framework (Playwright-based, AI-native)
- **Browserbase** — cloud browser infrastructure
- **Gemini 2.0 Flash** — LLM for `act()` / `extract()` / `observe()`
- **dotenv** — env management
- **zod** — schema validation for `extract()`

## Project structure

```
login.js          — interactive login via Browserbase live view; saves cookies to sessions/
save-cookies.js   — refreshes cookie file without re-logging in (if session still alive)
youtube.js        — example: verify YouTube login with saved cookies
sessions/         — gitignored; stores all user session cookies (one file per account/service)
.env              — API keys and per-deployment credentials (gitignored, never commit)
.env.example      — template showing all supported env vars
```

## Sensitive data policy

**`sessions/` and `.env` are gitignored.** Never commit them. They contain:
- `sessions/<COOKIES_NAME>-cookies.json` — live browser session cookies for the target account
- `.env` — API keys and login credentials

When deploying this agent for a different user or service, create a fresh `.env` (copy from `.env.example`) and run `login.js` to generate a new `sessions/` file. Multiple accounts can coexist by setting different `COOKIES_NAME` values.

## Environment variables

Copy `.env.example` to `.env` and fill in:

```
GEMINI_API_KEY="..."
BROWSERBASE_API_KEY="bb_live_..."
BROWSERBASE_PROJECT_ID="..."

email="user@example.com"
password="yourpassword"        # Must be quoted if it contains # or $

COOKIES_NAME="google"          # sessions/google-cookies.json
LOGIN_START_URL="https://accounts.google.com/signin"
LOGIN_SUCCESS_URL_CONTAINS="myaccount.google.com"
CAPTURE_URLS="https://www.youtube.com"   # comma-separated; visited before saving cookies
```

## Key API patterns (Stagehand v3)

```js
// Init — page is NOT returned by init(), NOT on stagehand.page
await stagehand.init();
const page = stagehand.context.pages()[0];

// Navigation
await page.goto("https://example.com");
await page.waitForLoadState("load");

// Actions — plain string only, NOT { action: "..." }
await stagehand.act("click the Sign In button");

// Typing — use locator.type(), NOT page.keyboard (doesn't exist) or page.type()
await page.locator('input[type="email"]').click();
await page.locator('input[type="email"]').type(value);  // Input.insertText; handles special chars

// Extraction — result is { pageText: "<aria tree string>" }, NOT schema field names
const result = await stagehand.extract({ instruction: "...", schema: z.object({...}) });
// Read result.pageText directly

// Cookie persistence
const { cookies } = await page.sendCDP("Network.getAllCookies");
fs.writeFileSync(cookiesFile, JSON.stringify(cookies, null, 2));

// Cookie restore
for (const c of cookies) { await page.sendCDP("Network.setCookie", c); }
```

## Authentication flow

1. Run `node login.js` — prints a Browserbase live view URL
2. Open the URL in a browser, log in manually (any 2FA method works)
3. Script detects login success, visits `CAPTURE_URLS` to collect cross-domain cookies, saves to `sessions/`
4. Future runs restore cookies from `sessions/` automatically — no re-login needed until they expire (~2 weeks)

**Never attempt programmatic login (filling credentials via script).** Major sites detect this and reject the session. Always use the live view.

## Multi-step ordering and checkout flows

### Collect all inputs before the session starts

Browserbase sessions time out while waiting for user input. Any value the user needs to provide mid-flow (OTP/SMS code, CAPTCHA answer, confirmation) must be passed in **before the script starts** — as a CLI arg or env var. Never pause mid-session waiting on stdin.

```js
// Good — code passed in upfront
const otpCode = process.argv[2] || process.env.OTP_CODE;

// Bad — session times out waiting
const code = await readline.question("Enter code: ");
```

### OTP/SMS handoff pattern for sub-agent use

When a flow requires an SMS code:
1. Script triggers the SMS send (enters phone number, submits)
2. Script **immediately exits or pauses** and signals back to the calling agent: `"OTP sent to +1-555-000-0000 — provide code to continue"`
3. Calling agent relays this to the user, receives the code, re-invokes the sub-agent with the code as an argument
4. Sub-agent resumes from after the SMS step

**Never retry the SMS trigger in a loop.** Each attempt sends another text. Retrying the phone number field 10 times = 10 texts to the user. Trigger it once, wait for the code to come back.

### Verify form selections before proceeding

After selecting a dropdown value (pickup time, size, location), always verify it registered before moving on. If the field still shows the default/empty state, the selection failed silently.

```js
await stagehand.act("Click the pickup time dropdown");
await page.waitForTimeout(1000);
await stagehand.act("Select the first available time slot");
await page.waitForTimeout(2000);
// Verify — if still empty, the click didn't register
await stagehand.act("If no pickup time is selected yet, click the time selector and choose the earliest option");
```

### Human takeover via Browserbase live view

Any time a flow requires a human — login, 2FA, CAPTCHA, age verification, or anything the agent can't handle — hand control to the user via the Browserbase live view URL. The session stays alive and the agent picks up exactly where the user left off.

```js
const sessionId = stagehand.browserbaseSessionId;
const liveViewUrl = `https://www.browserbase.com/sessions/${sessionId}`;

console.log("ACTION REQUIRED — open this URL in your browser:");
console.log(liveViewUrl);
console.log("Complete the step, then signal back so the script can continue.");
```

The live view gives the user a full interactive browser — mouse, keyboard, everything. It works for:
- Any login form (including 2FA, passkeys, phone prompts)
- CAPTCHA / bot challenges
- Age verification gates
- Anything that requires a physical device (tap on phone, security key)

**Signal back pattern for sub-agent use:** The script should pause after printing the URL and poll the page state (e.g. check the URL or page title every 2 seconds) until it detects the human completed the step, rather than waiting on stdin. This keeps the session alive without timing out.

```js
// Poll until human completes the step (e.g. gets past login)
const deadline = Date.now() + 5 * 60 * 1000; // 5 min timeout
while (Date.now() < deadline) {
  const url = page.url();
  if (url.includes("expected-post-login-path")) break;
  await page.waitForTimeout(2000);
}
```

### Third-party iframe embeds with bot protection (Cloudflare, etc.)

Many sites embed third-party services (menus, booking, checkout) inside iframes. Navigating directly to the embed URL gets Cloudflare-blocked. Always load the parent site first to establish cookies/referer, then navigate to the embed.

```js
// Load parent first
await page.goto("https://example.com/page-with-embed/");
await page.waitForLoadState("load");
await page.waitForTimeout(2000);
// Now navigate to the embed — Cloudflare sees a real browser with valid referer
await page.goto("https://embed.third-party.com/ID");
await page.waitForTimeout(5000); // extra wait for CF challenge to clear
```

### Use specific act() instructions to avoid misfires

`stagehand.act()` can click the wrong element when the context window shifts (e.g. after opening a size selector, other "Add to Cart" buttons become visible). Always name the specific product in the instruction.

```js
// Bad — may click wrong product's button after context shifts
await stagehand.act("Click Add to Cart");

// Good — unambiguous even with many products on screen
await stagehand.act("Click Add to Cart for the Blue Widget by Acme Co");
```

## Running

```bash
npm install
node login.js          # first-time setup or when cookies expire
node save-cookies.js   # refresh cookies without re-logging in
node youtube.js        # example: verify YouTube session
```

Agent driver:

```bash
node .claude/skills/run-stagehandbrowseragent/driver.mjs https://example.com
```

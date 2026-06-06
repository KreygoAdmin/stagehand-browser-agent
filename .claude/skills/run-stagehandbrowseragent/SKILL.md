---
name: run-stagehandbrowseragent
description: Run, test, and drive the Stagehand browser agent — launch a Browserbase session, restore saved cookies, navigate to a URL, and verify login state. Use this skill to start the agent, screenshot pages, check if sessions are alive, or re-authenticate.
---

# Stagehand Browser Agent

A Node.js browser automation agent that runs headless Chrome sessions via Browserbase using the Stagehand framework. Sessions run entirely in the cloud. Authentication state is persisted in `sessions/<COOKIES_NAME>-cookies.json` (gitignored).

The driver is `.claude/skills/run-stagehandbrowseragent/driver.mjs`. It loads saved cookies, opens a Browserbase session, navigates to a URL, and reports login status.

## Prerequisites

- Node.js 18+
- `.env` populated from `.env.example` (see CLAUDE.md for all vars)
- `sessions/<COOKIES_NAME>-cookies.json` — created by `login.js`

## Setup

```bash
npm install
```

## Run (agent path)

```bash
node .claude/skills/run-stagehandbrowseragent/driver.mjs https://www.youtube.com
```

Expected output:
```
Restored 44 cookies. Navigating to https://www.youtube.com...

--- Page State ---
URL:     https://www.youtube.com/
Title:   YouTube
Logged in: YES
------------------
```

If cookies are expired:
```
ERROR: Cookies expired. Re-run: node login.js
```

## Re-authentication (when cookies expire)

```bash
node login.js > /tmp/login-out.txt 2>&1 &
sleep 5 && grep "browserbase.com/sessions" /tmp/login-out.txt | head -1
```

Open the printed URL in your browser and log in manually. The script detects login, visits all `CAPTURE_URLS` to collect cross-domain cookies, and saves to `sessions/`. You have 5 minutes.

## Other scripts

```bash
node save-cookies.js   # refresh sessions/ without re-logging in (if cookies still valid)
node youtube.js        # example: verify YouTube login state
```

## Gotchas

- **Special characters in `.env` values must be quoted.** `password="abc#123"` not `password=abc#123` — dotenv treats unquoted `#` as a comment and silently truncates the value.

- **`stagehand.extract()` returns `pageText` (raw aria tree), not schema fields.** Read `result.pageText` directly; named schema fields are not populated.

- **`page` is not returned by `stagehand.init()`.** Use `stagehand.context.pages()[0]`.

- **`stagehand.act()` takes a plain string.** Not `{ action: "..." }`.

- **`page.keyboard` does not exist.** Use `page.locator(selector).type(text)` for typing.

- **Programmatic login triggers bot detection on major sites.** Always use the Browserbase live view URL for manual login.

- **Cookies are domain-scoped.** Set `CAPTURE_URLS` to all domains you need authenticated — they're visited before saving so all cookies are captured.

- **`sessions/` is gitignored.** It holds user-specific cookie files. Never commit it. Different users/accounts each get their own `.env` + `sessions/` setup.

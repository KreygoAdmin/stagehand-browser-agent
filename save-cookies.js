require("dotenv").config();
const { Stagehand } = require("@browserbasehq/stagehand");
const fs = require("fs");
const path = require("path");

// Refreshes cookies without re-logging in — only works if existing cookies are still valid.
// Set COOKIES_NAME and CAPTURE_URLS in .env to match your login.js config.

const SESSIONS_DIR = path.join(__dirname, "sessions");
const COOKIES_NAME = process.env.COOKIES_NAME || "session";
const COOKIES_FILE = path.join(SESSIONS_DIR, `${COOKIES_NAME}-cookies.json`);

const CAPTURE_URLS = process.env.CAPTURE_URLS
  ? process.env.CAPTURE_URLS.split(",").map((u) => u.trim())
  : [];

const CHECK_URL = process.env.LOGIN_START_URL || CAPTURE_URLS[0];
const LOGIN_SUCCESS_CONTAINS = process.env.LOGIN_SUCCESS_URL_CONTAINS || "";

async function saveFreshCookies() {
  if (!fs.existsSync(COOKIES_FILE)) {
    console.log(`No cookies file at ${COOKIES_FILE}. Run login.js first.`);
    process.exit(1);
  }

  const stagehand = new Stagehand({
    env: "BROWSERBASE",
    apiKey: process.env.BROWSERBASE_API_KEY,
    projectId: process.env.BROWSERBASE_PROJECT_ID,
    modelName: "google/gemini-2.0-flash",
    modelClientOptions: { apiKey: process.env.GEMINI_API_KEY },
    verbose: 1,
  });

  await stagehand.init();
  const page = stagehand.context.pages()[0];

  const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, "utf8"));
  console.log(`Loading ${cookies.length} existing cookies...`);
  for (const cookie of cookies) {
    try { await page.sendCDP("Network.setCookie", cookie); } catch {}
  }

  // Verify session is still alive
  if (CHECK_URL) {
    console.log(`Checking session at ${CHECK_URL}...`);
    await page.goto(CHECK_URL);
    await page.waitForLoadState("load");
    await page.waitForTimeout(2000);

    const url = page.url();
    const expired = url.includes("signin") || url.includes("login") ||
      (LOGIN_SUCCESS_CONTAINS && !url.includes(LOGIN_SUCCESS_CONTAINS));

    if (expired) {
      console.log("Session expired — run login.js to re-authenticate.");
      await stagehand.close();
      process.exit(1);
    }
    console.log("Session active ✓");
  }

  // Visit all capture URLs to collect their domain cookies
  for (const url of CAPTURE_URLS) {
    if (url === CHECK_URL) continue;
    console.log(`Visiting ${url}...`);
    await page.goto(url);
    await page.waitForLoadState("load");
    await page.waitForTimeout(2000);
  }

  const { cookies: allCookies } = await page.sendCDP("Network.getAllCookies");
  fs.writeFileSync(COOKIES_FILE, JSON.stringify(allCookies, null, 2));
  console.log(`Saved ${allCookies.length} cookies to ${COOKIES_FILE}`);

  await stagehand.close();
}

saveFreshCookies().catch(console.error);

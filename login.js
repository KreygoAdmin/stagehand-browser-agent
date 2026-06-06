require("dotenv").config();
const { Stagehand } = require("@browserbasehq/stagehand");
const fs = require("fs");
const path = require("path");

// Session cookies are stored in sessions/ (gitignored)
// COOKIES_NAME can be overridden via env, defaults to "session"
const SESSIONS_DIR = path.join(__dirname, "sessions");
const COOKIES_NAME = process.env.COOKIES_NAME || "session";
const COOKIES_FILE = path.join(SESSIONS_DIR, `${COOKIES_NAME}-cookies.json`);

// After login, visit these URLs to capture their domain cookies before saving.
// Override via env as a comma-separated list, e.g. CAPTURE_URLS="https://a.com,https://b.com"
const CAPTURE_URLS = process.env.CAPTURE_URLS
  ? process.env.CAPTURE_URLS.split(",").map((u) => u.trim())
  : [];

// URL to navigate to before waiting for manual login
const LOGIN_START_URL = process.env.LOGIN_START_URL || "about:blank";

// Detection: login is complete when the current URL matches this string
// Override via env, e.g. LOGIN_SUCCESS_URL_CONTAINS="dashboard"
const LOGIN_SUCCESS_CONTAINS = process.env.LOGIN_SUCCESS_URL_CONTAINS || "";

async function login() {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });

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

  // Try restoring existing cookies first
  if (fs.existsSync(COOKIES_FILE)) {
    console.log(`Restoring saved cookies from ${COOKIES_FILE}...`);
    const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, "utf8"));
    for (const cookie of cookies) {
      try { await page.sendCDP("Network.setCookie", cookie); } catch {}
    }
    console.log(`Restored ${cookies.length} cookies.`);

    if (LOGIN_SUCCESS_CONTAINS) {
      await page.goto(LOGIN_START_URL);
      await page.waitForLoadState("load");
      await page.waitForTimeout(2000);
      if (page.url().includes(LOGIN_SUCCESS_CONTAINS)) {
        console.log("Already logged in via saved cookies!");
        console.log("URL:", page.url());
        await stagehand.close();
        return;
      }
      console.log("Cookies expired or invalid, re-logging in...");
    }
  }

  // Print live view URL for manual login
  const sessionId = stagehand.browserbaseSessionId;
  const liveViewUrl = `https://www.browserbase.com/sessions/${sessionId}`;

  console.log("\n==========================================");
  console.log("OPEN THIS URL IN YOUR BROWSER TO LOG IN:");
  console.log(liveViewUrl);
  console.log("==========================================\n");
  console.log(`Navigate to ${LOGIN_START_URL} and log in manually.`);
  console.log("The script will detect when you're logged in and save your session.\n");

  if (LOGIN_START_URL !== "about:blank") {
    await page.goto(LOGIN_START_URL);
  }

  // Poll until login detected (up to 5 minutes)
  const deadline = Date.now() + 5 * 60 * 1000;
  let loggedIn = false;

  while (Date.now() < deadline) {
    const url = page.url();
    const isLoggedIn = LOGIN_SUCCESS_CONTAINS
      ? url.includes(LOGIN_SUCCESS_CONTAINS)
      : url !== LOGIN_START_URL && !url.includes("signin") && !url.includes("login") && url !== "about:blank";

    if (isLoggedIn) {
      loggedIn = true;
      break;
    }

    process.stdout.write(`\rWaiting for login... (${Math.round((deadline - Date.now()) / 1000)}s remaining)`);
    await page.waitForTimeout(2000);
  }

  console.log("");

  if (loggedIn) {
    // Visit any extra domains to capture their cookies before saving
    for (const url of CAPTURE_URLS) {
      console.log(`Visiting ${url} to capture cookies...`);
      await page.goto(url);
      await page.waitForLoadState("load");
      await page.waitForTimeout(2000);
    }

    await saveCookies(page);
    console.log(`Done! Cookies saved to ${COOKIES_FILE}`);
    console.log("Future runs will restore these cookies automatically.");
  } else {
    console.log("Timed out waiting for login.");
  }

  await stagehand.close();
}

async function saveCookies(page) {
  const { cookies } = await page.sendCDP("Network.getAllCookies");
  fs.writeFileSync(COOKIES_FILE, JSON.stringify(cookies, null, 2));
  console.log(`Saved ${cookies.length} cookies.`);
}

login().catch(console.error);

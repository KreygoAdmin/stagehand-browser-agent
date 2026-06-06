require("dotenv").config();
const { Stagehand } = require("@browserbasehq/stagehand");
const fs = require("fs");
const path = require("path");

// Example script: verify YouTube login using saved session cookies.
// Reads from sessions/google-cookies.json (or COOKIES_NAME env override).

const SESSIONS_DIR = path.join(__dirname, "sessions");
const COOKIES_NAME = process.env.COOKIES_NAME || "google";
const COOKIES_FILE = path.join(SESSIONS_DIR, `${COOKIES_NAME}-cookies.json`);

async function checkYouTube() {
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

  if (!fs.existsSync(COOKIES_FILE)) {
    console.log(`No cookies file at ${COOKIES_FILE}. Run login.js first.`);
    await stagehand.close();
    return;
  }

  console.log("Restoring saved cookies...");
  const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, "utf8"));
  for (const cookie of cookies) {
    try { await page.sendCDP("Network.setCookie", cookie); } catch {}
  }
  console.log(`Restored ${cookies.length} cookies.`);

  console.log("Navigating to YouTube...");
  await page.goto("https://www.youtube.com");
  await page.waitForLoadState("load");
  await page.waitForTimeout(2000);

  // Detect login state from aria tree (stagehand.extract returns pageText, not schema fields)
  const result = await stagehand.extract({
    instruction: "What buttons and links are visible in the page header?",
    schema: {},
  });

  const raw = result?.pageText ?? "";
  const loggedIn = raw.includes("Account menu") || raw.includes("Avatar image") || raw.includes("Notifications");
  const signedOut = raw.includes("Sign in");

  console.log("\nYouTube login status:", loggedIn ? "LOGGED IN" : signedOut ? "NOT LOGGED IN" : "UNKNOWN");

  await stagehand.close();
}

checkYouTube().catch(console.error);

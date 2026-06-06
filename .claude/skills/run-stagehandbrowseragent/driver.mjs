#!/usr/bin/env node
/**
 * Smoke driver for stagehandbrowseragent.
 * Loads saved Google cookies, navigates to a target URL via Browserbase/Stagehand,
 * and extracts a summary of what's visible on the page.
 *
 * Usage:
 *   node driver.mjs [url]
 *
 * Defaults to https://www.youtube.com if no URL given.
 * Requires: .env with BROWSERBASE_API_KEY, BROWSERBASE_PROJECT_ID, GEMINI_API_KEY
 * Requires: google-cookies.json (run login.js first if missing)
 */

import { createRequire } from "module";
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "../../..");

// Load .env from project root
process.chdir(projectRoot);
require("dotenv").config();

const { Stagehand } = require("@browserbasehq/stagehand");
const { z } = require("zod");

const COOKIES_NAME = process.env.COOKIES_NAME || "google";
const COOKIES_FILE = resolve(projectRoot, "sessions", `${COOKIES_NAME}-cookies.json`);
const targetUrl = process.argv[2] || "https://www.youtube.com";

async function run() {
  // Verify prerequisites
  const missing = ["BROWSERBASE_API_KEY", "BROWSERBASE_PROJECT_ID", "GEMINI_API_KEY"].filter(
    (k) => !process.env[k]
  );
  if (missing.length) {
    console.error("Missing env vars:", missing.join(", "));
    console.error("Copy .env.example to .env and fill in values.");
    process.exit(1);
  }
  if (!existsSync(COOKIES_FILE)) {
    console.error("No google-cookies.json found. Run: node login.js");
    process.exit(1);
  }

  const stagehand = new Stagehand({
    env: "BROWSERBASE",
    apiKey: process.env.BROWSERBASE_API_KEY,
    projectId: process.env.BROWSERBASE_PROJECT_ID,
    modelName: "google/gemini-2.0-flash",
    modelClientOptions: { apiKey: process.env.GEMINI_API_KEY },
    verbose: 0,
  });

  await stagehand.init();
  const page = stagehand.context.pages()[0];

  // Restore cookies
  const cookies = JSON.parse(readFileSync(COOKIES_FILE, "utf8"));
  for (const cookie of cookies) {
    try { await page.sendCDP("Network.setCookie", cookie); } catch {}
  }
  console.log(`Restored ${cookies.length} cookies. Navigating to ${targetUrl}...`);

  await page.goto(targetUrl);
  await page.waitForLoadState("load");
  await page.waitForTimeout(2000);

  const url = page.url();
  const title = await page.title();

  // Check if still logged in (redirect to sign-in = expired cookies)
  if (url.includes("accounts.google.com/signin")) {
    console.error("ERROR: Cookies expired. Re-run: node login.js");
    await stagehand.close();
    process.exit(1);
  }

  // Check login by looking for known logged-in indicators in the aria tree
  const snapshot = await stagehand.extract({
    instruction: "List the top-level navigation and header buttons visible on the page.",
    schema: z.object({ items: z.array(z.string()) }),
  });

  const raw = snapshot?.pageText ?? JSON.stringify(snapshot);
  const loggedIn = raw.includes("Account menu") || raw.includes("Avatar image") ||
    raw.includes("Notifications") || raw.includes("Create");
  const signedOut = raw.includes("Sign in");

  console.log("\n--- Page State ---");
  console.log("URL:    ", url);
  console.log("Title:  ", title);
  console.log("Logged in:", loggedIn ? "YES" : signedOut ? "NO (Sign in button visible)" : "UNKNOWN");
  console.log("------------------\n");

  await stagehand.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

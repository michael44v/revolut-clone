#!/usr/bin/env node
/**
 * Minimal Browserless example: load a public page on a managed browser.
 *
 * Docs: https://docs.browserless.io/baas/quick-start
 *
 *   export BROWSERLESS_TOKEN=...   # token from https://browserless.io/account/
 *   node scripts/browserless-example.mjs
 */
import { chromium } from "playwright-core";

const DEFAULT_ENDPOINT = "wss://production-sfo.browserless.io";
const TARGET_URL = "https://example.com/";

const token = (process.env.BROWSERLESS_TOKEN ?? "").trim();

function redact(message) {
  return token ? String(message).split(token).join("***") : String(message);
}

if (!token) {
  console.error(
    "BROWSERLESS_TOKEN is not set. Add the token from https://browserless.io/account/ " +
      "to your environment, e.g.\n  export BROWSERLESS_TOKEN=...",
  );
  process.exit(1);
}

// Allow another Browserless region through BROWSERLESS_ENDPOINT (default: US West).
const host = (process.env.BROWSERLESS_ENDPOINT ?? "").trim() || DEFAULT_ENDPOINT;
const endpoint = `${host}${host.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;

let browser;
try {
  browser = await chromium.connectOverCDP(endpoint);
  // Browserless recommends reusing the default context.
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(TARGET_URL, { waitUntil: "domcontentloaded" });
  console.log(`Browserless answered: ${await page.title()} (${TARGET_URL})`);
} catch (error) {
  console.error(`Could not connect to Browserless: ${redact(error?.message ?? error)}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
}

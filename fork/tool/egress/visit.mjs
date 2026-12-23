// Uses the running app like a person would, in a browser of its own, and collects every address the
// page asks for.
import { createRequire } from "node:module";
import * as path from "node:path";
import { cacheDir } from "../toolchain.mjs";

const SETTLE_MS = 4000;
const PAGES = [
  "/settings/general",
  "/settings/providers",
  "/settings/source-control",
  "/settings/connections",
  "/settings/voice",
  "/settings/diagnostics",
  "/usage",
];

/** @returns `[{ host, page }]` for every request that left this computer */
export async function visit(repo, pairingUrl, seconds) {
  // Where `./fk run` keeps the browser that the tests use.
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(cacheDir(process.env), "browsers");
  // The browser driver is the app's own, installed for its tests; the tool itself depends on nothing.
  const driver = path.join(repo, "apps/web/node_modules/playwright");
  const { chromium } = createRequire(import.meta.url)(driver);
  const browser = await chromium.launch({ channel: "chromium-headless-shell" });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const asked = [];
    const note = (address) => {
      const url = new URL(address);
      if (!/^(?:https?|wss?):$/.test(url.protocol)) return;
      if (/^(?:127\.|localhost$|\[::1\]$)/.test(url.hostname)) return;
      asked.push({ host: url.hostname, page: new URL(page.url()).pathname });
    };
    context.on("request", (request) => note(request.url()));
    page.on("websocket", (socket) => note(socket.url()));
    await context.route(
      (url) => !/^(?:127\.|localhost$|\[::1\]$)/.test(url.hostname),
      (route) => route.abort(),
    );
    await page.goto(pairingUrl);
    await page.waitForTimeout(SETTLE_MS * 2);
    for (const target of PAGES) {
      await page.goto(new URL(target, pairingUrl).href);
      await page.waitForTimeout(SETTLE_MS);
    }
    // The page stays open for what it asks for later.
    await page.waitForTimeout(seconds * 1000);
    return asked;
  } finally {
    await browser.close();
  }
}

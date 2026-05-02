/**
 * Playwright Persistent Browser Manager
 *
 * - Launches a stealth Chromium persistent context (cookies survive restarts).
 * - Exposes getPage(name), takeScreenshot(page, label), runScript(name, params), closeBrowser().
 * - Screenshots are saved to data/screenshots/ and returned as base64.
 */

const path = require('path');
const fs = require('fs');

/* ------------------------------------------------------------------ */
/*  Paths                                                              */
/* ------------------------------------------------------------------ */
const DATA_DIR = path.join(__dirname, '..', 'data');
const SESSION_DIR = path.join(DATA_DIR, 'sessions');
const SCREENSHOT_DIR = path.join(DATA_DIR, 'screenshots');

for (const d of [SESSION_DIR, SCREENSHOT_DIR]) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

/* ------------------------------------------------------------------ */
/*  State                                                              */
/* ------------------------------------------------------------------ */
let _context = null; // BrowserContext (persistent)
/** @type {Map<string, import('playwright').Page>} */
const _pages = new Map();

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
function headless() {
  const v = (process.env.PLAYWRIGHT_HEADLESS || '').trim().toLowerCase();
  return v === 'true' || v === '1';
}

/* ------------------------------------------------------------------ */
/*  Core API                                                           */
/* ------------------------------------------------------------------ */

/**
 * Lazily launch a persistent Chromium context with stealth.
 * Reuses the same context for the lifetime of the server process.
 */
async function ensureBrowser() {
  if (_context) return _context;

  let chromium;
  try {
    // Try playwright-extra + stealth first
    const { chromium: pxChromium } = require('playwright-extra');
    const StealthPlugin = require('puppeteer-extra-plugin-stealth');
    pxChromium.use(StealthPlugin());
    chromium = pxChromium;
  } catch {
    // Fall back to vanilla playwright
    const pw = require('playwright');
    chromium = pw.chromium;
  }

  _context = await chromium.launchPersistentContext(SESSION_DIR, {
    headless: headless(),
    viewport: { width: 1280, height: 800 },
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
    ],
    ignoreDefaultArgs: ['--enable-automation'],
  });

  // Close the default blank page that persistent contexts create
  const pages = _context.pages();
  if (pages.length === 1 && pages[0].url() === 'about:blank') {
    // keep it — we'll reuse it on first getPage call
  }

  console.log('[playwright] persistent context ready');
  return _context;
}

/**
 * Get (or create) a named page/tab.
 * Pages are cached by name so repeated calls reuse the same tab.
 *
 * @param {string} name  Logical name, e.g. "blinkit"
 * @returns {Promise<import('playwright').Page>}
 */
async function getPage(name) {
  const existing = _pages.get(name);
  if (existing && !existing.isClosed()) return existing;

  const ctx = await ensureBrowser();

  // Reuse the first about:blank page if available
  const blanks = ctx.pages().filter((p) => p.url() === 'about:blank');
  const page = blanks.length ? blanks[0] : await ctx.newPage();

  _pages.set(name, page);
  return page;
}

/**
 * Take a screenshot and save it to data/screenshots/.
 * Returns { filePath, base64 }.
 *
 * @param {import('playwright').Page} page
 * @param {string} label  Human-readable label for the filename
 */
async function takeScreenshot(page, label = 'screenshot') {
  const ts = Date.now();
  const safeName = label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const filename = `${safeName}_${ts}.png`;
  const filePath = path.join(SCREENSHOT_DIR, filename);

  const buffer = await page.screenshot({ fullPage: false });
  fs.writeFileSync(filePath, buffer);

  const base64 = buffer.toString('base64');
  return { filePath, base64, filename };
}

/**
 * Dispatch to a script file by name.
 * Scripts live in server/tools/ and must export an async function
 * that accepts (page, params, { takeScreenshot }).
 *
 * @param {string} scriptName   e.g. "blinkit"
 * @param {object} params       Passed straight through to the script
 */
async function runScript(scriptName, params) {
  const page = await getPage(scriptName);

  const scriptPath = path.join(
    __dirname, '..', 'server', 'tools', `${scriptName}.js`,
  );
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Script "${scriptName}" not found at ${scriptPath}`);
  }

  const mod = require(scriptPath);
  // Convention: the module exports a `run` function for automation
  if (typeof mod.run !== 'function') {
    throw new Error(`Script "${scriptName}" does not export a run() function`);
  }

  return mod.run(page, params, { takeScreenshot });
}

/**
 * Graceful shutdown — close context & browser.
 */
async function closeBrowser() {
  for (const [, page] of _pages) {
    try { if (!page.isClosed()) await page.close(); } catch { /* ignore */ }
  }
  _pages.clear();
  if (_context) {
    try { await _context.close(); } catch { /* ignore */ }
    _context = null;
  }
  console.log('[playwright] browser closed');
}

module.exports = {
  ensureBrowser,
  getPage,
  takeScreenshot,
  runScript,
  closeBrowser,
};

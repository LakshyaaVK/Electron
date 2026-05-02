/**
 * Playwright persistent context — delegates to lib/playwright-manager.
 * Keeps the same exports so existing consumers don't break.
 */

const pm = require('../lib/playwright-manager');

async function getContext() {
  return pm.ensureBrowser();
}

async function getPage(name) {
  return pm.getPage(name || 'default');
}

async function takeScreenshot(page, label) {
  return pm.takeScreenshot(page, label);
}

async function saveSessions() {
  /* Persistent context auto-saves cookies to data/sessions/ */
  return { ok: true };
}

async function initSessionManager() {
  /* Browser is lazy-launched on first getPage/ensureBrowser call */
  console.log('[session-manager] ready (lazy Playwright init)');
}

module.exports = {
  getContext,
  getPage,
  takeScreenshot,
  saveSessions,
  initSessionManager,
};

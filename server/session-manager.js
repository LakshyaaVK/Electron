/**
 * Playwright persistent context — Phase 3.
 * Single shared browser; pre-warm on server start when implemented.
 */

async function getContext() {
  return null;
}

async function getPage(_name) {
  const ctx = await getContext();
  if (!ctx) throw new Error('Session manager not initialized (Phase 3)');
  return null;
}

async function takeScreenshot(_page) {
  return null;
}

async function saveSessions() {
  return { ok: true };
}

async function initSessionManager() {
  /* Phase 3: chromium.launchPersistentContext('./data/sessions', { ... }) */
}

module.exports = {
  getContext,
  getPage,
  takeScreenshot,
  saveSessions,
  initSessionManager,
};

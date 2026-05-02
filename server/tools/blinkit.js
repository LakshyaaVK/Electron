/**
 * Blinkit Grocery Automation
 *
 * Searches for items, uses LLM to pick the best matching product,
 * adds them to cart, proceeds to checkout, and returns the order summary.
 * NEVER auto-confirms payment.
 */

const BLINKIT_URL = 'https://blinkit.com';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForNetworkIdle(page) {
  try {
    await page.waitForLoadState('networkidle', { timeout: 8000 });
  } catch { /* best-effort */ }
}

/* ------------------------------------------------------------------ */
/*  LLM product picker — fast reasoning via Groq                      */
/* ------------------------------------------------------------------ */

/**
 * Ask the LLM which product best matches what the user wants.
 * Returns the 0-based index of the best match, or 0 as fallback.
 *
 * @param {string} wanted - What the user asked for (e.g. "milk")
 * @param {string[]} products - List of product names from search results
 * @returns {Promise<number>} index of the best match
 */
async function pickBestProduct(wanted, products) {
  if (!products.length) return 0;
  if (products.length === 1) return 0;

  // Build a numbered list for the LLM
  const numbered = products.map((p, i) => `${i + 1}. ${p}`).join('\n');

  const prompt = `The user wants to buy: "${wanted}"

Here are the search results from Blinkit:
${numbered}

Which product number is the BEST match for what the user wants? Consider:
- Exact name match over partial
- The basic/plain version over flavored variants
- Smaller/standard quantity over bulk

Reply with ONLY the number (e.g. "3"). Nothing else.`;

  // Try Groq first (fastest), then Gemini
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  try {
    if (groqKey) {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a product matching assistant. Reply with only a number.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0,
          max_tokens: 5,
        }),
      });
      const data = await r.json();
      const answer = data.choices?.[0]?.message?.content?.trim();
      const num = parseInt(answer, 10);
      if (num >= 1 && num <= products.length) {
        console.log(`[blinkit] LLM picked product #${num} for "${wanted}": "${products[num - 1]}"`);
        return num - 1; // convert to 0-based
      }
    }

    if (geminiKey) {
      const { GoogleGenerativeAI } = require('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
      const result = await model.generateContent(prompt);
      const answer = result.response.text()?.trim();
      const num = parseInt(answer, 10);
      if (num >= 1 && num <= products.length) {
        console.log(`[blinkit] LLM picked product #${num} for "${wanted}": "${products[num - 1]}"`);
        return num - 1;
      }
    }
  } catch (e) {
    console.warn(`[blinkit] LLM pick failed, using first result:`, e.message || e);
  }

  // Fallback: simple string matching
  const lower = wanted.toLowerCase();
  const idx = products.findIndex((p) => p.toLowerCase().includes(lower));
  return idx >= 0 ? idx : 0;
}

/* ------------------------------------------------------------------ */
/*  Search & Add                                                       */
/* ------------------------------------------------------------------ */

/**
 * Search for a single item, use LLM to pick the best result, and add to cart.
 *
 * @param {import('playwright').Page} page
 * @param {string} item
 * @param {{ takeScreenshot: Function }} helpers
 * @returns {{ item: string, added: boolean, picked: string|null, message: string }}
 */
async function searchAndAdd(page, item, { takeScreenshot }) {
  // --- Step 1: Navigate to search or find search input ---
  try {
    const searchLink = await page.$('a[href*="search"], a[class*="SearchBar"]');
    if (searchLink) {
      await searchLink.click();
      await sleep(1500);
    }
  } catch { /* fallthrough */ }

  // Find the search input
  let searchInput = null;
  const inputSelectors = [
    'input[class*="SearchBarContainer"]',
    'input[class*="Input"][placeholder*="Search"]',
    'input[placeholder*="Search"]',
    'input[placeholder*="search"]',
    'input[type="search"]',
    'input[type="text"]',
  ];

  for (const sel of inputSelectors) {
    try {
      searchInput = await page.waitForSelector(sel, { timeout: 3000 });
      if (searchInput) break;
    } catch { /* try next */ }
  }

  if (!searchInput) {
    await takeScreenshot(page, `blinkit_no_search_${item.replace(/\s+/g, '_')}`);
    return { item, added: false, picked: null, message: `Could not find search input for "${item}"` };
  }

  // --- Step 2: Clear and type the item name ---
  await searchInput.click();
  await sleep(300);
  await searchInput.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await sleep(200);
  await searchInput.fill(item);
  await sleep(2500);
  await waitForNetworkIdle(page);

  await takeScreenshot(page, `blinkit_search_${item.replace(/\s+/g, '_')}`);

  // --- Step 3: Scrape product names from search results ---
  const productData = await page.evaluate(() => {
    const products = [];
    // Blinkit product cards typically have product name in a specific structure
    // Look for product name elements
    const nameSelectors = [
      'div[class*="Product__UpdatedTitle"]',
      'div[class*="plp-product__details--title"]',
      '[class*="ProductName"]',
      '[class*="product-name"]',
      'div[role="button"] div[class*="tw-text-300"]',
    ];

    for (const sel of nameSelectors) {
      const els = document.querySelectorAll(sel);
      if (els.length > 0) {
        els.forEach((el) => {
          const name = el.textContent?.trim();
          if (name && name.length > 1 && name.length < 120) {
            products.push(name);
          }
        });
        if (products.length > 0) break;
      }
    }

    // Fallback: grab text from product card containers
    if (products.length === 0) {
      const cards = document.querySelectorAll('div[role="button"]');
      cards.forEach((card) => {
        const text = card.textContent?.trim();
        // Filter out cards that are just buttons or too short
        if (text && text.length > 5 && text.length < 200 && text.includes('₹')) {
          // Extract just the product name (first meaningful line)
          const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 2);
          if (lines.length > 0) {
            products.push(lines[0]);
          }
        }
      });
    }

    return products.slice(0, 10); // Top 10 results max
  });

  console.log(`[blinkit] Search "${item}" found ${productData.length} products:`, productData);

  if (!productData.length) {
    await takeScreenshot(page, `blinkit_no_results_${item.replace(/\s+/g, '_')}`);
    return { item, added: false, picked: null, message: `No search results found for "${item}"` };
  }

  // --- Step 4: Use LLM to pick the best product ---
  const bestIndex = await pickBestProduct(item, productData);
  const pickedName = productData[bestIndex] || productData[0];
  console.log(`[blinkit] Picking product #${bestIndex + 1}: "${pickedName}" for "${item}"`);

  // --- Step 5: Click ADD on the chosen product ---
  // Find all ADD buttons and click the one at bestIndex
  const addSelectors = [
    'div.tw-bg-green-050[role="button"]',
    'div[class*="tw-bg-green"][role="button"]',
    'button:has-text("ADD")',
    'div[role="button"]:has-text("ADD")',
    'button:has-text("Add")',
  ];

  let added = false;
  for (const sel of addSelectors) {
    try {
      const buttons = await page.$$(sel);
      if (buttons.length > bestIndex) {
        const targetBtn = buttons[bestIndex];
        await targetBtn.scrollIntoViewIfNeeded();
        await sleep(300);
        await targetBtn.click();
        added = true;
        await sleep(1500);
        break;
      } else if (buttons.length > 0) {
        // If fewer buttons than expected, click the first available
        await buttons[0].scrollIntoViewIfNeeded();
        await sleep(300);
        await buttons[0].click();
        added = true;
        await sleep(1500);
        break;
      }
    } catch { /* try next selector */ }
  }

  if (!added) {
    await takeScreenshot(page, `blinkit_no_add_${item.replace(/\s+/g, '_')}`);
    return { item, added: false, picked: pickedName, message: `Could not click ADD for "${pickedName}"` };
  }

  await takeScreenshot(page, `blinkit_added_${item.replace(/\s+/g, '_')}`);
  return { item, added: true, picked: pickedName, message: `Added "${pickedName}" to cart` };
}

/* ------------------------------------------------------------------ */
/*  Checkout                                                           */
/* ------------------------------------------------------------------ */

async function goToCheckout(page, { takeScreenshot }) {
  try {
    await page.goto(`${BLINKIT_URL}/cart`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await sleep(2000);
    await waitForNetworkIdle(page);
  } catch {
    const cartSelectors = [
      'div[class*="CheckoutStrip"]',
      'a[href*="cart"]',
      'button:has-text("View Cart")',
      'button:has-text("Proceed")',
    ];
    for (const sel of cartSelectors) {
      try {
        const btn = await page.waitForSelector(sel, { timeout: 3000 });
        if (btn) { await btn.click(); await sleep(2000); break; }
      } catch { /* try next */ }
    }
  }

  await takeScreenshot(page, 'blinkit_checkout');

  let total = null;
  let summary = '';
  try {
    const bodyText = await page.evaluate(() => document.body.innerText);
    const totalMatch = bodyText.match(/(?:Total|Grand Total|To Pay|Payable)[^\n₹]*[₹Rs.]*\s*([\d,.]+)/i);
    if (totalMatch) total = `₹${totalMatch[1]}`;
    const lines = bodyText.split('\n').filter((l) => l.trim());
    summary = lines.slice(0, 30).join('\n');
  } catch { /* best-effort */ }

  return { total, summary };
}

/* ------------------------------------------------------------------ */
/*  Main entry point                                                   */
/* ------------------------------------------------------------------ */

async function run(page, params, helpers) {
  const items = params?.items || [];
  if (!items.length) {
    return { success: false, message: 'No items provided. Pass { items: ["milk", "bread", ...] }' };
  }

  // Navigate to Blinkit
  try {
    await page.goto(BLINKIT_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
  } catch {
    await page.goto(BLINKIT_URL, { waitUntil: 'load', timeout: 30000 });
  }
  await sleep(3000);
  await waitForNetworkIdle(page);
  await helpers.takeScreenshot(page, 'blinkit_homepage');

  // Check login
  const pageText = await page.evaluate(() => document.body.innerText);
  const needsLogin = pageText.toLowerCase().includes('login') &&
    pageText.toLowerCase().includes('phone') &&
    !pageText.toLowerCase().includes('deliver');
  if (needsLogin) {
    await helpers.takeScreenshot(page, 'blinkit_needs_login');
    return {
      success: false,
      message: 'Blinkit requires login. Please log in in the browser window, then try again.',
      needs_login: true,
    };
  }

  // Search and add each item
  const results = [];
  for (const item of items) {
    try {
      await page.goto(BLINKIT_URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await sleep(2000);
    } catch { /* best-effort */ }

    const result = await searchAndAdd(page, item, helpers);
    results.push(result);
    await sleep(500);
  }

  // Proceed to checkout
  const checkout = await goToCheckout(page, helpers);
  const addedCount = results.filter((r) => r.added).length;
  const pickedItems = results.filter((r) => r.added).map((r) => r.picked).join(', ');

  return {
    success: addedCount > 0,
    items_added: addedCount,
    items_failed: items.length - addedCount,
    results,
    picked_items: pickedItems,
    order_summary: checkout.summary || 'Could not extract order summary',
    total: checkout.total,
    message: `Added ${addedCount}/${items.length} items to cart (${pickedItems}). ${checkout.total ? `Total: ${checkout.total}.` : ''} Review the order in the browser — payment was NOT confirmed.`,
    payment_confirmed: false,
  };
}

async function orderBlinkit(params) {
  const { getPage, takeScreenshot } = require('../../lib/playwright-manager');
  const page = await getPage('blinkit');
  return run(page, params, { takeScreenshot });
}

module.exports = { run, orderBlinkit };

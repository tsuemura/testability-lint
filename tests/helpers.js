import { analyzeTestability } from '../src/index.js';

/**
 * Render an HTML fragment and inspect it. No server and no application under
 * test — `setContent` is enough to exercise every rule.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} body
 * @param {Parameters<typeof analyzeTestability>[1]} [options]
 */
export async function analyze(page, body, options) {
  await page.setContent(`<!doctype html><html lang="en"><body>${body}</body></html>`);
  return analyzeTestability(page, options);
}

/** Rule names of the findings, sorted, for order-independent assertions. */
export const rulesOf = (findings) => findings.map((f) => f.rule).sort();

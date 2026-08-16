import { expect, test } from '@playwright/test';

import { RULES, analyzeTestability, formatFindings } from '../src/index.js';
import { analyze, rulesOf } from './helpers.js';

const AMBIGUOUS_AND_INEFFECTIVE = `<main>
   <p aria-label="Description">Task description</p>
   <form><button type="submit">Submit</button></form>
   <form><button type="submit">Submit</button></form>
 </main>`;

test.describe('analyzeTestability options', () => {
  test('rules narrows the report', async ({ page }) => {
    const all = await analyze(page, AMBIGUOUS_AND_INEFFECTIVE);
    expect(rulesOf(all)).toEqual(['ambiguous-control', 'ineffective-aria-label']);

    const filtered = await analyze(page, AMBIGUOUS_AND_INEFFECTIVE, {
      rules: ['ambiguous-control'],
    });
    expect(rulesOf(filtered)).toEqual(['ambiguous-control']);
  });

  test('an empty rules list reports nothing', async ({ page }) => {
    const findings = await analyze(page, AMBIGUOUS_AND_INEFFECTIVE, { rules: [] });
    expect(findings).toHaveLength(0);
  });

  test('root scopes both the ambiguity and the aria-label rules', async ({ page }) => {
    await page.setContent(`<!doctype html><html lang="en"><body>
      <header><p aria-label="Tagline">Ignore me</p><button>Menu</button><button>Menu</button></header>
      <main><p aria-label="Description">Look at me</p></main>
    </body></html>`);

    const scoped = await analyzeTestability(page, { root: page.getByRole('main') });
    expect(scoped).toHaveLength(1);
    expect(scoped[0].target).toContain('Description');

    const whole = await analyzeTestability(page);
    expect(rulesOf(whole)).toEqual([
      'ambiguous-control',
      'ineffective-aria-label',
      'ineffective-aria-label',
    ]);
  });

  test('root itself is inspected, not just its descendants', async ({ page }) => {
    await page.setContent(
      `<!doctype html><html lang="en"><body><main><p id="t" aria-label="Description">Task</p></main></body></html>`,
    );
    const findings = await analyzeTestability(page, { root: page.locator('#t') });
    expect(rulesOf(findings)).toEqual(['ineffective-aria-label']);
  });
});

test.describe('formatFindings', () => {
  test('reports a clean page', () => {
    expect(formatFindings([])).toBe('No testability problems found.');
  });

  test('renders severity, rule, and target for each finding', async ({ page }) => {
    const findings = await analyze(page, AMBIGUOUS_AND_INEFFECTIVE);
    const text = formatFindings(findings);
    expect(text).toContain('[error] ambiguous-control');
    expect(text).toContain('target: button "Submit"');
    expect(text).toContain('[error] ineffective-aria-label');
  });
});

test.describe('RULES', () => {
  test('lists every rule name the checks can emit, with no duplicates', () => {
    expect(new Set(RULES).size).toBe(RULES.length);
    expect(RULES).toEqual([
      'ambiguous-control',
      'unnamed-control',
      'ineffective-aria-label',
      'redundant-aria-label',
      'label-not-in-name',
    ]);
  });

  test('every rule is reachable', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <p aria-label="Description">Task description</p>
         <button aria-label="Delete">Delete</button>
         <button aria-label="Submit">Confirm</button>
         <button></button>
         <form><button type="submit">Save</button></form>
         <form><button type="submit">Save</button></form>
       </main>`,
    );
    expect(new Set(rulesOf(findings))).toEqual(new Set(RULES));
    // Every finding carries a severity the type declares.
    for (const finding of findings) {
      expect(['error', 'warning']).toContain(finding.severity);
      expect(finding.message.length).toBeGreaterThan(0);
    }
  });
});

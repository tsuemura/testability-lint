import { expect, test } from '@playwright/test';

import { analyzeTestability } from '../src/index.js';
import { analyze, rulesOf } from './helpers.js';

test.describe('ambiguous-control', () => {
  test('two identical forms leave nothing but position to choose by', async ({ page }) => {
    // Neither form is in the accessibility tree at all — an unnamed <form> is
    // not exposed — and their contents are byte-identical, so no filter() can
    // separate the buttons.
    const findings = await analyze(
      page,
      `<main>
         <form><button type="submit">Submit</button></form>
         <form><button type="submit">Submit</button></form>
       </main>`,
    );
    expect(rulesOf(findings)).toContain('ambiguous-control');
    expect(findings.find((f) => f.rule === 'ambiguous-control').target).toBe('button "Submit"');
  });

  test('naming the forms is enough to tell the buttons apart', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <form aria-label="Comment"><button type="submit">Submit</button></form>
         <form aria-label="Attachment"><button type="submit">Submit</button></form>
       </main>`,
    );
    expect(rulesOf(findings)).not.toContain('ambiguous-control');
  });

  test('a heading inside an unnamed form does not help a role-based locator', async ({ page }) => {
    // The headings differ, but an unnamed <form> is not exposed as a role at
    // all, so there is no getByRole scope to filter on. Only a CSS locator
    // (locator('form')) could reach past this, which is the step away from
    // role-based locators the rule exists to flag.
    const findings = await analyze(
      page,
      `<main>
         <form><h2>Comment</h2><button type="submit">Submit</button></form>
         <form><h2>Attachment</h2><button type="submit">Submit</button></form>
       </main>`,
    );
    expect(rulesOf(findings)).toContain('ambiguous-control');
  });

  test('aria-labelledby on the form fixes it without duplicating the heading', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <form aria-labelledby="h1"><h2 id="h1">Comment</h2><button type="submit">Submit</button></form>
         <form aria-labelledby="h2"><h2 id="h2">Attachment</h2><button type="submit">Submit</button></form>
       </main>`,
    );
    expect(findings).toHaveLength(0);
  });

  test('rows carrying no identifying text are ambiguous', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><ul>
         <li><a href="/1">Edit</a></li>
         <li><a href="/2">Edit</a></li>
       </ul></main>`,
    );
    expect(rulesOf(findings)).toContain('ambiguous-control');
  });

  test('rows that show which record they are are not ambiguous', async ({ page }) => {
    // getByRole('listitem').filter({ hasText: 'TB-1' }).getByRole('link', …)
    // reaches this without any change to the markup.
    const findings = await analyze(
      page,
      `<main><ul>
         <li>TB-1 Login screen <a href="/1">Edit</a></li>
         <li>TB-2 Index screen <a href="/2">Edit</a></li>
       </ul></main>`,
    );
    expect(findings).toHaveLength(0);
  });

  test('table rows are named by their own cells, so they need no help', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><table><tbody>
         <tr><td>TB-1</td><td><a href="/1">Edit</a></td></tr>
         <tr><td>TB-2</td><td><a href="/2">Edit</a></td></tr>
       </tbody></table></main>`,
    );
    expect(findings).toHaveLength(0);
  });

  test('naming a row explicitly also works, and stays clean', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><ul>
         <li aria-label="TB-1"><a href="/1">Edit</a></li>
         <li aria-label="TB-2"><a href="/2">Edit</a></li>
       </ul></main>`,
    );
    // listitem takes its name from the author, not from its contents, so this
    // must not trip label-not-in-name either.
    expect(findings).toHaveLength(0);
  });

  test('the same name under different landmarks is fine', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <nav aria-label="Primary"><a href="/1">Home</a></nav>
         <nav aria-label="Footer"><a href="/1">Home</a></nav>
       </main>`,
    );
    expect(findings).toHaveLength(0);
  });

  test('unnamed landmarks that differ in content are fine too', async ({ page }) => {
    await page.setContent(`<!doctype html><html lang="en"><body>
      <header><a href="/">Open</a><span>Account</span></header>
      <main><a href="/x">Open</a><span>Report</span></main>
    </body></html>`);
    expect(await analyzeTestability(page)).toHaveLength(0);
  });

  test('each colliding scope is reported separately', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <form aria-label="Comment">
           <button type="submit">Save</button><button type="submit">Save</button>
         </form>
         <form aria-label="Attachment">
           <button type="submit">Save</button><button type="submit">Save</button>
         </form>
       </main>`,
    );
    const ambiguous = findings.filter((f) => f.rule === 'ambiguous-control');
    expect(ambiguous).toHaveLength(2);
    expect(ambiguous.map((f) => f.message).join('\n')).toContain('form "Attachment"');
  });

  test('the report says how many copies collided', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <button>Open</button><button>Open</button><button>Open</button>
       </main>`,
    );
    const ambiguous = findings.filter((f) => f.rule === 'ambiguous-control');
    expect(ambiguous).toHaveLength(1);
    expect(ambiguous[0].message).toContain('3 times');
  });
});

test.describe('unnamed-control', () => {
  test('a button with no name is reported', async ({ page }) => {
    const findings = await analyze(page, `<main><button type="submit"></button></main>`);
    expect(rulesOf(findings)).toContain('unnamed-control');
  });

  test('an input with no label is reported', async ({ page }) => {
    const findings = await analyze(page, `<main><input type="text"></main>`);
    expect(rulesOf(findings)).toContain('unnamed-control');
  });

  test('a labelled input is not reported', async ({ page }) => {
    const findings = await analyze(page, `<main><label>Title <input type="text"></label></main>`);
    expect(findings).toHaveLength(0);
  });

  test('the report names the enclosing scope', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><form aria-label="Search"><button></button></form></main>`,
    );
    expect(findings.find((f) => f.rule === 'unnamed-control').target).toBe(
      'button (inside form "Search")',
    );
  });
});

test.describe('known blind spots', () => {
  test('the contents of a closed disclosure are not in the tree, so not checked', async ({
    page,
  }) => {
    // Two disclosures with the same summary: open, there is genuinely nothing
    // to choose by; closed, the children are absent from the accessibility tree
    // entirely. Recorded here so the limit stays honest.
    const body = (open) =>
      `<main>
         <details ${open}><summary>Menu</summary><a href="/1">Open</a></details>
         <details ${open}><summary>Menu</summary><a href="/2">Open</a></details>
       </main>`;

    expect(rulesOf(await analyze(page, body('')))).not.toContain('ambiguous-control');
    expect(rulesOf(await analyze(page, body('open')))).toContain('ambiguous-control');
  });

  test('text that is a prefix of another row still filters ambiguously', async ({ page }) => {
    // hasText matches on substring, so filter({ hasText: 'TB-1' }) would match
    // both rows. The rule sees two distinct subtrees and stays quiet.
    const findings = await analyze(
      page,
      `<main><ul>
         <li>TB-1 <a href="/1">Edit</a></li>
         <li>TB-12 <a href="/2">Edit</a></li>
       </ul></main>`,
    );
    expect(findings).toHaveLength(0);
  });
});

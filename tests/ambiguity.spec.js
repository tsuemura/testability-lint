import { expect, test } from '@playwright/test';

import { analyze, rulesOf } from './helpers.js';

test.describe('ambiguous-control', () => {
  test('two unnamed forms make their identical submit buttons indistinguishable', async ({
    page,
  }) => {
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

  test('a list of rows with the same link text is ambiguous', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><ul>
         <li><a href="/1">Edit</a></li>
         <li><a href="/2">Edit</a></li>
       </ul></main>`,
    );
    expect(rulesOf(findings)).toContain('ambiguous-control');
  });

  test('naming each row fixes it, and the named rows are themselves clean', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><ul>
         <li aria-label="TB-1"><a href="/1">Edit</a></li>
         <li aria-label="TB-2"><a href="/2">Edit</a></li>
       </ul></main>`,
    );
    // The fix the README recommends must not trip any other rule: listitem
    // takes its name from the author, not from its contents.
    expect(findings).toHaveLength(0);
  });

  test('the same name under different named scopes is fine', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main>
         <nav aria-label="Primary"><a href="/1">Home</a></nav>
         <nav aria-label="Footer"><a href="/1">Home</a></nav>
       </main>`,
    );
    expect(findings).toHaveLength(0);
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
    // Open, the ambiguity is visible; closed, the children are absent from the
    // accessibility tree entirely. Recorded here so the limit stays honest.
    const closed = await analyze(
      page,
      `<main>
         <details><summary>A</summary><a href="/1">Open</a></details>
         <details><summary>B</summary><a href="/2">Open</a></details>
       </main>`,
    );
    expect(rulesOf(closed)).not.toContain('ambiguous-control');

    const opened = await analyze(
      page,
      `<main>
         <details open><summary>A</summary><a href="/1">Open</a></details>
         <details open><summary>B</summary><a href="/2">Open</a></details>
       </main>`,
    );
    expect(rulesOf(opened)).toContain('ambiguous-control');
  });
});

import { expect, test } from '@playwright/test';

import { analyze, rulesOf } from './helpers.js';

test.describe('ineffective-aria-label', () => {
  test('a label on a role that cannot be named is reported', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><p aria-label="Description">Task description</p><span aria-label="Count">3</span></main>`,
    );
    expect(findings.filter((f) => f.rule === 'ineffective-aria-label')).toHaveLength(2);
  });

  test('an explicit role="presentation" cannot be named either', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><div role="presentation" aria-label="Decoration">x</div></main>`,
    );
    expect(rulesOf(findings)).toContain('ineffective-aria-label');
  });

  test('labels inside an aria-hidden subtree are ignored', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><div aria-hidden="true"><p aria-label="Description">Task</p></div></main>`,
    );
    expect(findings).toHaveLength(0);
  });
});

test.describe('redundant-aria-label', () => {
  test('a label that repeats the element text is reported', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><button aria-label="Delete">Delete</button></main>`,
    );
    expect(rulesOf(findings)).toContain('redundant-aria-label');
  });

  test('a label differing only in case or spacing is still redundant', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><button aria-label="delete">  Delete </button></main>`,
    );
    expect(rulesOf(findings)).toEqual(['redundant-aria-label']);
  });

  test('an icon-only control legitimately needs a label', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><button aria-label="Close"><svg width="10" height="10"></svg></button></main>`,
    );
    expect(findings).toHaveLength(0);
  });

  test('landmarks and groups take their name from the author, so labels are fine', async ({
    page,
  }) => {
    const findings = await analyze(
      page,
      `<main>
         <nav aria-label="Pagination"><a href="/2">Next</a></nav>
         <details aria-label="User menu"><summary>Hanako Yamada</summary><a href="/p">Profile</a></details>
       </main>`,
    );
    expect(findings).toHaveLength(0);
  });
});

test.describe('label-not-in-name', () => {
  test('a label that drops the visible text is reported', async ({ page }) => {
    // Saying "Confirm" cannot activate a control named "Submit".
    const findings = await analyze(
      page,
      `<main><button aria-label="Submit">Confirm</button></main>`,
    );
    expect(rulesOf(findings)).toContain('label-not-in-name');
  });

  test('a label that extends the visible text is fine', async ({ page }) => {
    const findings = await analyze(
      page,
      `<main><a href="/x" aria-label="Delete (task TB-1)">Delete</a></main>`,
    );
    expect(rulesOf(findings)).not.toContain('label-not-in-name');
    expect(rulesOf(findings)).not.toContain('redundant-aria-label');
  });

  test('the rule stays off non-operable roles such as table rows', async ({ page }) => {
    // WCAG 2.5.3 is about controls a user can speak the label of. A row is not
    // one, so naming it after its identifier is a legitimate testability fix.
    const findings = await analyze(
      page,
      `<main><table><tbody>
         <tr aria-label="TB-1"><td>Draft</td><td><a href="/1">Edit</a></td></tr>
         <tr aria-label="TB-2"><td>Done</td><td><a href="/2">Edit</a></td></tr>
       </tbody></table></main>`,
    );
    expect(findings).toHaveLength(0);
  });
});

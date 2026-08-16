# testability-lint

[日本語版はこちら / Japanese](./README.ja.md)

Inspect a rendered page and report **whether an automated test can uniquely address the things on it**.

The goal overlaps with accessibility linting (axe and friends) without being the same thing.

```html
<form><button type="submit">Submit</button></form>
<form><button type="submit">Submit</button></form>
```

There is **nothing wrong with this for accessibility**. A screen reader user walks the form structure and knows which button is which. But `getByRole('button', { name: 'Submit' })` matches both and the test fails. That is the gap this library fills: **unambiguous to a person, ambiguous to a locator.**

## Install

```bash
npm install --save-dev testability-lint
```

You hand it a Playwright `Page`, so `playwright-core` is a peer dependency — anything that already runs `@playwright/test` has it.

## Usage

```js
import { expect, test } from '@playwright/test';
import { analyzeTestability, formatFindings } from 'testability-lint';

test('the task page can be driven by role-based locators', async ({ page }) => {
  await page.goto('/tasks/1/');

  const findings = await analyzeTestability(page);
  expect(findings, formatFindings(findings)).toHaveLength(0);
});
```

When something is wrong, the assertion message says what and where:

```
[error] ambiguous-control
  target: link "Open"
  link "Open" appears 2 times inside navigation "Task actions", so a locator matches all
  of them. Give the enclosing form, region, or list item an accessible name to scope to.

[error] ineffective-aria-label
  target: <p aria-label="Reference number">
  role="paragraph" cannot carry a name, so this aria-label reaches neither assistive
  technology nor a role-based locator. Drop it, or move it to an element that can be
  named, such as a heading or a landmark.
```

### Options

```js
await analyzeTestability(page, {
  rules: ['ambiguous-control'], // report only these rules
  root: page.getByRole('main'), // inspect only this subtree (default: page.locator('body'))
});
```

`root` scopes both the ambiguity check and the `aria-label` checks, so you can adopt the linter one region at a time instead of having to fix a whole page at once.

### Adopting it gradually

`analyzeTestability` returns data, so the gate is yours to write. A common first step is to fail on `error` only, and let warnings accumulate as a backlog:

```js
const findings = await analyzeTestability(page);
const errors = findings.filter((f) => f.severity === 'error');
expect(errors, formatFindings(errors)).toHaveLength(0);
```

## Rules

| Rule                     | Severity | What it reports                                                                                                                   |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ambiguous-control`      | error    | Several interactive elements share a role and name, and no named ancestor tells them apart                                        |
| `unnamed-control`        | error    | An interactive element has no accessible name at all                                                                              |
| `ineffective-aria-label` | error    | An `aria-label` on a role that cannot carry a name (`<p>`, `<span>`, …), so it reaches neither assistive technology nor a locator |
| `redundant-aria-label`   | warning  | An `aria-label` that repeats the text a name-from-content role already uses                                                       |
| `label-not-in-name`      | error    | An operable control whose accessible name omits its visible text (WCAG 2.5.3 Label in Name)                                       |

## `aria-label` is not something you just add more of

This library reports **too much** `aria-label` as well as too little.

```html
<!-- ✗ ineffective: <p> cannot carry a name, so this label reaches nothing at all -->
<p aria-label="Description">Task description</p>

<!-- ✗ redundant: a button is already named by its text. Kept around, the label goes
     stale the moment the visible wording changes -->
<button aria-label="Delete">Delete</button>

<!-- ✗ label-not-in-name: saying "Confirm" cannot activate a control named "Submit" -->
<button aria-label="Submit">Confirm</button>

<!-- ○ the content is an icon, so the element has no name of its own to derive -->
<button aria-label="Close"><svg …></svg></button>

<!-- ○ landmarks and groups are never named by their contents, so name them yourself -->
<nav aria-label="Pagination">…</nav>
<form aria-label="Comment">…</form>
```

**The principle: do not put an `aria-label` on an element whose name can be derived from its own content.** Reserve it for the elements where it cannot be — landmarks, groups, and icon-only controls.

The reason is not pedantry. An `aria-label` on a button creates a second source of truth for that button's name. Change the visible wording and the label stays behind, so the test still passes while pointing at text no user can see.

## Fixing ambiguity

When `ambiguous-control` fires, reach for a test-only attribute (`data-testid`) **last**. First ask whether the enclosing element can be given a name.

```html
<!-- Before: two "Submit" buttons, nothing to tell them apart -->
<form><button>Submit</button></form>
<form><button>Submit</button></form>

<!-- After: a named form is addressable, so the button below it can be scoped -->
<form aria-label="Comment"><button>Submit</button></form>
<form aria-label="Attachment"><button>Submit</button></form>
```

```js
page.getByRole('form', { name: 'Comment' }).getByRole('button', { name: 'Submit' });
```

For rows in a list or a table, name the row itself:

```html
<li aria-label="TB-1"><a href="/1">Edit</a></li>
<li aria-label="TB-2"><a href="/2">Edit</a></li>
```

```js
page.getByRole('listitem', { name: 'TB-1' }).getByRole('link', { name: 'Edit' });
```

Unlike a `data-testid`, this fix **also means something to real users**: a screen reader announces which row it is in, and the structure you tested is the structure people navigate.

Any ancestor with one of these roles works as a scope once it has a name: `form`, `region`, `navigation`, `group`, `banner`, `main`, `complementary`, `contentinfo`, `dialog`, `search`, `table`, `grid`, `list`, `listitem`, `row`, `tabpanel`, `article`.

## What it cannot detect

Honestly stated, so you know what the green result does and does not mean.

- **Anything not currently rendered.** The contents of a closed `<details>`, a collapsed menu, or an unopened dialog are not in the accessibility tree, so they are not examined. Open them and call `analyzeTestability()` again.
- **Names that vary with data.** A control named after a logged-in user or a project title may be unique in your fixture and ambiguous in production. This is a snapshot of one rendering, not a proof.
- **Exact accessible-name computation.** The ambiguity rules go through Playwright's accessibility snapshot, which is accurate. The `aria-label` rules use a deliberately simplified role mapping instead of a full HTML-AAM/accname implementation, so an unusual element may be judged by the wrong role.
- **Anything outside the DOM's own naming.** Colour contrast, focus order, and keyboard traps are not in scope.

## How this differs from axe

Cases collected from a project where tests could not be written or kept breaking, run through both tools:

| What actually caused trouble                                      | axe                                                      | testability-lint           |
| ----------------------------------------------------------------- | -------------------------------------------------------- | -------------------------- |
| Two unnamed forms side by side                                    | –                                                        | ✓ `ambiguous-control`      |
| A list where every row has the same link text                     | –                                                        | ✓ `ambiguous-control`      |
| `aria-label` on an element that cannot be named (`<p>`, `<span>`) | ⚠︎ `aria-prohibited-attr`, reported as _needs review_     | ✓ `ineffective-aria-label` |
| An accessible name that omits the visible text                    | ⚠︎ `label-content-name-mismatch`, experimental rules only | ✓ `label-not-in-name`      |
| A button with no accessible name                                  | ✓ `button-name`                                          | ✓ `unnamed-control`        |
| An input with no label                                            | ✓ `label`                                                | ✓ `unnamed-control`        |
| Duplicate unnamed landmarks                                       | ✓ `landmark-unique`                                      | –                          |
| Contents of a closed disclosure                                   | –                                                        | –                          |

Measured against axe-core 4.13.0 on the fixtures in `tests/`. ⚠︎ means axe notices something, but not as a plain violation you would fail a build on.

**Use both.** Colour contrast, heading order, landmark uniqueness, and ARIA attribute validity are axe's job and this library does not touch them. Locator ambiguity is this library's job and axe has no reason to care about it.

## Requirements

- Node.js 20 or newer
- Playwright 1.40 or newer (`locator.ariaSnapshot()`)

## Contributing

```bash
npm install
npx playwright install chromium
npm test          # Playwright self-tests: render a fragment, check the findings
npm run lint
npm run format
npm run typecheck # verifies src/index.d.ts still matches the API
```

Every rule is exercised by rendering an HTML fragment with `setContent`, so there is no server and no application to stand up.

The package ships its sources as-is — no build step, no bundler, and a hand-written `src/index.d.ts` rather than generated declarations. Part of the reason is that there is little to compile, and part is that `src/aria-label.js` is serialized into the page by `page.evaluate`: keeping it as plain authored JavaScript means the code you read is the code that runs in the browser, with no transpiler free to introduce a helper reference that would not survive the trip.

## License

MIT © Takuya Suemura

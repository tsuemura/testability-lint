# testability-lint

[日本語版はこちら / Japanese](./README.ja.md)

Inspect a rendered page and report **where an automated test would have nothing left to address an element by except its position**.

The goal overlaps with accessibility linting (axe and friends) without being the same thing.

```html
<form><button type="submit">Submit</button></form>
<form><button type="submit">Submit</button></form>
```

There is **nothing wrong with this for accessibility**. A screen reader user walks the form structure and knows which button is which. A test can walk structure too — that is what `filter()` is for. But here there is no structure to walk: an unnamed `<form>` is not exposed as a role at all, and the two subtrees are identical to the character. Nothing distinguishes them, so the only locator left is `.nth(1)` — which breaks the moment the forms are reordered, and says nothing about which form it meant.

That is what this library looks for: **the places where a page has run out of ways to say which one you mean.**

### Uniqueness is not the requirement

Worth stating plainly, because it is the usual misreading. This library does **not** ask you to make every name on the page unique. Repeated names are fine as long as something around them differs:

```html
<li>TB-1 Login screen <a href="/1">Edit</a></li>
<li>TB-2 Index screen <a href="/2">Edit</a></li>
```

```js
page.getByRole('listitem').filter({ hasText: 'TB-1' }).getByRole('link', { name: 'Edit' });
```

Two `Edit` links, no ambiguity, nothing to fix — and this library reports nothing. The rows already say which record they are, so the test reads the page the same way a person does. It is only when _nothing_ differs that a finding appears.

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
  link "Open" appears 2 times inside navigation "Task actions", and nothing around the
  copies tells them apart, so only position could pick one out. Give the enclosing form,
  region, or list item an accessible name, or show something in each that identifies it.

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

| Rule                     | Severity | What it reports                                                                                                                                                         |
| ------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ambiguous-control`      | error    | Several interactive elements share a role and name, and no ancestor differs from its counterpart — in name or in what it contains — so only position could pick one out |
| `unnamed-control`        | error    | An interactive element has no accessible name at all                                                                                                                    |
| `ineffective-aria-label` | error    | An `aria-label` on a role that cannot carry a name (`<p>`, `<span>`, …), so it reaches neither assistive technology nor a locator                                       |
| `redundant-aria-label`   | warning  | An `aria-label` that repeats the text a name-from-content role already uses                                                                                             |
| `label-not-in-name`      | error    | An operable control whose accessible name omits its visible text (WCAG 2.5.3 Label in Name)                                                                             |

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

When `ambiguous-control` fires, the page has nothing left to say which copy you mean. There are three ways out, in the order worth trying.

**1. Show which one it is.** Usually the best fix, because the information was missing for everyone, not just for the test. If two rows are indistinguishable on screen, a person reading the page has the same problem.

```html
<!-- Before -->
<li><a href="/1">Edit</a></li>
<li><a href="/2">Edit</a></li>

<!-- After: the row now says which record it is -->
<li>TB-1 Login screen <a href="/1">Edit</a></li>
<li>TB-2 Index screen <a href="/2">Edit</a></li>
```

```js
page.getByRole('listitem').filter({ hasText: 'TB-1' }).getByRole('link', { name: 'Edit' });
```

**2. Name the enclosing element.** When there is genuinely nothing to display — the two forms differ in purpose, not in content — name the container so it becomes a scope of its own. `aria-labelledby` is better than `aria-label` when a heading already says it, since it avoids a second copy of the wording:

```html
<form aria-labelledby="comment-h">
  <h2 id="comment-h">Comment</h2>
  <button>Submit</button>
</form>
<form aria-labelledby="attach-h">
  <h2 id="attach-h">Attachment</h2>
  <button>Submit</button>
</form>
```

```js
page.getByRole('form', { name: 'Comment' }).getByRole('button', { name: 'Submit' });
```

Note that an unnamed `<form>` is not exposed as a role at all, which is why a heading inside it does not help a `getByRole` scope until the form itself is named.

Any ancestor with one of these roles can act as a scope: `form`, `region`, `navigation`, `group`, `banner`, `main`, `complementary`, `contentinfo`, `dialog`, `search`, `table`, `grid`, `list`, `listitem`, `row`, `tabpanel`, `article`. Only `form`, `region`, and `search` need a name before they appear; the rest are there either way, so `filter()` can reach them as-is.

**3. `data-testid`, last.** It works, and sometimes it is the honest answer for something with no user-facing identity at all. But it is invisible to everyone except the test, so nothing keeps it truthful when the UI changes around it.

What the first two have over the third is that they hold the same information a user needs. A row that tells a test which record it is also tells a person.

### On naming rows with `aria-label`

`<li aria-label="TB-1">` makes the row addressable and this library accepts it, but prefer visible text where you can. Screen-reader support for the accessible name of a `listitem` varies between implementations, so the label may end up serving the test and no one else — which is the situation `data-testid` is already honest about.

## What it cannot detect

Honestly stated, so you know what the green result does and does not mean.

- **Anything not currently rendered.** The contents of a closed `<details>`, a collapsed menu, or an unopened dialog are not in the accessibility tree, so they are not examined. Open them and call `analyzeTestability()` again.
- **Names that vary with data.** A control named after a logged-in user or a project title may be unique in your fixture and ambiguous in production. This is a snapshot of one rendering, not a proof.
- **Text that distinguishes but does not filter cleanly.** `ambiguous-control` clears two rows whose text differs, but `filter({ hasText: 'TB-1' })` matches on substring, so a row reading `TB-12` matches it too. Use `filter({ has: getByText('TB-1', { exact: true }) })` where that bites.
- **Whether a CSS locator could still reach it.** The rule reasons only about the accessibility tree. `locator('form').filter(…)` may well address something the rule calls ambiguous — the finding says role-based locators have run out, not that nothing at all can be written.
- **Exact accessible-name computation.** The ambiguity rules go through Playwright's accessibility snapshot, which is accurate. The `aria-label` rules use a deliberately simplified role mapping instead of a full HTML-AAM/accname implementation, so an unusual element may be judged by the wrong role.
- **Anything outside the DOM's own naming.** Colour contrast, focus order, and keyboard traps are not in scope.

## How this differs from axe

Cases collected from a project where tests could not be written or kept breaking, run through both tools:

| What actually caused trouble                                      | axe                                                      | testability-lint           |
| ----------------------------------------------------------------- | -------------------------------------------------------- | -------------------------- |
| Two unnamed forms side by side                                    | –                                                        | ✓ `ambiguous-control`      |
| A list of rows with nothing at all to tell them apart             | –                                                        | ✓ `ambiguous-control`      |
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

The package ships its sources as-is — no build step, and a hand-written `src/index.d.ts` rather than generated declarations.

## License

MIT © Takuya Suemura

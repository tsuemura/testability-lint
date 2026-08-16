/**
 * testability-lint — inspect a rendered page and report whether a test can
 * uniquely address the things on it.
 *
 * The goal overlaps with accessibility linting (axe and friends) without being
 * the same. Two unnamed forms side by side are perfectly usable with a screen
 * reader, yet `getByRole('button', { name: 'Submit' })` matches both and the
 * test fails. This library covers that gap: unambiguous to a person,
 * ambiguous to a locator.
 */

import { checkAriaLabels, collectAriaLabelUsage } from './aria-label.js';
import { checkFromSnapshot } from './snapshot.js';

/**
 * @typedef {import('./index.d.ts').Finding} Finding
 * @typedef {import('./index.d.ts').RuleName} RuleName
 */

/** Every rule this version can report, in the order findings are emitted. */
export const RULES = [
  'ambiguous-control',
  'unnamed-control',
  'ineffective-aria-label',
  'redundant-aria-label',
  'label-not-in-name',
];

/**
 * Inspect the page as it is currently rendered.
 *
 * Only what is in the accessibility tree right now is examined, so open any
 * disclosure, dialog, or menu you care about before calling this.
 *
 * @param {import('playwright-core').Page} page
 * @param {{ rules?: RuleName[], root?: import('playwright-core').Locator }} [options]
 * @returns {Promise<Finding[]>}
 */
export async function analyzeTestability(page, options = {}) {
  const root = options.root ?? page.locator('body');
  const [snapshot, usages] = await Promise.all([
    root.ariaSnapshot(),
    root.evaluate(collectAriaLabelUsage),
  ]);
  const findings = [...checkFromSnapshot(snapshot), ...checkAriaLabels(usages)];
  if (!options.rules) return findings;
  const allowed = new Set(options.rules);
  return findings.filter((finding) => allowed.has(finding.rule));
}

/**
 * Render findings as one human-readable block, suitable for an assertion
 * message.
 *
 * @param {Finding[]} findings
 * @returns {string}
 */
export function formatFindings(findings) {
  if (findings.length === 0) return 'No testability problems found.';
  return findings
    .map((f) => `[${f.severity}] ${f.rule}\n  target: ${f.target}\n  ${f.message}`)
    .join('\n\n');
}

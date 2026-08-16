/**
 * Compile-only check that the hand-written declarations still describe the
 * public API. Run by `npm run typecheck`; never executed.
 */
import type { Page } from 'playwright-core';

import { RULES, analyzeTestability, formatFindings } from '../src/index.js';
import type { AnalyzeOptions, Finding, RuleName, Severity } from '../src/index.js';

declare const page: Page;

export async function usage(): Promise<void> {
  const findings: Finding[] = await analyzeTestability(page);
  await analyzeTestability(page, { rules: ['ambiguous-control'], root: page.locator('main') });

  const message: string = formatFindings(findings);
  const rule: RuleName = findings[0].rule;
  const severity: Severity = findings[0].severity;
  const options: AnalyzeOptions = { rules: RULES };

  // @ts-expect-error — rules only accepts declared rule names.
  const bad: AnalyzeOptions = { rules: ['no-such-rule'] };

  void [message, rule, severity, options, bad];
}

import type { Locator, Page } from 'playwright-core';

export type Severity = 'error' | 'warning';

export type RuleName =
  /** Several interactive elements share a role and name, and no named ancestor tells them apart. */
  | 'ambiguous-control'
  /** An interactive element has no accessible name at all. */
  | 'unnamed-control'
  /** An `aria-label` on a role that cannot carry a name, so it reaches nothing. */
  | 'ineffective-aria-label'
  /** An `aria-label` that merely repeats the text a name-from-content role already uses. */
  | 'redundant-aria-label'
  /** An accessible name that omits the element's visible text (WCAG 2.5.3). */
  | 'label-not-in-name';

export interface Finding {
  rule: RuleName;
  severity: Severity;
  /** Human-recognizable handle for the element: `role "name"`, or an HTML sketch. */
  target: string;
  /** What is wrong and what to do about it. */
  message: string;
}

export interface AnalyzeOptions {
  /** Restrict the report to these rules. Defaults to all of them. */
  rules?: RuleName[];
  /** Subtree to inspect. Must resolve to exactly one element. Defaults to `page.locator('body')`. */
  root?: Locator;
}

/**
 * Inspect the page as it is currently rendered and report everything a
 * role-based locator would struggle to address.
 */
export declare function analyzeTestability(
  page: Page,
  options?: AnalyzeOptions,
): Promise<Finding[]>;

/** Render findings as one human-readable block, suitable for an assertion message. */
export declare function formatFindings(findings: Finding[]): string;

/** Every rule this version can report. */
export declare const RULES: RuleName[];

# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-08-17

First public release.

### Added

- `analyzeTestability(page, options)` — inspect a rendered page and report what a
  role-based locator cannot uniquely address. Accepts `rules` to narrow the report
  and `root` to narrow the subtree under inspection.
- `formatFindings(findings)` — render findings as one human-readable block, suitable
  for an assertion message.
- `RULES` — every rule name this version can report.
- Five rules:
  - `ambiguous-control` (error) — several interactive elements share a role and name,
    and no ancestor differs from its counterpart in name or in what it contains, so
    only position could pick one out. Repeated names are not reported on their own:
    rows that show which record they are stay clean, since `filter({ hasText })`
    reaches them the same way a reader does.
  - `unnamed-control` (error) — an interactive element has no accessible name.
  - `ineffective-aria-label` (error) — an `aria-label` on a role that cannot carry a name.
  - `redundant-aria-label` (warning) — an `aria-label` repeating the text a
    name-from-content role already uses.
  - `label-not-in-name` (error) — an operable control whose accessible name omits its
    visible text (WCAG 2.5.3).
- TypeScript declarations in `src/index.d.ts`, verified against the public API by
  `npm run typecheck`.
- English and Japanese documentation (`README.md`, `README.ja.md`).

[Unreleased]: https://github.com/tsuemura/testability-lint/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/tsuemura/testability-lint/releases/tag/v0.1.0

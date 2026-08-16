/**
 * Rules derived from the accessibility snapshot: `ambiguous-control` and
 * `unnamed-control`.
 */

/** Roles a test would normally drive. These are the ones that must be locatable. */
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'checkbox',
  'radio',
  'combobox',
  'slider',
  'spinbutton',
  'switch',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'tab',
]);

/**
 * Roles that, once named, let a locator narrow down to their subtree. Two
 * identical buttons are fine as long as an ancestor of one of these roles
 * carries a distinguishing name.
 */
const SCOPE_ROLES = new Set([
  'form',
  'region',
  'navigation',
  'group',
  'banner',
  'main',
  'complementary',
  'contentinfo',
  'dialog',
  'search',
  'table',
  'grid',
  'list',
  'listitem',
  'row',
  'tabpanel',
  'article',
]);

/**
 * Turn an aria snapshot (Playwright's `locator.ariaSnapshot()`) into a flat
 * list of `{ role, name, scope }`, where `scope` is the chain of named
 * ancestors a locator could use to disambiguate the node.
 *
 * @param {string} snapshot
 * @returns {{ role: string, name: string, scope: string }[]}
 */
export function parseSnapshot(snapshot) {
  const nodes = [];
  const stack = [];
  for (const raw of snapshot.split('\n')) {
    const indent = raw.search(/\S/);
    if (indent < 0) continue;
    const matched = raw.trim().match(/^-\s+([a-z]+)(?:\s+"((?:[^"\\]|\\.)*)")?/);
    if (!matched) continue;
    const [, role, rawName] = matched;
    const name = rawName === undefined ? '' : rawName.replace(/\\(.)/g, '$1');
    const depth = Math.floor(indent / 2);
    stack.length = depth;
    nodes.push({ role, name, scope: stack.filter(Boolean).join(' > ') });
    stack[depth] = SCOPE_ROLES.has(role) && name ? `${role} "${name}"` : '';
  }
  return nodes;
}

/**
 * Report interactive nodes that a locator cannot reach: those with no
 * accessible name, and those that share a name with a sibling under the same
 * set of named ancestors.
 *
 * @param {string} snapshot
 * @returns {import('./index.js').Finding[]}
 */
export function checkFromSnapshot(snapshot) {
  const findings = [];
  /** @type {Map<string, string[]>} role+name -> the scope each occurrence sits in */
  const groups = new Map();

  for (const node of parseSnapshot(snapshot)) {
    if (!INTERACTIVE_ROLES.has(node.role)) continue;
    if (!node.name) {
      findings.push({
        rule: 'unnamed-control',
        severity: 'error',
        target: `${node.role}${node.scope ? ` (inside ${node.scope})` : ''}`,
        message:
          `This ${node.role} has no accessible name, so no role-based locator can reach it. ` +
          'Give it one through its text content, a <label>, or aria-label.',
      });
      continue;
    }
    const key = `${node.role} "${node.name}"`;
    const group = groups.get(key) ?? [];
    group.push(node.scope);
    groups.set(key, group);
  }

  for (const [key, scopes] of groups) {
    if (scopes.length < 2) continue;
    /** @type {Map<string, number>} */
    const perScope = new Map();
    for (const scope of scopes) perScope.set(scope, (perScope.get(scope) ?? 0) + 1);
    // A name repeated across *different* named scopes is fine — a locator can
    // still pick one out. Only a collision within a single scope is a problem.
    for (const [scope, count] of perScope) {
      if (count < 2) continue;
      const where = scope ? `inside ${scope}` : 'with no named ancestor above them';
      findings.push({
        rule: 'ambiguous-control',
        severity: 'error',
        target: key,
        message:
          `${key} appears ${count} times ${where}, so a locator matches all of them. ` +
          'Give the enclosing form, region, or list item an accessible name to scope to.',
      });
    }
  }
  return findings;
}

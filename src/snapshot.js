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
 * Roles a locator can narrow to. An ancestor with one of these roles is a
 * foothold: `getByRole('listitem').filter({ hasText: 'TB-1' })` reaches inside
 * it whether or not it carries an accessible name of its own.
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

/** Separator between signature parts; a control character cannot occur in a name. */
const UNIT = '\u001F';

/** Strip the quotes Playwright adds around text that needs them. */
function unquote(value) {
  const quoted = value.match(/^"((?:[^"\\]|\\.)*)"$/);
  return quoted ? quoted[1].replace(/\\(.)/g, '$1') : value;
}

/**
 * Parse an aria snapshot (Playwright's `locator.ariaSnapshot()`) into a tree.
 *
 * The snapshot is YAML-ish: two spaces per level, `- role "name":` for
 * elements and `- text: …` for bare text. Lines that are neither, such as
 * `- /url: /1`, carry no accessible content and are dropped.
 *
 * @param {string} snapshot
 */
function parseTree(snapshot) {
  const root = { role: 'root', name: '', text: '', children: [] };
  const stack = [root];

  for (const raw of snapshot.split('\n')) {
    const indent = raw.search(/\S/);
    if (indent < 0) continue;
    const depth = Math.floor(indent / 2);
    const line = raw.trim();

    let node;
    const asText = line.match(/^-\s+text:\s*(.*)$/);
    if (asText) {
      node = { role: 'text', name: '', text: unquote(asText[1].trim()), children: [] };
    } else {
      const asRole = line.match(/^-\s+([a-z]+)(?:\s+"((?:[^"\\]|\\.)*)")?/);
      if (!asRole) continue;
      const name = asRole[2] === undefined ? '' : asRole[2].replace(/\\(.)/g, '$1');
      node = { role: asRole[1], name, text: '', children: [] };
    }

    stack.length = depth + 1;
    const parent = stack[depth] ?? root;
    parent.children.push(node);
    stack[depth + 1] = node;
  }

  fillSubtreeText(root);
  return root;
}

/** Attach to every node the accessible text of everything beneath it. */
function fillSubtreeText(node) {
  const parts = [];
  for (const child of node.children) {
    fillSubtreeText(child);
    if (child.name) parts.push(child.name);
    if (child.text) parts.push(child.text);
    if (child.subtreeText) parts.push(child.subtreeText);
  }
  node.subtreeText = parts.join(' ');
}

/**
 * Flatten the tree to the interactive nodes, each carrying two views of where
 * it sits.
 *
 * `scope` is for the report: the chain of *named* ancestors, which is what a
 * reader recognizes.
 *
 * `discriminator` is for the decision: the chain of every scope-role ancestor,
 * signed by both its name and the text beneath it. Two controls with the same
 * discriminator are ones no content-based locator can separate — there is no
 * ancestor a `filter()` could tell apart.
 *
 * @param {string} snapshot
 * @returns {{ role: string, name: string, scope: string, discriminator: string }[]}
 */
export function collectControls(snapshot) {
  const found = [];

  const walk = (node, named, signature) => {
    for (const child of node.children) {
      if (INTERACTIVE_ROLES.has(child.role)) {
        found.push({
          role: child.role,
          name: child.name,
          scope: named.join(' > '),
          discriminator: signature.join(UNIT),
        });
      }
      if (SCOPE_ROLES.has(child.role)) {
        walk(child, child.name ? [...named, `${child.role} "${child.name}"`] : named, [
          ...signature,
          `${child.role}${UNIT}${child.name}${UNIT}${child.subtreeText}`,
        ]);
      } else {
        walk(child, named, signature);
      }
    }
  };

  walk(parseTree(snapshot), [], []);
  return found;
}

/**
 * Report interactive nodes that a locator cannot reach: those with no
 * accessible name, and those that no ancestor — named or merely distinct in
 * what it contains — can separate from an identical sibling.
 *
 * @param {string} snapshot
 * @returns {import('./index.js').Finding[]}
 */
export function checkFromSnapshot(snapshot) {
  const findings = [];
  /** @type {Map<string, {scope: string, discriminator: string}[]>} keyed by role+name */
  const groups = new Map();

  for (const control of collectControls(snapshot)) {
    if (!control.name) {
      findings.push({
        rule: 'unnamed-control',
        severity: 'error',
        target: `${control.role}${control.scope ? ` (inside ${control.scope})` : ''}`,
        message:
          `This ${control.role} has no accessible name, so no role-based locator can reach it. ` +
          'Give it one through its text content, a <label>, or aria-label.',
      });
      continue;
    }
    const key = `${control.role} "${control.name}"`;
    const group = groups.get(key) ?? [];
    group.push(control);
    groups.set(key, group);
  }

  for (const [key, controls] of groups) {
    if (controls.length < 2) continue;
    /** @type {Map<string, {scope: string, discriminator: string}[]>} */
    const collisions = new Map();
    for (const control of controls) {
      collisions.set(control.discriminator, [
        ...(collisions.get(control.discriminator) ?? []),
        control,
      ]);
    }
    // Copies spread across ancestors that differ — in name or merely in what
    // they contain — are still reachable, so only same-discriminator sets count.
    for (const clashing of collisions.values()) {
      if (clashing.length < 2) continue;
      const { scope } = clashing[0];
      findings.push({
        rule: 'ambiguous-control',
        severity: 'error',
        target: key,
        message:
          `${key} appears ${clashing.length} times ` +
          `${scope ? `inside ${scope}` : 'with no named ancestor above it'}, and nothing ` +
          'around the copies tells them apart, so only position could pick one out. Give the ' +
          'enclosing form, region, or list item an accessible name, or show something in each ' +
          'that identifies it.',
      });
    }
  }
  return findings;
}

/**
 * Rules about `aria-label` usage: `ineffective-aria-label`,
 * `redundant-aria-label` and `label-not-in-name`.
 */

/**
 * Collect every `aria-label` under `root`, together with enough context to
 * judge whether the label does anything.
 *
 * This function is serialized and evaluated inside the page, so it must stay
 * self-contained: no imports, no references to module scope.
 *
 * @param {Element} root
 * @returns {{role: string, label: string, text: string, html: string,
 *            nameFromContent: boolean, nameProhibited: boolean,
 *            voiceOperable: boolean}[]}
 */
export function collectAriaLabelUsage(root) {
  // ARIA 1.2 "name from: author and contents". For these roles the accessible
  // name is already derived from what is rendered, so an aria-label is at best
  // redundant and at worst a second source of truth that drifts.
  const NAME_FROM_CONTENT = new Set([
    'button',
    'cell',
    'checkbox',
    'columnheader',
    'gridcell',
    'heading',
    'link',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'radio',
    'row',
    'rowheader',
    'switch',
    'tab',
    'tooltip',
    'treeitem',
  ]);

  // ARIA 1.2 "name from: prohibited". An aria-label here is dropped by both
  // assistive technology and role-based locators.
  const NAME_PROHIBITED = new Set([
    'caption',
    'code',
    'deletion',
    'emphasis',
    'generic',
    'insertion',
    'mark',
    'none',
    'paragraph',
    'presentation',
    'strong',
    'subscript',
    'superscript',
    'term',
    'time',
  ]);

  // WCAG 2.5.3 Label in Name applies to components a user can operate by
  // speaking their visible label. A table cell or a heading is not one.
  const VOICE_OPERABLE = new Set([
    'button',
    'checkbox',
    'link',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'radio',
    'switch',
    'tab',
    'treeitem',
  ]);

  // Deliberately a rough mapping rather than a full HTML-AAM implementation.
  // It only has to be right for elements that actually carry an aria-label.
  const TAG_ROLE = {
    A: 'link',
    ASIDE: 'complementary',
    BUTTON: 'button',
    CAPTION: 'caption',
    CODE: 'code',
    DD: 'definition',
    DEL: 'deletion',
    DETAILS: 'group',
    DIV: 'generic',
    DL: 'list',
    DT: 'term',
    EM: 'emphasis',
    FOOTER: 'contentinfo',
    // <form> and <section> only map to form/region once they have a name, and
    // every element we look at here has one.
    FORM: 'form',
    H1: 'heading',
    H2: 'heading',
    H3: 'heading',
    H4: 'heading',
    H5: 'heading',
    H6: 'heading',
    HEADER: 'banner',
    IMG: 'img',
    INS: 'insertion',
    LI: 'listitem',
    MAIN: 'main',
    MARK: 'mark',
    NAV: 'navigation',
    OL: 'list',
    P: 'paragraph',
    SECTION: 'region',
    SELECT: 'combobox',
    SPAN: 'generic',
    STRONG: 'strong',
    SUB: 'subscript',
    SUMMARY: 'summary',
    SUP: 'superscript',
    TABLE: 'table',
    TD: 'cell',
    TEXTAREA: 'textbox',
    TH: 'columnheader',
    TIME: 'time',
    TR: 'row',
    UL: 'list',
  };

  const INPUT_ROLE = {
    button: 'button',
    checkbox: 'checkbox',
    image: 'button',
    number: 'spinbutton',
    radio: 'radio',
    range: 'slider',
    reset: 'button',
    search: 'searchbox',
    submit: 'button',
  };

  const roleOf = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.trim().split(/\s+/)[0];
    if (el.tagName === 'A') return el.hasAttribute('href') ? 'link' : 'generic';
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return INPUT_ROLE[type] || 'textbox';
    }
    return TAG_ROLE[el.tagName] || 'generic';
  };

  // A short, recognizable stand-in for the element in the report.
  const describe = (el) => {
    const attrs = [...el.attributes]
      .filter((a) => ['id', 'class', 'name', 'type', 'role', 'aria-label'].includes(a.name))
      .map((a) => `${a.name}="${a.value}"`)
      .join(' ');
    return `<${el.tagName.toLowerCase()}${attrs ? ' ' + attrs : ''}>`;
  };

  const normalize = (value) => (value || '').replace(/\s+/g, ' ').trim();

  const elements = [...root.querySelectorAll('[aria-label]')];
  if (root.matches('[aria-label]')) elements.unshift(root);

  // Nothing inside an aria-hidden or hidden subtree reaches the accessibility
  // tree, so its aria-label is not worth reporting on.
  const exposed = elements.filter((el) => !el.closest('[aria-hidden="true"], [hidden]'));

  return exposed.map((el) => {
    const role = roleOf(el);
    return {
      role,
      label: normalize(el.getAttribute('aria-label')),
      text: normalize(el.textContent),
      html: describe(el),
      nameFromContent: NAME_FROM_CONTENT.has(role),
      nameProhibited: NAME_PROHIBITED.has(role),
      voiceOperable: VOICE_OPERABLE.has(role),
    };
  });
}

/**
 * Turn collected `aria-label` usage into findings.
 *
 * @param {ReturnType<typeof collectAriaLabelUsage>} usages
 * @returns {import('./index.js').Finding[]}
 */
export function checkAriaLabels(usages) {
  const findings = [];
  for (const usage of usages) {
    if (usage.nameProhibited) {
      findings.push({
        rule: 'ineffective-aria-label',
        severity: 'error',
        target: usage.html,
        message:
          `role="${usage.role}" cannot carry a name, so this aria-label reaches neither ` +
          'assistive technology nor a role-based locator. Drop it, or move it to an element ' +
          'that can be named, such as a heading or a landmark.',
      });
      continue;
    }
    if (!usage.nameFromContent || !usage.text) continue;

    const label = usage.label.toLowerCase();
    const text = usage.text.toLowerCase();

    if (label === text) {
      findings.push({
        rule: 'redundant-aria-label',
        severity: 'warning',
        target: usage.html,
        message:
          `The aria-label repeats the element's own text, and role="${usage.role}" already takes ` +
          'its name from that text. Remove it — kept around, it goes stale the moment the ' +
          'visible wording changes.',
      });
      continue;
    }
    if (usage.voiceOperable && !label.includes(text)) {
      findings.push({
        rule: 'label-not-in-name',
        severity: 'error',
        target: usage.html,
        message:
          `The accessible name "${usage.label}" does not contain the visible text ` +
          `"${usage.text}", so the control cannot be operated by the words on screen ` +
          '(speech input, WCAG 2.5.3). Make the name start with the visible text.',
      });
    }
  }
  return findings;
}

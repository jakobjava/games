export const MODE_LABELS = { ffa: 'Free-for-all', teams: 'Teams' };
export const DIFFICULTY_LABELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

/**
 * Create an element with a class and optional text.
 * @param {string} tag - The tag name.
 * @param {string} className - The CSS class.
 * @param {string} [text] - The text content.
 * @returns {HTMLElement} The element.
 */
export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Create a button.
 * @param {string} text - The button label.
 * @param {string} className - The CSS class.
 * @param {Function} onClick - The click handler.
 * @param {boolean} disabled - Whether the button is disabled.
 * @returns {HTMLButtonElement} The button.
 */
export function button(text, className, onClick, disabled = false) {
  const node = element('button', className, text);
  node.type = 'button';
  node.disabled = disabled;
  node.addEventListener('click', onClick);
  return node;
}

/**
 * Create a segmented control of toggle buttons.
 * @param {Array<{value: *, label: string}>} options - The choices.
 * @param {*} current - The selected value.
 * @param {Function} onSelect - Called with the chosen value.
 * @param {boolean} disabled - Whether every choice is disabled.
 * @returns {HTMLElement} The control.
 */
export function segmented(options, current, onSelect, disabled) {
  const wrap = element('div', 'segmented');
  for (const option of options) {
    const selected = option.value === current;
    const node = button(
      option.label,
      selected ? 'btn segmented-btn segmented-btn-selected' : 'btn segmented-btn',
      () => onSelect(option.value),
      disabled,
    );
    node.setAttribute('aria-pressed', selected ? 'true' : 'false');
    wrap.appendChild(node);
  }
  return wrap;
}

/**
 * Add a labelled setup row to a panel.
 * @param {HTMLElement} parent - The panel to extend.
 * @param {string} text - The label text.
 * @param {HTMLElement} control - The control to place below the label.
 * @returns {void}
 */
export function setupRow(parent, text, control) {
  const row = element('div', 'setup-row');
  row.appendChild(element('span', 'setup-label', text));
  row.appendChild(control);
  parent.appendChild(row);
}

/**
 * Add a bare setup label (for controls placed separately below it).
 * @param {HTMLElement} parent - The panel to extend.
 * @param {string} text - The label text.
 * @returns {void}
 */
export function addLabel(parent, text) {
  parent.appendChild(element('span', 'setup-label', text));
}

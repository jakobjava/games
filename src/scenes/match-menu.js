const menuStyles = `
.match-menu-wrap {
  position: absolute;
  inset: 0;
  display: none;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  background: color-mix(in srgb, var(--ink) 35%, transparent);
}
.match-menu-wrap.is-open {
  display: flex;
}
.match-menu {
  text-align: center;
  min-width: 300px;
}
.match-menu-title {
  font-family: var(--font-display);
  font-size: 32px;
  font-weight: 700;
  margin: 0 0 20px;
  color: var(--text);
}
.match-menu-buttons {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
`;

/**
 * Create the Esc menu DOM panel (Resume / Leave match) in the UI layer.
 * Resume closes the panel; Leave match is reported through the handler.
 * @param {{ui: HTMLElement}} app - The app context with the ui element.
 * @param {object} [handlers] - Optional onLeave handler.
 * @returns {{toggle: Function, setOpen: Function, isOpen: boolean, destroy: Function}} The menu.
 */
export function createMatchMenu(app, handlers = {}) {
  let open = false;
  let wrap = null;
  let styleElement = null;

  /**
   * Show or hide the menu panel.
   * @param {boolean} value - True to open, false to close.
   * @returns {void}
   */
  function setOpen(value) {
    open = Boolean(value);
    if (wrap) {
      wrap.classList.toggle('is-open', open);
    }
  }

  if (typeof document !== 'undefined' && app && app.ui) {
    styleElement = document.createElement('style');
    styleElement.textContent = menuStyles;
    document.head.appendChild(styleElement);

    wrap = document.createElement('div');
    wrap.className = 'match-menu-wrap';

    const panel = document.createElement('div');
    panel.className = 'panel match-menu';

    const title = document.createElement('h2');
    title.className = 'match-menu-title';
    title.textContent = 'Paused';

    const buttons = document.createElement('div');
    buttons.className = 'match-menu-buttons';

    const resumeButton = document.createElement('button');
    resumeButton.type = 'button';
    resumeButton.className = 'btn btn-primary';
    resumeButton.textContent = 'Resume';
    resumeButton.addEventListener('click', () => setOpen(false));

    const leaveButton = document.createElement('button');
    leaveButton.type = 'button';
    leaveButton.className = 'btn';
    leaveButton.textContent = 'Leave match';
    leaveButton.addEventListener('click', () => {
      if (typeof handlers.onLeave === 'function') {
        handlers.onLeave();
      }
    });

    buttons.appendChild(resumeButton);
    buttons.appendChild(leaveButton);
    panel.appendChild(title);
    panel.appendChild(buttons);
    wrap.appendChild(panel);
    app.ui.appendChild(wrap);
  }

  return {
    toggle() {
      setOpen(!open);
    },
    setOpen,
    get isOpen() {
      return open;
    },
    /**
     * Remove the panel and its styles from the document.
     * @returns {void}
     */
    destroy() {
      if (wrap) {
        wrap.remove();
        wrap = null;
      }
      if (styleElement) {
        styleElement.remove();
        styleElement = null;
      }
      open = false;
    },
  };
}

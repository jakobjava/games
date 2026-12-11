let styleElement = null;

const homeStyles = `
.home-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}
.home-panel {
  text-align: center;
}
.home-title {
  font-family: var(--font-display);
  font-size: 48px;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 12px;
}
.home-subtitle {
  font-size: 16px;
  color: var(--text-muted);
  margin: 0;
}
`;

export default {
  /**
   * Show the placeholder home panel.
   * @param {object} params - Scene parameters (unused on the home scene).
   * @param {{canvas: HTMLElement, ui: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params, app) {
    styleElement = document.createElement('style');
    styleElement.textContent = homeStyles;
    document.head.appendChild(styleElement);

    const wrap = document.createElement('div');
    wrap.className = 'home-wrap';

    const panel = document.createElement('div');
    panel.className = 'panel home-panel';

    const heading = document.createElement('h1');
    heading.className = 'home-title';
    heading.textContent = 'Game Night';

    const subtitle = document.createElement('p');
    subtitle.className = 'home-subtitle';
    subtitle.textContent = 'Under construction. Games coming soon.';

    panel.appendChild(heading);
    panel.appendChild(subtitle);
    wrap.appendChild(panel);
    app.ui.appendChild(wrap);
  },

  /**
   * Remove the home scene styles from the document.
   * @returns {void}
   */
  exit() {
    if (styleElement) {
      styleElement.remove();
      styleElement = null;
    }
  },
};

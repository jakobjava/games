import { startHomeBackdrop } from './home-backdrop.js';

const NAME_STORAGE_KEY = 'game-night:name';
const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

let stopBackdrop = null;
let backdropCanvas = null;

/**
 * Read the remembered player name, when storage is available.
 * @returns {string} The stored name, or an empty string.
 */
function readStoredName() {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch (error) {
    return '';
  }
}

/**
 * Remember the player name for next time.
 * @param {string} name - The name to store.
 * @returns {void}
 */
function storeName(name) {
  try {
    if (name) {
      window.localStorage.setItem(NAME_STORAGE_KEY, name);
    } else {
      window.localStorage.removeItem(NAME_STORAGE_KEY);
    }
  } catch (error) {
    // Storage can be unavailable; the game still works without it.
  }
}

/**
 * Make a random player number for blank names.
 * @returns {number} A number from 1 to 99.
 */
function randomPlayerNumber() {
  const values = new Uint32Array(1);
  window.crypto.getRandomValues(values);
  return (values[0] % 99) + 1;
}

/**
 * Make a 4-letter room code.
 * @returns {string} The room code.
 */
function makeRoomCode() {
  const values = new Uint32Array(4);
  window.crypto.getRandomValues(values);
  let code = '';
  for (const value of values) {
    code += CODE_ALPHABET[value % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Create a labelled text input for the home screen.
 * @param {string} id - The input id.
 * @param {string} labelText - The visible label.
 * @param {string} placeholder - The placeholder text.
 * @returns {{label: HTMLElement, input: HTMLInputElement}} The label and input.
 */
/**
 * Clear the game canvas so a previous match frame does not show through
 * behind the home panel.
 * @param {HTMLCanvasElement} canvas - The app canvas, if any.
 * @returns {void}
 */
function clearCanvas(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
  ctx.restore();
}

function labelledInput(id, labelText, placeholder) {
  const label = document.createElement('label');
  label.className = 'field-label';
  label.htmlFor = id;
  label.textContent = labelText;
  const input = document.createElement('input');
  input.className = 'text-input';
  input.id = id;
  input.type = 'text';
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  return { label, input };
}

export default {
  /**
   * Show the home screen, or jump straight to the solo lobby for `#solo`.
   * @param {object} params - Scene parameters (unused on the home scene).
   * @param {{canvas: HTMLElement, ui: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params, app) {
    clearCanvas(app && app.canvas);
    const storedName = readStoredName();
    if (window.location.hash === '#solo') {
      app.goto('lobby', {
        room: null,
        solo: true,
        name: storedName || `Player ${randomPlayerNumber()}`,
        code: null,
      });
      return;
    }
    backdropCanvas = app && app.canvas ? app.canvas : null;
    stopBackdrop = startHomeBackdrop(backdropCanvas);
    const hashCode = window.location.hash.slice(1).toUpperCase();
    const inviteCode = /^[A-Z]{4}$/.test(hashCode) ? hashCode : '';

    const wrap = document.createElement('div');
    wrap.className = 'home-wrap';
    const panel = document.createElement('div');
    panel.className = 'panel home-panel';
    wrap.appendChild(panel);
    app.ui.appendChild(wrap);

    const heading = document.createElement('h1');
    heading.className = 'home-title';
    heading.textContent = 'Game Night';
    panel.appendChild(heading);

    const subtitle = document.createElement('p');
    subtitle.className = 'home-subtitle';
    subtitle.textContent = 'Party games for one to eight players.';
    panel.appendChild(subtitle);

    const form = document.createElement('div');
    form.className = 'home-form';
    panel.appendChild(form);

    const nameField = labelledInput('player-name', 'Your name', 'Leave blank for a random name');
    nameField.input.value = storedName;
    nameField.input.maxLength = 24;
    form.appendChild(nameField.label);
    form.appendChild(nameField.input);
    nameField.input.addEventListener('input', () => {
      storeName(nameField.input.value.trim());
    });

    const createButton = document.createElement('button');
    createButton.type = 'button';
    createButton.className = inviteCode ? 'btn' : 'btn btn-primary';
    createButton.textContent = 'Create room';
    form.appendChild(createButton);

    const codeField = labelledInput('room-code', 'Room code', 'ABCD');
    codeField.input.value = inviteCode;
    codeField.input.maxLength = 4;
    form.appendChild(codeField.label);

    const joinRow = document.createElement('div');
    joinRow.className = 'join-row';
    const joinButton = document.createElement('button');
    joinButton.type = 'button';
    joinButton.className = inviteCode ? 'btn btn-primary' : 'btn';
    joinButton.textContent = 'Join';
    joinRow.appendChild(codeField.input);
    joinRow.appendChild(joinButton);
    form.appendChild(joinRow);
    codeField.input.addEventListener('input', () => {
      codeField.input.value = codeField.input.value.toUpperCase().replace(/[^A-Z]/g, '');
    });

    const soloButton = document.createElement('button');
    soloButton.type = 'button';
    soloButton.className = 'btn';
    soloButton.textContent = 'Play solo';
    form.appendChild(soloButton);

    const error = document.createElement('p');
    error.className = 'home-error';
    error.setAttribute('aria-live', 'polite');
    form.appendChild(error);

    const buttons = [createButton, joinButton, soloButton];

    /**
     * Resolve the name to play under, generating one when blank.
     * @returns {string} The player name.
     */
    function resolveName() {
      const typed = nameField.input.value.trim();
      storeName(typed);
      return typed || `Player ${randomPlayerNumber()}`;
    }

    /**
     * Show a calm inline error message.
     * @param {string} message - The message to show.
     * @returns {void}
     */
    function showError(message) {
      error.textContent = message;
    }

    /**
     * Disable or enable every action while connecting.
     * @param {boolean} busy - Whether a connection is in progress.
     * @returns {void}
     */
    function setBusy(busy) {
      for (const button of buttons) button.disabled = busy;
    }

    /**
     * Connect to a room and head to the lobby.
     * @param {string} code - The room code.
     * @param {boolean} create - Whether to create the room.
     * @returns {Promise<void>}
     */
    async function connectToRoom(code, create) {
      const playerName = resolveName();
      setBusy(true);
      error.textContent = '';
      try {
        const { connect } = await import('../net/net.js');
        const room = await connect({ game: 'app', code, name: playerName, create });
        app.goto('lobby', { room, solo: false, name: playerName, code });
      } catch (connectError) {
        console.warn('Could not connect to the room:', connectError);
        showError(create
          ? 'Could not create a room. Try again in a moment.'
          : 'Could not join that room. Check the code and try again.');
        setBusy(false);
      }
    }

    createButton.addEventListener('click', () => {
      void connectToRoom(makeRoomCode(), true);
    });

    joinButton.addEventListener('click', () => {
      const code = codeField.input.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) {
        showError('Enter the 4-letter room code.');
        codeField.input.focus();
        return;
      }
      void connectToRoom(code, false);
    });

    soloButton.addEventListener('click', () => {
      app.goto('lobby', {
        room: null,
        solo: true,
        name: resolveName(),
        code: null,
      });
    });

    nameField.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (inviteCode) {
        joinButton.click();
      } else {
        createButton.click();
      }
    });
    codeField.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      joinButton.click();
    });
  },

  /**
   * Stop the backdrop animation and clear its last frame.
   * @returns {void}
   */
  exit() {
    if (stopBackdrop) {
      stopBackdrop();
      stopBackdrop = null;
    }
    clearCanvas(backdropCanvas);
    backdropCanvas = null;
  },
};

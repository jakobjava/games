export const BUTTONS = ['primary', 'secondary', 'jump', 'dash', 'ability', 'alt'];

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function finiteOrZero(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return value === 0 ? 0 : value;
}

function clampedMove(x, y) {
  const length = Math.hypot(x, y);
  if (length <= 1) {
    return { x, y };
  }
  return { x: x / length, y: y / length };
}

function vectorFrom(value, shouldClamp) {
  const source = isObject(value) ? value : {};
  const x = finiteOrZero(source.x);
  const y = finiteOrZero(source.y);
  return shouldClamp ? clampedMove(x, y) : { x, y };
}

function buttonsFrom(source) {
  const safeSource = isObject(source) ? source : {};
  const buttons = {};
  for (const button of BUTTONS) {
    buttons[button] = safeSource[button] === true;
  }
  return buttons;
}

function pressesFrom(source) {
  const safeSource = isObject(source) ? source : {};
  const presses = {};
  for (const button of BUTTONS) {
    const value = safeSource[button];
    presses[button] = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  }
  return presses;
}

/**
 * Create a complete, empty player input.
 * @returns {{move: {x: number, y: number}, aim: {x: number, y: number}, down: object, pressed: object}} A fresh empty input.
 */
export function emptyInput() {
  return {
    move: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    down: buttonsFrom(null),
    pressed: buttonsFrom(null),
  };
}

/**
 * Turn held movement keys into a move vector, cancelling opposites and normalizing diagonals.
 * @param {{up?: boolean, down?: boolean, left?: boolean, right?: boolean}} [keys={}] - Held movement keys.
 * @returns {{x: number, y: number}} Move vector with length at most 1; up is negative y.
 */
export function moveFromKeys(keys = {}) {
  const safeKeys = isObject(keys) ? keys : {};
  const x = (safeKeys.right ? 1 : 0) - (safeKeys.left ? 1 : 0);
  const y = (safeKeys.down ? 1 : 0) - (safeKeys.up ? 1 : 0);
  return clampedMove(x, y);
}

/**
 * Create the raw input state a client sends over the network.
 * @returns {{move: {x: number, y: number}, aim: {x: number, y: number}, buttons: object, presses: object}} A fresh empty raw state.
 */
export function emptyRaw() {
  return {
    move: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    buttons: buttonsFrom(null),
    presses: pressesFrom(null),
  };
}

/**
 * Turn a raw network input into a tick input by comparing press counters with the previous tick.
 * @param {object} raw - Raw input, possibly partial or invalid.
 * @param {object} [lastPresses] - Press counters returned by the previous call; missing means all zero.
 * @returns {{input: object, presses: object}} The tick input and the press counters to pass to the next call.
 */
export function rawToTickInput(raw, lastPresses) {
  const safeRaw = isObject(raw) ? raw : {};
  const presses = pressesFrom(safeRaw.presses);
  const previousPresses = pressesFrom(lastPresses);
  const pressed = {};
  for (const button of BUTTONS) {
    pressed[button] = presses[button] > previousPresses[button];
  }
  return {
    input: {
      move: vectorFrom(safeRaw.move, true),
      aim: vectorFrom(safeRaw.aim, false),
      down: buttonsFrom(safeRaw.buttons),
      pressed,
    },
    presses,
  };
}

/**
 * Complete a possibly partial input (for example from a bot) into a valid Input.
 * @param {object} input - Input to sanitize, possibly partial or invalid.
 * @returns {object} A complete input with move clamped to length 1.
 */
export function sanitizeInput(input) {
  const safeInput = isObject(input) ? input : {};
  return {
    move: vectorFrom(safeInput.move, true),
    aim: vectorFrom(safeInput.aim, false),
    down: buttonsFrom(safeInput.down),
    pressed: buttonsFrom(safeInput.pressed),
  };
}

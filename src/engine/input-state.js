import { clamp, wrapAngle } from './math.js';

export const BUTTONS = ['primary', 'secondary', 'jump', 'dash', 'ability', 'alt', 'crouch', 'reload'];

// Pitch stays just short of straight up and down, where yaw would flip.
export const LOOK_PITCH_LIMIT = Math.PI / 2 - 0.01;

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

function lookFrom(value) {
  const source = isObject(value) ? value : {};
  const yaw = wrapAngle(finiteOrZero(source.yaw));
  const pitch = clamp(finiteOrZero(source.pitch), -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
  return { yaw: yaw === 0 ? 0 : yaw, pitch: pitch === 0 ? 0 : pitch };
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
 * Sanitize the optional local-judgment hits of a rhythm game: an array of
 * `[noteIndex, offsetMs]` pairs. Returns undefined when the source carries
 * no hits array, so ordinary inputs keep their exact shape.
 * @param {*} value - The raw hits value.
 * @returns {Array<Array<number>>|undefined} Cleaned hit pairs, or undefined.
 */
export function sanitizeHits(value) {
  if (!Array.isArray(value)) return undefined;
  const hits = [];
  for (const entry of value.slice(0, 32)) {
    if (!Array.isArray(entry)) continue;
    const index = entry[0];
    const offset = entry[1];
    if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) continue;
    if (typeof offset !== 'number' || !Number.isFinite(offset)) continue;
    hits.push([Math.trunc(index), Math.round(offset)]);
  }
  return hits;
}

/**
 * Sanitize the optional held-lanes flags of a rhythm game (four lanes).
 * @param {*} value - The raw lanes value.
 * @returns {Array<boolean>|undefined} Four booleans, or undefined.
 */
export function sanitizeLanes(value) {
  if (!Array.isArray(value) || value.length < 4) return undefined;
  return [value[0] === true, value[1] === true, value[2] === true, value[3] === true];
}

/**
 * Create a complete, empty player input.
 * @returns {{move: {x: number, y: number}, aim: {x: number, y: number}, look: {yaw: number, pitch: number}, down: object, pressed: object}} A fresh empty input.
 */
export function emptyInput() {
  return {
    move: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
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
 * @returns {{move: {x: number, y: number}, aim: {x: number, y: number}, look: {yaw: number, pitch: number}, buttons: object, presses: object}} A fresh empty raw state.
 */
export function emptyRaw() {
  return {
    move: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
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
  const tickInput = {
    move: vectorFrom(safeRaw.move, true),
    aim: vectorFrom(safeRaw.aim, false),
    look: lookFrom(safeRaw.look),
    down: buttonsFrom(safeRaw.buttons),
    pressed,
  };
  // Rhythm games (localJudge) carry judged hits and held lanes through the
  // same pipeline; only present when the sender provided them.
  const hits = sanitizeHits(safeRaw.hits);
  if (hits !== undefined) tickInput.hits = hits;
  const lanes = sanitizeLanes(safeRaw.lanes);
  if (lanes !== undefined) tickInput.lanes = lanes;
  return { input: tickInput, presses };
}

/**
 * Complete a possibly partial input (for example from a bot) into a valid Input.
 * @param {object} input - Input to sanitize, possibly partial or invalid.
 * @returns {object} A complete input with move clamped to length 1.
 */
export function sanitizeInput(input) {
  const safeInput = isObject(input) ? input : {};
  const cleaned = {
    move: vectorFrom(safeInput.move, true),
    aim: vectorFrom(safeInput.aim, false),
    look: lookFrom(safeInput.look),
    down: buttonsFrom(safeInput.down),
    pressed: buttonsFrom(safeInput.pressed),
  };
  const hits = sanitizeHits(safeInput.hits);
  if (hits !== undefined) cleaned.hits = hits;
  const lanes = sanitizeLanes(safeInput.lanes);
  if (lanes !== undefined) cleaned.lanes = lanes;
  return cleaned;
}

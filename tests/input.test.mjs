import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUTTONS, emptyInput, emptyRaw, moveFromKeys, rawToTickInput, sanitizeInput } from '../src/engine/input-state.js';
import { createInput } from '../src/engine/input.js';

const ALL_FALSE = { primary: false, secondary: false, jump: false, dash: false, ability: false, alt: false };
const ALL_ZERO = { primary: 0, secondary: 0, jump: 0, dash: 0, ability: 0, alt: 0 };

function assertVector(actual, x, y) {
  assert.ok(Math.abs(actual.x - x) < 1e-9 && Math.abs(actual.y - y) < 1e-9, `${actual.x},${actual.y} != ${x},${y}`);
}
function makeInput(toLogical) {
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  const options = { keyTarget, pointerTarget };
  if (toLogical) options.toLogical = toLogical;
  return { input: createInput(options), keyTarget, pointerTarget };
}
function dispatchKey(target, type, code, extra = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false, ...extra });
  target.dispatchEvent(event);
  return event;
}
function dispatchMouse(target, type, extra = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), { button: 0, clientX: 0, clientY: 0, ...extra });
  target.dispatchEvent(event);
  return event;
}

test('BUTTONS, emptyInput and emptyRaw are complete and fresh', () => {
  assert.deepEqual(BUTTONS, ['primary', 'secondary', 'jump', 'dash', 'ability', 'alt']);
  assert.deepEqual(emptyInput(), { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, down: ALL_FALSE, pressed: ALL_FALSE });
  assert.deepEqual(emptyRaw(), { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, buttons: ALL_FALSE, presses: ALL_ZERO });
  const input = emptyInput();
  input.move.x = 9;
  input.down.primary = true;
  const raw = emptyRaw();
  raw.presses.jump = 9;
  assert.equal(emptyInput().move.x, 0);
  assert.equal(emptyInput().down.primary, false);
  assert.equal(emptyRaw().presses.jump, 0);
});

test('moveFromKeys maps directions, normalizes diagonals and cancels opposites', () => {
  assert.deepEqual(moveFromKeys({}), { x: 0, y: 0 });
  assert.deepEqual(moveFromKeys(), { x: 0, y: 0 });
  assert.deepEqual(moveFromKeys(null), { x: 0, y: 0 });
  assert.deepEqual(moveFromKeys({ up: true }), { x: 0, y: -1 });
  assert.deepEqual(moveFromKeys({ down: true }), { x: 0, y: 1 });
  assert.deepEqual(moveFromKeys({ left: true }), { x: -1, y: 0 });
  assert.deepEqual(moveFromKeys({ right: true }), { x: 1, y: 0 });
  const diagonal = moveFromKeys({ up: true, right: true });
  assertVector(diagonal, Math.SQRT1_2, -Math.SQRT1_2);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assertVector(moveFromKeys({ down: true, left: true }), -Math.SQRT1_2, Math.SQRT1_2);
  assert.deepEqual(moveFromKeys({ up: true, down: true }), { x: 0, y: 0 });
  assert.deepEqual(moveFromKeys({ left: true, right: true }), { x: 0, y: 0 });
  assert.deepEqual(moveFromKeys({ up: true, down: true, left: true, right: true }), { x: 0, y: 0 });
});

test('sanitizeInput completes partial inputs, fixes numbers and clamps move', () => {
  assert.deepEqual(sanitizeInput({ down: { jump: true } }), {
    move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, down: { ...ALL_FALSE, jump: true }, pressed: ALL_FALSE,
  });
  for (const garbage of [null, undefined, 'nope', 42, true]) {
    assert.deepEqual(sanitizeInput(garbage), emptyInput());
  }
  assert.deepEqual(sanitizeInput({ move: 'nope', aim: null, down: 'nope', pressed: 7 }), emptyInput());
  const cleaned = sanitizeInput({ move: { x: NaN, y: Infinity }, aim: { x: -Infinity, y: '12' } });
  assert.deepEqual(cleaned.move, { x: 0, y: 0 });
  assert.deepEqual(cleaned.aim, { x: 0, y: 0 });
  assertVector(sanitizeInput({ move: { x: 3, y: 4 } }).move, 0.6, 0.8);
  assertVector(sanitizeInput({ move: { x: 100, y: 0 } }).move, 1, 0);
  assert.deepEqual(sanitizeInput({ move: { x: 0.3, y: -0.2 } }).move, { x: 0.3, y: -0.2 });
  const kept = sanitizeInput({ aim: { x: 5000, y: -5000 }, pressed: { ability: true } });
  assert.deepEqual(kept.aim, { x: 5000, y: -5000 });
  assert.equal(kept.pressed.ability, true);
  assert.equal(kept.down.ability, false);
  const source = { move: { x: 0.5, y: 0 }, aim: { x: 1, y: 2 } };
  const copy = sanitizeInput(source);
  copy.move.x = 9;
  copy.aim.x = 9;
  assert.equal(source.move.x, 0.5);
  assert.equal(source.aim.x, 1);
});

test('rawToTickInput copies state and derives pressed exactly once', () => {
  const raw = {
    move: { x: 0.5, y: -0.5 }, aim: { x: 960, y: 540 },
    buttons: { ...ALL_FALSE, primary: true }, presses: { ...ALL_ZERO, jump: 1 },
  };
  const first = rawToTickInput(raw, ALL_ZERO);
  assert.deepEqual(first.input.move, { x: 0.5, y: -0.5 });
  assert.deepEqual(first.input.aim, { x: 960, y: 540 });
  assert.equal(first.input.down.primary, true);
  assert.equal(first.input.pressed.jump, true);
  assert.equal(first.input.pressed.primary, false);
  assert.deepEqual(first.presses, raw.presses);
  const second = rawToTickInput(raw, first.presses);
  assert.equal(second.input.pressed.jump, false);
  assert.equal(rawToTickInput(raw).input.pressed.jump, true);
  assert.equal(rawToTickInput(raw, null).input.pressed.jump, true);
  first.input.move.x = 9;
  first.presses.jump = 99;
  assert.equal(raw.move.x, 0.5);
  assert.equal(raw.presses.jump, 1);
});

test('rawToTickInput survives garbage and clamps huge move vectors', () => {
  for (const garbage of [null, undefined, 'nope', 42, true, []]) {
    const { input, presses } = rawToTickInput(garbage, garbage);
    assert.deepEqual(input, emptyInput());
    assert.deepEqual(presses, ALL_ZERO);
  }
  const { input, presses } = rawToTickInput({
    move: { x: NaN, y: Infinity }, aim: { x: '960', y: null },
    buttons: { primary: 'yes', jump: true },
    presses: { primary: NaN, jump: '2', dash: Infinity, ability: -4, alt: 2.5 },
  });
  assert.deepEqual(input.move, { x: 0, y: 0 });
  assert.deepEqual(input.aim, { x: 0, y: 0 });
  assert.deepEqual(input.down, { ...ALL_FALSE, jump: true });
  assert.equal(presses.primary, 0);
  assert.equal(presses.jump, 0);
  assert.equal(input.pressed.alt, true);
  const huge = rawToTickInput({ ...emptyRaw(), move: { x: 1000, y: 1000 } }).input;
  assertVector(huge.move, Math.SQRT1_2, Math.SQRT1_2);
  assert.ok(Math.abs(Math.hypot(huge.move.x, huge.move.y) - 1) < 1e-9);
});

test('keyboard tracks WASD, arrows, diagonals, opposites and alias keys', () => {
  const { input, keyTarget } = makeInput();
  assert.deepEqual(input.read().move, { x: 0, y: 0 });
  dispatchKey(keyTarget, 'keydown', 'KeyW');
  assert.deepEqual(input.read().move, { x: 0, y: -1 });
  dispatchKey(keyTarget, 'keydown', 'KeyD');
  assertVector(input.read().move, Math.SQRT1_2, -Math.SQRT1_2);
  dispatchKey(keyTarget, 'keyup', 'KeyW');
  assert.deepEqual(input.read().move, { x: 1, y: 0 });
  dispatchKey(keyTarget, 'keydown', 'ArrowLeft');
  assert.deepEqual(input.read().move, { x: 0, y: 0 });
  dispatchKey(keyTarget, 'keyup', 'KeyD');
  dispatchKey(keyTarget, 'keyup', 'ArrowLeft');
  dispatchKey(keyTarget, 'keydown', 'ArrowDown');
  dispatchKey(keyTarget, 'keydown', 'KeyS');
  dispatchKey(keyTarget, 'keyup', 'ArrowDown');
  assert.deepEqual(input.read().move, { x: 0, y: 1 });
  dispatchKey(keyTarget, 'keydown', 'ArrowUp');
  dispatchKey(keyTarget, 'keyup', 'KeyS');
  assert.deepEqual(input.read().move, { x: 0, y: -1 });
});

test('keyboard buttons map to counters and key repeat does not add a press', () => {
  const { input, keyTarget } = makeInput();
  dispatchKey(keyTarget, 'keydown', 'Space');
  dispatchKey(keyTarget, 'keydown', 'Space', { repeat: true });
  dispatchKey(keyTarget, 'keydown', 'ShiftLeft');
  dispatchKey(keyTarget, 'keydown', 'KeyE');
  dispatchKey(keyTarget, 'keydown', 'KeyQ');
  let raw = input.read();
  assert.deepEqual(raw.buttons, { ...ALL_FALSE, jump: true, dash: true, ability: true, alt: true });
  assert.deepEqual(raw.presses, { ...ALL_ZERO, jump: 1, dash: 1, ability: 1, alt: 1 });
  dispatchKey(keyTarget, 'keydown', 'ShiftRight');
  dispatchKey(keyTarget, 'keyup', 'ShiftLeft');
  raw = input.read();
  assert.equal(raw.buttons.dash, true);
  assert.equal(raw.presses.dash, 2);
  for (const code of ['ShiftRight', 'Space', 'KeyE', 'KeyQ']) dispatchKey(keyTarget, 'keyup', code);
  assert.deepEqual(input.read().buttons, ALL_FALSE);
});

test('a quick tap between reads shows as pressed exactly once', () => {
  const { input, keyTarget, pointerTarget } = makeInput();
  const before = input.read();
  dispatchKey(keyTarget, 'keydown', 'Space');
  dispatchKey(keyTarget, 'keyup', 'Space');
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  dispatchMouse(pointerTarget, 'mouseup', { button: 0 });
  const tapped = input.read();
  assert.deepEqual(tapped.buttons, ALL_FALSE);
  assert.equal(tapped.presses.jump, 1);
  assert.equal(tapped.presses.primary, 1);
  const first = rawToTickInput(tapped, before.presses);
  assert.equal(first.input.pressed.jump, true);
  assert.equal(first.input.pressed.primary, true);
  const second = rawToTickInput(tapped, first.presses);
  assert.equal(second.input.pressed.jump, false);
  assert.equal(second.input.pressed.primary, false);
});

test('Space, arrows and Tab prevent default; Tab holds scoreboard; Escape calls menu', () => {
  const { input, keyTarget } = makeInput();
  for (const code of ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']) {
    assert.equal(dispatchKey(keyTarget, 'keydown', code).defaultPrevented, true, code);
    dispatchKey(keyTarget, 'keyup', code);
  }
  assert.equal(dispatchKey(keyTarget, 'keydown', 'KeyW').defaultPrevented, false);
  dispatchKey(keyTarget, 'keyup', 'KeyW');
  assert.equal(input.scoreboard, false);
  dispatchKey(keyTarget, 'keydown', 'Tab');
  dispatchKey(keyTarget, 'keydown', 'Tab', { repeat: true });
  assert.equal(input.scoreboard, true);
  dispatchKey(keyTarget, 'keyup', 'Tab');
  assert.equal(input.scoreboard, false);
  let firstCalls = 0;
  let secondCalls = 0;
  const unsubscribe = input.onMenu(() => { firstCalls += 1; });
  input.onMenu(() => { secondCalls += 1; });
  dispatchKey(keyTarget, 'keydown', 'Escape');
  dispatchKey(keyTarget, 'keydown', 'Escape', { repeat: true });
  unsubscribe();
  dispatchKey(keyTarget, 'keydown', 'Escape');
  assert.equal(firstCalls, 1);
  assert.equal(secondCalls, 2);
});

test('keys are ignored while a text field or contenteditable element is focused', () => {
  const { input, keyTarget } = makeInput();
  let menuCalls = 0;
  input.onMenu(() => { menuCalls += 1; });
  globalThis.document = { activeElement: { tagName: 'INPUT' } };
  try {
    assert.equal(dispatchKey(keyTarget, 'keydown', 'Space').defaultPrevented, false);
    dispatchKey(keyTarget, 'keydown', 'KeyW');
    dispatchKey(keyTarget, 'keydown', 'Tab');
    dispatchKey(keyTarget, 'keydown', 'Escape');
    assert.deepEqual(input.read().move, { x: 0, y: 0 });
    assert.deepEqual(input.read().presses, ALL_ZERO);
    assert.equal(input.scoreboard, false);
    assert.equal(menuCalls, 0);
  } finally {
    delete globalThis.document;
  }
  globalThis.document = { activeElement: { tagName: 'DIV', isContentEditable: true } };
  try {
    dispatchKey(keyTarget, 'keydown', 'KeyD');
    assert.deepEqual(input.read().move, { x: 0, y: 0 });
  } finally {
    delete globalThis.document;
  }
  dispatchKey(keyTarget, 'keydown', 'KeyW');
  assert.deepEqual(input.read().move, { x: 0, y: -1 });
});

test('blur releases held keys and buttons but keeps press counters', () => {
  const { input, keyTarget, pointerTarget } = makeInput();
  dispatchKey(keyTarget, 'keydown', 'KeyW');
  dispatchKey(keyTarget, 'keydown', 'Space');
  dispatchKey(keyTarget, 'keydown', 'Tab');
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  dispatchMouse(pointerTarget, 'mousemove', { clientX: 10, clientY: 20 });
  keyTarget.dispatchEvent(new Event('blur'));
  const raw = input.read();
  assert.deepEqual(raw.move, { x: 0, y: 0 });
  assert.deepEqual(raw.buttons, ALL_FALSE);
  assert.equal(input.scoreboard, false);
  assert.equal(raw.presses.jump, 1);
  assert.equal(raw.presses.primary, 1);
  assert.deepEqual(raw.aim, { x: 10, y: 20 });
});

test('mouse buttons track, ignore the middle button and release outside the canvas', () => {
  const { input, keyTarget, pointerTarget } = makeInput();
  dispatchMouse(pointerTarget, 'mousedown', { button: 1 });
  assert.deepEqual(input.read().buttons, ALL_FALSE);
  assert.deepEqual(input.read().presses, ALL_ZERO);
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  dispatchMouse(pointerTarget, 'mousedown', { button: 2 });
  let raw = input.read();
  assert.equal(raw.buttons.primary, true);
  assert.equal(raw.buttons.secondary, true);
  assert.equal(raw.presses.primary, 1);
  assert.equal(raw.presses.secondary, 1);
  dispatchMouse(keyTarget, 'mouseup', { button: 0 });
  raw = input.read();
  assert.equal(raw.buttons.primary, false);
  assert.equal(raw.buttons.secondary, true);
  dispatchMouse(pointerTarget, 'mouseup', { button: 2 });
  assert.deepEqual(input.read().buttons, ALL_FALSE);
});

test('aim follows toLogical, defaults to client coordinates and context menu is prevented', () => {
  const scaled = makeInput((x, y) => ({ x: x * 2, y: y * 3 }));
  assert.deepEqual(scaled.input.read().aim, { x: 0, y: 0 });
  dispatchMouse(scaled.pointerTarget, 'mousemove', { clientX: 10, clientY: 20 });
  assert.deepEqual(scaled.input.read().aim, { x: 20, y: 60 });
  dispatchMouse(scaled.pointerTarget, 'mousemove', { clientX: -5, clientY: 7 });
  assert.deepEqual(scaled.input.read().aim, { x: -10, y: 21 });
  const plain = makeInput();
  dispatchMouse(plain.pointerTarget, 'mousemove', { clientX: 123, clientY: 456 });
  assert.deepEqual(plain.input.read().aim, { x: 123, y: 456 });
  const context = new Event('contextmenu', { cancelable: true });
  plain.pointerTarget.dispatchEvent(context);
  assert.equal(context.defaultPrevented, true);
});

test('read returns fresh copies and destroy stops all updates', () => {
  const { input, keyTarget, pointerTarget } = makeInput();
  assert.deepEqual(input.read(), emptyRaw());
  let menuCalls = 0;
  input.onMenu(() => { menuCalls += 1; });
  dispatchKey(keyTarget, 'keydown', 'Space');
  const raw = input.read();
  raw.move.x = 9;
  raw.aim.x = 9;
  raw.buttons.jump = false;
  raw.presses.jump = 99;
  assert.equal(input.read().buttons.jump, true);
  assert.equal(input.read().presses.jump, 1);
  dispatchKey(keyTarget, 'keydown', 'KeyW');
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  const before = input.read();
  input.destroy();
  input.destroy();
  dispatchKey(keyTarget, 'keyup', 'KeyW');
  dispatchKey(keyTarget, 'keydown', 'KeyS');
  dispatchKey(keyTarget, 'keydown', 'Tab');
  dispatchKey(keyTarget, 'keydown', 'Escape');
  dispatchMouse(pointerTarget, 'mouseup', { button: 0 });
  dispatchMouse(pointerTarget, 'mousemove', { clientX: 99, clientY: 99 });
  dispatchMouse(pointerTarget, 'mousedown', { button: 2 });
  keyTarget.dispatchEvent(new Event('blur'));
  assert.deepEqual(input.read(), before);
  assert.equal(menuCalls, 0);
});

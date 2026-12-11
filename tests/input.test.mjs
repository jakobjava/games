import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUTTONS, emptyInput, emptyRaw, moveFromKeys, rawToTickInput, sanitizeInput } from '../src/engine/input-state.js';
import { createInput } from '../src/engine/input.js';

const ALL_FALSE = { primary: false, secondary: false, jump: false, dash: false, ability: false, alt: false, crouch: false, reload: false };
const ALL_ZERO = { primary: 0, secondary: 0, jump: 0, dash: 0, ability: 0, alt: 0, crouch: 0, reload: 0 };
const LOOK_LIMIT = Math.PI / 2 - 0.01;

function assertVector(actual, x, y) {
  assert.ok(Math.abs(actual.x - x) < 1e-9 && Math.abs(actual.y - y) < 1e-9, `${actual.x},${actual.y} != ${x},${y}`);
}
function makeInput(toLogical) {
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  const options = { keyTarget, pointerTarget, storage: null };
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
function assertLook(actual, yaw, pitch) {
  assert.ok(Math.abs(actual.yaw - yaw) < 1e-9 && Math.abs(actual.pitch - pitch) < 1e-9, `${actual.yaw},${actual.pitch} != ${yaw},${pitch}`);
}
function makeMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}
function makeLookInput(t, options = {}) {
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  const fakeDocument = new EventTarget();
  const storage = 'storage' in options ? options.storage : makeMemoryStorage();
  fakeDocument.pointerLockElement = null;
  let lockCalls = 0;
  pointerTarget.requestPointerLock = () => {
    lockCalls += 1;
    fakeDocument.pointerLockElement = pointerTarget;
    fakeDocument.dispatchEvent(new Event('pointerlockchange'));
  };
  globalThis.document = fakeDocument;
  t.after(() => {
    delete globalThis.document;
  });
  const input = createInput({ keyTarget, pointerTarget, pointerLock: true, ...options, storage });
  return {
    input,
    keyTarget,
    pointerTarget,
    fakeDocument,
    storage,
    get lockCalls() {
      return lockCalls;
    },
    unlock() {
      fakeDocument.pointerLockElement = null;
      fakeDocument.dispatchEvent(new Event('pointerlockchange'));
    },
  };
}
function dispatchMove(target, movementX, movementY, extra = {}) {
  return dispatchMouse(target, 'mousemove', { movementX, movementY, ...extra });
}

test('BUTTONS, emptyInput and emptyRaw are complete and fresh', () => {
  assert.deepEqual(BUTTONS, ['primary', 'secondary', 'jump', 'dash', 'ability', 'alt', 'crouch', 'reload']);
  assert.deepEqual(emptyInput(), { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 }, down: ALL_FALSE, pressed: ALL_FALSE });
  assert.deepEqual(emptyRaw(), { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 }, buttons: ALL_FALSE, presses: ALL_ZERO });
  const input = emptyInput();
  input.move.x = 9;
  input.look.yaw = 9;
  input.down.primary = true;
  const raw = emptyRaw();
  raw.look.pitch = 9;
  raw.presses.jump = 9;
  assert.equal(emptyInput().move.x, 0);
  assert.equal(emptyInput().look.yaw, 0);
  assert.equal(emptyInput().down.primary, false);
  assert.equal(emptyRaw().look.pitch, 0);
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
    move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 }, down: { ...ALL_FALSE, jump: true }, pressed: ALL_FALSE,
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
  const source = { move: { x: 0.5, y: 0 }, aim: { x: 1, y: 2 }, look: { yaw: 0.4, pitch: -0.3 } };
  const copy = sanitizeInput(source);
  copy.move.x = 9;
  copy.aim.x = 9;
  copy.look.yaw = 9;
  assert.equal(source.move.x, 0.5);
  assert.equal(source.aim.x, 1);
  assert.equal(source.look.yaw, 0.4);
});

test('sanitizeInput fixes look angles, clamps pitch and wraps yaw', () => {
  assert.deepEqual(sanitizeInput({ look: { yaw: 0.5 } }).look, { yaw: 0.5, pitch: 0 });
  assert.deepEqual(sanitizeInput({ look: { pitch: -0.25 } }).look, { yaw: 0, pitch: -0.25 });
  assert.deepEqual(sanitizeInput({ look: { yaw: 10, pitch: 10 } }).look, { yaw: 10 - Math.PI * 4, pitch: LOOK_LIMIT });
  assert.equal(sanitizeInput({ look: { pitch: -10 } }).look.pitch, -LOOK_LIMIT);
  assertLook(sanitizeInput({ look: { yaw: Math.PI + 0.5 } }).look, -Math.PI + 0.5, 0);
  assertLook(sanitizeInput({ look: { yaw: -Math.PI * 2 - 0.5 } }).look, -0.5, 0);
  for (const look of [null, 'nope', 7, { yaw: NaN, pitch: Infinity }, { yaw: '1', pitch: null }]) {
    assert.deepEqual(sanitizeInput({ look }).look, { yaw: 0, pitch: 0 });
  }
  const kept = sanitizeInput({ down: { crouch: true }, pressed: { reload: true } });
  assert.equal(kept.down.crouch, true);
  assert.equal(kept.pressed.reload, true);
});

test('rawToTickInput copies state and derives pressed exactly once', () => {
  const raw = {
    move: { x: 0.5, y: -0.5 }, aim: { x: 960, y: 540 }, look: { yaw: 0.75, pitch: -0.5 },
    buttons: { ...ALL_FALSE, primary: true, crouch: true }, presses: { ...ALL_ZERO, jump: 1, reload: 2 },
  };
  const first = rawToTickInput(raw, ALL_ZERO);
  assert.deepEqual(first.input.move, { x: 0.5, y: -0.5 });
  assert.deepEqual(first.input.aim, { x: 960, y: 540 });
  assert.deepEqual(first.input.look, { yaw: 0.75, pitch: -0.5 });
  assert.equal(first.input.down.primary, true);
  assert.equal(first.input.pressed.jump, true);
  assert.equal(first.input.pressed.primary, false);
  assert.equal(first.input.down.crouch, true);
  assert.equal(first.input.pressed.reload, true);
  assert.deepEqual(first.presses, raw.presses);
  const second = rawToTickInput(raw, first.presses);
  assert.equal(second.input.pressed.jump, false);
  assert.equal(second.input.pressed.reload, false);
  assert.equal(rawToTickInput(raw).input.pressed.jump, true);
  assert.equal(rawToTickInput(raw, null).input.pressed.jump, true);
  first.input.move.x = 9;
  first.input.look.yaw = 9;
  first.presses.jump = 99;
  assert.equal(raw.move.x, 0.5);
  assert.equal(raw.look.yaw, 0.75);
  assert.equal(raw.presses.jump, 1);
});

test('rawToTickInput survives garbage and clamps huge move vectors', () => {
  for (const garbage of [null, undefined, 'nope', 42, true, []]) {
    const { input, presses } = rawToTickInput(garbage, garbage);
    assert.deepEqual(input, emptyInput());
    assert.deepEqual(presses, ALL_ZERO);
  }
  const { input, presses } = rawToTickInput({
    move: { x: NaN, y: Infinity }, aim: { x: '960', y: null }, look: { yaw: NaN, pitch: 'up' },
    buttons: { primary: 'yes', jump: true },
    presses: { primary: NaN, jump: '2', dash: Infinity, ability: -4, alt: 2.5 },
  });
  assert.deepEqual(input.move, { x: 0, y: 0 });
  assert.deepEqual(input.aim, { x: 0, y: 0 });
  assert.deepEqual(input.look, { yaw: 0, pitch: 0 });
  assert.deepEqual(input.down, { ...ALL_FALSE, jump: true });
  assert.equal(presses.primary, 0);
  assert.equal(presses.jump, 0);
  assert.equal(input.pressed.alt, true);
  const huge = rawToTickInput({ ...emptyRaw(), move: { x: 1000, y: 1000 } }).input;
  assertVector(huge.move, Math.SQRT1_2, Math.SQRT1_2);
  assert.ok(Math.abs(Math.hypot(huge.move.x, huge.move.y) - 1) < 1e-9);
  const wildLook = rawToTickInput({ ...emptyRaw(), look: { yaw: Math.PI * 2 + 0.25, pitch: 99 } }).input;
  assertLook(wildLook.look, 0.25, LOOK_LIMIT);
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
  dispatchKey(keyTarget, 'keydown', 'ControlLeft');
  dispatchKey(keyTarget, 'keydown', 'KeyC');
  dispatchKey(keyTarget, 'keydown', 'KeyR');
  dispatchKey(keyTarget, 'keydown', 'KeyR', { repeat: true });
  let raw = input.read();
  assert.deepEqual(raw.buttons, { ...ALL_FALSE, jump: true, dash: true, ability: true, alt: true, crouch: true, reload: true });
  assert.deepEqual(raw.presses, { ...ALL_ZERO, jump: 1, dash: 1, ability: 1, alt: 1, crouch: 2, reload: 1 });
  dispatchKey(keyTarget, 'keydown', 'ShiftRight');
  dispatchKey(keyTarget, 'keyup', 'ShiftLeft');
  dispatchKey(keyTarget, 'keyup', 'ControlLeft');
  raw = input.read();
  assert.equal(raw.buttons.dash, true);
  assert.equal(raw.buttons.crouch, true);
  assert.equal(raw.presses.dash, 2);
  for (const code of ['ShiftRight', 'Space', 'KeyE', 'KeyQ', 'KeyC', 'KeyR']) dispatchKey(keyTarget, 'keyup', code);
  assert.deepEqual(input.read().buttons, ALL_FALSE);
});

test('a quick tap between reads shows as pressed exactly once', () => {
  const { input, keyTarget, pointerTarget } = makeInput();
  const before = input.read();
  dispatchKey(keyTarget, 'keydown', 'Space');
  dispatchKey(keyTarget, 'keyup', 'Space');
  dispatchKey(keyTarget, 'keydown', 'KeyR');
  dispatchKey(keyTarget, 'keyup', 'KeyR');
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  dispatchMouse(pointerTarget, 'mouseup', { button: 0 });
  const tapped = input.read();
  assert.deepEqual(tapped.buttons, ALL_FALSE);
  assert.equal(tapped.presses.jump, 1);
  assert.equal(tapped.presses.primary, 1);
  assert.equal(tapped.presses.reload, 1);
  const first = rawToTickInput(tapped, before.presses);
  assert.equal(first.input.pressed.jump, true);
  assert.equal(first.input.pressed.primary, true);
  assert.equal(first.input.pressed.reload, true);
  const second = rawToTickInput(tapped, first.presses);
  assert.equal(second.input.pressed.jump, false);
  assert.equal(second.input.pressed.primary, false);
  assert.equal(second.input.pressed.reload, false);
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

test('pointer lock defaults off and mousemove only moves aim', () => {
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  let lockCalls = 0;
  pointerTarget.requestPointerLock = () => { lockCalls += 1; };
  const input = createInput({ keyTarget, pointerTarget, storage: null });
  assert.equal(input.locked, false);
  dispatchMouse(pointerTarget, 'mousedown', { button: 0, clientX: 1, clientY: 2 });
  dispatchMove(pointerTarget, 100, -100, { clientX: 30, clientY: 40 });
  pointerTarget.dispatchEvent(new Event('click'));
  const raw = input.read();
  assert.equal(lockCalls, 0);
  assert.deepEqual(raw.aim, { x: 30, y: 40 });
  assert.deepEqual(raw.look, { yaw: 0, pitch: 0 });
  assert.equal(input.locked, false);
});

test('click requests pointer lock and locked mousemove accumulates look', (t) => {
  const { input, pointerTarget } = makeLookInput(t);
  const states = [];
  input.onLockChange((locked) => states.push(locked));
  assert.equal(input.locked, false);
  dispatchMove(pointerTarget, 100, -100, { clientX: 10, clientY: 20 });
  assert.deepEqual(input.read().look, { yaw: 0, pitch: 0 });
  assert.deepEqual(input.read().aim, { x: 10, y: 20 });
  dispatchMouse(pointerTarget, 'mousedown', { button: 0, clientX: 10, clientY: 20 });
  assert.equal(input.locked, true);
  dispatchMove(pointerTarget, 100, -50, { clientX: 999, clientY: 999 });
  assertLook(input.read().look, -0.22, 0.11);
  assert.deepEqual(input.read().aim, { x: 10, y: 20 });
  dispatchMove(pointerTarget, -25, 25);
  assertLook(input.read().look, -0.165, 0.055);
  pointerTarget.dispatchEvent(new Event('click'));
  assert.deepEqual(states, [true]);
  const raw = input.read();
  raw.look.yaw = 9;
  assertLook(input.read().look, -0.165, 0.055);
});

test('a click event alone requests pointer lock only once', (t) => {
  const harness = makeLookInput(t);
  harness.pointerTarget.dispatchEvent(new Event('click'));
  harness.pointerTarget.dispatchEvent(new Event('click'));
  assert.equal(harness.lockCalls, 1);
  assert.equal(harness.input.locked, true);
  dispatchMove(harness.pointerTarget, 10, 0);
  assertLook(harness.input.read().look, -0.022, 0);
});

test('unlock stops look, notifies handlers and keeps the Escape menu working', (t) => {
  const harness = makeLookInput(t);
  const states = [];
  let menuCalls = 0;
  const unsubscribe = harness.input.onLockChange((locked) => states.push(locked));
  harness.input.onMenu(() => { menuCalls += 1; });
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(harness.pointerTarget, 100, 0);
  dispatchKey(harness.keyTarget, 'keydown', 'Escape');
  harness.unlock();
  assert.equal(harness.input.locked, false);
  dispatchMove(harness.pointerTarget, 100, -100, { clientX: 44, clientY: 55 });
  assertLook(harness.input.read().look, -0.22, 0);
  assert.deepEqual(harness.input.read().aim, { x: 44, y: 55 });
  unsubscribe();
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  assert.equal(harness.input.locked, true);
  assert.deepEqual(states, [true, false]);
  assert.equal(menuCalls, 1);
});

test('look pitch clamps and yaw wraps while accumulating', (t) => {
  const harness = makeLookInput(t);
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(harness.pointerTarget, 0, -100000);
  assert.equal(harness.input.read().look.pitch, LOOK_LIMIT);
  dispatchMove(harness.pointerTarget, 0, 200000);
  assert.equal(harness.input.read().look.pitch, -LOOK_LIMIT);
  dispatchMove(harness.pointerTarget, -2000, 0);
  assertLook(harness.input.read().look, 4.4 - Math.PI * 2, -LOOK_LIMIT);
  dispatchMove(harness.pointerTarget, -1000, 0);
  assertLook(harness.input.read().look, 6.6 - Math.PI * 2, -LOOK_LIMIT);
});

test('locked mousemove ignores non-finite deltas', (t) => {
  const harness = makeLookInput(t);
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(harness.pointerTarget, 50, -50);
  for (const [movementX, movementY] of [[NaN, 0], [Infinity, 0], [0, -Infinity], ['10', null], [undefined, undefined]]) {
    dispatchMove(harness.pointerTarget, movementX, movementY);
  }
  assertLook(harness.input.read().look, -0.11, 0.11);
});

test('sensitivity scales look, persists and can be read back', (t) => {
  const harness = makeLookInput(t);
  assert.equal(harness.input.sensitivity, 1);
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(harness.pointerTarget, 100, 0);
  assertLook(harness.input.read().look, -0.22, 0);
  assert.equal(harness.input.setSensitivity(2), 2);
  assert.equal(harness.input.sensitivity, 2);
  assert.equal(harness.storage.data.get('games.sensitivity'), '2');
  dispatchMove(harness.pointerTarget, 100, 0);
  assertLook(harness.input.read().look, -0.66, 0);
  assert.equal(harness.input.setSensitivity(0), 0);
  dispatchMove(harness.pointerTarget, 100, -100);
  assertLook(harness.input.read().look, -0.66, 0);
  assert.equal(harness.storage.data.get('games.sensitivity'), '0');
  harness.input.sensitivity = 0.5;
  assert.equal(harness.input.sensitivity, 0.5);
  dispatchMove(harness.pointerTarget, 100, 0);
  assertLook(harness.input.read().look, -0.77, 0);
});

test('stored sensitivity is the default and the option wins over storage', (t) => {
  const stored = makeLookInput(t, { storage: makeMemoryStorage({ 'games.sensitivity': '2.5' }) });
  assert.equal(stored.input.sensitivity, 2.5);
  dispatchMouse(stored.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(stored.pointerTarget, 40, 0);
  assertLook(stored.input.read().look, -0.22, 0);
  const overridden = makeLookInput(t, { sensitivity: 0.5, storage: makeMemoryStorage({ 'games.sensitivity': '2.5' }) });
  assert.equal(overridden.input.sensitivity, 0.5);
});

test('sensitivity uses localStorage when no storage is injected', (t) => {
  const storage = makeMemoryStorage({ 'games.sensitivity': '3' });
  globalThis.localStorage = storage;
  t.after(() => {
    delete globalThis.localStorage;
  });
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  const input = createInput({ keyTarget, pointerTarget, pointerLock: true });
  assert.equal(input.sensitivity, 3);
  assert.equal(input.setSensitivity(1.25), 1.25);
  assert.equal(storage.data.get('games.sensitivity'), '1.25');
});

test('invalid sensitivity values are ignored and storage failures are safe', (t) => {
  const harness = makeLookInput(t);
  assert.equal(harness.input.setSensitivity(1.5), 1.5);
  for (const value of [NaN, Infinity, -Infinity, '2', null, undefined]) {
    assert.equal(harness.input.setSensitivity(value), 1.5);
  }
  assert.equal(harness.input.setSensitivity(-3), 0);
  const throwingStorage = {
    getItem() { throw new Error('unavailable'); },
    setItem() { throw new Error('unavailable'); },
  };
  const broken = makeLookInput(t, { storage: throwingStorage });
  assert.equal(broken.input.sensitivity, 1);
  assert.equal(broken.input.setSensitivity(2), 2);
  assert.equal(broken.input.sensitivity, 2);
});

test('invertY flips pitch from the option, the setter and the property', (t) => {
  const inverted = makeLookInput(t, { invertY: true });
  assert.equal(inverted.input.invertY, true);
  dispatchMouse(inverted.pointerTarget, 'mousedown', { button: 0 });
  dispatchMove(inverted.pointerTarget, 0, -100);
  assertLook(inverted.input.read().look, 0, -0.22);
  dispatchMove(inverted.pointerTarget, 0, 100);
  assertLook(inverted.input.read().look, 0, 0);
  assert.equal(inverted.input.setInvertY(false), false);
  dispatchMove(inverted.pointerTarget, 0, -100);
  assertLook(inverted.input.read().look, 0, 0.22);
  inverted.input.invertY = true;
  assert.equal(inverted.input.invertY, true);
  dispatchMove(inverted.pointerTarget, 0, -100);
  assertLook(inverted.input.read().look, 0, 0);
});

test('pointer lock request failures do not lock', (t) => {
  const keyTarget = new EventTarget();
  const pointerTarget = new EventTarget();
  const fakeDocument = new EventTarget();
  fakeDocument.pointerLockElement = null;
  globalThis.document = fakeDocument;
  t.after(() => {
    delete globalThis.document;
  });
  pointerTarget.requestPointerLock = () => {
    throw new Error('denied');
  };
  const input = createInput({
    keyTarget, pointerTarget, pointerLock: true, storage: makeMemoryStorage(),
  });
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  assert.equal(input.locked, false);
  pointerTarget.requestPointerLock = () => Promise.reject(new Error('denied'));
  const states = [];
  input.onLockChange((locked) => states.push(locked));
  dispatchMouse(pointerTarget, 'mousedown', { button: 0 });
  assert.deepEqual(states, [true]);
});

test('destroy stops pointer lock updates', (t) => {
  const harness = makeLookInput(t);
  const states = [];
  harness.input.onLockChange((locked) => states.push(locked));
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  const before = harness.input.read();
  harness.input.destroy();
  dispatchMove(harness.pointerTarget, 100, -100);
  harness.unlock();
  dispatchMouse(harness.pointerTarget, 'mousedown', { button: 0 });
  assert.deepEqual(harness.input.read(), before);
  assert.deepEqual(states, [true]);
});

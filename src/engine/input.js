import { BUTTONS, moveFromKeys } from './input-state.js';

const PREVENT_DEFAULT_CODES = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

const MOVE_CODES = new Set([
  'KeyW', 'ArrowUp',
  'KeyS', 'ArrowDown',
  'KeyA', 'ArrowLeft',
  'KeyD', 'ArrowRight',
]);

const KEY_BUTTONS = {
  Space: 'jump',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyE: 'ability',
  KeyQ: 'alt',
};

function isTypingElement(element) {
  if (!element || typeof element !== 'object') {
    return false;
  }
  const tagName = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : '';
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }
  return element.isContentEditable === true
    || element.contentEditable === true
    || element.contentEditable === 'true';
}

/**
 * Listen to keyboard and mouse events and expose them as raw input state.
 * @param {object} [options={}] - Event targets and coordinate mapping.
 * @param {object} [options.keyTarget=window] - Target receiving keyboard events and blur.
 * @param {object} [options.pointerTarget] - Canvas receiving mouse events; falls back to keyTarget.
 * @param {Function} [options.toLogical] - Maps client coordinates to logical 1920x1080 coordinates.
 * @returns {{read: Function, scoreboard: boolean, onMenu: Function, destroy: Function}} Input reader with scoreboard state, menu hook and cleanup.
 */
export function createInput({ keyTarget = window, pointerTarget, toLogical = (x, y) => ({ x, y }) } = {}) {
  const heldCodes = new Set();
  const presses = {};
  for (const button of BUTTONS) {
    presses[button] = 0;
  }
  const mouseButtons = { primary: false, secondary: false };
  const menuHandlers = new Set();
  const registrations = [];
  let aim = { x: 0, y: 0 };
  let scoreboardHeld = false;
  let destroyed = false;

  function listen(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') {
      return;
    }
    target.addEventListener(type, handler, options);
    registrations.push([target, type, handler]);
  }

  function isTyping(event) {
    if (event && isTypingElement(event.target)) {
      return true;
    }
    if (typeof document !== 'undefined' && document) {
      return isTypingElement(document.activeElement);
    }
    return false;
  }

  function updateAim(event) {
    if (!event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number') {
      return;
    }
    const logical = toLogical(event.clientX, event.clientY);
    if (!logical || typeof logical.x !== 'number' || typeof logical.y !== 'number') {
      return;
    }
    if (!Number.isFinite(logical.x) || !Number.isFinite(logical.y)) {
      return;
    }
    aim = { x: logical.x === 0 ? 0 : logical.x, y: logical.y === 0 ? 0 : logical.y };
  }

  function onKeyDown(event) {
    if (!event || typeof event.code !== 'string') {
      return;
    }
    if (isTyping(event)) {
      return;
    }
    if (PREVENT_DEFAULT_CODES.has(event.code) && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (event.repeat) {
      return;
    }
    if (event.code === 'Tab') {
      scoreboardHeld = true;
      return;
    }
    if (event.code === 'Escape') {
      for (const handler of [...menuHandlers]) {
        handler();
      }
      return;
    }
    const button = KEY_BUTTONS[event.code];
    if (MOVE_CODES.has(event.code) || button) {
      heldCodes.add(event.code);
    }
    if (button) {
      presses[button] += 1;
    }
  }

  function onKeyUp(event) {
    if (!event || typeof event.code !== 'string') {
      return;
    }
    // Releasing a key always counts, so focus moving to a text field cannot stick a key down.
    heldCodes.delete(event.code);
    if (event.code === 'Tab') {
      scoreboardHeld = false;
    }
  }

  function onMouseDown(event) {
    updateAim(event);
    if (!event) {
      return;
    }
    if (event.button === 0) {
      mouseButtons.primary = true;
      presses.primary += 1;
    } else if (event.button === 2) {
      mouseButtons.secondary = true;
      presses.secondary += 1;
    }
  }

  function onMouseUp(event) {
    if (!event) {
      return;
    }
    if (event.button === 0) {
      mouseButtons.primary = false;
    } else if (event.button === 2) {
      mouseButtons.secondary = false;
    }
  }

  function onContextMenu(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
  }

  function onBlur() {
    heldCodes.clear();
    mouseButtons.primary = false;
    mouseButtons.secondary = false;
    scoreboardHeld = false;
  }

  function read() {
    const down = {
      primary: mouseButtons.primary,
      secondary: mouseButtons.secondary,
      jump: heldCodes.has('Space'),
      dash: heldCodes.has('ShiftLeft') || heldCodes.has('ShiftRight'),
      ability: heldCodes.has('KeyE'),
      alt: heldCodes.has('KeyQ'),
    };
    return {
      move: moveFromKeys({
        up: heldCodes.has('KeyW') || heldCodes.has('ArrowUp'),
        down: heldCodes.has('KeyS') || heldCodes.has('ArrowDown'),
        left: heldCodes.has('KeyA') || heldCodes.has('ArrowLeft'),
        right: heldCodes.has('KeyD') || heldCodes.has('ArrowRight'),
      }),
      aim: { x: aim.x, y: aim.y },
      buttons: { ...down },
      presses: { ...presses },
    };
  }

  /**
   * Register a handler called when Escape is pressed.
   * @param {Function} fn - Handler to call on Escape.
   * @returns {Function} Unsubscribe function.
   */
  function onMenu(fn) {
    if (typeof fn !== 'function') {
      return () => {};
    }
    menuHandlers.add(fn);
    return () => {
      menuHandlers.delete(fn);
    };
  }

  /**
   * Remove every listener registered by this input.
   * @returns {void}
   */
  function destroy() {
    if (destroyed) {
      return;
    }
    destroyed = true;
    for (const [target, type, handler] of registrations) {
      if (typeof target.removeEventListener === 'function') {
        target.removeEventListener(type, handler);
      }
    }
    registrations.length = 0;
    menuHandlers.clear();
  }

  listen(keyTarget, 'keydown', onKeyDown);
  listen(keyTarget, 'keyup', onKeyUp, { passive: true });
  listen(keyTarget, 'blur', onBlur, { passive: true });

  const mouseDownTarget = pointerTarget || keyTarget;
  const mouseMoveTarget = pointerTarget || keyTarget;
  const contextMenuTarget = pointerTarget || keyTarget;
  listen(mouseDownTarget, 'mousedown', onMouseDown, { passive: true });
  listen(mouseMoveTarget, 'mousemove', updateAim, { passive: true });
  listen(pointerTarget, 'mouseup', onMouseUp, { passive: true });
  if (keyTarget !== pointerTarget) {
    listen(keyTarget, 'mouseup', onMouseUp, { passive: true });
  }
  listen(contextMenuTarget, 'contextmenu', onContextMenu);

  return {
    read,
    get scoreboard() {
      return scoreboardHeld;
    },
    onMenu,
    destroy,
  };
}

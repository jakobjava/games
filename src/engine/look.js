import { LOOK_PITCH_LIMIT } from './input-state.js';
import { clamp, wrapAngle } from './math.js';

const SENSITIVITY_STORAGE_KEY = 'games.sensitivity';
const DEFAULT_SENSITIVITY = 1;
const LOOK_RAD_PER_PIXEL = 0.0022;

function finiteOrZero(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return value === 0 ? 0 : value;
}

function readStoredSensitivity(storage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }
  try {
    const raw = storage.getItem(SENSITIVITY_STORAGE_KEY);
    if (raw == null || raw === '') {
      return null;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return null;
    }
    return value === 0 ? 0 : Math.max(0, value);
  } catch {
    return null;
  }
}

/**
 * Track first-person look angles, pointer lock and look settings.
 * @param {object} [options={}] - Look options.
 * @param {boolean} [options.enabled=false] - Whether pointer lock look is on.
 * @param {object} [options.target] - Element that is pointer locked.
 * @param {Function} [options.listen] - Registers an event listener for cleanup by the caller.
 * @param {Function} [options.getDocument] - Returns the current document-like object, or null.
 * @param {number} [options.sensitivity] - Initial sensitivity multiplier; defaults to the stored value, or 1.
 * @param {boolean} [options.invertY=false] - Invert the pitch direction of mouse look.
 * @param {object} [options.storage] - Storage with getItem/setItem; defaults to localStorage when available.
 * @returns {object} Look tracker with locked, sensitivity and invertY state, look angles and lock helpers.
 */
export function createLook({
  enabled = false,
  target = null,
  listen,
  getDocument,
  sensitivity: sensitivityOption,
  invertY: invertYOption = false,
  storage: storageOption,
} = {}) {
  const enabledState = Boolean(enabled);
  const lockHandlers = new Set();
  let yaw = 0;
  let pitch = 0;
  let lockedState = false;
  let lockRequestSerial = 0;
  let invertYState = Boolean(invertYOption);

  function resolveStorage() {
    if (storageOption !== undefined) {
      return storageOption;
    }
    try {
      if (typeof window !== 'undefined' && window && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      // Storage can be unavailable; sensitivity then lasts one session only.
    }
    try {
      if (typeof globalThis !== 'undefined' && globalThis && globalThis.localStorage) {
        return globalThis.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  }

  let sensitivity = DEFAULT_SENSITIVITY;
  if (typeof sensitivityOption === 'number' && Number.isFinite(sensitivityOption)) {
    sensitivity = sensitivityOption === 0 ? 0 : Math.max(0, sensitivityOption);
  } else {
    const storedSensitivity = readStoredSensitivity(resolveStorage());
    if (storedSensitivity !== null) {
      sensitivity = storedSensitivity;
    }
  }

  function currentDocument() {
    return typeof getDocument === 'function' ? getDocument() : null;
  }

  function setLocked(value) {
    const next = Boolean(value);
    if (lockedState === next) {
      return lockedState;
    }
    lockedState = next;
    for (const handler of [...lockHandlers]) {
      handler(next);
    }
    return lockedState;
  }

  function syncLockedFromDocument() {
    const doc = currentDocument();
    if (!doc || !('pointerLockElement' in doc)) {
      return lockedState;
    }
    const element = doc.pointerLockElement;
    if (element) {
      setLocked(!target || element === target);
    } else {
      setLocked(false);
    }
    return lockedState;
  }

  // Positive evidence only: a request still being granted reports a null
  // element briefly, and that must not cancel look input.
  function syncLockedElement() {
    const doc = currentDocument();
    if (doc && 'pointerLockElement' in doc && doc.pointerLockElement
      && (!target || doc.pointerLockElement === target)) {
      setLocked(true);
    }
    return lockedState;
  }

  function onPointerLockChange() {
    syncLockedFromDocument();
  }

  function onPointerLockError() {
    setLocked(false);
  }

  /**
   * Register pointer lock listeners and pick up an existing lock.
   * @returns {void}
   */
  function register() {
    if (!enabledState || typeof listen !== 'function') {
      return;
    }
    const doc = currentDocument();
    listen(doc, 'pointerlockchange', onPointerLockChange);
    listen(doc, 'pointerlockerror', onPointerLockError);
    if (target && target !== doc) {
      listen(target, 'pointerlockchange', onPointerLockChange);
      listen(target, 'pointerlockerror', onPointerLockError);
    }
    syncLockedFromDocument();
  }

  /**
   * Request pointer lock on the target when look is enabled and not locked.
   * @returns {void}
   */
  function request() {
    if (!enabledState || lockedState) {
      return;
    }
    if (syncLockedElement()) {
      return;
    }
    if (!target || typeof target.requestPointerLock !== 'function') {
      // Test fakes have no Pointer Lock API; real elements always provide it.
      setLocked(true);
      return;
    }
    const serial = lockRequestSerial + 1;
    lockRequestSerial = serial;
    let result;
    try {
      result = target.requestPointerLock();
    } catch {
      return;
    }
    setLocked(true);
    if (result && typeof result.catch === 'function') {
      result.catch(() => {
        if (serial === lockRequestSerial) {
          setLocked(false);
        }
      });
    }
  }

  /**
   * Apply one mousemove's deltas to the look angles while locked.
   * @param {object} event - Mouse event with movementX and movementY.
   * @returns {boolean} True when pointer locked look consumed the event.
   */
  function applyMovement(event) {
    if (!enabledState || !syncLockedElement()) {
      return false;
    }
    // Client coordinates mean nothing while locked, so callers skip aim.
    // Yaw 0 looks down -Z and positive yaw turns left, so moving the mouse
    // right decreases yaw. Pitch increases when the mouse moves up.
    const movementX = finiteOrZero(event && event.movementX);
    const movementY = finiteOrZero(event && event.movementY);
    if (movementX === 0 && movementY === 0) {
      return true;
    }
    const scale = sensitivity * LOOK_RAD_PER_PIXEL;
    if (scale === 0) {
      return true;
    }
    const wrappedYaw = wrapAngle(yaw - movementX * scale);
    yaw = wrappedYaw === 0 ? 0 : wrappedYaw;
    const pitchDelta = (invertYState ? movementY : -movementY) * scale;
    const nextPitch = clamp(pitch + pitchDelta, -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
    pitch = nextPitch === 0 ? 0 : nextPitch;
    return true;
  }

  /**
   * Set the look sensitivity multiplier, stored for next time.
   * @param {number} value - Multiplier where 1 means 0.0022 radians per pixel; invalid values are ignored.
   * @returns {number} The sensitivity now in effect.
   */
  function setSensitivity(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return sensitivity;
    }
    sensitivity = value === 0 ? 0 : Math.max(0, value);
    const storage = resolveStorage();
    if (storage && typeof storage.setItem === 'function') {
      try {
        storage.setItem(SENSITIVITY_STORAGE_KEY, String(sensitivity));
      } catch {
        // The in-memory sensitivity still applies for this session.
      }
    }
    return sensitivity;
  }

  /**
   * Invert the pitch direction of mouse look.
   * @param {boolean} value - True to invert, false for the usual direction.
   * @returns {boolean} The invertY state now in effect.
   */
  function setInvertY(value) {
    invertYState = Boolean(value);
    return invertYState;
  }

  /**
   * Register a handler called with the new state whenever pointer lock changes.
   * @param {Function} fn - Handler called with a boolean locked value.
   * @returns {Function} Unsubscribe function.
   */
  function onLockChange(fn) {
    if (typeof fn !== 'function') {
      return () => {};
    }
    lockHandlers.add(fn);
    return () => {
      lockHandlers.delete(fn);
    };
  }

  return {
    get locked() {
      return enabledState ? syncLockedElement() : lockedState;
    },
    get sensitivity() {
      return sensitivity;
    },
    set sensitivity(value) {
      setSensitivity(value);
    },
    get invertY() {
      return invertYState;
    },
    set invertY(value) {
      setInvertY(value);
    },
    /**
     * Read the current look angles as a fresh copy.
     * @returns {{yaw: number, pitch: number}} Yaw and pitch in radians.
     */
    look() {
      return { yaw: yaw === 0 ? 0 : yaw, pitch: pitch === 0 ? 0 : pitch };
    },
    applyMovement,
    request,
    register,
    setSensitivity,
    setInvertY,
    onLockChange,
    clear() {
      lockHandlers.clear();
    },
  };
}

// Audio-offset calibration for Beat Battle: the player taps along
// with a click track and the median tap error becomes the saved
// offset every later press is corrected by. The math here is pure
// (click times in, offset out) so it can be tested headlessly; the
// client glue owns the clicks and the key listeners.

export const OFFSET_STORAGE_KEY = 'beat.audioOffsetMs';
export const CALIBRATION_CLICKS = 14;
export const CALIBRATION_INTERVAL_MS = 600;
export const CALIBRATION_TAPS_NEEDED = 8;
const MAX_OFFSET_MS = 300;

/**
 * Read the saved audio offset from a storage-like object.
 * @param {object} [storage] - Storage with getItem; defaults to the
 *   browser localStorage when available, else null storage.
 * @returns {number} Offset in ms, clamped to ±300 (0 when unset).
 */
export function loadOffsetMs(storage) {
  const store = storage !== undefined && storage !== null
    ? storage
    : defaultStorage();
  if (!store || typeof store.getItem !== 'function') return 0;
  try {
    const value = Number(store.getItem(OFFSET_STORAGE_KEY));
    if (!Number.isFinite(value)) return 0;
    return Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(value)));
  } catch {
    return 0;
  }
}

/**
 * Save the audio offset to a storage-like object.
 * @param {number} offsetMs - Offset in ms (clamped to ±300).
 * @param {object} [storage] - Storage with setItem; defaults as above.
 * @returns {number} The clamped value that was stored.
 */
export function saveOffsetMs(offsetMs, storage) {
  const clamped = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS,
    Math.round(Number.isFinite(offsetMs) ? offsetMs : 0)));
  const store = storage !== undefined && storage !== null
    ? storage
    : defaultStorage();
  if (store && typeof store.setItem === 'function') {
    try {
      store.setItem(OFFSET_STORAGE_KEY, String(clamped));
    } catch {
      // The in-memory offset still applies for this session.
    }
  }
  return clamped;
}

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * The median of a list of numbers (mean of the middle pair when even).
 * @param {Array<number>} values - Numbers to summarize.
 * @returns {number} The median, or 0 for an empty list.
 */
export function medianOf(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Turn tap times and click times (both host-clock ms) into an offset:
 * each tap claims the nearest unused click within ±300 ms, wild taps
 * are dropped, and the median error wins.
 * @param {Array<number>} tapTimes - Tap times in ms.
 * @param {Array<number>} clickTimes - Click times in ms.
 * @returns {{offsetMs: number, used: number, errors: Array<number>}} The result.
 */
export function offsetFromTaps(tapTimes, clickTimes) {
  const unused = new Set(clickTimes.map((_, index) => index));
  const errors = [];
  for (const tap of tapTimes || []) {
    if (!Number.isFinite(tap)) continue;
    let bestIndex = -1;
    let bestDiff = Infinity;
    for (const index of unused) {
      const diff = tap - clickTimes[index];
      if (Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
        bestIndex = index;
      }
    }
    if (bestIndex === -1 || Math.abs(bestDiff) > 300) continue;
    unused.delete(bestIndex);
    errors.push(bestDiff);
  }
  return {
    offsetMs: Math.round(medianOf(errors)),
    used: errors.length,
    errors,
  };
}

/**
 * Create a calibration session: clicks are scheduled by the caller
 * (the music player), taps are fed in as they happen, and once
 * enough valid taps land the offset is computed and saved.
 * @param {object} [opts] - storage for saving, and onDone(offsetMs).
 * @returns {object} The session with start, tap, cancel, isActive
 *   and snapshot methods.
 */
export function createCalibration(opts = {}) {
  let active = false;
  let clickTimes = [];
  let taps = [];
  let doneOffset = null;

  const session = {
    /**
     * Begin calibrating against freshly scheduled click times.
     * @param {Array<number>} times - Click times in host-clock ms.
     * @returns {void}
     */
    start(times) {
      active = true;
      clickTimes = Array.isArray(times) ? times.slice() : [];
      taps = [];
      doneOffset = null;
    },
    /**
     * Record one tap; finishes (and saves) at the needed count.
     * @param {number} atMs - Tap time in host-clock ms.
     * @returns {boolean} True when the tap counted toward a click.
     */
    tap(atMs) {
      if (!active || !Number.isFinite(atMs)) return false;
      const before = offsetFromTaps(taps, clickTimes).used;
      taps.push(atMs);
      const result = offsetFromTaps(taps, clickTimes);
      const counted = result.used > before;
      if (result.used >= CALIBRATION_TAPS_NEEDED) {
        doneOffset = saveOffsetMs(result.offsetMs, opts.storage);
        active = false;
        if (typeof opts.onDone === 'function') opts.onDone(doneOffset);
      }
      return counted;
    },
    /**
     * Abandon the calibration without saving anything.
     * @returns {void}
     */
    cancel() {
      active = false;
      taps = [];
      doneOffset = null;
    },
    /**
     * Whether clicks are still running.
     * @returns {boolean} True while active.
     */
    isActive() {
      return active;
    },
    /**
     * A snapshot for drawing: progress and the running estimate.
     * @returns {object} Counts, the estimate and the finished offset.
     */
    snapshot() {
      const result = offsetFromTaps(taps, clickTimes);
      return {
        active,
        taps: result.used,
        needed: CALIBRATION_TAPS_NEEDED,
        estimateMs: result.used ? Math.round(medianOf(result.errors)) : null,
        offsetMs: doneOffset,
      };
    },
  };
  return session;
}

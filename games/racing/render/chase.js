// Chase camera heading for Drift Derby: the world is rotated so the
// focus kart's nose points up-screen and the camera sits behind it.
// The heading is smoothed toward the kart's heading with an exponential
// ease (about 90% of the way in 0.23 s), frozen while the kart spins
// out so the view does not whirl with it.

import { clamp, lerpAngle, wrapAngle } from '../../../src/engine/math.js';

export const CHASE_TURN_RATE = 10;

/**
 * Advance the smoothed chase heading one frame toward the kart heading.
 * @param {?number} current - The current smoothed heading, or null on the
 *   first frame (the target is taken as-is, so there is no opening spin).
 * @param {number} target - The kart heading in radians.
 * @param {number} dt - Frame length in seconds.
 * @param {boolean} [frozen] - Hold still (spinning kart).
 * @returns {number} The new smoothed heading in (-PI, PI].
 */
export function stepChaseAngle(current, target, dt, frozen = false) {
  if (!Number.isFinite(target)) return current;
  if (!Number.isFinite(current) || frozen) {
    return frozen && Number.isFinite(current) ? wrapAngle(current) : wrapAngle(target);
  }
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
  if (step === 0) return wrapAngle(current);
  const factor = 1 - Math.exp(-CHASE_TURN_RATE * step);
  return wrapAngle(lerpAngle(current, target, factor));
}

/**
 * The canvas rotation that puts a kart heading at the top of the screen:
 * a heading of 0 (east) needs -PI/2, and every other heading rotates by
 * the negative of its angle from there.
 * @param {number} angle - The smoothed chase heading in radians.
 * @returns {number} The rotation to apply around the screen centre.
 */
export function chaseRotation(angle) {
  return wrapAngle(-angle - Math.PI / 2);
}

/**
 * Clamp a frame dt for camera smoothing steps.
 * @param {*} dt - The frame length, possibly missing.
 * @returns {number} A sane dt in [0, 0.05].
 */
export function chaseDt(dt) {
  return Number.isFinite(dt) && dt > 0 ? clamp(dt, 0, 0.05) : 0;
}

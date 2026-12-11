// Render-only state for Thruster Rush: camera velocity smoothing, per-ship
// flame/hit animation, sound throttling and finale cue tracking. This is
// client-side eye candy only; it never feeds back into the simulation.

/**
 * The shared render state object (module-level, reset per round seed).
 */
export const fx = {
  seed: null,
  clock: 0,
  camX: 0,
  camVel: 0,
  hasCam: false,
  myScreenX: 960,
  myScreenY: 540,
  hasMine: false,
  ships: new Map(),
  soundAt: new Map(),
  prevFinaleT: -1,
  finaleDist: 0,
};

/**
 * Reset all render state when a new round (new seed) starts.
 * @param {object} view - The current snapshot.
 * @returns {void}
 */
export function resetRenderState(view) {
  if (view && view.seed !== undefined && view.seed !== fx.seed) {
    fx.seed = view.seed;
    fx.clock = 0;
    fx.camX = 0;
    fx.camVel = 0;
    fx.hasCam = false;
    fx.myScreenX = 960;
    fx.myScreenY = 540;
    fx.hasMine = false;
    fx.ships.clear();
    fx.soundAt.clear();
    fx.prevFinaleT = -1;
    fx.finaleDist = 0;
  }
}

/**
 * Advance the render clock by one frame.
 * @param {number} dt - Frame delta in seconds.
 * @returns {void}
 */
export function advanceClock(dt) {
  fx.clock += typeof dt === 'number' && dt > 0 ? dt : 1 / 60;
}

/**
 * Track the smoothed camera velocity from successive snapshots, for
 * parallax and for making event particles roughly world-locked.
 * @param {number} camX - The camera left edge in world x.
 * @param {number} dt - Frame delta in seconds.
 * @returns {void}
 */
export function noteCamera(camX, dt) {
  const stepDt = typeof dt === 'number' && dt > 0 ? dt : 1 / 60;
  if (fx.hasCam && stepDt > 0) {
    const instant = Math.max(0, Math.min(1800, (camX - fx.camX) / stepDt));
    fx.camVel += (instant - fx.camVel) * 0.18;
  }
  fx.camX = camX;
  fx.hasCam = true;
}

/**
 * Get (creating if needed) the animation record for one ship.
 * @param {string} id - The ship id.
 * @returns {object} The record {flame, hitAt, prevCd, trailAt}.
 */
export function shipFx(id) {
  let record = fx.ships.get(id);
  if (!record) {
    record = { flame: 0, hitAt: -10, prevCd: 0, trailAt: 0 };
    fx.ships.set(id, record);
  }
  return record;
}

/**
 * Stamp a ship as just bumped (for squash and a hurt expression).
 * @param {string} id - The ship id.
 * @returns {void}
 */
export function markHit(id) {
  if (id) {
    shipFx(id).hitAt = fx.clock;
  }
}

/**
 * Seconds since a ship was last bumped.
 * @param {string} id - The ship id.
 * @returns {number} The age in seconds.
 */
export function hitAge(id) {
  return fx.clock - shipFx(id).hitAt;
}

/**
 * Check (and stamp) a sound throttle window for routine sounds shared
 * by other players, keeping repeats under about 3 per second.
 * @param {string} key - The throttle key.
 * @param {number} gap - Minimum seconds between plays.
 * @returns {boolean} True when the sound may play now.
 */
export function playThrottled(key, gap) {
  const last = fx.soundAt.get(key);
  if (last !== undefined && fx.clock - last < gap) {
    return false;
  }
  fx.soundAt.set(key, fx.clock);
  return true;
}

/**
 * Distance in screen pixels from the local ship to a screen point.
 * @param {number} screenX - Point x in screen logical coords.
 * @param {number} screenY - Point y in screen logical coords.
 * @returns {number} The distance, or a large value when unknown.
 */
export function distanceFromMine(screenX, screenY) {
  if (!fx.hasMine) {
    return 99999;
  }
  return Math.hypot(screenX - fx.myScreenX, screenY - fx.myScreenY);
}

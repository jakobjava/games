// Render-only memory: shell trails, per-tank animation marks, mine arm
// pops and the round-start announcement. Nothing here is game state; it
// only smooths motion the snapshots cannot express on their own.

import { clamp } from '../../../src/engine/math.js';

const tankVisuals = new Map();
const shellTrails = new Map();
const mineVisuals = new Map();

let lastTime = -Infinity;
let lastRound = null;
let roundStartedAt = -Infinity;
let lastZone = false;
let shrinkStartedAt = -Infinity;

const TRAIL_MAX_POINTS = 8;
const TRAIL_MIN_STEP = 6;
const TRAIL_MAX_JUMP = 60;

/**
 * Clear every render memory map.
 * @returns {void}
 */
export function resetRenderState() {
  tankVisuals.clear();
  shellTrails.clear();
  mineVisuals.clear();
  lastTime = -Infinity;
  lastRound = null;
  roundStartedAt = -Infinity;
  lastZone = false;
  shrinkStartedAt = -Infinity;
}

/**
 * Start a frame: forget everything when the render clock jumps backwards
 * (a new match) and note round changes for the announcement.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The current render time in seconds.
 * @returns {void}
 */
export function noteView(view, time) {
  if (typeof time !== 'number' || !Number.isFinite(time)) {
    return;
  }
  if (time < lastTime - 0.05) {
    resetRenderState();
  }
  lastTime = time;

  const round = view && typeof view.round === 'number' ? view.round : null;
  if (round !== null && round !== lastRound) {
    if (lastRound !== null) {
      shellTrails.clear();
      mineVisuals.clear();
      for (const visual of tankVisuals.values()) {
        visual.travelled = 0;
        visual.x = null;
        visual.y = null;
        visual.lastCd = null;
        visual.loadedAt = -Infinity;
      }
      roundStartedAt = time;
    } else {
      roundStartedAt = time;
    }
    lastRound = round;
  }

  const hasZone = Boolean(view && view.zone);
  if (hasZone && !lastZone) {
    shrinkStartedAt = time;
  }
  lastZone = hasZone;

  const tankIds = new Set();
  for (const tank of (view && view.tanks) || []) {
    tankIds.add(tank.id);
    let visual = tankVisuals.get(tank.id);
    if (!visual) {
      visual = {
        x: tank.x,
        y: tank.y,
        travelled: 0,
        hitAt: -Infinity,
        hitStrength: 0,
        fireAt: -Infinity,
        lastCd: null,
        loadedAt: -Infinity,
        nextDustAt: 0,
        nextSmokeAt: 0,
      };
      tankVisuals.set(tank.id, visual);
    }
    // A cooldown crossing zero is the barrel loading: remember when,
    // unless the loaded event already marked it this frame.
    const cdNow = typeof tank.cd === 'number' ? tank.cd : null;
    if (cdNow !== null && typeof visual.lastCd === 'number'
      && visual.lastCd > 0 && cdNow <= 0 && time > visual.loadedAt) {
      visual.loadedAt = time;
    }
    if (cdNow !== null) {
      visual.lastCd = cdNow;
    }
    if (typeof visual.x === 'number' && typeof visual.y === 'number'
      && typeof tank.x === 'number' && typeof tank.y === 'number') {
      const step = Math.hypot(tank.x - visual.x, tank.y - visual.y);
      // Round teleports jump far in one frame; only real driving counts.
      if (step <= 24) {
        visual.travelled += step;
      }
    }
    visual.x = tank.x;
    visual.y = tank.y;
  }
  for (const id of Array.from(tankVisuals.keys())) {
    if (!tankIds.has(id)) {
      tankVisuals.delete(id);
    }
  }

  const shellIds = new Set(((view && view.shells) || []).map((shell) => shell.id));
  for (const id of Array.from(shellTrails.keys())) {
    if (!shellIds.has(id)) {
      shellTrails.delete(id);
    }
  }
  const mineIds = new Set(((view && view.mines) || []).map((mine) => mine.id));
  for (const id of Array.from(mineVisuals.keys())) {
    if (!mineIds.has(id)) {
      mineVisuals.delete(id);
    }
  }
}

/**
 * Visual memory for a tank, creating a neutral entry when missing.
 * @param {string} tankId - The tank id.
 * @returns {object} The visual record.
 */
export function tankVisual(tankId) {
  let visual = tankVisuals.get(tankId);
  if (!visual) {
    visual = {
      x: null,
      y: null,
      travelled: 0,
      hitAt: -Infinity,
      hitStrength: 0,
      fireAt: -Infinity,
      lastCd: null,
      loadedAt: -Infinity,
      nextDustAt: 0,
      nextSmokeAt: 0,
    };
    tankVisuals.set(tankId, visual);
  }
  return visual;
}

/**
 * Last rendered position of a tank, for effect placement and panning.
 * @param {string} tankId - The tank id.
 * @returns {?{x: number, y: number}} The snapshot, or null when unseen.
 */
export function tankSnapshot(tankId) {
  const visual = tankVisuals.get(tankId);
  if (!visual || typeof visual.x !== 'number') {
    return null;
  }
  return { x: visual.x, y: visual.y };
}

/**
 * Remember a hit on a tank for squash animation.
 * @param {string} tankId - The tank id.
 * @param {number} time - The event time in seconds.
 * @param {number} strength - Squash strength from 0 to 1.
 * @returns {void}
 */
export function markHit(tankId, time, strength = 1) {
  if (tankId === undefined || typeof time !== 'number') {
    return;
  }
  const visual = tankVisual(tankId);
  visual.hitAt = time;
  visual.hitStrength = clamp(strength, 0, 1);
}

/**
 * Hit pulse from 1 just after a hit down to 0 after 0.3 s.
 * @param {string} tankId - The tank id.
 * @param {number} time - The current render time in seconds.
 * @returns {number} The pulse from 0 to 1.
 */
export function hitPulse(tankId, time) {
  const visual = tankVisuals.get(tankId);
  if (!visual || typeof time !== 'number') {
    return 0;
  }
  const age = time - visual.hitAt;
  if (age < 0 || age > 0.3) {
    return 0;
  }
  return (1 - age / 0.3) * visual.hitStrength;
}

/**
 * Remember a shot from a tank for barrel recoil.
 * @param {string} tankId - The tank id.
 * @param {number} time - The event time in seconds.
 * @returns {void}
 */
export function markFire(tankId, time) {
  if (tankId === undefined || typeof time !== 'number') {
    return;
  }
  tankVisual(tankId).fireAt = time;
}

/**
 * Fire pulse from 1 just after a shot down to 0 after 0.3 s, long
 * enough to read as a proper recoil now shots are rarer.
 * @param {string} tankId - The tank id.
 * @param {number} time - The current render time in seconds.
 * @returns {number} The pulse from 0 to 1.
 */
export function firePulse(tankId, time) {
  const visual = tankVisuals.get(tankId);
  if (!visual || typeof time !== 'number') {
    return 0;
  }
  const age = time - visual.fireAt;
  if (age < 0 || age > 0.3) {
    return 0;
  }
  return 1 - age / 0.3;
}

/**
 * Remember a barrel finishing its reload, for the ready glow.
 * @param {string} tankId - The tank id.
 * @param {number} time - The event time in seconds.
 * @returns {void}
 */
export function markLoaded(tankId, time) {
  if (tankId === undefined || typeof time !== 'number') {
    return;
  }
  tankVisual(tankId).loadedAt = time;
}

/**
 * Ready glow pulse from 1 when a reload finishes down to 0 after 0.35 s.
 * @param {string} tankId - The tank id.
 * @param {number} time - The current render time in seconds.
 * @returns {number} The pulse from 0 to 1.
 */
export function reloadGlowPulse(tankId, time) {
  const visual = tankVisuals.get(tankId);
  if (!visual || typeof time !== 'number') {
    return 0;
  }
  const age = time - visual.loadedAt;
  if (age < 0 || age > 0.35) {
    return 0;
  }
  return 1 - age / 0.35;
}

/**
 * Whether a throttled per-tank effect is due now, rescheduling it.
 * @param {string} tankId - The tank id.
 * @param {string} kind - 'dust' or 'smoke'.
 * @param {number} time - The current render time in seconds.
 * @param {number} interval - Seconds between emissions.
 * @returns {boolean} True when the effect should fire now.
 */
export function effectDue(tankId, kind, time, interval) {
  if (typeof time !== 'number') {
    return false;
  }
  const visual = tankVisual(tankId);
  const field = kind === 'smoke' ? 'nextSmokeAt' : 'nextDustAt';
  if (time < visual[field]) {
    return false;
  }
  visual[field] = time + interval;
  return true;
}

/**
 * Trail points and heading for one shell, recording this frame's point.
 * @param {object} shell - The view shell {id, x, y}.
 * @param {number} time - The current render time in seconds.
 * @returns {{points: Array<object>, dx: number, dy: number}} Trail and unit heading.
 */
export function trailFor(shell, time) {
  let trail = shellTrails.get(shell.id);
  if (!trail) {
    trail = { points: [], dx: 1, dy: 0 };
    shellTrails.set(shell.id, trail);
  }
  const last = trail.points[trail.points.length - 1];
  const moved = last ? Math.hypot(shell.x - last.x, shell.y - last.y) : 0;
  // Distance-based points keep the trail intact at any frame rate; a
  // huge jump means the trail belongs to an earlier life of the shell.
  if (!last || moved > TRAIL_MAX_JUMP) {
    trail.points = [{ x: shell.x, y: shell.y, at: time }];
  } else if (moved >= TRAIL_MIN_STEP) {
    trail.points.push({ x: shell.x, y: shell.y, at: time });
    if (trail.points.length > TRAIL_MAX_POINTS) {
      trail.points.splice(0, trail.points.length - TRAIL_MAX_POINTS);
    }
  }
  if (trail.points.length >= 2) {
    const first = trail.points[0];
    const newest = trail.points[trail.points.length - 1];
    const dx = newest.x - first.x;
    const dy = newest.y - first.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.001) {
      trail.dx = dx / len;
      trail.dy = dy / len;
    }
  }
  return trail;
}

/**
 * Spawn and arming ages for one mine, for pop-in animation.
 * @param {string} mineId - The mine id.
 * @param {boolean} armed - Whether the view says the mine is armed.
 * @param {number} time - The current render time in seconds.
 * @returns {{age: number, armedAge: number}} Ages in seconds, armedAge -1 until armed.
 */
export function mineVisual(mineId, armed, time) {
  let visual = mineVisuals.get(mineId);
  if (!visual) {
    visual = { firstAt: time, armedAt: null };
    mineVisuals.set(mineId, visual);
  }
  if (armed && visual.armedAt === null) {
    visual.armedAt = time;
  }
  if (!armed) {
    visual.armedAt = null;
  }
  return {
    age: Math.max(0, time - visual.firstAt),
    armedAge: visual.armedAt === null ? -1 : Math.max(0, time - visual.armedAt),
  };
}

/**
 * Sudden-death announcement data: age since the shrink zone appeared.
 * @param {number} time - The current render time in seconds.
 * @returns {?{age: number}} The announcement, or null.
 */
export function shrinkAnnouncement(time) {
  if (typeof time !== 'number' || !lastZone) {
    return null;
  }
  const age = time - shrinkStartedAt;
  if (age < 0 || age > 1.4) {
    return null;
  }
  return { age };
}

/**
 * Seconds into a round during which the one-line help reminder shows:
 * long enough to read while the tanks are still rolling out.
 */
export const ROUND_HELP_SECONDS = 4;

/**
 * Help-line data for the first seconds of a round: how long ago the
 * round started, or null once the reminder has had its moment.
 * @param {number} time - The current render time in seconds.
 * @returns {?{age: number}} The help-line age, or null.
 */
export function roundHelp(time) {
  if (lastRound === null || typeof time !== 'number') {
    return null;
  }
  const age = time - roundStartedAt;
  if (age < 0 || age > ROUND_HELP_SECONDS) {
    return null;
  }
  return { age };
}

/**
 * Round-start announcement data: the round number and its age.
 * @param {number} time - The current render time in seconds.
 * @returns {?{round: number, age: number}} The announcement, or null.
 */
export function roundAnnouncement(time) {
  if (lastRound === null || typeof time !== 'number') {
    return null;
  }
  const age = time - roundStartedAt;
  if (age < 0 || age > 0.9) {
    return null;
  }
  return { round: lastRound, age };
}

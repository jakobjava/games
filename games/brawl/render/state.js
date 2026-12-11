// Short-lived render-only memory, keyed by player id or tile index.
// Nothing here is game state: it only smooths animation that the snapshot
// flags cannot express (how long ago a hit landed, how far a fall has
// progressed, where a dashing player was a few frames ago).

import { clamp } from '../../../src/engine/math.js';

const lastDamage = new Map();
const hitMarks = new Map();
const fallStarts = new Map();
const tileFallStarts = new Map();
const trails = new Map();
const snapshots = new Map();

let lastTime = -Infinity;

/**
 * Clear every render memory map. Used when a new round restarts the clock.
 * @returns {void}
 */
export function resetRenderState() {
  lastDamage.clear();
  hitMarks.clear();
  fallStarts.clear();
  tileFallStarts.clear();
  trails.clear();
  snapshots.clear();
  lastTime = -Infinity;
}

/**
 * Start a frame: forget everything when the render clock jumps backwards,
 * which means a new round (or a fresh preview) has begun.
 * @param {number} time - The current render time in seconds.
 * @returns {void}
 */
export function beginFrame(time) {
  if (typeof time !== 'number' || !Number.isFinite(time)) {
    return;
  }
  if (time < lastTime - 0.05) {
    resetRenderState();
  }
  lastTime = time;
}

/**
 * Record one player's snapshot values, marking a fresh hit when the damage
 * rose since the previous frame.
 * @param {object} player - The player from the view.
 * @param {number} time - The current render time in seconds.
 * @returns {void}
 */
export function notePlayer(player, time) {
  if (!player || player.id === undefined) {
    return;
  }
  snapshots.set(player.id, {
    x: player.x,
    y: player.y,
    facing: player.facing,
    damage: player.damage,
  });
  const previous = lastDamage.get(player.id);
  const damage = typeof player.damage === 'number' ? player.damage : 0;
  if (previous !== undefined && damage > previous + 0.5) {
    markHit(player.id, time, clamp((damage - previous) / 18, 0.45, 1));
  }
  lastDamage.set(player.id, damage);
}

/**
 * Remember that a player was just hit, for squash animation.
 * @param {string} playerId - The player id.
 * @param {number} time - The current render time in seconds.
 * @param {number} [strength=1] - Squash strength from 0 to 1.
 * @returns {void}
 */
export function markHit(playerId, time, strength = 1) {
  if (playerId === undefined || typeof time !== 'number') {
    return;
  }
  hitMarks.set(playerId, { at: time, strength: clamp(strength, 0, 1) });
}

/**
 * How long ago a player was hit, or null when no recent hit is known.
 * @param {string} playerId - The player id.
 * @param {number} time - The current render time in seconds.
 * @returns {?number} Seconds since the hit, clamped to be non-negative.
 */
export function hitAge(playerId, time) {
  const mark = hitMarks.get(playerId);
  if (!mark || typeof time !== 'number') {
    return null;
  }
  const age = time - mark.at;
  if (age < -0.1 || age > 0.6) {
    return null;
  }
  return Math.max(0, age) * (0.4 + 0.6 * mark.strength);
}

/**
 * The last damage percentage seen for a player, or null when unseen.
 * @param {string} playerId - The player id.
 * @returns {?number} The damage percentage.
 */
export function damageOf(playerId) {
  const value = lastDamage.get(playerId);
  return value === undefined ? null : value;
}

/**
 * The last rendered snapshot of a player (position, facing, damage).
 * @param {string} playerId - The player id.
 * @returns {?object} The snapshot, or null when unseen.
 */
export function snapshotOf(playerId) {
  return snapshots.get(playerId) || null;
}

/**
 * Progress of a player's fall, 0 to 1 over the 0.5 s shrink.
 * @param {string} playerId - The player id.
 * @param {boolean} falling - Whether the view says the player is falling.
 * @param {number} time - The current render time in seconds.
 * @returns {number} The fall progress from 0 to 1.
 */
export function fallProgress(playerId, falling, time) {
  if (!falling) {
    fallStarts.delete(playerId);
    return 0;
  }
  if (!fallStarts.has(playerId)) {
    fallStarts.set(playerId, time);
  }
  return clamp((time - fallStarts.get(playerId)) / 0.5, 0, 1);
}

/**
 * Progress of a tile's fall, 0 to 1 over its 0.6 s shrink.
 * @param {number} index - The tile index in the layout order.
 * @param {string} stateChar - The tile state character from the view.
 * @param {number} time - The current render time in seconds.
 * @returns {number} The fall progress from 0 to 1.
 */
export function tileFallProgress(index, stateChar, time) {
  if (stateChar !== 'f') {
    tileFallStarts.delete(index);
    return 0;
  }
  if (!tileFallStarts.has(index)) {
    tileFallStarts.set(index, time);
  }
  return clamp((time - tileFallStarts.get(index)) / 0.6, 0, 1);
}

/**
 * Record a dashing player's position and return the recent trail points.
 * @param {string} playerId - The player id.
 * @param {number} x - The player x.
 * @param {number} y - The player y.
 * @param {boolean} dashing - Whether the player is dashing now.
 * @param {number} time - The current render time in seconds.
 * @returns {Array<object>} Trail points with x, y and age, oldest first.
 */
export function trailPoints(playerId, x, y, dashing, time) {
  let points = trails.get(playerId);
  if (!points) {
    points = [];
    trails.set(playerId, points);
  }
  if (dashing) {
    const last = points[points.length - 1];
    if (!last || time - last.at > 0.016 || Math.hypot(x - last.x, y - last.y) > 6) {
      points.push({ x, y, at: time });
    }
  }
  while (points.length > 0 && time - points[0].at > 0.28) {
    points.shift();
  }
  if (points.length > 14) {
    points.splice(0, points.length - 14);
  }
  return points;
}

/**
 * Drop memories for players that are no longer in the view.
 * @param {Array<string>} ids - The player ids still present.
 * @returns {void}
 */
export function prunePlayers(ids) {
  const keep = new Set(ids);
  for (const map of [lastDamage, hitMarks, fallStarts, trails, snapshots]) {
    for (const key of map.keys()) {
      if (!keep.has(key)) {
        map.delete(key);
      }
    }
  }
}

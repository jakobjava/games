// Short-lived render-only memory, keyed by player id. Nothing here is game
// state: it only smooths animation the snapshots cannot express (dash
// trails, a brief squash when a pass lands, and clearing everything when
// the render clock jumps backwards into a new round).

const passMarks = new Map();
const trails = new Map();
const snapshots = new Map();

let lastTime = -Infinity;

/**
 * Clear every render memory map.
 * @returns {void}
 */
export function resetRenderState() {
  passMarks.clear();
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
 * Record one player's latest rendered snapshot.
 * @param {object} player - The player from the view.
 * @returns {void}
 */
export function notePlayer(player) {
  if (!player || player.id === undefined) {
    return;
  }
  snapshots.set(player.id, {
    x: player.x,
    y: player.y,
    facing: player.facing,
    carrier: Boolean(player.carrier),
  });
}

/**
 * The last rendered snapshot of a player, or null when unseen.
 * @param {string} playerId - The player id.
 * @returns {?object} The snapshot, or null.
 */
export function snapshotOf(playerId) {
  return snapshots.get(playerId) || null;
}

/**
 * Remember that a player just received the bomb, for a squash beat.
 * @param {string} playerId - The player id.
 * @param {number} time - The current render time in seconds.
 * @returns {void}
 */
export function markPass(playerId, time) {
  if (playerId === undefined || typeof time !== 'number') {
    return;
  }
  passMarks.set(playerId, time);
}

/**
 * How long ago a player received the bomb, or null when not recent.
 * @param {string} playerId - The player id.
 * @param {number} time - The current render time in seconds.
 * @returns {?number} Seconds since the pass, clamped to be non-negative.
 */
export function passAge(playerId, time) {
  const at = passMarks.get(playerId);
  if (at === undefined || typeof time !== 'number') {
    return null;
  }
  const age = time - at;
  if (age < -0.1 || age > 0.5) {
    return null;
  }
  return Math.max(0, age);
}

/**
 * Record a dashing player's positions and return the recent trail points.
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
  for (const map of [passMarks, trails, snapshots]) {
    for (const key of map.keys()) {
      if (!keep.has(key)) {
        map.delete(key);
      }
    }
  }
}

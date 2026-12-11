// Bot movement helpers: line of sight along a shell path and steering
// that deflects around walls ahead of the tank. Sight lines use the
// shared shell cast (so diagonals, pillars, mirrors, gates and crates
// block sight exactly as they block shells, while low walls do not).

import { castShellPath } from './path.js';
import { shellCastOptions } from './shells.js';
import { TANK_RADIUS } from './movement.js';
import { pointBlockedForTank } from './navigate.js';

/**
 * Whether a shell line between two points is clear of shell blockers.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} a - Start point.
 * @param {{x: number, y: number}} b - End point.
 * @returns {boolean} True when no blocker crosses the segment.
 */
export function hasLineOfSight(state, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return true;
  }
  const cast = castShellPath(
    a.x,
    a.y,
    Math.atan2(dy, dx),
    state.walls,
    [],
    shellCastOptions(state, { maxBounces: 0, maxDistance: dist }, { noPortals: true }),
  );
  return !cast.hit || cast.hit.dist >= dist - TANK_RADIUS;
}

/**
 * Steer a desired move direction, deflecting around walls ahead.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {{x: number, y: number}} move - Desired move vector.
 * @param {number} speed - Speed factor for the result length.
 * @returns {{x: number, y: number}} The steered move vector.
 */
export function steer(state, me, move, speed) {
  const len = Math.hypot(move.x, move.y);
  if (len < 0.01) {
    return { x: 0, y: 0 };
  }
  const baseAngle = Math.atan2(move.y, move.x);
  const offsets = [0, -0.6, 0.6, -1.2, 1.2, -1.9, 1.9];
  for (const offset of offsets) {
    const angle = baseAngle + offset;
    const probeX = me.x + Math.cos(angle) * 75;
    const probeY = me.y + Math.sin(angle) * 75;
    if (!pointBlockedForTank(state, probeX, probeY, TANK_RADIUS - 4)) {
      return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
    }
  }
  return { x: (move.x / len) * speed, y: (move.y / len) * speed };
}

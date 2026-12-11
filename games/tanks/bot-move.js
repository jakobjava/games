// Bot movement helpers: line of sight along a shell path and steering
// that deflects around walls ahead of the tank.

import { rayWalls } from './path.js';
import { SHELL_RADIUS } from './shells.js';
import { TANK_RADIUS } from './movement.js';

/**
 * Whether a shell line between two points is clear of walls.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} a - Start point.
 * @param {{x: number, y: number}} b - End point.
 * @returns {boolean} True when no wall crosses the segment.
 */
export function hasLineOfSight(state, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return true;
  }
  const hit = rayWalls(a.x, a.y, dx / dist, dy / dist, state.walls, SHELL_RADIUS);
  return !hit || hit.dist >= dist - TANK_RADIUS;
}

/**
 * Whether a probe point ahead of the tank sits inside a grown wall.
 * @param {object} state - The game state.
 * @param {number} x - Probe x.
 * @param {number} y - Probe y.
 * @returns {boolean} True when the probe is inside a wall.
 */
function probeBlocked(state, x, y) {
  const grow = TANK_RADIUS - 4;
  for (const wall of state.walls || []) {
    if (x > wall.x - grow && x < wall.x + wall.w + grow
      && y > wall.y - grow && y < wall.y + wall.h + grow) {
      return true;
    }
  }
  return false;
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
    if (!probeBlocked(state, probeX, probeY)) {
      return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
    }
  }
  return { x: (move.x / len) * speed, y: (move.y / len) * speed };
}

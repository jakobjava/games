import { round1 } from '../../src/engine/math.js';
import { RADIUS } from './movement.js';
import {
  spinnerEndsAt, pushOutOfSegment, boostReady, capHorizontalSpeed,
} from './elements.js';

// Per-tick interactions after movement: spinning bars, bumper poles and
// boost strips along the course, plus elastic marble-versus-marble bumps.

/**
 * Clamp a number to [0, 1].
 * @param {number} value - The value.
 * @returns {number} The clamped value.
 */
function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Velocity of a spinning bar surface at the point nearest a marble.
 * @param {object} spinner - Spinner record.
 * @param {object} a - Bar end a.
 * @param {object} b - Bar end b.
 * @param {object} pos - Marble centre.
 * @returns {{x: number, y: number, z: number}} Surface velocity.
 */
function spinnerSurfaceVelocity(spinner, a, b, pos) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-12) {
    t = clamp01(((pos.x - a.x) * abx + (pos.y - a.y) * aby + (pos.z - a.z) * abz) / lenSq);
  }
  const rx = (a.x + abx * t) - spinner.x;
  const rz = (a.z + abz * t) - spinner.z;
  // The bar angle grows from +x toward +z, a rotation about -Y.
  return { x: -spinner.speed * rz, y: 0, z: spinner.speed * rx };
}

/**
 * Run spinner, bumper and boost interactions for one marble.
 * @param {object} marble - The marble that just moved.
 * @param {object} course - The course definition.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function applyElements(marble, course, ctx) {
  for (const spinner of course.spinners) {
    const ends = spinnerEndsAt(spinner, ctx.time);
    const surfaceVel = spinnerSurfaceVelocity(spinner, ends.a, ends.b, marble.pos);
    const impact = pushOutOfSegment(marble, ends.a, ends.b, spinner.radius, 0.7, surfaceVel);
    if (impact > 1.5 && marble.hitCd <= 0) {
      marble.hitCd = 0.35;
      ctx.emit('spinnerHit', {
        playerId: marble.id, x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
      });
    }
  }
  for (const bumper of course.bumpers) {
    const a = { x: bumper.x, y: bumper.baseY + 0.25, z: bumper.z };
    const b = { x: bumper.x, y: bumper.baseY + bumper.h + 0.15, z: bumper.z };
    const impact = pushOutOfSegment(marble, a, b, bumper.r, 1.05);
    if (impact > 1.2 && marble.hitCd <= 0) {
      marble.hitCd = 0.35;
      ctx.emit('bumperHit', {
        playerId: marble.id, x: bumper.x, y: marble.pos.y, z: bumper.z,
      });
    }
  }
  for (const strip of course.boosts) {
    if (!boostReady(marble, strip)) continue;
    marble.vel.x += strip.dirX * strip.power;
    marble.vel.z += strip.dirZ * strip.power;
    capHorizontalSpeed(marble, 20);
    marble.boostCd = 0.9;
    ctx.emit('boost', {
      playerId: marble.id, x: strip.x, y: strip.topY + 0.4, z: strip.z,
    });
    break;
  }
}

/**
 * Elastic collisions between marbles: equal masses exchange the velocity
 * along the line of centres, and overlapping marbles are pushed apart.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collideMarbles(state, ctx) {
  const minDist = RADIUS * 2;
  for (let first = 0; first < state.players.length; first += 1) {
    for (let second = first + 1; second < state.players.length; second += 1) {
      const a = state.players[first];
      const b = state.players[second];
      if ((a.respawnTimer || 0) > 0 || (b.respawnTimer || 0) > 0) continue;
      let dx = b.pos.x - a.pos.x;
      let dy = b.pos.y - a.pos.y;
      let dz = b.pos.z - a.pos.z;
      let dist = Math.hypot(dx, dy, dz);
      if (dist >= minDist) continue;
      if (dist < 1e-6) {
        dx = 1;
        dy = 0;
        dz = 0;
        dist = 1;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const push = (minDist - dist) / 2;
      a.pos.x -= nx * push;
      a.pos.y -= ny * push;
      a.pos.z -= nz * push;
      b.pos.x += nx * push;
      b.pos.y += ny * push;
      b.pos.z += nz * push;
      const van = a.vel.x * nx + a.vel.y * ny + a.vel.z * nz;
      const vbn = b.vel.x * nx + b.vel.y * ny + b.vel.z * nz;
      const approach = van - vbn;
      if (approach <= 0) continue;
      const impulse = ((1 + 0.9) / 2) * approach;
      a.vel.x -= nx * impulse;
      a.vel.y -= ny * impulse;
      a.vel.z -= nz * impulse;
      b.vel.x += nx * impulse;
      b.vel.y += ny * impulse;
      b.vel.z += nz * impulse;
      if (approach > 2.5) {
        ctx.emit('bump', {
          aId: a.id, bId: b.id,
          x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2, z: (a.pos.z + b.pos.z) / 2,
          strength: round1(approach),
        });
      }
    }
  }
}

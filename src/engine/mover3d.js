// Capsule-style character movement against a world3d world: an AABB body
// (0.8 wide, 1.8 tall by default) with gravity, jumping, stepping up small
// ledges, walking on ramps and sliding along walls.
//
// moveCharacter is pure: it never mutates the input state and returns a
// new state, so game step() and client predictSelf() can share it. The
// character state is plain JSON data:
//
//   { pos: {x, y, z}, vel: {x, y, z}, grounded: bool }
//
// where pos is the center of the feet. Extra fields on the state (ids and
// the like) are carried over to the result unchanged.

import { approach } from './math.js';
import {
  queryBox, aabbOverlapsBlock, isWalkableTop, surfaceTopInRect,
} from './world3d.js';

/** Default character half-width in meters (body is 0.8 wide). */
export const PLAYER_RADIUS = 0.4;

/** Default character height in meters. */
export const PLAYER_HEIGHT = 1.8;

const EPS = 1e-9;
// Sub-step length cap: at 30 m/s and dt 1/60 a tick moves 0.5 m, which
// split into 0.2 m sub-steps cannot skip a thin floor or wall.
const MAX_SUBSTEP_MOVE = 0.2;
const MAX_SUBSTEPS = 40;

/**
 * Create a character state standing at a position.
 * @param {{x: number, y: number, z: number}} [pos] - Feet center.
 * @param {{x: number, y: number, z: number}} [vel] - Initial velocity.
 * @returns {object} A plain character state.
 */
export function createCharacterState(pos = { x: 0, y: 0, z: 0 }, vel = { x: 0, y: 0, z: 0 }) {
  return {
    pos: { x: pos.x, y: pos.y, z: pos.z },
    vel: { x: vel.x, y: vel.y, z: vel.z },
    grounded: false,
  };
}

/**
 * Character AABB for a feet-center position.
 * @param {{x: number, y: number, z: number}} pos - Feet center.
 * @param {number} radius - Half-width.
 * @param {number} height - Body height.
 * @returns {{min: object, max: object}} The body box.
 */
function charAabb(pos, radius, height) {
  return {
    min: { x: pos.x - radius, y: pos.y, z: pos.z - radius },
    max: { x: pos.x + radius, y: pos.y + height, z: pos.z + radius },
  };
}

/**
 * Blocks the character body currently penetrates.
 * @param {object} world - World from createWorld.
 * @param {{x: number, y: number, z: number}} pos - Feet center.
 * @param {number} radius - Half-width.
 * @param {number} height - Body height.
 * @returns {Array<object>} Penetrating blocks.
 */
function findOverlaps(world, pos, radius, height) {
  if (!world) {
    return [];
  }
  const aabb = charAabb(pos, radius, height);
  return queryBox(world, aabb)
    .filter((block) => aabbOverlapsBlock(aabb, block));
}

/**
 * Highest walkable surface under the footprint, at or below fromY and at
 * most depth below it. For ramps this is the highest surface point inside
 * the footprint, which is where flat feet rest on a slope.
 * @param {object} world - World from createWorld.
 * @param {{x: number, y: number, z: number}} pos - Feet center.
 * @param {number} radius - Half-width.
 * @param {number} height - Body height.
 * @param {number} fromY - Highest surface accepted.
 * @param {number} depth - How far below fromY to still look.
 * @returns {?number} Surface height, or null.
 */
function supportHeight(world, pos, radius, height, fromY, depth) {
  if (!world) {
    return null;
  }
  const column = {
    min: { x: pos.x - radius, y: fromY - depth, z: pos.z - radius },
    max: { x: pos.x + radius, y: fromY + height, z: pos.z + radius },
  };
  let best = null;
  for (const block of queryBox(world, column)) {
    if (!isWalkableTop(block)) {
      continue;
    }
    const top = surfaceTopInRect(
      block, pos.x - radius, pos.x + radius, pos.z - radius, pos.z + radius,
    );
    if (top === null || top > fromY + EPS || top < fromY - depth - EPS) {
      continue;
    }
    if (best === null || top > best) {
      best = top;
    }
  }
  return best;
}

/**
 * Advance a character one tick. Pure: the input state is not mutated.
 *
 * opts (all optional): world (required for collisions), speed (6),
 * gravity (20), jumpSpeed (7.5), groundAccel (60), airAccel (12),
 * stepHeight (0.4, highest ledge stepped onto automatically),
 * groundSnap (0.5, how far downhill the feet follow the ground while
 * grounded), radius (PLAYER_RADIUS), height (PLAYER_HEIGHT), and jump:
 * true to jump this tick (only works while grounded).
 *
 * wishDir is a world-space wish direction; only its horizontal part is
 * used and lengths above 1 are clamped to 1.
 *
 * @param {object} state - Character state {pos, vel, grounded}.
 * @param {{x: number, z: number}} wishDir - Desired horizontal direction.
 * @param {object} [opts] - Movement options, see above.
 * @param {number} dt - Tick length in seconds.
 * @returns {object} The new character state.
 */
export function moveCharacter(state, wishDir, opts = {}, dt = 1 / 60) {
  const options = opts || {};
  const world = options.world || null;
  const radius = options.radius ?? PLAYER_RADIUS;
  const height = options.height ?? PLAYER_HEIGHT;
  const speed = options.speed ?? 6;
  const gravity = options.gravity ?? 20;
  const jumpSpeed = options.jumpSpeed ?? 7.5;
  const groundAccel = options.groundAccel ?? 60;
  const airAccel = options.airAccel ?? 12;
  const stepHeight = options.stepHeight ?? 0.4;
  const groundSnap = options.groundSnap ?? 0.5;

  const startPos = (state && state.pos) || { x: 0, y: 0, z: 0 };
  const startVel = (state && state.vel) || { x: 0, y: 0, z: 0 };
  const pos = { x: startPos.x, y: startPos.y, z: startPos.z };
  const vel = { x: startVel.x, y: startVel.y, z: startVel.z };
  let grounded = Boolean(state && state.grounded);

  if (!Number.isFinite(dt) || dt <= 0) {
    return { ...state, pos, vel, grounded };
  }

  // Wish direction: horizontal only, clamped to unit length.
  let wishX = wishDir ? (wishDir.x || 0) : 0;
  let wishZ = wishDir ? (wishDir.z || 0) : 0;
  if (!Number.isFinite(wishX)) wishX = 0;
  if (!Number.isFinite(wishZ)) wishZ = 0;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  let jumped = false;
  if (grounded && options.jump) {
    vel.y = jumpSpeed;
    grounded = false;
    jumped = true;
  }

  // Sub-steps keep fast falls and dashes from tunneling through thin
  // solids: no sub-step moves further than MAX_SUBSTEP_MOVE.
  const wishSpeed = Math.hypot(wishX, wishZ) * speed;
  const topSpeed = Math.max(
    Math.hypot(vel.x, vel.y, vel.z),
    wishSpeed,
    jumped ? jumpSpeed : 0,
  );
  const substeps = Math.max(
    1,
    Math.min(MAX_SUBSTEPS, Math.ceil((topSpeed * dt) / MAX_SUBSTEP_MOVE)),
  );
  const h = dt / substeps;

  // One axis of horizontal movement, with step-up over low ledges. Moving
  // the axes separately is what makes walls slide instead of stick.
  function moveAxis(axis, delta) {
    if (delta === 0) {
      return;
    }
    const before = pos[axis];
    pos[axis] += delta;
    if (findOverlaps(world, pos, radius, height).length === 0) {
      return;
    }
    const lift = supportHeight(
      world, pos, radius, height, pos.y + stepHeight, stepHeight + groundSnap,
    );
    if (lift !== null && lift > pos.y + EPS) {
      const feetY = pos.y;
      pos.y = lift;
      if (findOverlaps(world, pos, radius, height).length === 0) {
        return;
      }
      pos.y = feetY;
    }
    pos[axis] = before;
  }

  for (let step = 0; step < substeps; step++) {
    const wasGrounded = grounded;

    // Horizontal steering: strong on the ground, gentler in the air.
    const accel = (wasGrounded ? groundAccel : airAccel) * h;
    vel.x = approach(vel.x, wishX * speed, accel);
    vel.z = approach(vel.z, wishZ * speed, accel);
    if (wasGrounded) {
      vel.y = 0;
    } else {
      vel.y -= gravity * h;
    }

    moveAxis('x', vel.x * h);
    moveAxis('z', vel.z * h);

    const feetBefore = pos.y;
    pos.y += vel.y * h;
    grounded = false;

    if (vel.y > 0) {
      // Rising: a ceiling bump stops the rise at the underside.
      const hits = findOverlaps(world, pos, radius, height);
      if (hits.length > 0) {
        let lowestBottom = Infinity;
        for (const block of hits) {
          lowestBottom = Math.min(lowestBottom, block.min.y);
        }
        pos.y = lowestBottom - height;
        vel.y = 0;
      }
    } else {
      // Falling or level: land on the highest surface crossed this
      // sub-step, or snap down to it when walking downhill grounded.
      const depth = (feetBefore - pos.y) + (wasGrounded ? groundSnap : 0) + EPS;
      const support = supportHeight(world, pos, radius, height, feetBefore, depth);
      if (support !== null && pos.y <= support + EPS) {
        pos.y = support;
        vel.y = 0;
        grounded = true;
      } else if (
        support !== null && wasGrounded && pos.y - support <= groundSnap + EPS
      ) {
        pos.y = support;
        vel.y = 0;
        grounded = true;
      }
    }
  }

  return { ...state, pos, vel, grounded };
}

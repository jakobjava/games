import { wrapAngle } from '../../src/engine/math.js';
import {
  queryBox, aabbOverlapsBlock, isWalkableTop, surfaceTopInRect, rampNormal,
} from '../../src/engine/world3d.js';

// Sphere rolling movement on world3d blocks and ramps. The marble body is
// a cube of side 2*RADIUS centred on the sphere centre; that keeps the
// mover3d sweep model (sub-steps, axis moves, ground snap) while the
// steering is a force with rolling friction, not a target speed, so slopes,
// boosts and bumps keep their momentum. Shared by step() and predictSelf().

/** Marble radius in meters. */
export const RADIUS = 0.5;
/** Gravity in m/s^2. */
export const GRAVITY = 20;
/** Ground rolling force in m/s^2 at full input. */
export const GROUND_FORCE = 14;
/** Air control is 25% of the ground force (design rule). */
export const AIR_FORCE = GROUND_FORCE * 0.25;
/** Constant rolling resistance while grounded, in m/s^2. */
export const ROLL_DECEL = 2.2;
/** Exponential rolling damping while grounded, per second. */
export const ROLL_DAMP = 1.05;
/** Jump speed for the small hop, in m/s. */
export const JUMP_SPEED = 5.8;
/** Horizontal impulse added by a dash, in m/s. */
export const DASH_POWER = 7;
/** Dash cooldown in seconds. */
export const DASH_COOLDOWN = 3;
/** How straight-line speed a dash may reach. */
export const DASH_MAX_SPEED = 20;
/** Wall bounce restitution. */
export const WALL_REST = 0.55;
/** Fastest fall speed in m/s. */
export const MAX_FALL_SPEED = 32;
/** Hard cap on horizontal speed, keeps sub-steps bounded. */
export const MAX_HORIZONTAL_SPEED = 24;

const EPS = 1e-9;
const STEP_HEIGHT = 0.55;
const GROUND_SNAP = 0.6;
const MAX_SUBSTEP_MOVE = 0.2;
const MAX_SUBSTEPS = 40;
const UP = { x: 0, y: 1, z: 0 };

/**
 * Forward and right unit vectors for a yaw angle.
 * @param {number} yaw - Heading in radians (0 looks down -Z, positive turns left).
 * @returns {{forward: object, right: object}} Horizontal unit vectors.
 */
export function groundVectors(yaw) {
  return {
    forward: { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    right: { x: Math.cos(yaw), z: -Math.sin(yaw) },
  };
}

/**
 * Turn a tick input into a world-space wish direction relative to a yaw.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} yaw - Camera yaw in radians.
 * @returns {{x: number, z: number}} Wish direction, length at most 1.
 */
export function wishFromInput(input, yaw) {
  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = Number.isFinite(move.x) ? move.x : 0;
  let moveY = Number.isFinite(move.y) ? move.y : 0;
  const len = Math.hypot(moveX, moveY);
  if (len > 1) {
    moveX /= len;
    moveY /= len;
  }
  const { forward, right } = groundVectors(yaw || 0);
  const forwardAmount = -moveY;
  return {
    x: forward.x * forwardAmount + right.x * moveX,
    z: forward.z * forwardAmount + right.z * moveX,
  };
}

/**
 * Sphere body box for a centre position.
 * @param {{x: number, y: number, z: number}} pos - Sphere centre.
 * @returns {{min: object, max: object}} The body box.
 */
function bodyAabb(pos) {
  return {
    min: { x: pos.x - RADIUS, y: pos.y - RADIUS, z: pos.z - RADIUS },
    max: { x: pos.x + RADIUS, y: pos.y + RADIUS, z: pos.z + RADIUS },
  };
}

/**
 * Blocks (static world plus dynamic ones) the body currently penetrates.
 * @param {object} world - World from createWorld, or null.
 * @param {Array<object>} dyn - Current dynamic blocks.
 * @param {{x: number, y: number, z: number}} pos - Sphere centre.
 * @returns {Array<object>} Penetrating blocks.
 */
function findOverlaps(world, dyn, pos) {
  const aabb = bodyAabb(pos);
  const hits = [];
  if (world) {
    for (const block of queryBox(world, aabb)) {
      if (aabbOverlapsBlock(aabb, block)) hits.push(block);
    }
  }
  for (const block of dyn || []) {
    if (aabbOverlapsBlock(aabb, block)) hits.push(block);
  }
  return hits;
}

/**
 * Highest walkable surface in the footprint, at or below fromY and at most
 * depth below it, with that surface's normal.
 * @param {object} world - World from createWorld, or null.
 * @param {Array<object>} dyn - Current dynamic blocks.
 * @param {{x: number, y: number, z: number}} pos - Sphere centre.
 * @param {number} fromY - Highest surface accepted.
 * @param {number} depth - How far below fromY to still look.
 * @returns {?object} {y, normal, block} or null.
 */
function supportInfo(world, dyn, pos, fromY, depth) {
  let best = null;
  const consider = (block, preferTie) => {
    if (!isWalkableTop(block)) return;
    const top = surfaceTopInRect(
      block, pos.x - RADIUS, pos.x + RADIUS, pos.z - RADIUS, pos.z + RADIUS,
    );
    if (top === null || top > fromY + EPS || top < fromY - depth - EPS) return;
    // Dynamic blocks win ties so a marble resting where a ferry overlaps
    // the fixed track counts as riding the ferry.
    if (!best || top > best.y || (preferTie && top === best.y)) {
      best = { y: top, normal: rampNormal(block) || UP, block };
    }
  };
  if (world) {
    const column = {
      min: { x: pos.x - RADIUS, y: fromY - depth, z: pos.z - RADIUS },
      max: { x: pos.x + RADIUS, y: fromY + RADIUS, z: pos.z + RADIUS },
    };
    for (const block of queryBox(world, column)) consider(block, false);
  }
  for (const block of dyn || []) consider(block, true);
  return best;
}

/**
 * Vertical velocity that follows a slope for a horizontal velocity.
 * @param {{x: number, y: number, z: number}} normal - Surface normal.
 * @param {{x: number, y: number, z: number}} vel - Current velocity.
 * @returns {number} The slope-following vertical velocity.
 */
function slopeVerticalVelocity(normal, vel) {
  if (!normal || normal.y < 0.35) return vel.y;
  const gradX = -normal.x / normal.y;
  const gradZ = -normal.z / normal.y;
  return gradX * vel.x + gradZ * vel.z;
}

/**
 * Advance one marble one tick with rolling physics. Mutates the marble
 * (pos, vel, grounded, onMover). opts: world, dynBlocks (current dynamic
 * blocks, each optionally {platformId}), jump.
 * @param {object} marble - Marble-like {pos, vel, grounded, onMover}.
 * @param {{x: number, z: number}} wish - Wish direction, length at most 1.
 * @param {object} [opts] - Movement options, see above.
 * @param {number} dt - Tick length in seconds.
 * @returns {{jumped: boolean, landed: number, bounce: number}} Fx info.
 */
export function moveMarble(marble, wish, opts = {}, dt = 1 / 60) {
  const info = { jumped: false, landed: 0, bounce: 0 };
  const options = opts || {};
  const world = options.world || null;
  const dyn = options.dynBlocks || [];
  if (!marble.pos) marble.pos = { x: 0, y: 0, z: 0 };
  if (!marble.vel) marble.vel = { x: 0, y: 0, z: 0 };
  const pos = marble.pos;
  const vel = marble.vel;
  if (!Number.isFinite(dt) || dt <= 0) return info;

  let wishX = wish && Number.isFinite(wish.x) ? wish.x : 0;
  let wishZ = wish && Number.isFinite(wish.z) ? wish.z : 0;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  if (options.jump && marble.grounded) {
    vel.y = JUMP_SPEED;
    marble.grounded = false;
    marble.onMover = -1;
    info.jumped = true;
  }

  const speedNow = Math.hypot(vel.x, vel.y, vel.z);
  const substeps = Math.max(
    1,
    Math.min(MAX_SUBSTEPS, Math.ceil((Math.max(speedNow, 8) * dt) / MAX_SUBSTEP_MOVE)),
  );
  const h = dt / substeps;

  // One horizontal axis of movement with step-up over low ledges. A blocked
  // axis stops and bounces instead of the velocity being kept into the wall.
  function moveAxis(axis, delta) {
    if (delta === 0) return;
    const before = pos[axis];
    pos[axis] += delta;
    if (findOverlaps(world, dyn, pos).length === 0) return;
    const bottom = pos.y - RADIUS;
    const lift = supportInfo(world, dyn, pos, bottom + STEP_HEIGHT, STEP_HEIGHT + GROUND_SNAP);
    if (lift && lift.y > bottom + EPS) {
      const feetY = pos.y;
      pos.y = lift.y + RADIUS;
      if (findOverlaps(world, dyn, pos).length === 0) return;
      pos.y = feetY;
    }
    pos[axis] = before;
    const impact = Math.abs(vel[axis]);
    if (impact > 1) info.bounce = Math.max(info.bounce, impact);
    vel[axis] = impact > 1 ? -vel[axis] * WALL_REST : 0;
  }

  for (let stepIndex = 0; stepIndex < substeps; stepIndex += 1) {
    const wasGrounded = Boolean(marble.grounded);
    let normal = null;
    if (wasGrounded) {
      const sup = supportInfo(world, dyn, pos, pos.y - RADIUS + 0.6, 1.2);
      if (sup) normal = sup.normal;
    }

    if (wasGrounded && normal) {
      // Gravity projected onto the slope plane pulls the marble downhill.
      const dot = -GRAVITY * normal.y;
      vel.x += -normal.x * dot * h;
      vel.y += (-GRAVITY - normal.y * dot) * h;
      vel.z += -normal.z * dot * h;
    } else {
      vel.y -= GRAVITY * h;
    }

    const force = wasGrounded ? GROUND_FORCE : AIR_FORCE;
    vel.x += wishX * force * h;
    vel.z += wishZ * force * h;

    if (wasGrounded) {
      let speed = Math.hypot(vel.x, vel.z);
      if (speed > 0) {
        let next = Math.max(0, speed - ROLL_DECEL * h) * Math.exp(-ROLL_DAMP * h);
        const scale = next / speed;
        vel.x *= scale;
        vel.z *= scale;
      }
    } else {
      const damp = Math.exp(-0.06 * h);
      vel.x *= damp;
      vel.z *= damp;
    }

    if (vel.y < -MAX_FALL_SPEED) vel.y = -MAX_FALL_SPEED;
    const horiz = Math.hypot(vel.x, vel.z);
    if (horiz > MAX_HORIZONTAL_SPEED) {
      const scale = MAX_HORIZONTAL_SPEED / horiz;
      vel.x *= scale;
      vel.z *= scale;
    }

    moveAxis('x', vel.x * h);
    moveAxis('z', vel.z * h);

    marble.grounded = false;
    marble.onMover = -1;

    if (wasGrounded) {
      // Rolling: the support surface sets the height directly. Integrating
      // the slope velocity on top of the step-up lift would count the
      // surface rise twice on uphill ramps.
      const bottom = pos.y - RADIUS;
      const sup = supportInfo(world, dyn, pos, bottom + STEP_HEIGHT, STEP_HEIGHT + GROUND_SNAP);
      if (sup && sup.y >= bottom - GROUND_SNAP - EPS && sup.y <= bottom + STEP_HEIGHT + EPS) {
        const beforeY = pos.y;
        pos.y = sup.y + RADIUS;
        if (findOverlaps(world, dyn, pos).length === 0) {
          marble.grounded = true;
          marble.onMover = typeof sup.block.platformId === 'number' ? sup.block.platformId : -1;
          vel.y = slopeVerticalVelocity(sup.normal, vel);
        } else {
          pos.y = beforeY;
        }
      }
      // No support in reach: the marble rolled off an edge. vel.y keeps the
      // slope velocity from the surface, which launches it off ramp lips.
    } else if (vel.y > 0) {
      pos.y += vel.y * h;
      const hits = findOverlaps(world, dyn, pos);
      if (hits.length > 0) {
        let lowestBottom = Infinity;
        for (const block of hits) lowestBottom = Math.min(lowestBottom, block.min.y);
        pos.y = lowestBottom - RADIUS;
        if (vel.y > 2) info.bounce = Math.max(info.bounce, vel.y * 0.5);
        vel.y = -vel.y * 0.35;
      }
    } else {
      const bottomBefore = pos.y - RADIUS;
      const vyBefore = vel.y;
      pos.y += vel.y * h;
      const depth = (bottomBefore - (pos.y - RADIUS)) + EPS;
      const sup = supportInfo(world, dyn, pos, bottomBefore, depth);
      if (sup && pos.y - RADIUS <= sup.y + EPS) {
        pos.y = sup.y + RADIUS;
        info.landed = Math.max(info.landed, -vyBefore);
        marble.grounded = true;
        marble.onMover = typeof sup.block.platformId === 'number' ? sup.block.platformId : -1;
        vel.y = slopeVerticalVelocity(sup.normal, vel);
      }
    }
  }
  return info;
}

/**
 * Decrease a timer field toward zero.
 * @param {object} marble - The marble-like object to mutate.
 * @param {string} field - The timer field name.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function tickDown(marble, field, dt) {
  if (typeof marble[field] === 'number' && marble[field] > 0) {
    marble[field] = Math.max(0, marble[field] - dt);
  }
}

/**
 * Apply one tick of input to a marble: timers, look yaw, dash, hop and the
 * rolling move. Shared by the host step and by client predictSelf, so
 * prediction matches the host. opts: world, dynBlocks, moverDeltas
 * (per-mover position delta this tick, for carrying a resting marble).
 * @param {object} marble - Marble-like object to mutate (needs pos, vel,
 *   grounded, yaw, dashCd, boostCd, onMover).
 * @param {object} input - A full or partial input for this tick.
 * @param {object} [opts] - Movement options, see above.
 * @param {number} dt - Tick length in seconds.
 * @returns {{dashed: boolean, jumped: boolean, landed: number, bounce: number}} Fx info.
 */
export function applyMarbleInput(marble, input, opts = {}, dt = 1 / 60) {
  const info = { dashed: false, jumped: false, landed: 0, bounce: 0 };
  if (!marble || !marble.pos) return info;
  if (!marble.vel) marble.vel = { x: 0, y: 0, z: 0 };
  if (typeof marble.yaw !== 'number') marble.yaw = 0;
  if (typeof marble.dashCd !== 'number') marble.dashCd = 0;
  if (typeof marble.boostCd !== 'number') marble.boostCd = 0;
  if (typeof marble.onMover !== 'number') marble.onMover = -1;

  tickDown(marble, 'dashCd', dt);
  tickDown(marble, 'boostCd', dt);

  const look = input && input.look ? input.look : null;
  if (look && Number.isFinite(look.yaw)) marble.yaw = wrapAngle(look.yaw);

  const options = opts || {};
  if (options.moverDeltas && marble.onMover >= 0) {
    const delta = options.moverDeltas[marble.onMover];
    if (delta) {
      marble.pos.x += delta.x;
      marble.pos.y += delta.y;
      marble.pos.z += delta.z;
    }
  }

  const wish = wishFromInput(input, marble.yaw);

  const dashPressed = Boolean(input && input.pressed && input.pressed.dash);
  if (dashPressed && marble.dashCd <= 0) {
    let dirX = wish.x;
    let dirZ = wish.z;
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.2) {
      const { forward } = groundVectors(marble.yaw);
      dirX = forward.x;
      dirZ = forward.z;
    } else {
      dirX /= len;
      dirZ /= len;
    }
    marble.vel.x += dirX * DASH_POWER;
    marble.vel.z += dirZ * DASH_POWER;
    const speed = Math.hypot(marble.vel.x, marble.vel.z);
    if (speed > DASH_MAX_SPEED) {
      const scale = DASH_MAX_SPEED / speed;
      marble.vel.x *= scale;
      marble.vel.z *= scale;
    }
    marble.dashCd = DASH_COOLDOWN;
    info.dashed = true;
  }

  const jumpPressed = Boolean(input && input.pressed && input.pressed.jump);
  const moved = moveMarble(marble, wish, {
    world: options.world || null,
    dynBlocks: options.dynBlocks || [],
    jump: jumpPressed,
  }, dt);
  info.jumped = moved.jumped;
  info.landed = moved.landed;
  info.bounce = moved.bounce;
  return info;
}

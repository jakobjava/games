import { RADIUS } from './movement.js';

// Pure-function course elements: ferry platforms, spinning bars, bumper
// poles and boost strips. Positions depend only on the given time, never
// on stored state, so every client can agree on them.

/**
 * Sideways offset of a ferry platform at a time (0 at the near side,
 * travelX at the far side, easing to rest at both ends).
 * @param {object} mover - Ferry record from the course builder.
 * @param {number} time - Seconds since play started.
 * @returns {number} The offset along x.
 */
export function ferryOffsetAt(mover, time) {
  const wave = 0.5 - 0.5 * Math.cos(mover.speed * time + mover.phase);
  return mover.travelX * wave;
}

/**
 * Centre position of a ferry platform at a time.
 * @param {object} mover - Ferry record from the course builder.
 * @param {number} time - Seconds since play started.
 * @returns {{x: number, y: number, z: number}} The platform centre top.
 */
export function ferryCenterAt(mover, time) {
  return { x: mover.x0 + ferryOffsetAt(mover, time), y: mover.topY, z: mover.zc };
}

/**
 * Collision block of a ferry platform at a time.
 * @param {object} mover - Ferry record from the course builder.
 * @param {number} time - Seconds since play started.
 * @returns {object} Block {min, max, platformId} for the sphere mover.
 */
export function ferryBlockAt(mover, time) {
  const centre = ferryCenterAt(mover, time);
  return {
    min: { x: centre.x - mover.w / 2, y: mover.topY - 1.2, z: centre.z - mover.d / 2 },
    max: { x: centre.x + mover.w / 2, y: mover.topY, z: centre.z + mover.d / 2 },
    platformId: mover.id,
  };
}

/**
 * How far a ferry moved between two times (for carrying a resting marble).
 * @param {object} mover - Ferry record from the course builder.
 * @param {number} fromTime - Start time.
 * @param {number} toTime - End time.
 * @returns {{x: number, y: number, z: number}} The movement delta.
 */
export function ferryDeltaAt(mover, fromTime, toTime) {
  return {
    x: ferryOffsetAt(mover, toTime) - ferryOffsetAt(mover, fromTime),
    y: 0,
    z: 0,
  };
}

/**
 * Angle of a spinning bar at a time, radians in the XZ plane.
 * @param {object} spinner - Spinner record from the course builder.
 * @param {number} time - Seconds since play started.
 * @returns {number} The bar angle.
 */
export function spinnerAngleAt(spinner, time) {
  return spinner.phase + spinner.speed * time;
}

/**
 * Endpoints of a spinning bar at a time.
 * @param {object} spinner - Spinner record from the course builder.
 * @param {number} time - Seconds since play started.
 * @returns {{a: object, b: object}} The bar end centres.
 */
export function spinnerEndsAt(spinner, time) {
  const angle = spinnerAngleAt(spinner, time);
  const dx = Math.cos(angle) * spinner.halfLen;
  const dz = Math.sin(angle) * spinner.halfLen;
  return {
    a: { x: spinner.x - dx, y: spinner.y, z: spinner.z - dz },
    b: { x: spinner.x + dx, y: spinner.y, z: spinner.z + dz },
  };
}

/**
 * Push a sphere out of a capsule segment and bounce its velocity, in the
 * horizontal plane. Returns the impact speed along the separation normal,
 * or 0 when there was no contact. Used for bars and bumper poles.
 * @param {object} marble - Marble-like {pos, vel} to mutate.
 * @param {{x: number, y: number, z: number}} a - Segment start.
 * @param {{x: number, y: number, z: number}} b - Segment end.
 * @param {number} radius - Segment radius.
 * @param {number} rest - Restitution along the normal.
 * @param {object} [surfaceVel] - Velocity of the segment surface here.
 * @returns {number} Impact speed, or 0 without contact.
 */
export function pushOutOfSegment(marble, a, b, radius, rest, surfaceVel = { x: 0, y: 0, z: 0 }) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((marble.pos.x - a.x) * abx + (marble.pos.y - a.y) * aby + (marble.pos.z - a.z) * abz) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  let nx = marble.pos.x - cx;
  let ny = marble.pos.y - cy;
  let nz = marble.pos.z - cz;
  const dist = Math.hypot(nx, ny, nz);
  const minDist = RADIUS + radius;
  if (dist >= minDist || dist < 1e-9) return 0;
  nx /= dist;
  ny /= dist;
  nz /= dist;
  marble.pos.x = cx + nx * minDist;
  marble.pos.y = cy + ny * minDist;
  marble.pos.z = cz + nz * minDist;
  const relX = marble.vel.x - surfaceVel.x;
  const relY = marble.vel.y - surfaceVel.y;
  const relZ = marble.vel.z - surfaceVel.z;
  const vn = relX * nx + relY * ny + relZ * nz;
  if (vn < 0) {
    marble.vel.x -= (1 + rest) * vn * nx;
    marble.vel.y -= (1 + rest) * vn * ny;
    marble.vel.z -= (1 + rest) * vn * nz;
  }
  // The moving surface drags the marble along with it a little.
  marble.vel.x += surfaceVel.x * 0.35;
  marble.vel.z += surfaceVel.z * 0.35;
  return -vn > 0 ? -vn : 0;
}

/**
 * Whether a marble sits on a boost strip and the strip may fire.
 * @param {object} marble - Marble-like {pos, grounded, boostCd}.
 * @param {object} strip - Boost strip record {x, z, hw, hd, topY}.
 * @returns {boolean} True when the strip fires this tick.
 */
export function boostReady(marble, strip) {
  if (!marble.grounded || (marble.boostCd || 0) > 0) return false;
  if (Math.abs(marble.pos.x - strip.x) > strip.hw) return false;
  if (Math.abs(marble.pos.z - strip.z) > strip.hd) return false;
  return Math.abs(marble.pos.y - RADIUS - strip.topY) < 0.9;
}

/**
 * Speed cap applied after a boost impulse.
 * @param {object} marble - Marble-like {vel} to mutate.
 * @param {number} maxSpeed - Horizontal speed cap.
 * @returns {void}
 */
export function capHorizontalSpeed(marble, maxSpeed) {
  const speed = Math.hypot(marble.vel.x, marble.vel.z);
  if (speed > maxSpeed) {
    const scale = maxSpeed / speed;
    marble.vel.x *= scale;
    marble.vel.z *= scale;
  }
}

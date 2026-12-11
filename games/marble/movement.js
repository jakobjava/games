import { clamp, wrapAngle } from '../../src/engine/math.js';
import { querySupport, sampleSurfacePoint } from './track.js';
import { platformSupport, moverCenterAt, discSurfaceVelocity } from './elements.js';
import { surfaceAt } from '../../src/props/index.js';

// Sphere rolling on the continuous track ribbon (see track.js). The marble
// is a sphere: while grounded its velocity is kept tangent to the surface,
// gravity is projected onto that surface (so slopes drive the marble and
// the player's roll force only needs to be a modest push), and leaving an
// edge keeps the tangent velocity, which launches the marble off lips.
// Shared by step() and predictSelf() so prediction matches the host.

/** Marble radius in meters. */
export const RADIUS = 0.5;
/** Gravity in m/s^2. */
export const GRAVITY = 20;
/** Ground rolling force in m/s^2 at full input: a strong arcade push, so a
 * held roll on flat ground reaches roughly 20 m/s (72 km/h). */
export const GROUND_FORCE = 7;
/** Air control is 25% of the ground force (design rule). */
export const AIR_FORCE = GROUND_FORCE * 0.25;
/** Extra deceleration while braking against the direction of travel. */
export const BRAKE_FORCE = 9;
/** Constant rolling resistance while grounded, in m/s^2. Low, so downhill
 * runs keep flowing at 20-25 m/s instead of dragging to a cruise. */
export const ROLL_DECEL = 0.5;
/** Exponential rolling damping while grounded, per second. */
export const ROLL_DAMP = 0.3;
/** Jump speed for the small hop, in m/s. */
export const JUMP_SPEED = 6;
/** Horizontal impulse added by a dash, in m/s. */
export const DASH_POWER = 8;
/** Dash cooldown in seconds. */
export const DASH_COOLDOWN = 3;
/** How straight-line speed a dash may reach (about 94 km/h). */
export const DASH_MAX_SPEED = 26;
/** Wall bounce restitution: a soft thump off a channel lip, not a ricochet. */
export const WALL_REST = 0.22;
/** Fastest fall speed in m/s. */
export const MAX_FALL_SPEED = 34;
/** Hard cap on horizontal speed (108 km/h), keeps sub-steps bounded. */
export const MAX_HORIZONTAL_SPEED = 30;

const CONTACT_TOL = 0.3;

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
 * Hint object for support queries from a marble-like state.
 * @param {object} marble - Marble-like state.
 * @returns {object} Hint {trackId, trackIndex, mainIndex, mainProg}.
 */
export function supportHintOf(marble) {
  return {
    trackId: typeof marble.trackId === 'number' ? marble.trackId : 0,
    trackIndex: typeof marble.trackIndex === 'number' ? marble.trackIndex : -1,
    mainIndex: typeof marble.mainIndex === 'number' ? marble.mainIndex : -1,
    mainProg: typeof marble.progress === 'number' ? marble.progress : undefined,
    surfKind: marble.surfKind,
    surfId: typeof marble.surfId === 'number' ? marble.surfId : -1,
  };
}

/**
 * Remove the normal component from a velocity (keep the tangent part).
 * @param {object} vel - Velocity to mutate.
 * @param {object} normal - Unit surface normal.
 * @returns {void}
 */
function projectTangent(vel, normal) {
  const d = vel.x * normal.x + vel.y * normal.y + vel.z * normal.z;
  vel.x -= normal.x * d;
  vel.y -= normal.y * d;
  vel.z -= normal.z * d;
}

/**
 * Record a support candidate on the marble (track hint for the next query).
 * @param {object} marble - Marble-like state to mutate.
 * @param {object} sup - Support candidate from querySupport.
 * @returns {void}
 */
function rememberSupport(marble, sup) {
  marble.surfKind = sup.kind;
  marble.surfId = typeof sup.surfId === 'number' ? sup.surfId : -1;
  if (sup.kind === 'track') {
    marble.trackId = sup.trackId;
    marble.trackIndex = sup.trackIndex;
    marble.mainIndex = sup.mainIndex;
  }
  if (typeof sup.mainProg === 'number') marble.progress = sup.mainProg;
}

/**
 * Advance one marble one tick with rolling physics on the track ribbon.
 * Mutates the marble (pos, vel, grounded, surfKind, track hint).
 * opts: {course, props (for ice grip), jump, time, prevTime}.
 * @param {object} marble - Marble-like {pos, vel, grounded, onMover, ...}.
 * @param {{x: number, z: number}} wish - Wish direction, length at most 1.
 * @param {object} [opts] - Movement options, see above.
 * @param {number} dt - Tick length in seconds.
 * @returns {{jumped: boolean, landed: number, bounce: number}} Fx info.
 */
export function moveMarble(marble, wish, opts = {}, dt = 1 / 60) {
  const info = { jumped: false, landed: 0, bounce: 0 };
  const options = opts || {};
  const course = options.course || null;
  if (!marble.pos) marble.pos = { x: 0, y: 0, z: 0 };
  if (!marble.vel) marble.vel = { x: 0, y: 0, z: 0 };
  if (!Number.isFinite(dt) || dt <= 0 || !course) return info;
  const time = typeof options.time === 'number' ? options.time : 0;
  const prevTime = typeof options.prevTime === 'number' ? options.prevTime : time - dt;
  const pos = marble.pos;
  const vel = marble.vel;

  let wishX = wish && Number.isFinite(wish.x) ? wish.x : 0;
  let wishZ = wish && Number.isFinite(wish.z) ? wish.z : 0;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  // Carry a marble standing on a moving block by that block's delta.
  if (marble.surfKind === 'mover' && typeof marble.surfId === 'number'
    && marble.surfId >= 0 && course.movers && course.movers[marble.surfId]) {
    const prop = course.movers[marble.surfId];
    const now = moverCenterAt(prop, time);
    const before = moverCenterAt(prop, prevTime);
    pos.x += now.x - before.x;
    pos.y += now.y - before.y;
    pos.z += now.z - before.z;
    marble.onMover = marble.surfId;
  } else if (marble.surfKind === 'mover') {
    marble.onMover = -1;
  }

  const query = () => querySupport(course, pos, supportHintOf(marble), platformSupport, time);

  if (options.jump && marble.grounded) {
    const sup = query();
    const n = sup ? sup.normal : { x: 0, y: 1, z: 0 };
    vel.x += n.x * JUMP_SPEED;
    vel.y += n.y * JUMP_SPEED;
    vel.z += n.z * JUMP_SPEED;
    marble.grounded = false;
    marble.onMover = -1;
    info.jumped = true;
  }

  const speedNow = Math.hypot(vel.x, vel.y, vel.z);
  const substeps = clamp(Math.ceil((Math.max(speedNow, 6) * dt) / 0.35), 1, 5);
  const h = dt / substeps;

  for (let stepIndex = 0; stepIndex < substeps; stepIndex += 1) {
    const supBefore = query();
    const groundedContact = Boolean(marble.grounded && supBefore
      && supBefore.dist <= RADIUS + CONTACT_TOL && supBefore.dist >= RADIUS - 0.8);

    // Ice patches (props library surfaces) cut player force and grip.
    let grip = 1;
    if (groundedContact && options.props) {
      const surface = surfaceAt(options.props, pos.x, pos.z, { dimension: '3d' });
      if (surface && surface.type === 'ice') grip = clamp(surface.grip, 0.08, 1);
    }

    if (groundedContact) {
      const n = supBefore.normal;
      // Gravity projected onto the surface plane drives the marble downhill.
      const gDotN = -GRAVITY * n.y;
      vel.x -= n.x * gDotN * h;
      vel.y += (-GRAVITY - n.y * gDotN) * h;
      vel.z -= n.z * gDotN * h;

      // Player roll force (modest) projected onto the surface.
      let fx = wishX * GROUND_FORCE * grip;
      let fz = wishZ * GROUND_FORCE * grip;
      const fDotN = fx * n.x + fz * n.z;
      fx -= n.x * fDotN;
      fz -= n.z * fDotN;
      vel.x += fx * h;
      vel.z += fz * h;

      // Rolling resistance, stronger while braking against travel.
      projectTangent(vel, n);
      let speed = Math.hypot(vel.x, vel.y, vel.z);
      if (speed > 1e-6) {
        const wishDotVel = (wishX * vel.x + wishZ * vel.z) / speed;
        const braking = wishDotVel < -0.25 && (wishX !== 0 || wishZ !== 0);
        const decel = ROLL_DECEL + (braking ? BRAKE_FORCE : 0);
        let next = Math.max(0, speed - decel * h) * Math.exp(-ROLL_DAMP * grip * h);
        // On ice the damped term shrinks with grip already; keep decel full
        // so a patch stays slippery but not icy-forever.
        if (grip < 1) next = Math.max(0, speed - ROLL_DECEL * 0.4 * h) * Math.exp(-ROLL_DAMP * grip * h);
        const scale = next / speed;
        vel.x *= scale;
        vel.y *= scale;
        vel.z *= scale;
        speed = next;
      }

      // A rotating disc drags the marble around with its surface. The drag
      // is a capped acceleration (not a velocity servo), so a marble can
      // drive across a disc instead of being trapped in its orbit.
      if (supBefore.kind === 'disc' && supBefore.platform) {
        const surfVel = discSurfaceVelocity(supBefore.platform, pos);
        let dragX = (surfVel.x - vel.x) * 3.2 * grip;
        let dragZ = (surfVel.z - vel.z) * 3.2 * grip;
        const dragLen = Math.hypot(dragX, dragZ);
        if (dragLen > 5) {
          dragX *= 5 / dragLen;
          dragZ *= 5 / dragLen;
        }
        vel.x += dragX * h;
        vel.z += dragZ * h;
      }
      void speed;
    } else {
      vel.y -= GRAVITY * h;
      vel.x += wishX * AIR_FORCE * h;
      vel.z += wishZ * AIR_FORCE * h;
      const damp = Math.exp(-0.05 * h);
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

    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;

    const sup = query();
    let landedNow = false;
    // Land only when crossing the surface from above: a marble far below
    // the plane (dist << 0) must keep falling, not snap up onto it.
    if (sup && sup.dist <= RADIUS + 0.02 && sup.dist >= RADIUS - 0.6) {
      const n = sup.normal;
      const vn = vel.x * n.x + vel.y * n.y + vel.z * n.z;
      if (!groundedContact && vn < 0) {
        info.landed = Math.max(info.landed, -vn);
        if (-vn > 14) {
          // Hard fall: bounce instead of sticking.
          vel.x -= (1 + WALL_REST) * vn * n.x;
          vel.y -= (1 + WALL_REST) * vn * n.y;
          vel.z -= (1 + WALL_REST) * vn * n.z;
          info.bounce = Math.max(info.bounce, -vn * 0.5);
          marble.grounded = false;
          marble.onMover = -1;
        } else {
          landedNow = true;
        }
      } else if (groundedContact) {
        landedNow = true;
      }
      if (landedNow || groundedContact) {
        // Guard walls: clamp the lateral position at the edge and reflect
        // the outward lateral velocity instead of leaving the track.
        let uClamped = sup.u;
        if (sup.guard && sup.kind === 'track' && typeof sup.halfW === 'number') {
          const limit = Math.max(0.3, sup.halfW - RADIUS * 0.85);
          uClamped = clamp(sup.u, -limit, limit);
        }
        // Project back onto the surface along the normal.
        const along = RADIUS - sup.dist;
        pos.x += n.x * along;
        pos.y += n.y * along;
        pos.z += n.z * along;
        if (uClamped !== sup.u && sup.kind === 'track' && sup.frame) {
          const surfPoint = sampleSurfacePoint(sup.frame.params, uClamped);
          pos.x = surfPoint.x + n.x * RADIUS;
          pos.y = surfPoint.y + n.y * RADIUS;
          pos.z = surfPoint.z + n.z * RADIUS;
          // Reflect lateral velocity into the track.
          const right = sup.right;
          const latVel = vel.x * right.x + vel.y * right.y + vel.z * right.z;
          if ((sup.u > 0 && latVel > 0) || (sup.u < 0 && latVel < 0)) {
            vel.x -= (1 + WALL_REST) * latVel * right.x;
            vel.y -= (1 + WALL_REST) * latVel * right.y;
            vel.z -= (1 + WALL_REST) * latVel * right.z;
            info.bounce = Math.max(info.bounce, Math.abs(latVel));
          }
        }
        projectTangent(vel, n);
        marble.grounded = true;
        marble.onMover = sup.kind === 'mover' ? sup.surfId : -1;
        rememberSupport(marble, sup);
      }
    } else {
      // No surface within reach: airborne (rolled off an edge or a lip;
      // the tangent velocity is kept, so lips launch the marble).
      if (marble.grounded && groundedContact) info.bounce = Math.max(info.bounce, Math.hypot(vel.x, vel.z) * 0);
      marble.grounded = false;
      marble.onMover = -1;
      if (sup && sup.kind === 'track') rememberSupport(marble, sup);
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
 * prediction matches the host. opts: {course, props, time, prevTime}.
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
  if (look && Number.isFinite(look.yaw)) {
    // Mouse yaw is relative, anchored to the course heading: the absolute
    // look yaw is never reset between matches, so trusting it directly made
    // the start (and every respawn) camera face wherever the mouse had
    // wandered to in the lobby or the previous game. Instead, the marble
    // keeps a course-true yaw (set at spawn/respawn) and each tick applies
    // only the mouse's movement since last tick. On spawn/respawn ticks
    // (lookAnchorPending) the current mouse yaw just becomes the baseline,
    // so a stale angle faces down the course from the first frame.
    const lookYaw = wrapAngle(look.yaw);
    if (marble.lookAnchorPending) {
      marble.lastLookYaw = lookYaw;
      marble.lookAnchorPending = false;
    } else if (typeof marble.lastLookYaw === 'number' && Number.isFinite(marble.lastLookYaw)) {
      marble.yaw = wrapAngle(marble.yaw + wrapAngle(lookYaw - marble.lastLookYaw));
      marble.lastLookYaw = lookYaw;
    } else {
      marble.lastLookYaw = lookYaw;
    }
  }

  const options = opts || {};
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
    course: options.course || null,
    props: options.props || null,
    time: options.time,
    prevTime: options.prevTime,
    jump: jumpPressed,
  }, dt);
  info.jumped = moved.jumped;
  info.landed = moved.landed;
  info.bounce = moved.bounce;
  return info;
}

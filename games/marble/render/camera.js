import { clamp, wrapAngle } from '../../../src/engine/math.js';

// Chase camera smoothing, kept pure (plain numbers in, plain numbers out)
// so the jitter behaviour can be measured in Node tests at any refresh
// rate. The camera yaw follows the player's mouse yaw through a
// first-order damp (no overshoot, no oscillation at any frame rate) plus a
// gentle rate-limited auto-align toward the velocity heading. Position,
// look target and speed (for distance/FOV) are damped the same way, so
// snapshot quantization never reaches the camera raw.

/**
 * Frame-rate independent exponential damp factor for a rate per second.
 * @param {number} dt - Frame time in seconds.
 * @param {number} rate - Approach rate (1/s).
 * @returns {number} Blend factor 0..1.
 */
export function expDamp(dt, rate) {
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  return 1 - Math.exp(-step * rate);
}

/**
 * Damp an angle toward a target along the shortest way, optionally
 * rate-limited (maxTurn rad/s). First-order: never overshoots.
 * @param {number} current - Current angle.
 * @param {number} target - Target angle.
 * @param {number} dt - Frame time in seconds.
 * @param {number} rate - Approach rate (1/s).
 * @param {number} [maxTurn] - Optional maximum turn rate rad/s.
 * @returns {number} New angle, wrapped to (-PI, PI].
 */
export function dampAngle(current, target, dt, rate, maxTurn = Infinity) {
  const delta = wrapAngle(target - current);
  let step = delta * expDamp(dt, rate);
  if (Number.isFinite(maxTurn)) {
    const limit = maxTurn * clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    step = clamp(step, -limit, limit);
  }
  return wrapAngle(current + step);
}

/**
 * Damp a plain {x,y,z} vector toward a target in place.
 * @param {object} current - Vector to mutate.
 * @param {object} target - Target vector {x,y,z}.
 * @param {number} dt - Frame time in seconds.
 * @param {number} rate - Approach rate (1/s).
 * @returns {object} The mutated vector.
 */
export function dampVec(current, target, dt, rate) {
  const k = expDamp(dt, rate);
  current.x += (target.x - current.x) * k;
  current.y += (target.y - current.y) * k;
  current.z += (target.z - current.z) * k;
  return current;
}

/**
 * Fade factor (1 = solid) for a marble that sits between the camera and
 * the local marble. Screen-space cone test: the marble must project near
 * the local marble on screen (within the cone below/above/around it) and
 * be nearer the camera. Pure numbers in, so it is unit-testable.
 * @param {object} localNdc - Local marble projected {x, y} in NDC (-1..1).
 * @param {object} marbleNdc - Other marble projected {x, y} in NDC.
 * @param {number} distMarble - Other marble distance from the camera.
 * @param {number} distLocal - Local marble distance from the camera.
 * @returns {number} Opacity factor 0.3..1.
 */
export function screenFadeFactor(localNdc, marbleNdc, distMarble, distLocal) {
  if (!localNdc || !marbleNdc) return 1;
  if (!(distLocal > 0.5) || !(distMarble > 0)) return 1;
  if (distMarble >= distLocal - 0.3) return 1;
  const dx = (marbleNdc.x - localNdc.x) * 1.6;
  // Below the local marble on screen, foreground marbles loom large even
  // when their centre is well under the sight line: compress that axis.
  const rawDy = marbleNdc.y - localNdc.y;
  const dy = rawDy < 0 ? rawDy * 0.55 : rawDy;
  const ndcDist = Math.hypot(dx, dy);
  const cone = 0.7;
  if (ndcDist >= cone) return 1;
  const angleFade = 1 - ndcDist / cone;
  const nearFade = clamp((distLocal - distMarble) / 3, 0, 1);
  const closeFade = clamp((9 - distMarble) / 6, 0, 1);
  return 1 - 0.75 * angleFade * nearFade * closeFade;
}

/**
 * Create the chase camera state.
 * @returns {object} Camera state {pos, target, yaw, speed, ready}.
 */
export function createChaseState() {
  return {
    pos: { x: 0, y: 0, z: 0 },
    target: { x: 0, y: 0, z: 0 },
    yaw: 0,
    speed: 0,
    ready: false,
    mouseYaw: null,
    mouseStill: 0,
  };
}

/**
 * Advance the chase camera one frame toward a subject. Mutates state.
 * The yaw chases the subject (mouse) yaw with a fast damp, then drifts
 * gently toward the velocity heading when roughly aligned; the drift is
 * rate-limited and first-order damped, so it cannot wobble.
 * @param {object} state - Camera state from createChaseState.
 * @param {object} subject - {x,y,z,vx,vz,yaw} subject pose.
 * @param {number} dt - Frame time in seconds.
 * @param {boolean} [snap] - Teleport straight to the pose (respawn/start).
 * @param {boolean} [tight] - Subject is on a tight curve: pull closer and
 *   higher so the camera stays clear of the ribbon's other loops.
 * @returns {object} {pos, target, yaw, dist, fov} pose for this frame.
 */
export function chasePose(state, subject, dt, snap = false, tight = false) {
  const speed = Math.hypot(subject.vx || 0, subject.vz || 0);
  state.speed += (speed - state.speed) * expDamp(dt, 3);
  if (snap || !state.ready) {
    state.yaw = wrapAngle(subject.yaw || 0);
    state.speed = speed;
  } else {
    state.yaw = dampAngle(state.yaw, subject.yaw || 0, dt, 14);
    // Auto-align engages only while the mouse itself is still, so active
    // looking is never fought; the drift is rate-limited and damped.
    const inputYaw = subject.yaw || 0;
    if (state.mouseYaw !== null && Math.abs(wrapAngle(inputYaw - state.mouseYaw)) < 0.002) {
      state.mouseStill += 1;
    } else {
      state.mouseStill = 0;
    }
    state.mouseYaw = inputYaw;
    if (speed > 4 && state.mouseStill > 15) {
      const velYaw = Math.atan2(-(subject.vx || 0), -(subject.vz || 0));
      const err = wrapAngle(velYaw - state.yaw);
      if (Math.abs(err) < 0.45) {
        state.yaw = dampAngle(state.yaw, velYaw, dt, 1.2, 0.3);
      }
    }
  }
  const forwardX = -Math.sin(state.yaw);
  const forwardZ = -Math.cos(state.yaw);
  const dist = clamp(7.0 + state.speed * 0.22, 7.0, 10) * (tight ? 0.72 : 1);
  const height = 3.8 + state.speed * 0.06 + (tight ? 0.9 : 0);
  const desired = {
    x: subject.x - forwardX * dist,
    y: subject.y + height,
    z: subject.z - forwardZ * dist,
  };
  // Pitch with the slope: when the track falls away ahead (lookDrop is
  // how far the surface drops over the next samples), aim the camera
  // down the descent so the plunge reads in the chase view.
  const lookDrop = clamp(Number.isFinite(subject.lookDrop) ? subject.lookDrop : 0, 0, 7);
  const lookTarget = {
    x: subject.x + forwardX * 4.5,
    y: subject.y + 0.7 - lookDrop * 0.6,
    z: subject.z + forwardZ * 4.5,
  };
  if (snap || !state.ready) {
    state.pos = { ...desired };
    state.target = { ...lookTarget };
    state.ready = true;
  } else {
    dampVec(state.pos, desired, dt, 7);
    dampVec(state.target, lookTarget, dt, 10);
    // Never sink below just above the subject (fast drops and tight
    // curves can otherwise leave the camera inside the ribbon).
    if (state.pos.y < subject.y + 1.35) state.pos.y = subject.y + 1.35;
  }
  return {
    pos: state.pos,
    target: state.target,
    yaw: state.yaw,
    dist,
    fov: clamp(62 + state.speed * 0.7, 62, 74),
  };
}

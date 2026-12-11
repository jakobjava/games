// Arcade kart physics, shared by the host step and client prediction.
//
// A kart is a plain object with x, y, vx, vy, angle plus the drift, boost
// and hop fields. Surface grip and speed factors come from track.js; this
// file has no track knowledge, so predictSelf applies the exact same
// movement and only the host adds walls, pads and other karts on top.

import { clamp, wrapAngle } from '../../src/engine/math.js';

export const KART_RADIUS = 26;
export const TOP_SPEED = 650;
export const REVERSE_TOP_SPEED = 230;
export const ACCELERATION = 980;
export const BRAKE_ACCELERATION = 1700;
export const BOOST_ACCELERATION = 1750;
export const TURN_RATE = 3.2;
export const DRIFT_TURN_RATE = 4.6;
export const HOP_TIME = 0.45;
export const JUMP_PAD_TIME = 0.72;
export const DRIFT_BOOST_THRESHOLDS = [0.6, 1.2, 1.8];
export const BOOST_DURATIONS = [0, 0.55, 0.9, 1.35];
export const BOOST_SPEED_FACTORS = [1, 1.27, 1.44, 1.62];

/**
 * Read the steering input (-1 left, 1 right) from a tick input.
 * @param {object} input - A full or partial input.
 * @returns {number} The steering value in [-1, 1].
 */
export function steerFromInput(input) {
  const move = input && input.move ? input.move : {};
  return clamp(typeof move.x === 'number' ? move.x : 0, -1, 1);
}

/**
 * Read the throttle input (-1 brake/reverse, 1 forward) from a tick input.
 * @param {object} input - A full or partial input.
 * @returns {number} The throttle value in [-1, 1].
 */
export function throttleFromInput(input) {
  const move = input && input.move ? input.move : {};
  return clamp(typeof move.y === 'number' ? -move.y : 0, -1, 1);
}

/**
 * Fill in missing kart fields, accepting the short names used in snapshots.
 * @param {object} kart - A state kart or a view entity to normalize.
 * @returns {object} The same kart, mutated with defaults.
 */
export function normalizeKart(kart) {
  if (typeof kart.angle !== 'number' && typeof kart.a === 'number') kart.angle = kart.a;
  if (typeof kart.angle !== 'number') kart.angle = 0;
  if (typeof kart.vx !== 'number') kart.vx = 0;
  if (typeof kart.vy !== 'number') kart.vy = 0;
  if (typeof kart.driftTime !== 'number') kart.driftTime = typeof kart.d === 'number' ? kart.d : 0;
  if (typeof kart.drifting !== 'boolean') kart.drifting = kart.driftTime > 0;
  if (typeof kart.boostTime !== 'number') kart.boostTime = typeof kart.b === 'number' ? kart.b : 0;
  if (typeof kart.boostLevel !== 'number') kart.boostLevel = typeof kart.bl === 'number' ? kart.bl : 0;
  if (typeof kart.hopTime !== 'number') kart.hopTime = typeof kart.h === 'number' ? kart.h : 0;
  return kart;
}

/**
 * Give a kart a drift or pad boost.
 * @param {object} kart - The kart to boost.
 * @param {number} level - Boost level 1, 2 or 3.
 * @returns {void}
 */
export function applyBoost(kart, level) {
  const clamped = Math.max(1, Math.min(3, Math.round(level) || 1));
  const duration = BOOST_DURATIONS[clamped];
  // A longer boost already running keeps its level and remaining time.
  if (duration >= (kart.boostTime || 0)) {
    kart.boostTime = duration;
    kart.boostLevel = clamped;
  }
}

/**
 * Start a hop if the kart is grounded.
 * @param {object} kart - The kart to hop.
 * @returns {boolean} True when the hop started.
 */
export function startHop(kart, duration = HOP_TIME) {
  normalizeKart(kart);
  if (kart.hopTime > 0) return false;
  kart.hopTime = duration;
  // A hop cancels a drift with no boost; a new one can start mid-air.
  kart.drifting = false;
  kart.driftTime = 0;
  return true;
}

/**
 * Level of boost earned by a drift of the given length.
 * @param {number} driftTime - Seconds spent drifting.
 * @returns {number} 0, 1, 2 or 3.
 */
export function driftBoostLevel(driftTime) {
  if (driftTime >= DRIFT_BOOST_THRESHOLDS[2]) return 3;
  if (driftTime >= DRIFT_BOOST_THRESHOLDS[1]) return 2;
  if (driftTime >= DRIFT_BOOST_THRESHOLDS[0]) return 1;
  return 0;
}

/**
 * Advance a kart by one tick under arcade physics.
 *
 * Forward speed is driven toward the surface top speed, lateral velocity
 * is damped by the surface grip, and holding dash with steering at speed
 * keeps the slide alive while charging a boost. Releasing dash pays the
 * boost out. The caller passes the surface under the kart for this tick;
 * this function never looks at the track, other karts or the clock.
 * @param {object} kart - The kart-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @param {object} surface - Surface props {grip, speed, accel, drag}.
 * @returns {{driftStarted: boolean, boostLevel: number, hopped: boolean}} What happened.
 */
export function stepKart(kart, input, dt, surface) {
  const outcome = { driftStarted: false, boostLevel: 0, hopped: false };
  if (!kart || !(dt > 0)) return outcome;
  normalizeKart(kart);
  const surf = surface && typeof surface.grip === 'number'
    ? surface
    : { grip: 9, speed: 1, accel: 1, drag: 0.35 };

  const steer = steerFromInput(input);
  const throttle = throttleFromInput(input);
  const dashDown = Boolean(input && input.down && input.down.dash === true);
  const jumpPressed = Boolean(input && input.pressed && input.pressed.jump === true);

  if (jumpPressed && startHop(kart)) {
    outcome.hopped = true;
  }

  const airborne = kart.hopTime > 0;
  let speed = Math.hypot(kart.vx, kart.vy);

  // Drift state. A hop may start a drift again while airborne.
  const wantsDrift = dashDown && Math.abs(steer) > 0.25 && speed > 200;
  if (wantsDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftTime = 0;
    outcome.driftStarted = true;
  }
  if (kart.drifting) {
    if (wantsDrift || (airborne && dashDown && Math.abs(steer) > 0.25)) {
      kart.driftTime += dt;
    } else if (!dashDown) {
      const level = driftBoostLevel(kart.driftTime);
      if (level > 0) {
        applyBoost(kart, level);
        outcome.boostLevel = level;
      }
      kart.drifting = false;
      kart.driftTime = 0;
    } else {
      // Steering released or speed gone: the drift fizzles with no boost.
      kart.drifting = false;
      kart.driftTime = 0;
    }
  }

  // Steering turns the heading; the velocity keeps its slide to be gripped.
  const steerFactor = clamp(speed / 170, 0, 1);
  let turnRate = kart.drifting ? DRIFT_TURN_RATE : TURN_RATE;
  if (airborne) turnRate *= 0.35;
  kart.angle = wrapAngle(kart.angle + steer * turnRate * steerFactor * dt);

  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  const nx = -fy;
  const ny = fx;
  let forwardSpeed = kart.vx * fx + kart.vy * fy;
  let lateralSpeed = kart.vx * nx + kart.vy * ny;

  let grip = surf.grip;
  if (kart.drifting) grip *= 0.3;
  if (airborne) grip *= 0.15;
  lateralSpeed *= Math.exp(-grip * dt);

  // Longitudinal drive.
  const boosting = kart.boostTime > 0;
  const boostFactor = boosting ? BOOST_SPEED_FACTORS[clamp(kart.boostLevel || 1, 1, 3)] : 1;
  const topSpeed = TOP_SPEED * surf.speed * boostFactor;
  const reverseTop = -REVERSE_TOP_SPEED * surf.speed;
  if (boosting && throttle >= -0.3 && !airborne) {
    forwardSpeed += BOOST_ACCELERATION * surf.accel * dt;
  } else if (throttle > 0 && !airborne) {
    const headroom = clamp(1 - forwardSpeed / Math.max(topSpeed, 1), 0, 1);
    forwardSpeed += ACCELERATION * surf.accel * throttle * headroom * dt;
  } else if (throttle < 0 && !airborne) {
    if (forwardSpeed > 25) {
      forwardSpeed -= BRAKE_ACCELERATION * Math.abs(throttle) * dt;
    } else {
      const curve = forwardSpeed > reverseTop ? clamp((forwardSpeed - reverseTop) / 200, 0, 1) : 0;
      forwardSpeed -= ACCELERATION * 0.7 * surf.accel * Math.abs(throttle) * curve * dt;
      if (forwardSpeed < reverseTop) forwardSpeed = reverseTop;
    }
  }

  // Rolling drag and easing back to the top speed after a boost ends.
  if (!airborne) {
    const dragFactor = Math.exp(-surf.drag * dt);
    if (Math.abs(throttle) < 0.01 && !boosting) {
      forwardSpeed *= dragFactor;
    }
    if (forwardSpeed > topSpeed) {
      forwardSpeed += (topSpeed - forwardSpeed) * Math.min(1, 1.6 * dt);
    }
  } else {
    forwardSpeed *= Math.exp(-0.25 * dt);
    lateralSpeed *= Math.exp(-0.1 * dt);
  }

  // Bound the slip angle while travelling forwards: grip damping alone
  // would let a long drift spin the heading past the velocity into a
  // donut. The cap preserves speed and rotates the velocity back toward
  // the heading; slippery surfaces get a wider cap than grippy ones.
  if (!airborne && forwardSpeed > 0) {
    let maxSlip = clamp(1.9 / Math.max(surf.grip, 0.1), 0.5, 1.15);
    if (kart.drifting) maxSlip = Math.min(1.25, maxSlip + 0.35);
    const slip = Math.atan2(lateralSpeed, forwardSpeed);
    if (Math.abs(slip) > maxSlip) {
      const magnitude = Math.hypot(forwardSpeed, lateralSpeed);
      const clamped = Math.sign(slip) * maxSlip;
      forwardSpeed = magnitude * Math.cos(clamped);
      lateralSpeed = magnitude * Math.sin(clamped);
    }
  }

  kart.vx = fx * forwardSpeed + nx * lateralSpeed;
  kart.vy = fy * forwardSpeed + ny * lateralSpeed;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.forwardSpeed = forwardSpeed;

  if (kart.boostTime > 0) {
    kart.boostTime = Math.max(0, kart.boostTime - dt);
    if (kart.boostTime === 0) kart.boostLevel = 0;
  }
  if (kart.hopTime > 0) {
    kart.hopTime = Math.max(0, kart.hopTime - dt);
  }
  return outcome;
}

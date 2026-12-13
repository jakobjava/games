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
export const ACCELERATION = 1150;
export const BRAKE_ACCELERATION = 1700;
export const BOOST_ACCELERATION = 1750;
export const TURN_RATE = 3.2;
// Drifting turns much tighter than normal steering: that is what
// lets a driver hold a corner at full throttle instead of braking.
export const DRIFT_TURN_RATE = 5.5;
export const HOP_TIME = 0.45;
export const JUMP_PAD_TIME = 0.72;
export const DRIFT_BOOST_THRESHOLDS = [0.6, 1.2, 1.8];
export const BOOST_DURATIONS = [0, 0.6, 0.9, 1.3];
// Boosts raise the top speed by 15% / 25% / 40% for their duration.
export const BOOST_SPEED_FACTORS = [1, 1.15, 1.25, 1.4];
// While drifting at full throttle the kart keeps feeding speed into
// the slide, so a drifted corner costs far less speed than braking.
export const DRIFT_KEEP_ACCEL = 340;
// Air tricks: pressing jump in the air starts a trick that takes
// this long to complete; landing with it completed pays a boost,
// landing while it is still running pays nothing.
export const TRICK_TIME = 0.3;
export const SPIN_TIME = 0.75;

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
  // Mechanics added later (tricks, spins, items, slipstream) also
  // arrive in short view field names; accept both spellings so the
  // client prediction runs the same physics as the host.
  if (typeof kart.trickT !== 'number') kart.trickT = typeof kart.tr === 'number' && kart.tr < 2 ? kart.tr * TRICK_TIME : 0;
  if (typeof kart.trickDone !== 'boolean') kart.trickDone = kart.tr === 2 || kart.trickT >= TRICK_TIME;
  if (typeof kart.airTime !== 'number') kart.airTime = 0;
  if (typeof kart.spinTime !== 'number') kart.spinTime = typeof kart.sp === 'number' ? kart.sp : 0;
  if (typeof kart.spinDir !== 'number') kart.spinDir = 1;
  if (typeof kart.shieldTime !== 'number') kart.shieldTime = typeof kart.sh === 'number' ? kart.sh : 0;
  if (typeof kart.magnetTime !== 'number') kart.magnetTime = typeof kart.mg === 'number' ? kart.mg : 0;
  if (typeof kart.slipTime !== 'number') kart.slipTime = typeof kart.ss === 'number' ? kart.ss : 0;
  if (typeof kart.item !== 'string') {
    const byCode = { b: 'boost', s: 'shell', o: 'oil', h: 'shield', m: 'magnet' };
    kart.item = typeof kart.it === 'string' ? (byCode[kart.it] || kart.it) : null;
  }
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
 * Spin a kart out (shell hit, oil slick): it rotates on its own,
 * ignores steering and drive, and scrubs speed until the spin ends.
 * @param {object} kart - The kart to spin.
 * @param {number} seconds - Spin duration.
 * @param {number} dir - Spin direction sign (-1 or 1).
 * @returns {void}
 */
export function applySpin(kart, seconds, dir) {
  normalizeKart(kart);
  kart.spinTime = Math.max(kart.spinTime || 0, seconds || SPIN_TIME);
  kart.spinDir = dir < 0 ? -1 : 1;
  kart.drifting = false;
  kart.driftTime = 0;
  kart.vx *= 0.35;
  kart.vy *= 0.35;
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
 * @returns {object} What happened: drift and hop flags, trick results.
 */
export function stepKart(kart, input, dt, surface) {
  const outcome = {
    driftStarted: false, boostLevel: 0, hopped: false,
    trickStarted: false, trickSuccess: false, trickFailed: false, trickLevel: 0,
  };
  if (!kart || !(dt > 0)) return outcome;
  normalizeKart(kart);
  const surf = surface && typeof surface.grip === 'number'
    ? surface
    : { grip: 9, speed: 1, accel: 1, drag: 0.35 };

  const steer = steerFromInput(input);
  const throttle = throttleFromInput(input);
  const dashDown = Boolean(input && input.down && input.down.dash === true);
  const jumpPressed = Boolean(input && input.pressed && input.pressed.jump === true);

  const spinning = kart.spinTime > 0;
  if (jumpPressed && !spinning) {
    if (kart.hopTime > 0) {
      // Air trick: jump again mid-flight. The trick needs TRICK_TIME
      // of air to complete; landing before that fails it.
      if (kart.trickT <= 0 && !kart.trickDone) {
        kart.trickT = dt;
        outcome.trickStarted = true;
      }
    } else if (startHop(kart)) {
      outcome.hopped = true;
    }
  }

  const airborne = kart.hopTime > 0;
  if (airborne) {
    kart.airTime += dt;
    if (kart.trickT > 0 && !kart.trickDone) {
      kart.trickT += dt;
      if (kart.trickT >= TRICK_TIME) kart.trickDone = true;
    }
  }
  let speed = Math.hypot(kart.vx, kart.vy);

  // Drift state. A hop may start a drift again while airborne.
  const wantsDrift = !spinning && dashDown && Math.abs(steer) > 0.25 && speed > 200;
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
  // A spun kart (shell or oil) rotates on its own and ignores steering.
  // The yaw rate ramps in over the first stretch of speed (so the grid
  // launch does not snap around) and then eases off gently at racing
  // speed, so a tap of the key at top speed nudges the nose instead of
  // whipping it: predictable, with no oversteer surprise. Drifting
  // keeps its much tighter rate on top of the same curve.
  const steerRamp = clamp(speed / 140, 0, 1);
  const steerTopFade = 1 - 0.22 * clamp((speed - 320) / 330, 0, 1);
  const steerFactor = steerRamp * steerTopFade;
  let turnRate = kart.drifting ? DRIFT_TURN_RATE : TURN_RATE;
  if (airborne) turnRate *= 0.35;
  if (spinning) {
    kart.angle = wrapAngle(kart.angle + kart.spinDir * 9 * dt);
  } else {
    kart.angle = wrapAngle(kart.angle + steer * turnRate * steerFactor * dt);
  }

  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  const nx = -fy;
  const ny = fx;
  let forwardSpeed = kart.vx * fx + kart.vy * fy;
  let lateralSpeed = kart.vx * nx + kart.vy * ny;

  let grip = surf.grip;
  if (kart.drifting) grip *= 0.38;
  if (airborne) grip *= 0.15;
  if (kart.drifting && !airborne) {
    // Speed keeping: grip still swings the velocity toward the
    // heading, but most of the magnitude that damping would throw
    // away is kept, so a long drift holds speed instead of bleeding
    // into a slow donut. Only a third of the grip loss is real.
    const before = Math.hypot(forwardSpeed, lateralSpeed);
    lateralSpeed *= Math.exp(-grip * dt);
    const after = Math.hypot(forwardSpeed, lateralSpeed);
    if (before > 0 && after > 0 && after < before) {
      const target = before - (before - after) * 0.35;
      const scale = target / after;
      forwardSpeed *= scale;
      lateralSpeed *= scale;
    }
  } else {
    lateralSpeed *= Math.exp(-grip * dt);
  }

  // Longitudinal drive.
  const boosting = kart.boostTime > 0;
  const boostFactor = boosting ? BOOST_SPEED_FACTORS[clamp(kart.boostLevel || 1, 1, 3)] : 1;
  const topSpeed = TOP_SPEED * surf.speed * boostFactor;
  // Drift speed keeping: a drifting kart at full throttle does not
  // bleed the speed its slide angle would otherwise cost; it holds
  // near top speed through the corner and exits with the charge.
  if (kart.drifting && !airborne && !spinning && throttle > 0.2 && forwardSpeed > 0) {
    forwardSpeed = Math.min(
      forwardSpeed + DRIFT_KEEP_ACCEL * throttle * surf.accel * dt,
      TOP_SPEED * surf.speed,
    );
  }
  const reverseTop = -REVERSE_TOP_SPEED * surf.speed;
  if (spinning) {
    // Spun out: no drive, just coast and scrub speed.
    const scrub = Math.exp(-1.4 * dt);
    forwardSpeed *= scrub;
    lateralSpeed *= scrub;
  } else if (boosting && throttle >= -0.3 && !airborne) {
    forwardSpeed += BOOST_ACCELERATION * surf.accel * dt;
  } else if (throttle > 0 && !airborne) {
    // Strong launch that tapers toward top speed but never dies out:
    // at least 45% of the acceleration stays available right up to the
    // cap, and the speed is clamped there, so full throttle reaches a
    // brisk top speed in about a second instead of creeping up to it.
    const headroom = clamp(1 - forwardSpeed / Math.max(topSpeed, 1), 0, 1);
    forwardSpeed += ACCELERATION * surf.accel * throttle * (0.45 + 0.55 * headroom) * dt;
    if (forwardSpeed > topSpeed) forwardSpeed = topSpeed;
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
  if (kart.spinTime > 0) kart.spinTime = Math.max(0, kart.spinTime - dt);
  if (kart.shieldTime > 0) kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  if (kart.magnetTime > 0) kart.magnetTime = Math.max(0, kart.magnetTime - dt);
  if (kart.hopTime > 0) {
    kart.hopTime = Math.max(0, kart.hopTime - dt);
    if (kart.hopTime === 0) {
      // Landing: a completed trick pays its boost now; a trick
      // still running fails outright. Either way the trick state
      // resets for the next flight.
      if (kart.trickT > 0) {
        if (kart.trickDone) {
          const level = kart.airTime >= 0.55 ? 2 : 1;
          applyBoost(kart, level);
          outcome.trickSuccess = true;
          outcome.trickLevel = level;
        } else {
          outcome.trickFailed = true;
        }
      }
      kart.trickT = 0;
      kart.trickDone = false;
      kart.airTime = 0;
    }
  }
  return outcome;
}

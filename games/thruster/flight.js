import { approach, clamp, wrapAngle } from '../../src/engine/math.js';

/** Ship collision/integration radius, in logical pixels. */
export const SHIP_R = 21;
/** Downward gravity acceleration in px/s^2. */
export const GRAVITY = 1050;
/** Cruise forward speed each ship settles toward, in px/s. */
export const CRUISE_SPEED = 445;
/** Extra target speed from holding forward (lean), in px/s. */
export const TRIM_SPEED = 135;
/** Upward velocity impulse of one thrust tap, in px/s. */
export const THRUST_VY = -365;
/** Forward velocity impulse of one thrust tap, in px/s. */
export const THRUST_VX = 42;
/** Seconds between thrust taps. */
export const THRUST_CD = 0.12;
/**
 * Seconds of grace at the start of a round: the camera scrolls gently
 * and nobody is eliminated off the left edge, so a new player gets a
 * couple of seconds to read the hint and find the tap rhythm.
 */
export const START_GRACE_SECONDS = 2.5;
/** Camera minimum scroll speed while the grace runs, in px/s. */
export const GRACE_CAMERA_SPEED = 150;
/** Soft force-field lines near the top and bottom edges. */
export const FIELD_TOP = 64;
export const FIELD_BOTTOM = 1016;
const FIELD_ZONE = 150;
const FIELD_PUSH = 7.5;
const VX_RECOVER = 470;
const ANGLE_RATE = 12;

/**
 * Read one button from an input that may be partial (bots, prediction).
 * @param {object} input - The tick input.
 * @param {string} group - 'down' or 'pressed'.
 * @param {string} name - The button name.
 * @returns {boolean} True when the button flag is set.
 */
function button(input, group, name) {
  const source = input && typeof input === 'object' ? input[group] : null;
  return Boolean(source && source[name] === true);
}

/**
 * Advance one ship's flight physics for one tick: thrust taps, gravity,
 * forward trim, gravity wells, the soft top/bottom force fields and
 * integration. Shared by step() and predictSelf() so prediction matches
 * the authoritative flight exactly (collisions are left to step()).
 * @param {object} ship - Ship state (x, y, vx, vy, thrustCd, wasDown, angle).
 * @param {object} input - The tick input for this ship.
 * @param {number} dt - Tick length in seconds.
 * @param {Array<object>} wells - Gravity wells ({x, y, r, strength}).
 * @returns {boolean} True when a thrust tap fired this tick.
 */
export function stepFlight(ship, input, dt, wells) {
  ship.thrustCd = Math.max(0, (ship.thrustCd || 0) - dt);
  const held = button(input, 'down', 'primary') || button(input, 'down', 'jump');
  const pressed = button(input, 'pressed', 'primary') || button(input, 'pressed', 'jump');
  let thrust = false;
  if ((pressed || (held && !ship.wasDown)) && ship.thrustCd <= 0) {
    ship.vy += THRUST_VY;
    ship.vx += THRUST_VX;
    ship.thrustCd = THRUST_CD;
    thrust = true;
  }
  ship.wasDown = held;

  let ay = GRAVITY;
  if (ship.y < FIELD_TOP + FIELD_ZONE) {
    ay += (FIELD_TOP + FIELD_ZONE - ship.y) * FIELD_PUSH;
  } else if (ship.y > FIELD_BOTTOM - FIELD_ZONE) {
    ay -= (ship.y - (FIELD_BOTTOM - FIELD_ZONE)) * FIELD_PUSH;
  }
  let ax = 0;
  for (const well of wells || []) {
    const dx = well.x - ship.x;
    const dy = well.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1 && dist < well.r) {
      const pull = (well.strength || 640) * (1 - dist / well.r);
      ax += (dx / dist) * pull * dt;
      ay += (dy / dist) * pull;
    }
  }

  const moveX = input && input.move && typeof input.move.x === 'number'
    ? clamp(input.move.x, -1, 1) : 0;
  const targetVx = CRUISE_SPEED + moveX * TRIM_SPEED;
  ship.vx = approach(ship.vx + ax, targetVx, VX_RECOVER * dt);
  ship.vy += ay * dt;
  ship.vy = clamp(ship.vy, -800, 880);
  ship.vx = clamp(ship.vx, -320, 1080);

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  if (ship.y < FIELD_TOP - 18) {
    ship.y = FIELD_TOP - 18;
    ship.vy = Math.abs(ship.vy) * 0.3;
  } else if (ship.y > FIELD_BOTTOM + 18) {
    ship.y = FIELD_BOTTOM + 18;
    ship.vy = -Math.abs(ship.vy) * 0.3;
  }

  const targetAngle = clamp(Math.atan2(ship.vy, Math.max(ship.vx, 120)), -0.95, 0.95);
  const turn = clamp(wrapAngle(targetAngle - (ship.angle || 0)), -ANGLE_RATE * dt, ANGLE_RATE * dt);
  ship.angle = (ship.angle || 0) + turn;
  return thrust;
}

/**
 * The camera minimum scroll speed at a round time: it starts gentle and
 * slowly tightens the screws, capped so a well-flown ship can hold on.
 * @param {number} time - Seconds since play started.
 * @returns {number} The minimum camera speed in px/s.
 */
export function cameraMinSpeed(time) {
  const t = Math.max(0, time || 0);
  if (t < START_GRACE_SECONDS) {
    // Ease from the gentle grace speed up to the normal floor by the
    // time the grace ends, so the camera never lurches.
    const floor = 315 + START_GRACE_SECONDS * 1.9;
    return GRACE_CAMERA_SPEED + (floor - GRACE_CAMERA_SPEED) * (t / START_GRACE_SECONDS);
  }
  return Math.min(560, 315 + t * 1.9);
}

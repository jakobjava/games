// Hook Rush movement: pendulum rope physics, free flight, running on
// island platforms and landing. This file is the one movement truth:
// the host step and the client predictSelf both run stepRacerMovement,
// and the bot planner reuses the swing and flight pieces to test
// release points. Everything takes plain racer-like objects with
// x, y, vx, vy, anchor (index or -1), ropeLen, grounded and ground.

import { clamp, round2 } from '../../src/engine/math.js';
import { anchorPosition } from './courses.js';

export const GRAVITY = 1900;
export const HOOK_RANGE = 820;
export const MIN_ROPE = 210;
export const RACER_RADIUS = 27;
export const RUN_SPEED = 405;
export const PUMP_ACCEL = 720;
export const AIR_DRAG = 0.07;
export const SWING_DRAG = 0.05;
export const SPAWN_SPEED = 640;

/**
 * Whether an input wants the hook held: primary mouse button or Space.
 * @param {object} input - A full or partial tick input.
 * @returns {boolean} True when the hook is held.
 */
export function hookHeld(input) {
  const down = input && input.down ? input.down : {};
  return down.primary === true || down.jump === true;
}

/**
 * The pump amount from an input: move up or down both pump, by how far.
 * @param {object} input - A full or partial tick input.
 * @returns {number} Pump strength from 0 (none) to 1 (full).
 */
export function pumpAmount(input) {
  const move = input && input.move ? input.move : {};
  const y = typeof move.y === 'number' && Number.isFinite(move.y) ? move.y : 0;
  return clamp(Math.abs(y), 0, 1);
}

/**
 * Find the highlighted anchor for a point: the nearest ring ahead in
 * hook range, not far below the point. This is the one rule humans see
 * (the lit ring) and bots plan with.
 * @param {object} course - The course definition.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} time - Seconds since play started (moving rings).
 * @param {object} [opts] - {line} 'main' or 'top' filter, {maxDist} cap,
 *   {exclude} an anchor index to skip (bot anti-trap).
 * @returns {number} The anchor index, or -1 when none is in reach.
 */
export function findTarget(course, x, y, time, opts = {}) {
  const maxDist = typeof opts.maxDist === 'number' ? opts.maxDist : HOOK_RANGE;
  const excluded = new Set(
    Array.isArray(opts.exclude) ? opts.exclude
      : typeof opts.exclude === 'number' ? [opts.exclude] : [],
  );
  let best = -1;
  let bestDist = Infinity;
  for (let index = 0; index < course.anchors.length; index += 1) {
    if (excluded.has(index)) continue;
    const anchor = course.anchors[index];
    if (opts.line && anchor.line !== opts.line) continue;
    if (anchor.x < x - 40) continue;
    const pos = anchorPosition(anchor, time);
    if (pos.x < x - 40 || pos.y > y + 240) continue;
    const dist = Math.hypot(pos.x - x, pos.y - y);
    if (dist < MIN_ROPE || dist > maxDist) continue;
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  }
  return best;
}

/**
 * Attach a racer to an anchor: the rope length is the distance now, so
 * the swing that follows is a true pendulum around the ring.
 * @param {object} racer - The racer to attach.
 * @param {object} course - The course definition.
 * @param {number} anchorIndex - The anchor to hook.
 * @param {number} time - Seconds since play started.
 * @returns {number} The rope length chosen.
 */
export function attachTo(racer, course, anchorIndex, time) {
  const pos = anchorPosition(course.anchors[anchorIndex], time);
  racer.anchor = anchorIndex;
  racer.ropeLen = Math.max(MIN_ROPE, Math.hypot(pos.x - racer.x, pos.y - racer.y));
  racer.grounded = false;
  racer.ground = -1;
  return racer.ropeLen;
}

/**
 * Advance one swinging racer by one tick: gravity on the velocity
 * around the (possibly moving) anchor, the pump near the bottom of
 * the arc, then the fixed-length rope constraint.
 * @param {object} racer - The swinging racer {x, y, vx, vy, anchor, ropeLen}.
 * @param {object} course - The course definition.
 * @param {number} time - Seconds since play started at this tick.
 * @param {number} dt - Tick length in seconds.
 * @param {number} pump - Pump strength 0 to 1.
 * @returns {void}
 */
export function stepSwing(racer, course, time, dt, pump) {
  const anchor = course.anchors[racer.anchor];
  if (!anchor) {
    racer.anchor = -1;
    stepFlight(racer, dt);
    return;
  }
  const now = anchorPosition(anchor, time);
  const before = anchorPosition(anchor, time - dt);
  const anchorVx = (now.x - before.x) / dt;
  const anchorVy = (now.y - before.y) / dt;
  let relX = racer.x - now.x;
  let relY = racer.y - now.y;
  let relDist = Math.hypot(relX, relY);
  if (relDist < 1) {
    relX = 0;
    relY = 1;
    relDist = 1;
  }
  let relVx = racer.vx - anchorVx;
  let relVy = racer.vy - anchorVy;
  relVy += GRAVITY * dt;

  // Pump: push along the direction of travel, strongest at the bottom
  // of the arc (rope pointing straight down), fading toward the sides.
  if (pump > 0) {
    const dirX = relX / relDist;
    const dirY = relY / relDist;
    let tanX = -dirY;
    let tanY = dirX;
    if (tanX * relVx + tanY * relVy < 0) {
      tanX = -tanX;
      tanY = -tanY;
    }
    const bottomFactor = clamp((dirY - 0.3) / 0.7, 0, 1);
    const push = PUMP_ACCEL * pump * bottomFactor * dt;
    relVx += tanX * push;
    relVy += tanY * push;
  }

  const drag = Math.exp(-SWING_DRAG * dt);
  relVx *= drag;
  relVy *= drag;
  relX += relVx * dt;
  relY += relVy * dt;

  if (!(racer.ropeLen > 0)) {
    racer.ropeLen = Math.max(MIN_ROPE, relDist);
  }
  relDist = Math.hypot(relX, relY) || 1;
  const dirX = relX / relDist;
  const dirY = relY / relDist;
  relX = dirX * racer.ropeLen;
  relY = dirY * racer.ropeLen;
  const radial = relVx * dirX + relVy * dirY;
  relVx -= radial * dirX;
  relVy -= radial * dirY;

  racer.x = now.x + relX;
  racer.y = now.y + relY;
  racer.vx = anchorVx + relVx;
  racer.vy = anchorVy + relVy;
}

/**
 * Advance one free-flying racer by one tick: gravity and light drag.
 * @param {object} racer - The racer {x, y, vx, vy} to mutate.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function stepFlight(racer, dt) {
  const drag = Math.exp(-AIR_DRAG * dt);
  racer.vy = (racer.vy + GRAVITY * dt) * drag;
  racer.vx *= drag;
  racer.x += racer.vx * dt;
  racer.y += racer.vy * dt;
}

/**
 * Advance one grounded racer: run along its platform with the move x
 * input, and step off the edge into free flight at the end.
 * @param {object} racer - The grounded racer.
 * @param {object} course - The course definition.
 * @param {object} input - A full or partial tick input.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function stepGround(racer, course, input, dt) {
  const platform = course.platforms[racer.ground];
  if (!platform) {
    racer.grounded = false;
    racer.ground = -1;
    return;
  }
  const move = input && input.move ? input.move : {};
  const wantX = typeof move.x === 'number' && Number.isFinite(move.x)
    ? clamp(move.x, -1, 1) * RUN_SPEED : 0;
  const accel = 2600 * dt;
  if (racer.vx < wantX) racer.vx = Math.min(wantX, racer.vx + accel);
  else if (racer.vx > wantX) racer.vx = Math.max(wantX, racer.vx - accel);
  racer.x += racer.vx * dt;
  racer.y = platform.y - RACER_RADIUS;
  racer.vy = 0;
  if (racer.x < platform.x - RACER_RADIUS * 0.45
    || racer.x > platform.x + platform.w + RACER_RADIUS * 0.45) {
    racer.grounded = false;
    racer.ground = -1;
  }
}

/**
 * Land on a platform top when falling onto it this tick.
 * @param {object} racer - The racer to test.
 * @param {object} course - The course definition.
 * @param {number} prevY - The racer centre y before this tick's move.
 * @returns {boolean} True when the racer landed.
 */
export function tryLand(racer, course, prevY) {
  if (racer.grounded || racer.vy < 0) return false;
  const feetBefore = prevY + RACER_RADIUS;
  const feetNow = racer.y + RACER_RADIUS;
  for (let index = 0; index < course.platforms.length; index += 1) {
    const platform = course.platforms[index];
    if (racer.x < platform.x - RACER_RADIUS * 0.45) continue;
    if (racer.x > platform.x + platform.w + RACER_RADIUS * 0.45) continue;
    if (feetBefore > platform.y + 2 || feetNow < platform.y) continue;
    racer.y = platform.y - RACER_RADIUS;
    racer.vy = 0;
    racer.anchor = -1;
    racer.ropeLen = 0;
    racer.grounded = true;
    racer.ground = index;
    return true;
  }
  return false;
}

/**
 * Fill in missing movement fields on a racer-like object, accepting the
 * short names used in snapshots (a for anchor, rl for ropeLen).
 * @param {object} racer - A state racer or a view entity to normalize.
 * @returns {object} The same object, mutated with defaults.
 */
export function normalizeRacer(racer) {
  if (typeof racer.anchor !== 'number' && typeof racer.a === 'number') {
    racer.anchor = Math.round(racer.a);
  }
  if (typeof racer.anchor !== 'number') racer.anchor = -1;
  if (typeof racer.ropeLen !== 'number' && typeof racer.rl === 'number') {
    racer.ropeLen = racer.rl;
  }
  if (typeof racer.ropeLen !== 'number') racer.ropeLen = 0;
  if (typeof racer.grounded !== 'boolean') {
    racer.grounded = typeof racer.gp === 'number' && racer.gp >= 0;
  }
  if (typeof racer.ground !== 'number') {
    racer.ground = typeof racer.gp === 'number' ? Math.round(racer.gp) : -1;
  }
  if (typeof racer.vx !== 'number') racer.vx = 0;
  if (typeof racer.vy !== 'number') racer.vy = 0;
  if (typeof racer.facing !== 'number') racer.facing = 0;
  if (typeof racer.hookCd !== 'number') racer.hookCd = 0;
  return racer;
}

/**
 * Advance one racer by one tick under the game's movement rules:
 * hook while held, let go on release, swing with pump, run on islands,
 * fall freely, land on platform tops. No props, bumps or gates here;
 * the race step adds those, prediction leaves them out.
 * @param {object} racer - The racer-like object to mutate.
 * @param {object} input - A full or partial tick input.
 * @param {object} course - The course definition.
 * @param {number} time - Seconds since play started at this tick.
 * @param {number} dt - Tick length in seconds.
 * @returns {{attached: number, released: boolean, landed: boolean}} What happened.
 */
export function stepRacerMovement(racer, input, course, time, dt) {
  const outcome = { attached: -1, released: false, landed: false };
  if (!racer || !(dt > 0) || !course) return outcome;
  normalizeRacer(racer);
  const prevY = racer.y;
  const held = hookHeld(input);

  if (racer.anchor >= 0) {
    if (!held) {
      racer.anchor = -1;
      racer.ropeLen = 0;
      outcome.released = true;
      stepFlight(racer, dt);
    } else {
      stepSwing(racer, course, time, dt, pumpAmount(input));
    }
  } else if (racer.grounded && racer.ground >= 0) {
    stepGround(racer, course, input, dt);
    if (racer.grounded && held && racer.hookCd <= 0) {
      const target = findTarget(course, racer.x, racer.y, time);
      if (target >= 0) {
        attachTo(racer, course, target, time);
        outcome.attached = target;
        stepSwing(racer, course, time, dt, pumpAmount(input));
      }
    }
  } else {
    if (held && racer.hookCd <= 0) {
      const target = findTarget(course, racer.x, racer.y, time);
      if (target >= 0) {
        attachTo(racer, course, target, time);
        outcome.attached = target;
        stepSwing(racer, course, time, dt, pumpAmount(input));
      }
    }
    if (outcome.attached < 0) {
      stepFlight(racer, dt);
    }
  }

  if (!racer.grounded) {
    outcome.landed = tryLand(racer, course, prevY);
  }
  const speed = Math.hypot(racer.vx, racer.vy);
  if (speed > 40) {
    racer.facing = Math.atan2(racer.vy, racer.vx);
  } else if (racer.grounded && Math.abs(racer.vx) > 5) {
    racer.facing = racer.vx >= 0 ? 0 : Math.PI;
  }
  return outcome;
}

/**
 * The swing angle from straight down, in radians, for a racer on a rope.
 * @param {object} racer - The swinging racer {x, y, anchor}.
 * @param {object} course - The course definition.
 * @param {number} time - Seconds since play started.
 * @returns {number} The angle: negative behind the bottom, positive ahead.
 */
export function swingAngle(racer, course, time) {
  const pos = anchorPosition(course.anchors[racer.anchor], time);
  return round2(Math.atan2(racer.x - pos.x, racer.y - pos.y));
}

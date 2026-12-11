// Player movement for Bean Football: quick acceleration with a little
// slide when turning, a short dash burst, and stun slides. This one
// implementation is shared by the host step and by predictSelf, so
// client prediction matches the host exactly. On ice the caller passes
// a low grip factor, which softens acceleration and stopping alike.

import { clamp } from '../../src/engine/math.js';
import { clampToPitch } from './pitch.js';

export const PLAYER_R = 30;
export const MAX_SPEED = 375;
export const ACCELERATION = 3000;
export const STOP_ACCELERATION = 2600;
export const DASH_SPEED = 880;
export const DASH_TIME = 0.18;
export const DASH_COOLDOWN = 2;
export const CHARGE_SPEED_FACTOR = 0.55;

/**
 * Read a pressed flag from a full or network-style input.
 * @param {object} input - The input object.
 * @param {string} name - The button name.
 * @returns {boolean} True when the button went down this tick.
 */
function pressedFlag(input, name) {
  return Boolean(input && input.pressed && input.pressed[name] === true);
}

/**
 * Decrement a timer field toward zero.
 * @param {object} player - The player-like object to mutate.
 * @param {string} field - The timer field name.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function tickDown(player, field, dt) {
  if (typeof player[field] === 'number' && player[field] > 0) {
    player[field] = Math.max(0, player[field] - dt);
  }
}

/**
 * Move a velocity vector toward a desired velocity by at most maxDelta.
 * @param {object} player - The player-like object to mutate.
 * @param {number} desireX - Desired velocity x.
 * @param {number} desireY - Desired velocity y.
 * @param {number} maxDelta - Maximum velocity change this tick.
 * @returns {void}
 */
function approachVelocity(player, desireX, desireY, maxDelta) {
  const diffX = desireX - player.vx;
  const diffY = desireY - player.vy;
  const diffLen = Math.hypot(diffX, diffY);
  if (diffLen <= maxDelta || diffLen === 0) {
    player.vx = desireX;
    player.vy = desireY;
    return;
  }
  player.vx += (diffX / diffLen) * maxDelta;
  player.vy += (diffY / diffLen) * maxDelta;
}

/**
 * Apply one tick of football movement (run, dash, stun slide) to a
 * player-like object and clamp it inside the pitch. The object needs
 * x, y, vx, vy and facing; missing timers are treated as zero. A dash
 * that ends this tick is reported through the result and the
 * `dashEnded` field so the caller can resolve the tackle outcome;
 * movement itself never applies the whiff stun, the caller does.
 * @param {object} player - The player-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @param {object} [opts] - {gripFactor} surface grip scale, 0..1 (default 1),
 *   {geom} the pitch geometry to clamp into (default the original pitch).
 * @returns {{startedDash: boolean, dashEnded: boolean}} What happened.
 */
export function applyMovement(player, input, dt, opts = {}) {
  const result = { startedDash: false, dashEnded: false };
  if (!player) {
    return result;
  }
  if (typeof player.vx !== 'number') player.vx = 0;
  if (typeof player.vy !== 'number') player.vy = 0;
  if (typeof player.facing !== 'number') player.facing = 0;
  if (typeof player.dashTime !== 'number') player.dashTime = 0;
  if (typeof player.dashCooldown !== 'number') player.dashCooldown = 0;
  if (typeof player.stunTime !== 'number') player.stunTime = 0;
  if (typeof player.kickCd !== 'number') player.kickCd = 0;
  if (typeof player.touchCd !== 'number') player.touchCd = 0;
  if (typeof player.dashDx !== 'number' || typeof player.dashDy !== 'number') {
    const speed = Math.hypot(player.vx, player.vy);
    if (player.dashTime > 0 && speed > 0.001) {
      player.dashDx = player.vx / speed;
      player.dashDy = player.vy / speed;
    } else {
      player.dashDx = Math.cos(player.facing);
      player.dashDy = Math.sin(player.facing);
    }
  }
  player.dashEnded = false;

  tickDown(player, 'dashCooldown', dt);
  tickDown(player, 'stunTime', dt);
  tickDown(player, 'kickCd', dt);
  tickDown(player, 'touchCd', dt);

  const grip = typeof opts.gripFactor === 'number' && Number.isFinite(opts.gripFactor)
    ? clamp(opts.gripFactor, 0.05, 1)
    : 1;

  if (player.stunTime > 0) {
    player.dashTime = 0;
    player.dashActive = false;
    const decay = Math.exp(-(0.8 + 5.2 * grip) * dt);
    player.vx *= decay;
    player.vy *= decay;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    clampToPitch(player, PLAYER_R, opts.geom);
    return result;
  }

  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = typeof move.x === 'number' ? move.x : 0;
  let moveY = typeof move.y === 'number' ? move.y : 0;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveY /= moveLen;
  }

  if (input && input.aim
    && typeof input.aim.x === 'number' && typeof input.aim.y === 'number') {
    const aimDx = input.aim.x - player.x;
    const aimDy = input.aim.y - player.y;
    if (Math.hypot(aimDx, aimDy) > 2) {
      player.facing = Math.atan2(aimDy, aimDx);
    }
  }

  if (pressedFlag(input, 'dash') && player.dashCooldown <= 0 && player.dashTime <= 0) {
    let dirX = moveX;
    let dirY = moveY;
    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen > 0.05) {
      dirX /= dirLen;
      dirY /= dirLen;
    } else {
      dirX = Math.cos(player.facing);
      dirY = Math.sin(player.facing);
    }
    player.dashDx = dirX;
    player.dashDy = dirY;
    player.dashTime = DASH_TIME;
    player.dashCooldown = DASH_COOLDOWN;
    player.dashHitDone = false;
    result.startedDash = true;
  }

  if (player.dashTime > 0) {
    let dirX = player.dashDx;
    let dirY = player.dashDy;
    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen < 0.001) {
      dirX = Math.cos(player.facing);
      dirY = Math.sin(player.facing);
    } else {
      dirX /= dirLen;
      dirY /= dirLen;
    }
    player.dashDx = dirX;
    player.dashDy = dirY;
    player.vx = dirX * DASH_SPEED;
    player.vy = dirY * DASH_SPEED;
    player.dashTime = Math.max(0, player.dashTime - dt);
    player.dashActive = true;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    clampToPitch(player, PLAYER_R, opts.geom);
    if (player.dashTime <= 0) {
      player.dashEnded = true;
      result.dashEnded = true;
    }
    return result;
  }

  player.dashActive = false;
  const speedFactor = player.charging ? CHARGE_SPEED_FACTOR : 1;
  const desireX = moveX * MAX_SPEED * speedFactor;
  const desireY = moveY * MAX_SPEED * speedFactor;
  const accel = (moveLen > 0.01 ? ACCELERATION : STOP_ACCELERATION) * grip;
  approachVelocity(player, desireX, desireY, accel * dt);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  clampToPitch(player, PLAYER_R, opts.geom);
  return result;
}

import { clamp } from '../../src/engine/math.js';

export const PLAYER_RADIUS = 28;
export const MAX_SPEED = 330;
export const ACCELERATION = 2800;
export const STOP_ACCELERATION = 2300;
export const STUN_DAMPING = 3.2;
export const FALL_DAMPING = 1.2;
export const CHARGE_SPEED = 0.4;
export const BLOCK_SPEED = 0.5;
export const DASH_SPEED = 900;
export const DASH_TIME = 0.15;
export const DASH_COOLDOWN = 1.2;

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
 * Apply one tick of movement to a player-like object.
 *
 * This is the single movement implementation shared by the host step and by
 * client-side predictSelf, so prediction matches the host. The object needs
 * x, y, vx, vy, facing and the dash, stun and glove timers; missing numeric
 * fields are treated as zero. Charging and blocking speed factors come from
 * the charging and blocking booleans, which the host updates from the input
 * before calling this, and predictSelf updates from its input beforehand.
 * @param {object} player - The player-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @returns {{startedDash: boolean}} Whether a dash started this tick.
 */
export function applyMovement(player, input, dt) {
  const result = { startedDash: false };
  if (!player || player.out) {
    return result;
  }
  if (typeof player.vx !== 'number') player.vx = 0;
  if (typeof player.vy !== 'number') player.vy = 0;
  if (typeof player.facing !== 'number') player.facing = 0;
  if (typeof player.dashTime !== 'number') player.dashTime = 0;
  if (typeof player.dashCooldown !== 'number') player.dashCooldown = 0;
  if (typeof player.stunTime !== 'number') player.stunTime = 0;
  if (typeof player.dashDx !== 'number' || typeof player.dashDy !== 'number') {
    const speed = Math.hypot(player.vx, player.vy);
    if ((player.dashTime || 0) > 0 && speed > 0.001) {
      // View copies carry no dash direction; the dash velocity has it.
      player.dashDx = player.vx / speed;
      player.dashDy = player.vy / speed;
    } else {
      player.dashDx = Math.cos(player.facing);
      player.dashDy = Math.sin(player.facing);
    }
  }

  tickDown(player, 'dashCooldown', dt);
  tickDown(player, 'stunTime', dt);
  tickDown(player, 'gloveTimer', dt);
  tickDown(player, 'hurtTime', dt);
  tickDown(player, 'attackCooldown', dt);

  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = typeof move.x === 'number' ? move.x : 0;
  let moveY = typeof move.y === 'number' ? move.y : 0;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveY /= moveLen;
  }

  if (player.falling) {
    const decay = Math.exp(-FALL_DAMPING * dt);
    player.vx *= decay;
    player.vy *= decay;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    return result;
  }

  const stunned = player.stunTime > 0;

  if (!stunned && input && input.aim
    && typeof input.aim.x === 'number' && typeof input.aim.y === 'number') {
    const aimDx = input.aim.x - player.x;
    const aimDy = input.aim.y - player.y;
    if (Math.hypot(aimDx, aimDy) > 2) {
      player.facing = Math.atan2(aimDy, aimDx);
    }
  }

  if (!stunned && pressedFlag(input, 'dash') && player.dashCooldown <= 0 && player.dashTime <= 0) {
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
    player.vx = dirX * DASH_SPEED;
    player.vy = dirY * DASH_SPEED;
    result.startedDash = true;
  }

  if (stunned) {
    // A hit interrupts a dash already in progress.
    player.dashTime = 0;
    const decay = Math.exp(-STUN_DAMPING * dt);
    player.vx *= decay;
    player.vy *= decay;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    return result;
  }

  if (player.dashTime > 0) {
    let dirX = player.dashDx;
    let dirY = player.dashDy;
    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen < 0.001) {
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.001) {
        dirX = player.vx / speed;
        dirY = player.vy / speed;
      } else {
        dirX = Math.cos(player.facing);
        dirY = Math.sin(player.facing);
      }
    } else {
      dirX /= dirLen;
      dirY /= dirLen;
    }
    player.dashDx = dirX;
    player.dashDy = dirY;
    player.vx = dirX * DASH_SPEED;
    player.vy = dirY * DASH_SPEED;
    player.dashTime = Math.max(0, player.dashTime - dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    return result;
  }

  let speedFactor = 1;
  if (player.charging) {
    speedFactor = CHARGE_SPEED;
  } else if (player.blocking) {
    speedFactor = BLOCK_SPEED;
  }
  const desireX = moveX * MAX_SPEED * speedFactor;
  const desireY = moveY * MAX_SPEED * speedFactor;
  const maxDelta = (moveLen > 0.01 ? ACCELERATION : STOP_ACCELERATION) * dt;
  approachVelocity(player, desireX, desireY, maxDelta);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.vx = clamp(player.vx, -10000, 10000);
  player.vy = clamp(player.vy, -10000, 10000);
  return result;
}


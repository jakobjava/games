import { arenaOf, clampToArena } from './arena.js';

export const PLAYER_RADIUS = 28;
export const MAX_SPEED = 300;
export const CARRIER_SPEED_FACTOR = 1.12;
export const ACCELERATION = 2600;
export const STOP_ACCELERATION = 2300;
export const DASH_SPEED = 820;
export const DASH_TIME = 0.16;
export const DASH_COOLDOWN = 1.5;
export const FREEZE_TIME = 0.25;
export const FREEZE_DAMPING = 10;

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
 * Point a player along its velocity when it is moving.
 * @param {object} player - The player-like object to mutate.
 * @returns {void}
 */
function faceVelocity(player) {
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 20) {
    player.facing = Math.atan2(player.vy, player.vx);
  }
}

/**
 * Keep a player inside the arena and out of obstacle circles, removing the
 * velocity component that points into whatever blocked the move so the
 * player slides along walls and pillars instead of sticking.
 * @param {object} player - The player-like object to mutate.
 * @param {Array<object>} obstacles - The solid obstacle circles.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {void}
 */
export function resolveWorld(player, obstacles, arena) {
  const rect = arenaOf(arena);
  for (const obstacle of obstacles || []) {
    const reach = obstacle.r + PLAYER_RADIUS;
    let dx = player.x - obstacle.x;
    let dy = player.y - obstacle.y;
    let dist = Math.hypot(dx, dy);
    if (dist >= reach) {
      continue;
    }
    if (dist < 0.001) {
      dx = 0;
      dy = -1;
      dist = 1;
    }
    const nx = dx / dist;
    const ny = dy / dist;
    player.x = obstacle.x + nx * reach;
    player.y = obstacle.y + ny * reach;
    const into = player.vx * nx + player.vy * ny;
    if (into < 0) {
      player.vx -= into * nx;
      player.vy -= into * ny;
    }
  }
  const clamped = clampToArena(player.x, player.y, PLAYER_RADIUS, rect);
  if (clamped.x !== player.x || clamped.y !== player.y) {
    player.x = clamped.x;
    player.y = clamped.y;
    // At a straight wall only the component into the wall is lost, so the
    // player slides along it instead of sticking.
    const left = rect.x + PLAYER_RADIUS;
    const right = rect.x + rect.width - PLAYER_RADIUS;
    const top = rect.y + PLAYER_RADIUS;
    const bottom = rect.y + rect.height - PLAYER_RADIUS;
    if ((player.x <= left + 0.001 && player.vx < 0)
      || (player.x >= right - 0.001 && player.vx > 0)) {
      player.vx = 0;
    }
    if ((player.y <= top + 0.001 && player.vy < 0)
      || (player.y >= bottom - 0.001 && player.vy > 0)) {
      player.vy = 0;
    }
  }
}

/**
 * Apply one tick of movement to a player-like object.
 *
 * This is the single movement implementation shared by the host step and by
 * client-side predictSelf, so prediction matches the host. The object needs
 * x, y, vx, vy, facing and the dash and freeze timers; missing numeric
 * fields are treated as zero. The carrier flag (12% faster) is read from
 * the player itself. A frozen player takes no input: its velocity decays
 * fast and it cannot dash, which is the short freeze after a pass.
 * @param {object} player - The player-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @param {Array<object>} obstacles - The solid obstacle circles.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {{startedDash: boolean}} Whether a dash started this tick.
 */
export function applyMovement(player, input, dt, obstacles, arena) {
  const result = { startedDash: false };
  if (!player || player.out) {
    return result;
  }
  if (typeof player.vx !== 'number') player.vx = 0;
  if (typeof player.vy !== 'number') player.vy = 0;
  if (typeof player.facing !== 'number') player.facing = 0;
  if (typeof player.dashTime !== 'number') player.dashTime = 0;
  if (typeof player.dashCooldown !== 'number') player.dashCooldown = 0;
  if (typeof player.freezeTime !== 'number') player.freezeTime = 0;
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

  const wasFrozen = player.freezeTime > 0;
  tickDown(player, 'dashCooldown', dt);
  tickDown(player, 'freezeTime', dt);

  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = typeof move.x === 'number' ? move.x : 0;
  let moveY = typeof move.y === 'number' ? move.y : 0;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveY /= moveLen;
  }

  if (wasFrozen) {
    player.dashTime = 0;
    const decay = Math.exp(-FREEZE_DAMPING * dt);
    player.vx *= decay;
    player.vy *= decay;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    resolveWorld(player, obstacles, arena);
    faceVelocity(player);
    return result;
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
    player.vx = dirX * DASH_SPEED;
    player.vy = dirY * DASH_SPEED;
    player.facing = Math.atan2(dirY, dirX);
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
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    resolveWorld(player, obstacles, arena);
    faceVelocity(player);
    return result;
  }

  const speedFactor = player.carrier ? CARRIER_SPEED_FACTOR : 1;
  const desireX = moveX * MAX_SPEED * speedFactor;
  const desireY = moveY * MAX_SPEED * speedFactor;
  const maxDelta = (moveLen > 0.01 ? ACCELERATION : STOP_ACCELERATION) * dt;
  approachVelocity(player, desireX, desireY, maxDelta);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  resolveWorld(player, obstacles, arena);
  faceVelocity(player);
  return result;
}

/**
 * Push overlapping alive players apart so no two avatars share a center.
 * Step-only: prediction leaves out collisions with other players.
 * @param {object} state - The game state, with players and layout.
 * @param {Array<object>} obstacles - The solid obstacle circles.
 * @param {object} [arena] - The arena rectangle (default the state's).
 * @returns {void}
 */
export function separatePlayers(state, obstacles, arena) {
  const rect = arenaOf(arena || (state && state.arena));
  const players = state.players;
  for (let first = 0; first < players.length; first += 1) {
    const a = players[first];
    if (a.out) {
      continue;
    }
    for (let second = first + 1; second < players.length; second += 1) {
      const b = players[second];
      if (b.out) {
        continue;
      }
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      const reach = PLAYER_RADIUS * 2;
      if (dist >= reach) {
        continue;
      }
      if (dist < 0.001) {
        dx = 1;
        dy = 0;
        dist = 1;
      }
      const push = (reach - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
  for (const player of players) {
    if (!player.out) {
      resolveWorld(player, obstacles, rect);
    }
  }
}

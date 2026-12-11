import { playerName } from './results.js';
import { FREEZE_TIME, PLAYER_RADIUS } from './movement.js';

export const FUSE_MIN = 12;
export const FUSE_MAX = 25;
export const BREAK_TIME = 2;
export const URGENT_WINDOW = 4;
export const LATE_WINDOW = 3;
export const PASS_BACK_BLOCK = 0.6;
export const TOUCH_DIST = PLAYER_RADIUS * 2 + 2;
export const KNOCKBACK_RADIUS = 240;
export const KNOCKBACK_SPEED = 380;
export const TWO_BOMB_MIN_ALIVE = 6;

/**
 * How many bombs should be in play for a given number of survivors.
 * @param {number} aliveCount - Players still in.
 * @returns {number} One bomb, or two with 6 or more still in.
 */
export function desiredBombs(aliveCount) {
  return aliveCount >= TWO_BOMB_MIN_ALIVE ? 2 : 1;
}

/**
 * The visible urgency of a fuse, from 0 (calm) to 4 (about to go). This is
 * the public signal players and bots may use; the exact fuse end stays
 * hidden in the state and never reaches the view.
 * @param {object} bomb - The bomb state.
 * @param {number} time - The current simulation time.
 * @returns {number} The danger level, 0 to 4, or 0 while on a break.
 */
export function dangerLevel(bomb, time) {
  if (!bomb || !bomb.carrierId) {
    return 0;
  }
  const remaining = bomb.fuseEnd - time;
  if (remaining <= 2) return 4;
  if (remaining <= 4) return 3;
  if (remaining <= 6) return 2;
  if (remaining <= 10) return 1;
  return 0;
}

/**
 * Count the players still in.
 * @param {object} state - The game state.
 * @returns {number} The alive count.
 */
export function aliveCount(state) {
  return state.players.filter((player) => !player.out).length;
}

/**
 * Whether a player currently carries any bomb.
 * @param {object} state - The game state.
 * @param {string} playerId - The player id.
 * @returns {boolean} True when the player carries a bomb.
 */
export function carriesBomb(state, playerId) {
  return state.bombs.some((bomb) => bomb.carrierId === playerId);
}

/**
 * Light a bomb for a new carrier with a fresh hidden fuse.
 * @param {object} state - The game state.
 * @param {object} bomb - The bomb slot to light.
 * @param {string} carrierId - The new carrier.
 * @param {object} ctx - The simulation context, with time and rng.
 * @param {boolean} announce - Whether to emit the fuse-start event now.
 * @returns {void}
 */
export function lightBomb(state, bomb, carrierId, ctx, announce) {
  const carrier = state.players.find((player) => player.id === carrierId);
  bomb.carrierId = carrierId;
  bomb.fuseTotal = ctx.rng.range(FUSE_MIN, FUSE_MAX);
  bomb.fuseEnd = ctx.time + bomb.fuseTotal;
  bomb.breakEnd = -1;
  bomb.lastFromId = null;
  bomb.passBlockedUntil = -1;
  bomb.urgentSent = false;
  if (carrier) {
    carrier.carrier = true;
  }
  if (announce) {
    ctx.emit('fuseStart', {
      bombId: bomb.id, playerId: carrierId,
      x: carrier ? carrier.x : 0, y: carrier ? carrier.y : 0,
    });
  }
}

/**
 * Create the starting bomb slots, one or two, and light them for random
 * distinct carriers among everyone still in.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context, with rng.
 * @returns {Array<object>} The bomb slots.
 */
export function createBombs(state, ctx) {
  const count = desiredBombs(aliveCount(state));
  const candidates = state.players.filter((player) => !player.out).map((player) => player.id);
  const bombs = [];
  for (let index = 0; index < count; index += 1) {
    const bomb = {
      id: index,
      carrierId: null,
      fuseTotal: 0,
      fuseEnd: -1,
      breakEnd: -1,
      lastFromId: null,
      passBlockedUntil: -1,
      urgentSent: false,
    };
    if (candidates.length > 0) {
      const pickIndex = Math.min(
        candidates.length - 1,
        Math.floor(ctx.rng.next() * candidates.length),
      );
      const carrierId = candidates.splice(pickIndex, 1)[0];
      lightBomb(state, bomb, carrierId, ctx, false);
    }
    bombs.push(bomb);
  }
  return bombs;
}

/**
 * Explode a bomb: its carrier is out, nearby players are pushed by a light
 * ring, and the bomb takes its break before it is lit again.
 * @param {object} state - The game state.
 * @param {object} bomb - The exploding bomb.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function explodeBomb(state, bomb, ctx) {
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const carrierId = bomb.carrierId;
  bomb.carrierId = null;
  bomb.fuseEnd = -1;
  bomb.breakEnd = ctx.time + BREAK_TIME;
  bomb.lastFromId = null;
  bomb.passBlockedUntil = -1;
  bomb.urgentSent = false;
  if (!carrier) {
    return;
  }
  carrier.carrier = false;
  carrier.out = true;
  carrier.outTick = ctx.tick;
  carrier.vx = 0;
  carrier.vy = 0;
  carrier.freezeTime = 0;
  carrier.dashTime = 0;

  for (const player of state.players) {
    if (player.out || player.id === carrierId) {
      continue;
    }
    let dx = player.x - carrier.x;
    let dy = player.y - carrier.y;
    const dist = Math.hypot(dx, dy);
    if (dist > KNOCKBACK_RADIUS || dist < 0.001) {
      continue;
    }
    dx /= dist;
    dy /= dist;
    const speed = KNOCKBACK_SPEED * (1 - (dist / KNOCKBACK_RADIUS) * 0.55);
    player.vx = dx * speed;
    player.vy = dy * speed;
  }

  ctx.emit('explode', {
    bombId: bomb.id, playerId: carrierId, x: carrier.x, y: carrier.y,
  });
  const name = playerName(ctx, carrierId);
  const text = ctx.rng.pick([
    `${name} held it too long.`,
    `Boom. ${name} is out.`,
    `${name} went out with a bang.`,
  ]);
  ctx.emit('feed', { text });
}

/**
 * Count the active bombs in play.
 * @param {object} state - The game state.
 * @returns {number} How many bombs have a carrier.
 */
function activeBombCount(state) {
  return state.bombs.filter((bomb) => bomb.carrierId).length;
}

/**
 * After a break, light the bomb again if the survivor count calls for it,
 * drop the slot when it does not, and pick a random carrier who is not
 * already carrying another bomb.
 * @param {object} state - The game state.
 * @param {object} bomb - The bomb whose break just ended.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the slot was dropped instead of relit.
 */
function relightAfterBreak(state, bomb, ctx) {
  const alive = aliveCount(state);
  if (alive < 2 || activeBombCount(state) >= desiredBombs(alive)) {
    return true;
  }
  const candidates = state.players
    .filter((player) => !player.out && !carriesBomb(state, player.id))
    .map((player) => player.id);
  if (candidates.length === 0) {
    return true;
  }
  lightBomb(state, bomb, ctx.rng.pick(candidates), ctx, true);
  return false;
}

/**
 * Try to pass one bomb to the nearest eligible player in touch range. A
 * frozen carrier cannot pass yet, and the previous carrier is blocked for
 * a short window so the bomb cannot ping-pong straight back.
 * @param {object} state - The game state.
 * @param {object} bomb - The bomb to pass.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function tryPass(state, bomb, ctx) {
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  if (!carrier || carrier.out || carrier.freezeTime > 0) {
    return;
  }
  let best = null;
  let bestDist = Infinity;
  for (const player of state.players) {
    if (player.out || player.id === carrier.id || player.carrier) {
      continue;
    }
    if (player.id === bomb.lastFromId && ctx.time < bomb.passBlockedUntil) {
      continue;
    }
    const dist = Math.hypot(player.x - carrier.x, player.y - carrier.y);
    if (dist <= TOUCH_DIST && dist < bestDist) {
      best = player;
      bestDist = dist;
    }
  }
  if (!best) {
    return;
  }
  const fromId = carrier.id;
  const late = bomb.fuseEnd - ctx.time <= LATE_WINDOW;
  carrier.carrier = false;
  carrier.passes += 1;
  if (late) {
    carrier.latePasses += 1;
  }
  best.carrier = true;
  best.freezeTime = FREEZE_TIME;
  bomb.carrierId = best.id;
  bomb.lastFromId = fromId;
  bomb.passBlockedUntil = ctx.time + PASS_BACK_BLOCK;
  ctx.emit('pass', {
    bombId: bomb.id, fromId, toId: best.id, x: best.x, y: best.y, late,
  });
  if (late) {
    const fromName = playerName(ctx, fromId);
    const toName = playerName(ctx, best.id);
    const text = ctx.rng.pick([
      `${fromName} dumped it on ${toName} at the last second.`,
      `${toName} caught it with no time to spare, thanks to ${fromName}.`,
      `Last-second pass from ${fromName} to ${toName}.`,
    ]);
    ctx.emit('feed', { text });
  }
}

/**
 * Advance every bomb by one tick: warn once when a fuse enters its last
 * 4 seconds, explode finished fuses, pass bombs on touch, and relight
 * bombs whose break has ended.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateBombs(state, ctx) {
  for (const bomb of state.bombs) {
    if (!bomb.carrierId) {
      continue;
    }
    if (!bomb.urgentSent && bomb.fuseEnd - ctx.time <= URGENT_WINDOW) {
      bomb.urgentSent = true;
      const carrier = state.players.find((player) => player.id === bomb.carrierId);
      ctx.emit('urgent', {
        bombId: bomb.id, playerId: bomb.carrierId,
        x: carrier ? carrier.x : 0, y: carrier ? carrier.y : 0,
      });
    }
    if (ctx.time >= bomb.fuseEnd) {
      explodeBomb(state, bomb, ctx);
    }
  }

  for (const bomb of state.bombs) {
    if (bomb.carrierId) {
      tryPass(state, bomb, ctx);
    }
  }

  const dropped = [];
  for (const bomb of state.bombs) {
    if (!bomb.carrierId && bomb.breakEnd >= 0 && ctx.time >= bomb.breakEnd) {
      if (relightAfterBreak(state, bomb, ctx)) {
        dropped.push(bomb.id);
      }
    }
  }
  if (dropped.length > 0) {
    state.bombs = state.bombs.filter((bomb) => !dropped.includes(bomb.id));
  }
}

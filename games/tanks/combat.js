// Knockouts, mines and explosions. One hit of any kind knocks a tank out.

import { playerName, statsFor } from './results.js';

export const MINE_RADIUS = 14;
export const MINE_ARM_SECONDS = 1;
export const MINE_BLAST_RADIUS = 95;
export const MAX_MINES_PER_PLAYER = 2;
export const MINE_COOLDOWN = 0.4;

/**
 * Feed line for a knockout.
 * @param {object} ctx - The simulation context.
 * @param {string} victimId - The knocked out player id.
 * @param {?string} byId - The credited player id, or null.
 * @param {string} cause - 'shell' or 'mine'.
 * @returns {string} The feed text.
 */
function knockoutFeed(ctx, victimId, byId, cause) {
  const victimName = playerName(ctx, victimId);
  if (!byId || byId === victimId) {
    if (cause === 'mine') {
      return ctx.rng.pick([
        `${victimName} found their own mine the hard way.`,
        `${victimName} drove over a mine and regretted it immediately.`,
      ]);
    }
    return ctx.rng.pick([
      `${victimName} drove into their own shell.`,
      `That shell came back faster than expected. ${victimName} should have moved.`,
    ]);
  }
  const attackerName = playerName(ctx, byId);
  if (cause === 'mine') {
    return ctx.rng.pick([
      `${attackerName} left a mine with ${victimName}'s name on it.`,
      `${victimName} met ${attackerName}'s mine up close.`,
    ]);
  }
  return ctx.rng.pick([
    `${attackerName} knocked ${victimName} out with a shell.`,
    `${victimName} drove into ${attackerName}'s shell.`,
    `${attackerName}'s shell found ${victimName} first.`,
  ]);
}

/**
 * Knock a tank out: credit the killer, update stats and emit events.
 * @param {object} state - The game state.
 * @param {object} victim - The tank being knocked out.
 * @param {?string} byId - The credited player id, or null for a self-hit.
 * @param {string} cause - 'shell' or 'mine'.
 * @param {number} x - Effect x.
 * @param {number} y - Effect y.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the tank was actually knocked out.
 */
export function knockOutTank(state, victim, byId, cause, x, y, ctx) {
  if (!victim || !victim.alive) {
    return false;
  }
  victim.alive = false;
  victim.out = true;
  victim.outTick = state.roundTick;
  victim.vx = 0;
  victim.vy = 0;

  const victimStats = statsFor(state, victim.id);
  victimStats.deaths += 1;
  const credited = byId && byId !== victim.id ? byId : null;
  if (credited && state.stats[credited]) {
    state.stats[credited].kos += 1;
    if (!state.roundKos) {
      state.roundKos = {};
    }
    state.roundKos[credited] = (state.roundKos[credited] || 0) + 1;
  }

  ctx.emit('hit', { playerId: victim.id, byId: credited, x, y, cause });
  ctx.emit('ko', { playerId: victim.id, byId: credited, x, y, cause });
  ctx.emit('feed', { text: knockoutFeed(ctx, victim.id, credited, cause) });
  return true;
}

/**
 * Count live mines owned by a player.
 * @param {object} state - The game state.
 * @param {string} ownerId - The owner player id.
 * @returns {number} The mine count.
 */
export function mineCountFor(state, ownerId) {
  let count = 0;
  for (const mine of state.mines || []) {
    if (mine.ownerId === ownerId) {
      count += 1;
    }
  }
  return count;
}

/**
 * Lay a mine at a tank when allowed by count and cooldown.
 * @param {object} state - The game state.
 * @param {object} tank - The tank laying the mine.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when a mine was laid.
 */
export function layMine(state, tank, ctx) {
  if (!tank || !tank.alive || tank.mineCd > 0) {
    return false;
  }
  if (mineCountFor(state, tank.id) >= MAX_MINES_PER_PLAYER) {
    return false;
  }
  const mine = {
    id: state.nextMineId,
    ownerId: tank.id,
    x: tank.x,
    y: tank.y,
    bornAt: state.roundTime,
  };
  state.nextMineId += 1;
  state.mines.push(mine);
  tank.mineCd = MINE_COOLDOWN;
  ctx.emit('mineLay', { playerId: tank.id, mineId: mine.id, x: mine.x, y: mine.y });
  return true;
}

/**
 * Detonate mines, chaining to nearby mines within the blast radius.
 * @param {object} state - The game state.
 * @param {Array<object>} initial - Mines to detonate first.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function detonateMines(state, initial, ctx) {
  const queue = (initial || []).slice();
  const queued = new Set(queue.map((mine) => mine.id));
  while (queue.length > 0) {
    const mine = queue.shift();
    const index = state.mines.findIndex((entry) => entry.id === mine.id);
    if (index < 0) {
      continue;
    }
    state.mines.splice(index, 1);
    ctx.emit('mineExplode', {
      mineId: mine.id, playerId: mine.ownerId, x: mine.x, y: mine.y,
    });

    // Every tank in the blast goes out, including the owner and teammates.
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      const dist = Math.hypot(tank.x - mine.x, tank.y - mine.y);
      if (dist <= MINE_BLAST_RADIUS + 26) {
        knockOutTank(state, tank, mine.ownerId, 'mine', tank.x, tank.y, ctx);
      }
    }

    for (const other of state.mines) {
      if (queued.has(other.id)) {
        continue;
      }
      const dist = Math.hypot(other.x - mine.x, other.y - mine.y);
      if (dist <= MINE_BLAST_RADIUS + MINE_RADIUS) {
        queued.add(other.id);
        queue.push(other);
      }
    }
  }
}

/**
 * Check armed mines against alive tanks and detonate touched ones.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateMineTouches(state, ctx) {
  const touched = [];
  for (const mine of state.mines) {
    if (state.roundTime - mine.bornAt < MINE_ARM_SECONDS) {
      continue;
    }
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      const dist = Math.hypot(tank.x - mine.x, tank.y - mine.y);
      if (dist <= MINE_RADIUS + 26) {
        touched.push(mine);
        break;
      }
    }
  }
  if (touched.length > 0) {
    touched.sort((a, b) => a.id - b.id);
    detonateMines(state, touched, ctx);
  }
}

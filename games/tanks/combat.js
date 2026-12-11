// Knockouts, mines and explosions. One hit of any kind knocks a tank out.

import { damageProp } from '../../src/props/index.js';
import { playerName, statsFor } from './results.js';
import { grantDrop, shieldActive } from './powerups.js';
import { TANK_RADIUS } from './movement.js';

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
  if (cause === 'shrink') {
    return `${victimName} got caught by the shrinking arena.`;
  }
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
  if (cause === 'shrink') {
    return `${victimName} got caught by the shrinking arena.`;
  }
  if (cause === 'barrel') {
    if (!byId || byId === victimId) {
      return `${victimName} stood next to a barrel at the wrong moment.`;
    }
    return ctx.rng.pick([
      `${playerName(ctx, byId)} blew up a barrel next to ${victimName}.`,
      `${victimName} met ${playerName(ctx, byId)}'s barrel up close.`,
    ]);
  }
  if (cause === 'missile') {
    return `${playerName(ctx, byId)}'s homing missile found ${victimName}.`;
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
  // A shield soaks one hit of any kind except the shrinking arena,
  // which is a place, not a hit. The shell or blast is spent either way.
  if (cause !== 'shrink' && shieldActive(victim, state.roundTime || 0)) {
    victim.shieldUp = false;
    const credited = byId && byId !== victim.id ? byId : null;
    ctx.emit('shieldHit', {
      playerId: victim.id, byId: credited, x, y, cause,
    });
    ctx.emit('feed', { text: `${playerName(ctx, victim.id)}'s shield took the hit.` });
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

    // The blast also sets off barrels and breaks crates nearby.
    if (!state.barrelLitBy) {
      state.barrelLitBy = {};
    }
    for (const prop of state.props || []) {
      if (prop.hidden) {
        continue;
      }
      const reach = Math.max(prop.r || 0, Math.max(prop.w || 0, prop.h || 0) / 2);
      if (Math.hypot(prop.x - mine.x, prop.y - mine.y) > MINE_BLAST_RADIUS + reach) {
        continue;
      }
      if (prop.type === 'barrel') {
        const wasFusing = Boolean(prop.fusing);
        damageProp(state.props, ctx, prop.id, 1, { bodyId: mine.ownerId, kind: 'mine' });
        if (!wasFusing && prop.fusing) {
          state.barrelLitBy[prop.id] = mine.ownerId;
        }
      } else if (prop.type === 'crate' || prop.type === 'glass') {
        const events = damageProp(state.props, ctx, prop.id, Infinity, {
          bodyId: mine.ownerId, kind: 'explosion',
        });
        for (const event of events) {
          if (event.type === 'break' && event.drop) {
            grantDrop(state, event.drop, event.x, event.y, ctx);
          }
        }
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

/**
 * React to props-library events the game owns: barrel explosions knock
 * tanks out (credited to whoever lit the fuse, chains included) and
 * broken crates may spill a power-up to the nearest tank. Other prop
 * events already reached clients through the library's own emit.
 * @param {object} state - The game state.
 * @param {Array<object>} events - Events returned by stepProps.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function processPropEvents(state, events, ctx) {
  if (!state.barrelLitBy) {
    state.barrelLitBy = {};
  }
  for (const event of events || []) {
    if (event.type === 'explode') {
      const credit = state.barrelLitBy[event.propId] || null;
      delete state.barrelLitBy[event.propId];
      const radius = typeof event.radius === 'number' ? event.radius : 175;
      // Barrels lit by this blast chain to whoever lit the first one.
      for (const prop of state.props || []) {
        if (prop.type !== 'barrel' || prop.hidden || !prop.fusing || prop.id === event.propId) {
          continue;
        }
        if (Math.hypot(prop.x - event.x, prop.y - event.y) <= radius + (prop.r || 0)
          && state.barrelLitBy[prop.id] === undefined) {
          state.barrelLitBy[prop.id] = credit;
        }
      }
      for (const tank of state.tanks || []) {
        if (!tank.alive) {
          continue;
        }
        if (Math.hypot(tank.x - event.x, tank.y - event.y) <= radius + TANK_RADIUS) {
          knockOutTank(state, tank, credit, 'barrel', tank.x, tank.y, ctx);
        }
      }
    } else if (event.type === 'break' && event.drop) {
      grantDrop(state, event.drop, event.x, event.y, ctx);
    } else if (event.type === 'propHit' && event.kind === 'hit' && event.bodyId) {
      const prop = (state.props || []).find((entry) => entry.id === event.propId);
      if (prop && prop.type === 'barrel' && prop.fusing) {
        state.barrelLitBy[prop.id] = event.bodyId;
      }
    }
  }
}

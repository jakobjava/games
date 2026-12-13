// Damage, knockouts, mines and explosions. Tanks have three hit
// points: a shell takes one, a mine or barrel blast takes two. A
// landed hit knocks the tank back and protects it for a short beat,
// a shield power-up soaks one hit whole, and the shrinking arena
// still takes a tank out outright.

import { damageProp } from '../../src/props/index.js';
import { playerName, statsFor } from './results.js';
import { grantDrop, shieldActive } from './powerups.js';
import { MAX_TANK_HP, TANK_RADIUS } from './movement.js';

export const MINE_RADIUS = 14;
// Seconds after laying during which the owner's own tank cannot set the
// mine off. Any other tank driving over a mine sets it off at once, at
// any age, so the grace only protects the tank that just laid it while
// it drives clear.
export const MINE_ARM_SECONDS = 0.6;
export const MINE_BLAST_RADIUS = 95;
export const MAX_MINES_PER_PLAYER = 2;
export const MINE_COOLDOWN = 2.5;
export const SHELL_DAMAGE = 1;
export const MINE_DAMAGE = 2;
export const BARREL_DAMAGE = 2;
export const HIT_INVULN_SECONDS = 0.6;
export const SPAWN_SHIELD_SECONDS = 2;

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
 * Seconds of spawn-shield protection left on a tank at a round time.
 * @param {object} tank - The tank.
 * @param {number} now - Current round time.
 * @returns {number} Seconds remaining, 0 when unprotected.
 */
export function spawnShieldLeft(tank, now) {
  if (!tank || typeof tank.spawnShieldUntil !== 'number') {
    return 0;
  }
  return Math.max(0, tank.spawnShieldUntil - now);
}

/**
 * Seconds of post-hit invulnerability left on a tank at a round time.
 * @param {object} tank - The tank.
 * @param {number} now - Current round time.
 * @returns {number} Seconds remaining, 0 when vulnerable.
 */
export function invulnerableLeft(tank, now) {
  if (!tank || typeof tank.invulnerableUntil !== 'number') {
    return 0;
  }
  return Math.max(0, tank.invulnerableUntil - now);
}

/**
 * Apply damage to a tank: invulnerability and the spawn shield block
 * the hit whole, a shield power-up soaks one hit, otherwise the tank
 * loses hit points, is knocked back and blinks briefly. At zero hit
 * points the tank is knocked out. The shrinking arena ('shrink')
 * bypasses every protection, as it did before hit points existed.
 * @param {object} state - The game state.
 * @param {object} victim - The tank being hit.
 * @param {?string} byId - The credited player id, or null for a self-hit.
 * @param {string} cause - 'shell', 'missile', 'mine', 'barrel' or 'shrink'.
 * @param {number} x - Effect x.
 * @param {number} y - Effect y.
 * @param {object} ctx - The simulation context.
 * @param {object} [opts] - {damage, kx, ky} hit points and knockback velocity.
 * @returns {boolean} True when the tank was knocked out.
 */
export function damageTank(state, victim, byId, cause, x, y, ctx, opts = {}) {
  if (!victim || !victim.alive) {
    return false;
  }
  // A shell or missile never hurts the tank that fired it (mines and
  // barrel blasts still can: those are places, not shots aimed by hand).
  // Shell flight already lets shots pass through the shooter; this guard
  // keeps any other caller honest too.
  if (byId && byId === victim.id && (cause === 'shell' || cause === 'missile')) {
    return false;
  }
  const now = state.roundTime || 0;
  const credited = byId && byId !== victim.id ? byId : null;
  const knockKx = typeof opts.kx === 'number' ? opts.kx : 0;
  const knockKy = typeof opts.ky === 'number' ? opts.ky : 0;
  if (cause !== 'shrink') {
    if (spawnShieldLeft(victim, now) > 0 || invulnerableLeft(victim, now) > 0) {
      ctx.emit('blocked', {
        playerId: victim.id, byId: credited, x, y, cause,
        hp: typeof victim.hp === 'number' ? victim.hp : MAX_TANK_HP,
      });
      return false;
    }
    // A shield soaks one hit of any kind except the shrinking arena,
    // which is a place, not a hit. The shell or blast is spent either way.
    if (shieldActive(victim, now)) {
      victim.shieldUp = false;
      victim.vx = (victim.vx || 0) + knockKx * 0.5;
      victim.vy = (victim.vy || 0) + knockKy * 0.5;
      ctx.emit('shieldHit', {
        playerId: victim.id, byId: credited, x, y, cause,
      });
      ctx.emit('feed', { text: `${playerName(ctx, victim.id)}'s shield took the hit.` });
      return false;
    }
  }
  const damage = cause === 'shrink'
    ? MAX_TANK_HP + 1
    : (typeof opts.damage === 'number' ? opts.damage : SHELL_DAMAGE);
  const hpBefore = typeof victim.hp === 'number' ? victim.hp : MAX_TANK_HP;
  victim.hp = Math.max(0, hpBefore - damage);
  victim.invulnerableUntil = now + HIT_INVULN_SECONDS;
  victim.vx = (victim.vx || 0) + knockKx;
  victim.vy = (victim.vy || 0) + knockKy;
  ctx.emit('hit', {
    playerId: victim.id, byId: credited, x, y, cause, damage, hp: victim.hp,
  });
  if (victim.hp > 0) {
    return false;
  }
  victim.alive = false;
  victim.out = true;
  victim.outTick = state.roundTick;
  victim.vx = 0;
  victim.vy = 0;

  const victimStats = statsFor(state, victim.id);
  victimStats.deaths += 1;
  if (credited && state.stats[credited]) {
    state.stats[credited].kos += 1;
    if (!state.roundKos) {
      state.roundKos = {};
    }
    state.roundKos[credited] = (state.roundKos[credited] || 0) + 1;
  }

  ctx.emit('ko', { playerId: victim.id, byId: credited, x, y, cause });
  ctx.emit('feed', { text: knockoutFeed(ctx, victim.id, credited, cause) });
  return true;
}

/**
 * Knock a tank out outright (the shrinking arena): credit the killer,
 * update stats and emit events.
 * @param {object} state - The game state.
 * @param {object} victim - The tank being knocked out.
 * @param {?string} byId - The credited player id, or null for a self-hit.
 * @param {string} cause - 'shrink'.
 * @param {number} x - Effect x.
 * @param {number} y - Effect y.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the tank was actually knocked out.
 */
export function knockOutTank(state, victim, byId, cause, x, y, ctx) {
  return damageTank(state, victim, byId, cause, x, y, ctx, { damage: MAX_TANK_HP + 1 });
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

    // Every tank in the blast takes mine damage, including the owner
    // and teammates, knocked away from the mine.
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      const dist = Math.hypot(tank.x - mine.x, tank.y - mine.y);
      if (dist <= MINE_BLAST_RADIUS + 26) {
        const ux = dist > 1 ? (tank.x - mine.x) / dist : 1;
        const uy = dist > 1 ? (tank.y - mine.y) / dist : 0;
        damageTank(state, tank, mine.ownerId, 'mine', tank.x, tank.y, ctx, {
          damage: MINE_DAMAGE, kx: ux * 340, ky: uy * 340,
        });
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
 * Detonate mines driven over this tick. Any tank except the owner
 * within the short arming grace sets a mine off the moment it touches
 * it, at any age; the owner is safe only during that grace.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateMineTouches(state, ctx) {
  const touched = [];
  for (const mine of state.mines) {
    const age = state.roundTime - mine.bornAt;
    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      if (tank.id === mine.ownerId && age < MINE_ARM_SECONDS) {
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
        const dist = Math.hypot(tank.x - event.x, tank.y - event.y);
        if (dist <= radius + TANK_RADIUS) {
          const ux = dist > 1 ? (tank.x - event.x) / dist : 1;
          const uy = dist > 1 ? (tank.y - event.y) / dist : 0;
          damageTank(state, tank, credit, 'barrel', tank.x, tank.y, ctx, {
            damage: BARREL_DAMAGE, kx: ux * 380, ky: uy * 380,
          });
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

import { MAIN_WEAPONS, OVERCHARGE_DAMAGE_MUL, WEAPONS } from './weapons.js';

export const MAX_HP = 100;
export const REGEN_DELAY = 4;
export const REGEN_RATE = 15;
export const RESPAWN_TIME = 2.5;
export const PROTECTION_TIME = 1.5;
export const PACK_HEAL = 50;
export const PACK_RESPAWN_TIME = 20;
export const FFA_LIMIT = 20;
export const SHOWDOWN_LIMIT = 7;
export const TEAM_LIMIT = 40;
export const FFA_TIME_LIMIT = 360;
export const TEAM_TIME_LIMIT = 480;

/**
 * Knockout target and time limit for a round.
 * @param {object} ctx - The simulation context (mode and players).
 * @returns {{scoreLimit: number, timeLimit: number}} The limits.
 */
export function limitsFor(ctx) {
  if (ctx && ctx.mode === 'teams') {
    return { scoreLimit: TEAM_LIMIT, timeLimit: TEAM_TIME_LIMIT };
  }
  const count = ctx && ctx.players ? ctx.players.length : 8;
  return {
    scoreLimit: count === 2 ? SHOWDOWN_LIMIT : FFA_LIMIT,
    timeLimit: FFA_TIME_LIMIT,
  };
}

/**
 * Look up a display name for a player id.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The player id.
 * @returns {string} The name, or the id when unknown.
 */
export function playerName(ctx, id) {
  const info = (ctx.players || []).find((player) => player.id === id);
  return info ? info.name : id;
}

/**
 * Whether two players are opponents (not the same person or team).
 * @param {object} first - First player state.
 * @param {object} second - Second player state.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when they may damage each other.
 */
export function isOpponent(first, second, ctx) {
  if (!first || !second || first.id === second.id) return false;
  if (ctx.mode === 'teams' && first.team !== null && first.team !== undefined
    && first.team === second.team) {
    return false;
  }
  return true;
}

/**
 * Team knockouts for every team, from member scores.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} Map of team id to knockout count.
 */
export function teamScores(state, ctx) {
  const scores = {};
  for (const team of ctx.teams || []) {
    scores[team.id] = 0;
  }
  const byId = {};
  for (const player of state.players) byId[player.id] = player;
  for (const team of ctx.teams || []) {
    for (const id of team.members) {
      if (byId[id]) scores[team.id] += byId[id].kos || 0;
    }
  }
  return scores;
}

/**
 * Whether the round has reached a score or time limit.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the round is over.
 */
export function isRoundOver(state, ctx) {
  const scoreLimit = state.scoreLimit || limitsFor(ctx).scoreLimit;
  const timeLimit = state.timeLimit || limitsFor(ctx).timeLimit;
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : (state.time || 0);
  if (time >= timeLimit) return true;
  if (ctx.mode === 'teams') {
    const scores = teamScores(state, ctx);
    return Object.values(scores).some((score) => score >= scoreLimit);
  }
  return state.players.some((player) => (player.kos || 0) >= scoreLimit);
}

/**
 * Knock a player out: credit the attacker, start the respawn timer and
 * announce it. The victim's streak ends; the attacker's grows.
 * @param {object} state - The game state.
 * @param {object} victim - The player who was knocked out.
 * @param {?object} attacker - The credited player, or null for a fall.
 * @param {object} ctx - The simulation context.
 * @param {string} weaponId - The blaster id, or 'fall'.
 * @param {boolean} [isHead=false] - True for a headshot knockout.
 * @returns {void}
 */
export function knockOut(state, victim, attacker, ctx, weaponId, isHead = false) {
  if (!victim || !victim.alive) return;
  victim.alive = false;
  victim.hp = 0;
  victim.respawnTimer = RESPAWN_TIME;
  victim.vel = { x: 0, y: 0, z: 0 };
  victim.charging = false;
  victim.chargeTime = 0;
  victim.reloadTimer = 0;
  victim.overcharge = 0;
  victim.deaths += 1;
  victim.streak = 0;

  let credited = null;
  if (attacker && attacker.id !== victim.id && isOpponent(attacker, victim, ctx)) {
    credited = attacker;
    credited.kos += 1;
    credited.streak += 1;
    credited.bestStreak = Math.max(credited.bestStreak || 0, credited.streak);
    if (weaponId === 'longshot' && isHead) {
      credited.longshotHeadshots += 1;
    }
  }

  // Remembered for the finale kill cam (see game.js).
  state.lastKo = {
    victimId: victim.id,
    attackerId: credited ? credited.id : null,
    weapon: weaponId,
    headshot: Boolean(isHead),
    x: victim.pos.x,
    y: victim.pos.y,
    z: victim.pos.z,
  };
  ctx.emit('ko', {
    playerId: victim.id,
    byId: credited ? credited.id : null,
    byName: credited ? playerName(ctx, credited.id) : null,
    remainingHp: credited ? Math.round(credited.hp) : 0,
    weapon: weaponId,
    headshot: Boolean(isHead),
    x: victim.pos.x,
    y: victim.pos.y,
    z: victim.pos.z,
  });

  const victimName = playerName(ctx, victim.id);
  let text;
  if (credited) {
    const attackerName = playerName(ctx, credited.id);
    const label = (WEAPONS[weaponId] && WEAPONS[weaponId].label) || 'a blaster';
    if (weaponId === 'barrel') {
      text = `${attackerName} popped ${victimName} with an explosive barrel.`;
    } else if (label === 'Longshot' && isHead) {
      text = `${attackerName} popped ${victimName} with a Longshot headshot.`;
    } else {
      text = `${attackerName} popped ${victimName} with a ${label}.`;
    }
  } else if (weaponId === 'fall') {
    text = `${victimName} fell out of the arena.`;
  } else {
    text = `${victimName} got popped.`;
  }
  ctx.emit('feed', { text });
}

/**
 * Apply damage to a victim, respecting spawn protection. Knockouts go
 * through knockOut. Used by combat for every pellet.
 * @param {object} state - The game state.
 * @param {object} victim - The player taking damage.
 * @param {?object} attacker - The shooting player, or null.
 * @param {number} amount - Damage before health rules.
 * @param {object} ctx - The simulation context.
 * @param {string} weaponId - The blaster id.
 * @param {boolean} [isHead=false] - True for a headshot.
 * @param {object} [hitPoint] - Where the hit landed, for effects.
 * @returns {boolean} True when damage was dealt.
 */
export function applyDamage(state, victim, attacker, amount, ctx, weaponId, isHead = false, hitPoint = null) {
  if (!victim || !victim.alive || (victim.protection || 0) > 0) {
    return false;
  }
  if (attacker && !isOpponent(attacker, victim, ctx)) {
    return false;
  }
  if (attacker && (attacker.overcharge || 0) > 0) {
    amount *= OVERCHARGE_DAMAGE_MUL;
  }
  victim.hp = Math.max(0, victim.hp - amount);
  victim.lastDamageAt = ctx.time;
  victim.lastHitBy = attacker ? attacker.id : null;
  ctx.emit(isHead ? 'headshot' : 'hit', {
    playerId: victim.id,
    byId: attacker ? attacker.id : null,
    weapon: weaponId,
    damage: Math.round(amount * 10) / 10,
    headshot: Boolean(isHead),
    x: hitPoint ? hitPoint.x : victim.pos.x,
    y: hitPoint ? hitPoint.y : victim.pos.y,
    z: hitPoint ? hitPoint.z : victim.pos.z,
  });
  if (victim.hp <= 0) {
    knockOut(state, victim, attacker, ctx, weaponId, isHead);
  }
  return true;
}

/**
 * Change the pending loadout while a player is dead. A/D (move.x) steps
 * through the three cards on each fresh push past the halfway point; the
 * choice locks in on respawn.
 * @param {object} player - The dead player.
 * @param {object} input - The player's input this tick.
 * @returns {void}
 */
export function updateLoadout(player, input) {
  const moveX = input && input.move && typeof input.move.x === 'number' ? input.move.x : 0;
  const prev = typeof player.lastMoveX === 'number' ? player.lastMoveX : 0;
  let step = 0;
  if (moveX < -0.5 && prev >= -0.5) step = -1;
  if (moveX > 0.5 && prev <= 0.5) step = 1;
  player.lastMoveX = moveX;
  if (step === 0) return;
  const index = MAIN_WEAPONS.indexOf(player.loadout);
  const next = (index + step + MAIN_WEAPONS.length) % MAIN_WEAPONS.length;
  player.loadout = MAIN_WEAPONS[next >= 0 ? next : 0];
}

/**
 * Pick the spawn point furthest from living enemies (ties keep map order).
 * @param {object} state - The game state.
 * @param {object} player - The player respawning.
 * @param {object} map - The map definition.
 * @param {object} ctx - The simulation context.
 * @returns {object} The spawn point {x, y, z}.
 */
export function pickSpawn(state, player, map, ctx) {
  let best = map.spawns[0];
  let bestScore = -Infinity;
  for (const spawn of map.spawns) {
    let nearest = Infinity;
    for (const other of state.players) {
      if (other.id === player.id || !other.alive) continue;
      if (!isOpponent(player, other, ctx)) continue;
      const dist = Math.hypot(other.pos.x - spawn.x, other.pos.y - spawn.y, other.pos.z - spawn.z);
      if (dist < nearest) nearest = dist;
    }
    if (nearest > bestScore) {
      bestScore = nearest;
      best = spawn;
    }
  }
  return best;
}

/**
 * Advance respawn timers and bring players back at a safe spawn point.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {object} map - The map definition.
 * @param {Function} resetWeaponsFn - Resets a player's blasters on respawn.
 * @returns {void}
 */
export function updateRespawns(state, ctx, map, resetWeaponsFn) {
  for (const player of state.players) {
    if (player.alive) continue;
    player.respawnTimer = Math.max(0, (player.respawnTimer || 0) - ctx.dt);
    if (player.respawnTimer > 0) continue;
    const spawn = pickSpawn(state, player, map, ctx);
    player.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    player.vel = { x: 0, y: 0, z: 0 };
    player.grounded = true;
    player.hp = MAX_HP;
    player.alive = true;
    player.protection = PROTECTION_TIME;
    player.lastDamageAt = -100;
    player.crouch = false;
    player.sliding = false;
    player.slideTime = 0;
    player.slideJump = false;
    player.sprinting = false;
    player.overcharge = 0;
    player.padCooldown = 0;
    const dx = 0 - spawn.x;
    const dz = 0 - spawn.z;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = 0;
    resetWeaponsFn(player);
    ctx.emit('respawn', {
      playerId: player.id, x: spawn.x, y: spawn.y, z: spawn.z,
    });
  }
}

/**
 * Tick spawn protection, health regeneration and pack timers.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateHealth(state, ctx) {
  for (const player of state.players) {
    if ((player.protection || 0) > 0) {
      player.protection = Math.max(0, player.protection - ctx.dt);
    }
    if ((player.overcharge || 0) > 0) {
      player.overcharge = Math.max(0, player.overcharge - ctx.dt);
    }
    if (!player.alive) continue;
    if (player.hp < MAX_HP && ctx.time - (player.lastDamageAt ?? -100) >= REGEN_DELAY) {
      player.hp = Math.min(MAX_HP, player.hp + REGEN_RATE * ctx.dt);
    }
  }
  for (const pack of state.packs || []) {
    if (pack.active) continue;
    pack.timer = Math.max(0, pack.timer - ctx.dt);
    if (pack.timer <= 0) {
      pack.active = true;
    }
  }
  // Placed bounce pads expire after their lifetime.
  for (const pad of state.pads) {
    pad.life -= ctx.dt;
  }
  state.pads = state.pads.filter((pad) => pad.life > 0);
}

/**
 * Pick up health packs: +50 HP, back after PACK_RESPAWN_TIME seconds.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updatePacks(state, ctx) {
  for (const player of state.players) {
    if (!player.alive || player.hp >= MAX_HP) continue;
    for (const pack of state.packs || []) {
      if (!pack.active) continue;
      const dx = player.pos.x - pack.x;
      const dz = player.pos.z - pack.z;
      if (dx * dx + dz * dz > 1.1 * 1.1) continue;
      if (Math.abs(player.pos.y - pack.y) > 1.2) continue;
      player.hp = Math.min(MAX_HP, player.hp + PACK_HEAL);
      pack.active = false;
      pack.timer = PACK_RESPAWN_TIME;
      ctx.emit('pickup', {
        playerId: player.id, packId: pack.id, hp: Math.round(player.hp),
        x: pack.x, y: pack.y, z: pack.z,
      });
      break;
    }
  }
}

/**
 * Knock out anyone who fell below the arena.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {number} killY - Feet height counted as falling out.
 * @returns {void}
 */
export function updateFalls(state, ctx, killY) {
  for (const player of state.players) {
    if (player.alive && player.pos.y < killY) {
      knockOut(state, player, null, ctx, 'fall', false);
    }
  }
}


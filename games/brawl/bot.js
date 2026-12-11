import { wrapAngle } from '../../src/engine/math.js';
import { CENTER_X, CENTER_Y, isEdgeTile, isTileGround, tileAtPoint } from './island.js';
import { ATTACK_HALF_ANGLE, ATTACK_RANGE } from './combat.js';

const DEG = Math.PI / 180;

const SETTINGS = {
  easy: {
    delayTicks: 27, aimError: 25 * DEG, speed: 0.82, edgeChance: 0.5,
    blockChance: 0.4, dashChance: 0.25, chargeMin: 0.55, chargeMax: 0.7,
    focusBonus: 0, retreatRadius: 100000, edgeLook: 70, recoverSpeed: 100000,
  },
  normal: {
    delayTicks: 17, aimError: 12 * DEG, speed: 0.92, edgeChance: 1,
    blockChance: 0.75, dashChance: 0.55, chargeMin: 0.65, chargeMax: 0.95,
    focusBonus: 80, retreatRadius: 400, edgeLook: 85, recoverSpeed: 220,
  },
  hard: {
    delayTicks: 10, aimError: 5 * DEG, speed: 1, edgeChance: 1,
    blockChance: 1, dashChance: 0.85, chargeMin: 0.7, chargeMax: 1.0,
    focusBonus: 40, retreatRadius: 330, edgeLook: 135, recoverSpeed: 130,
  },
};

/**
 * Pick the bot settings for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} The settings row.
 */
function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Whether a player can be targeted by this bot.
 * @param {object} me - The bot player.
 * @param {object} other - The candidate target.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True for a living opponent.
 */
function isTargetable(me, other, ctx) {
  if (!other || other.id === me.id || other.out || other.falling) {
    return false;
  }
  if (ctx.mode === 'teams' && me.team !== null && me.team !== undefined && other.team === me.team) {
    return false;
  }
  return true;
}

/**
 * Choose a target: nearest, or high damage weighted on hard.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The simulation context.
 * @param {string} difficulty - The bot difficulty.
 * @param {object} memory - The bot's private memory, for target stickiness.
 * @param {object} settings - The difficulty settings.
 * @returns {?object} The chosen target player, or null.
 */
function pickTarget(state, me, ctx, difficulty, memory, settings) {
  const candidates = [];
  for (const other of state.players) {
    if (isTargetable(me, other, ctx)) {
      candidates.push({ player: other, dist: Math.hypot(other.x - me.x, other.y - me.y) });
    }
  }
  if (candidates.length === 0) {
    return null;
  }
  candidates.sort((a, b) => a.dist - b.dist);
  if (difficulty === 'hard') {
    // Prefer high damage, but only among the nearest few opponents, so the
    // bot does not chase a badly hurt player across the island to an edge.
    let best = null;
    let bestDamage = -Infinity;
    for (const candidate of candidates.slice(0, 3)) {
      const bonus = memory.targetId === candidate.player.id ? settings.focusBonus : 0;
      const effectiveDamage = candidate.player.damage + bonus;
      if (effectiveDamage > bestDamage) {
        bestDamage = effectiveDamage;
        best = candidate.player;
      }
    }
    return best;
  }
  let best = null;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    let score = -candidate.dist;
    if (memory.targetId === candidate.player.id) {
      score += settings.focusBonus;
    }
    if (score > bestScore) {
      bestScore = score;
      best = candidate.player;
    }
  }
  return best;
}

/**
 * Find a safe standing point away from a cracking tile, toward the center.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @returns {{x: number, y: number}} A point over an intact tile if one is found.
 */
function safePoint(state, me) {
  const toCenter = Math.atan2(CENTER_Y - me.y, CENTER_X - me.x);
  const angles = [0, -0.6, 0.6, -1.2, 1.2];
  for (const dist of [110, 170, 240]) {
    for (const bend of angles) {
      const x = me.x + Math.cos(toCenter + bend) * dist;
      const y = me.y + Math.sin(toCenter + bend) * dist;
      const tile = tileAtPoint(state.tiles, x, y);
      if (tile && tile.state === 'i') {
        return { x, y };
      }
    }
  }
  return {
    x: me.x + Math.cos(toCenter) * 170,
    y: me.y + Math.sin(toCenter) * 170,
  };
}

/**
 * Refresh the bot's snapshot decisions (target, aim point, intent).
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot's private memory.
 * @returns {void}
 */
function decide(state, me, ctx, settings, memory) {
  const ringScale = (typeof state.ringRadius === 'number' ? state.ringRadius : 5) / 5;
  const difficulty = memory.difficulty || 'normal';
  memory.edgeCareful = ctx.rng.chance(settings.edgeChance);
  memory.dashNow = false;
  memory.intent = 'fight';

  const myTile = tileAtPoint(state.tiles, me.x, me.y);
  const target = pickTarget(state, me, ctx, difficulty, memory, settings);
  memory.targetId = target ? target.id : null;

  const aimAt = (point) => {
    const base = Math.atan2(point.y - me.y, point.x - me.x);
    const dist = Math.hypot(point.x - me.x, point.y - me.y);
    const errAngle = base + ctx.rng.range(-settings.aimError, settings.aimError);
    memory.aimX = me.x + Math.cos(errAngle) * Math.max(dist, 1);
    memory.aimY = me.y + Math.sin(errAngle) * Math.max(dist, 1);
  };

  if (myTile && myTile.state === 'c') {
    const safe = safePoint(state, me);
    memory.destX = safe.x;
    memory.destY = safe.y;
    memory.intent = 'escape';
    if ((me.dashCooldown || 0) <= 0) {
      memory.dashNow = true;
    }
    const towards = Math.atan2(safe.y - me.y, safe.x - me.x);
    memory.aimX = me.x + Math.cos(towards) * 120;
    memory.aimY = me.y + Math.sin(towards) * 120;
    return;
  }

  const radialX = me.x - CENTER_X;
  const radialY = me.y - CENTER_Y;
  const radialLen = Math.hypot(radialX, radialY);
  if (radialLen > 300 * ringScale && radialLen > 0) {
    const outwardSpeed = (me.vx * radialX + me.vy * radialY) / radialLen;
    if (outwardSpeed > 170 && ctx.rng.chance(settings.dashChance)) {
      memory.intent = 'recover';
      memory.destX = CENTER_X;
      memory.destY = CENTER_Y;
      memory.dashNow = (me.dashCooldown || 0) <= 0;
      aimAt({ x: CENTER_X, y: CENTER_Y });
      return;
    }
  }

  if (!target) {
    memory.intent = 'center';
    memory.destX = CENTER_X;
    memory.destY = CENTER_Y;
    aimAt({ x: CENTER_X, y: CENTER_Y });
    return;
  }

  memory.targetX = target.x;
  memory.targetY = target.y;
  aimAt(target);

  const dx = target.x - me.x;
  const dy = target.y - me.y;
  const dist = Math.hypot(dx, dy);
  const dirX = dist > 0.001 ? dx / dist : Math.cos(me.facing);
  const dirY = dist > 0.001 ? dy / dist : Math.sin(me.facing);
  memory.destX = target.x - dirX * 55;
  memory.destY = target.y - dirY * 55;

  const angleToTarget = Math.atan2(dy, dx);
  const facingOk = Math.abs(wrapAngle(angleToTarget - me.facing)) <= ATTACK_HALF_ANGLE;
  const enemyFacingMe = Math.abs(wrapAngle(Math.atan2(me.y - target.y, me.x - target.x) - target.facing)) < 0.9;

  if (target.charging && dist < 190 && enemyFacingMe && ctx.rng.chance(settings.blockChance)) {
    memory.intent = 'block';
    return;
  }

  if (dist <= ATTACK_RANGE + 15 && facingOk) {
    const targetTile = tileAtPoint(state.tiles, target.x, target.y);
    const nearEdge = isEdgeTile(state.tiles, targetTile)
      || Math.hypot(target.x - CENTER_X, target.y - CENTER_Y) > 350 * ringScale;
    const wantSmash = target.stunTime > 0 || nearEdge
      || (difficulty === 'hard' && target.damage > 140 && ctx.rng.chance(0.5));
    if (wantSmash) {
      const seconds = ctx.rng.range(settings.chargeMin, settings.chargeMax);
      memory.mode = 'charging';
      memory.releaseTick = ctx.tick + Math.max(1, Math.round(seconds * 60));
      memory.intent = 'charge';
      return;
    }
    if ((me.attackCooldown || 0) <= 0) {
      memory.mode = 'jabTap';
      memory.intent = 'jab';
      return;
    }
  }

  if (dist > 170 && dist < 340 && (me.dashCooldown || 0) <= 0 && ctx.rng.chance(settings.dashChance)) {
    memory.dashNow = true;
  }
}

/**
 * Steer a move vector toward a destination, dodging edges when careful.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} memory - The bot's private memory.
 * @param {object} settings - The difficulty settings.
 * @returns {{x: number, y: number}} The move vector.
 */
function steer(state, me, memory, settings) {
  const ringScale = (typeof state.ringRadius === 'number' ? state.ringRadius : 5) / 5;
  const destX = typeof memory.destX === 'number' ? memory.destX : CENTER_X;
  const destY = typeof memory.destY === 'number' ? memory.destY : CENTER_Y;
  let dx = destX - me.x;
  let dy = destY - me.y;
  const len = Math.hypot(dx, dy);
  if (len <= 6) {
    return { x: 0, y: 0 };
  }
  dx /= len;
  dy /= len;

  // Knockback carrying the bot outward: steer back to the center first.
  const radialX = me.x - CENTER_X;
  const radialY = me.y - CENTER_Y;
  const radialLen = Math.hypot(radialX, radialY);
  const retreatRadius = settings.retreatRadius >= 100000
    ? settings.retreatRadius
    : settings.retreatRadius * ringScale - Math.min(150 * ringScale, me.damage * 0.6);
  if (radialLen > retreatRadius) {
    return {
      x: (-radialX / radialLen) * settings.speed,
      y: (-radialY / radialLen) * settings.speed,
    };
  }
  if (radialLen > 1) {
    const outX = radialX / radialLen;
    const outY = radialY / radialLen;
    const outwardSpeed = me.vx * outX + me.vy * outY;
    if (outwardSpeed > settings.recoverSpeed) {
      dx = dx * 0.25 - outX;
      dy = dy * 0.25 - outY;
      const blendLen = Math.hypot(dx, dy) || 1;
      dx /= blendLen;
      dy /= blendLen;
      return { x: dx * settings.speed, y: dy * settings.speed };
    }
  }

  if (memory.edgeCareful !== false) {
    const aheadX = me.x + dx * settings.edgeLook;
    const aheadY = me.y + dy * settings.edgeLook;
    const aheadTile = tileAtPoint(state.tiles, aheadX, aheadY);
    if (!isTileGround(aheadTile) || aheadTile.state === 'c') {
      const toCenterX = CENTER_X - me.x;
      const toCenterY = CENTER_Y - me.y;
      const centerLen = Math.hypot(toCenterX, toCenterY) || 1;
      dx = dx * 0.2 + (toCenterX / centerLen);
      dy = dy * 0.2 + (toCenterY / centerLen);
      const blendLen = Math.hypot(dx, dy) || 1;
      dx /= blendLen;
      dy /= blendLen;
    }
  }

  return { x: dx * settings.speed, y: dy * settings.speed };
}

/**
 * Produce one bot input, honoring reaction delay through stored decisions.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) {
    return { move: { x: 0, y: 0 } };
  }
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || {};
  memory.difficulty = difficulty;

  const storedAim = () => ({
    x: typeof memory.aimX === 'number' ? memory.aimX : me.x + Math.cos(me.facing) * 100,
    y: typeof memory.aimY === 'number' ? memory.aimY : me.y + Math.sin(me.facing) * 100,
  });

  if (me.out || me.falling) {
    memory.mode = null;
    return { move: { x: 0, y: 0 }, aim: { x: me.x, y: me.y } };
  }

  if (memory.mode === 'jabTap') {
    memory.mode = null;
    return { move: { x: 0, y: 0 }, aim: storedAim() };
  }

  if (memory.mode === 'charging') {
    if ((me.stunTime || 0) > 0) {
      memory.mode = null;
    } else if (ctx.tick >= memory.releaseTick) {
      memory.mode = null;
      return { move: { x: 0, y: 0 }, aim: storedAim() };
    } else {
      if (ctx.tick >= (memory.nextThinkTick || 0)) {
        const target = state.players.find((player) => player.id === memory.targetId);
        if (target && !target.out && !target.falling) {
          const base = Math.atan2(target.y - me.y, target.x - me.x);
          const dist = Math.hypot(target.x - me.x, target.y - me.y);
          const errAngle = base + ctx.rng.range(-settings.aimError, settings.aimError);
          memory.aimX = me.x + Math.cos(errAngle) * Math.max(dist, 1);
          memory.aimY = me.y + Math.sin(errAngle) * Math.max(dist, 1);
        }
        memory.nextThinkTick = ctx.tick + settings.delayTicks;
      }
      return { move: { x: 0, y: 0 }, aim: storedAim(), down: { primary: true } };
    }
  }

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decide(state, me, ctx, settings, memory);
    memory.nextThinkTick = ctx.tick + settings.delayTicks;
    if (memory.mode === 'charging') {
      return { move: { x: 0, y: 0 }, aim: storedAim(), down: { primary: true } };
    }
    if (memory.mode === 'jabTap') {
      return { move: { x: 0, y: 0 }, aim: storedAim(), down: { primary: true } };
    }
  }

  if (memory.intent === 'block' && (me.blockMeter === undefined || me.blockMeter > 0.15)) {
    return { move: { x: 0, y: 0 }, aim: storedAim(), down: { secondary: true } };
  }

  const input = { move: steer(state, me, memory, settings), aim: storedAim() };
  if (memory.dashNow) {
    memory.dashNow = false;
    input.down = { dash: true };
    input.pressed = { dash: true };
  }
  return input;
}

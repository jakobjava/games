import { clamp, lerp, wrapAngle } from '../../src/engine/math.js';
import { PLAYER_RADIUS } from './movement.js';

export const JAB_DAMAGE = 6;
export const JAB_KNOCKBACK = 260;
export const SMASH_MIN_DAMAGE = 12;
export const SMASH_MAX_DAMAGE = 22;
export const SMASH_MIN_KNOCKBACK = 520;
export const SMASH_MAX_KNOCKBACK = 900;
export const DASH_KNOCKBACK = 180;
export const ATTACK_RANGE = 70 + PLAYER_RADIUS;
export const ATTACK_HALF_ANGLE = (50 * Math.PI) / 180;
export const HIT_STUN = 0.25;
export const BLOCK_BREAK_STUN = 0.8;
export const BLOCK_TIME = 2;
export const BLOCK_REFILL_TIME = 3;
export const ATTACK_COOLDOWN = 0.35;
export const SMASH_MIN_HOLD = 0.5;
export const SMASH_MAX_HOLD = 1.2;
export const HURT_TIME = 0.3;
export const LAST_HIT_WINDOW = 3;

/**
 * Knockback speed for a base value at a given damage percentage.
 * @param {number} base - The base knockback speed.
 * @param {number} damage - The target damage percentage.
 * @returns {number} The scaled knockback speed.
 */
export function knockbackFor(base, damage) {
  return base * (1 + damage / 80);
}

/**
 * Whether two players are on the same team in teams mode.
 * @param {object} first - The first player.
 * @param {object} second - The second player.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when friendly fire rules apply.
 */
function isFriendly(first, second, ctx) {
  return ctx.mode === 'teams'
    && first.team !== null && first.team !== undefined
    && first.team === second.team;
}

/**
 * Whether the target is blocking a hit that comes from its front.
 * @param {object} target - The defending player.
 * @param {object} attacker - The attacking player.
 * @returns {boolean} True when the attack arrives inside the front hemisphere.
 */
function isBlockedFromFront(target, attacker) {
  if (!target.blocking) {
    return false;
  }
  const dx = attacker.x - target.x;
  const dy = attacker.y - target.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return true;
  }
  const dot = (Math.cos(target.facing) * dx + Math.sin(target.facing) * dy) / len;
  return dot > 0;
}

/**
 * Apply one hit from an attacker to a target.
 * @param {object} attacker - The attacking player.
 * @param {object} target - The defending player.
 * @param {object} hit - {damage, baseKnockback, kind} for jab, smash or dash.
 * @param {object} ctx - The simulation context, with time, mode and emit.
 * @returns {object} Outcome flags: hit, friendly, blocked.
 */
export function applyHit(attacker, target, hit, ctx) {
  const outcome = { hit: false, friendly: false, blocked: false };
  if (!attacker || !target || target.out || target.falling) {
    return outcome;
  }
  let dirX = target.x - attacker.x;
  let dirY = target.y - attacker.y;
  const dist = Math.hypot(dirX, dirY);
  if (dist < 0.001) {
    dirX = Math.cos(attacker.facing);
    dirY = Math.sin(attacker.facing);
  } else {
    dirX /= dist;
    dirY /= dist;
  }

  if (isFriendly(attacker, target, ctx)) {
    const kb = knockbackFor(hit.baseKnockback, target.damage) * 0.4;
    target.vx = dirX * kb;
    target.vy = dirY * kb;
    outcome.hit = true;
    outcome.friendly = true;
    return outcome;
  }

  if (isBlockedFromFront(target, attacker)) {
    const kb = knockbackFor(hit.baseKnockback, target.damage) * 0.3;
    target.vx = dirX * kb;
    target.vy = dirY * kb;
    ctx.emit('block', { attackerId: attacker.id, targetId: target.id, x: target.x, y: target.y });
    outcome.hit = true;
    outcome.blocked = true;
    return outcome;
  }

  target.damage += hit.damage;
  const kb = knockbackFor(hit.baseKnockback, target.damage);
  target.vx = dirX * kb;
  target.vy = dirY * kb;
  if (hit.kind === 'jab' || hit.kind === 'smash') {
    target.stunTime = Math.max(target.stunTime || 0, HIT_STUN);
    target.hurtTime = HURT_TIME;
  }
  if (hit.damage > 0) {
    target.lastHitBy = attacker.id;
    target.lastHitAt = ctx.time;
  }
  outcome.hit = true;
  return outcome;
}

/**
 * Whether a target is inside an attacker's punch cone.
 * @param {object} attacker - The attacking player.
 * @param {object} target - The potential target.
 * @returns {boolean} True when in range and within plus or minus 50 degrees.
 */
export function isInCone(attacker, target) {
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const dist = Math.hypot(dx, dy);
  if (dist > ATTACK_RANGE) {
    return false;
  }
  if (dist < 0.001) {
    return true;
  }
  const angle = Math.atan2(dy, dx);
  return Math.abs(wrapAngle(angle - attacker.facing)) <= ATTACK_HALF_ANGLE;
}

/**
 * Start the glove swing animation on a player.
 * @param {object} player - The attacking player.
 * @param {number} duration - Swing duration in seconds.
 * @returns {void}
 */
function swingGlove(player, duration) {
  player.gloveTimer = duration;
  player.gloveDuration = duration;
}

/**
 * Fire every punch target in the attacker's cone for one swing kind.
 * @param {object} state - The game state.
 * @param {object} attacker - The attacking player.
 * @param {object} hit - {damage, baseKnockback, kind}.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function punchCone(state, attacker, hit, ctx) {
  for (const target of state.players) {
    if (target === attacker || target.out || target.falling) {
      continue;
    }
    if (isInCone(attacker, target)) {
      applyHit(attacker, target, hit, ctx);
    }
  }
}

/**
 * Resolve a primary release: a tap jabs, a long hold smashes.
 * @param {object} state - The game state.
 * @param {object} attacker - The releasing player.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when a swing fired.
 */
export function resolvePunchRelease(state, attacker, ctx) {
  const held = attacker.chargeTime || 0;
  if (held >= SMASH_MIN_HOLD) {
    const fraction = clamp((held - SMASH_MIN_HOLD) / (SMASH_MAX_HOLD - SMASH_MIN_HOLD), 0, 1);
    const damage = Math.round(lerp(SMASH_MIN_DAMAGE, SMASH_MAX_DAMAGE, fraction));
    const base = lerp(SMASH_MIN_KNOCKBACK, SMASH_MAX_KNOCKBACK, fraction);
    swingGlove(attacker, 0.3);
    attacker.attackCooldown = ATTACK_COOLDOWN;
    ctx.emit('smash', {
      playerId: attacker.id, x: attacker.x, y: attacker.y,
      facing: attacker.facing, charge: fraction,
    });
    punchCone(state, attacker, { damage, baseKnockback: base, kind: 'smash' }, ctx);
    return true;
  }
  if ((attacker.attackCooldown || 0) > 0) {
    return false;
  }
  swingGlove(attacker, 0.22);
  attacker.attackCooldown = ATTACK_COOLDOWN;
  ctx.emit('jab', { playerId: attacker.id, x: attacker.x, y: attacker.y, facing: attacker.facing });
  punchCone(state, attacker, { damage: JAB_DAMAGE, baseKnockback: JAB_KNOCKBACK, kind: 'jab' }, ctx);
  return true;
}

/**
 * Update charging, blocking and the block meter from one input, and fire a
 * punch on release. Called before movement each tick, so the movement speed
 * factors match the flags set here.
 * @param {object} state - The game state.
 * @param {object} player - The player to update.
 * @param {object} input - The player's sanitized input.
 * @param {number} dt - Tick length in seconds.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updatePunchState(state, player, input, dt, ctx) {
  const down = input && input.down ? input.down : {};
  const canAct = !player.out && !player.falling && (player.stunTime || 0) <= 0;

  if (!canAct) {
    player.charging = false;
    player.blocking = false;
    player.chargeTime = 0;
    return;
  }

  if (down.secondary === true && down.primary !== true) {
    player.blocking = true;
    player.charging = false;
    player.chargeTime = 0;
    player.blockMeter = Math.max(0, (player.blockMeter ?? 1) - dt / BLOCK_TIME);
    if (player.blockMeter <= 0) {
      player.blocking = false;
      player.stunTime = BLOCK_BREAK_STUN;
      ctx.emit('blockBreak', { playerId: player.id, x: player.x, y: player.y });
    }
    return;
  }

  player.blocking = false;
  player.blockMeter = Math.min(1, (player.blockMeter ?? 1) + dt / BLOCK_REFILL_TIME);

  if (down.primary === true) {
    player.charging = true;
    player.chargeTime = Math.min(SMASH_MAX_HOLD, (player.chargeTime || 0) + dt);
    return;
  }

  player.charging = false;
  if ((player.chargeTime || 0) > 0) {
    resolvePunchRelease(state, player, ctx);
    player.chargeTime = 0;
  }
}

/**
 * Resolve dash body hits: a dashing player pushes the first player touched.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function resolveDashHits(state, ctx) {
  for (const attacker of state.players) {
    if (attacker.out || attacker.falling || (attacker.dashTime || 0) <= 0 || attacker.dashHitDone) {
      continue;
    }
    for (const target of state.players) {
      if (target === attacker || target.out || target.falling) {
        continue;
      }
      const dx = target.x - attacker.x;
      const dy = target.y - attacker.y;
      if (dx * dx + dy * dy <= (PLAYER_RADIUS * 2) ** 2) {
        const outcome = applyHit(attacker, target, { damage: 0, baseKnockback: DASH_KNOCKBACK, kind: 'dash' }, ctx);
        if (outcome.hit) {
          attacker.dashHitDone = true;
        }
        break;
      }
    }
  }
}

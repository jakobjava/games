// Tank power-ups from pickup pedestals. Five items, all short and fair:
// triple shot (three shells in a spread for a few seconds), shield (soaks
// one hit), speed (faster driving), a homing missile charge (the next
// shot homes with a visible lock warning, and walls still stop it),
// and health (repairs one hit point).

import { playerName } from './results.js';
import { MAX_TANK_HP } from './movement.js';

export const TRIPLE_SECONDS = 8;
export const TRIPLE_SPREAD = 0.21;
export const SHIELD_SECONDS = 10;
export const SPEED_SECONDS = 6;
export const SPEED_MUL = 1.35;
export const MISSILE_SPEED = 470;
export const MISSILE_LOCK_SECONDS = 0.7;
export const MISSILE_TURN_LOCK = 1.15;
export const MISSILE_TURN_HOMING = 2.6;
export const MISSILE_MAX_AGE = 4.5;
export const MISSILE_RANGE = 980;

/** Feed phrases for each item, without articles fuss. */
export const POWERUP_FEED = {
  triple: 'triple shot',
  shield: 'a shield',
  speed: 'a speed boost',
  homing: 'a homing missile',
  health: 'a health pack',
};

/**
 * Whether an item name is a power-up this game understands.
 * @param {string} item - The pedestal item name.
 * @returns {boolean} True when applyPowerUp handles it.
 */
export function isPowerup(item) {
  return Object.prototype.hasOwnProperty.call(POWERUP_FEED, item || '');
}

/**
 * Seconds left on a tank power timer (0 when expired or absent).
 * @param {object} tank - The tank state.
 * @param {number} until - Expiry time on the round clock.
 * @param {number} now - Current round time.
 * @returns {number} Seconds remaining.
 */
function secondsLeft(tank, until, now) {
  void tank;
  return typeof until === 'number' && until > now ? until - now : 0;
}

/**
 * Whether a tank currently has a live shield charge.
 * @param {object} tank - The tank state.
 * @param {number} now - Current round time.
 * @returns {boolean} True when the shield would soak a hit now.
 */
export function shieldActive(tank, now) {
  return Boolean(tank && tank.shieldUp && secondsLeft(tank, tank.shieldUntil, now) > 0);
}

/**
 * Drive speed multiplier from the speed power-up alone.
 * @param {object} tank - The tank state.
 * @param {number} now - Current round time.
 * @returns {number} 1.35 while boosted, else 1.
 */
export function powerSpeedMul(tank, now) {
  return secondsLeft(tank, tank && tank.speedUntil, now) > 0 ? SPEED_MUL : 1;
}

/**
 * Apply a pedestal item to a tank and announce it.
 * @param {object} state - The game state.
 * @param {object} tank - The tank taking the item.
 * @param {string} item - Item name from the pedestal.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the item was understood and applied.
 */
export function applyPowerUp(state, tank, item, ctx) {
  if (!tank || !tank.alive || !isPowerup(item)) {
    return false;
  }
  const now = state.roundTime || 0;
  if (item === 'triple') {
    tank.tripleUntil = now + TRIPLE_SECONDS;
  } else if (item === 'shield') {
    tank.shieldUntil = now + SHIELD_SECONDS;
    tank.shieldUp = true;
  } else if (item === 'speed') {
    tank.speedUntil = now + SPEED_SECONDS;
  } else if (item === 'homing') {
    tank.homing = true;
  } else if (item === 'health') {
    const hp = typeof tank.hp === 'number' ? tank.hp : MAX_TANK_HP;
    tank.hp = Math.min(MAX_TANK_HP, hp + 1);
  }
  ctx.emit('powerup', { playerId: tank.id, item, x: tank.x, y: tank.y });
  ctx.emit('feed', { text: `${playerName(ctx, tank.id)} grabbed ${POWERUP_FEED[item]}.` });
  return true;
}

/**
 * Grant a dropped item to the nearest living tank within reach.
 * Used for crate drops: whoever is closest grabs what spills out.
 * @param {object} state - The game state.
 * @param {string} item - Item name.
 * @param {number} x - Drop x.
 * @param {number} y - Drop y.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when a tank took it.
 */
export function grantDrop(state, item, x, y, ctx) {
  if (!isPowerup(item)) {
    return false;
  }
  let best = null;
  let bestDist = 180;
  for (const tank of state.tanks || []) {
    if (!tank.alive) {
      continue;
    }
    const dist = Math.hypot(tank.x - x, tank.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = tank;
    }
  }
  if (!best) {
    return false;
  }
  return applyPowerUp(state, best, item, ctx);
}

/**
 * Remaining seconds for each timed power, for the snapshot view.
 * @param {object} tank - The tank state.
 * @param {number} now - Current round time.
 * @returns {{shield: number, triple: number, boost: number, homing: boolean}} The timers.
 */
export function powerTimers(tank, now) {
  return {
    shield: roundSeconds(shieldActive(tank, now) ? secondsLeft(tank, tank.shieldUntil, now) : 0),
    triple: roundSeconds(secondsLeft(tank, tank.tripleUntil, now)),
    boost: roundSeconds(secondsLeft(tank, tank.speedUntil, now)),
    homing: Boolean(tank && tank.homing),
  };
}

/**
 * Round a seconds value to one decimal for the view.
 * @param {number} value - Seconds.
 * @returns {number} Rounded seconds.
 */
function roundSeconds(value) {
  return Math.round((value || 0) * 10) / 10;
}

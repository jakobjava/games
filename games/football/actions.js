// Kicks and tackles for Bean Football: charging a shot (hold primary,
// release to shoot toward the mouse), the quick pass toward the
// teammate nearest the aim line, and dash tackles with their stun
// rules. Charge state is updated before movement (so charging slows
// the run), kicks execute after movement and tackles.

import { clamp } from '../../src/engine/math.js';
import {
  BALL_R, CURVE_SECONDS, KICK_RANGE, PASS_SPEED_MAX,
  PASS_SPEED_MIN, SHOT_CHARGE_DELAY, SHOT_CHARGE_SECONDS, SHOT_SPEED_MAX,
  SHOT_SPEED_MIN, noteKick,
} from './ball.js';
import { PLAYER_R } from './movement.js';
import { playerName } from './results.js';

const TACKLE_STUN = 0.4;
const MISS_STUN = 0.6;
const CARRIER_RANGE = PLAYER_R + BALL_R + 48;

/**
 * Aim direction from a player toward an input aim point.
 * @param {object} player - The player.
 * @param {object} input - The tick input.
 * @returns {{x: number, y: number}} The unit aim direction.
 */
function aimDirection(player, input) {
  const aim = input && input.aim ? input.aim : null;
  if (aim && typeof aim.x === 'number' && typeof aim.y === 'number') {
    const dx = aim.x - player.x;
    const dy = aim.y - player.y;
    const length = Math.hypot(dx, dy);
    if (length > 4) {
      return { x: dx / length, y: dy / length };
    }
  }
  return { x: Math.cos(player.facing), y: Math.sin(player.facing) };
}

/**
 * Distance from a player centre to the ball centre.
 * @param {object} state - The game state.
 * @param {object} player - The player.
 * @returns {number} The distance.
 */
function ballDistance(state, player) {
  return Math.hypot(state.ball.x - player.x, state.ball.y - player.y);
}

/**
 * Try the quick pass: kick the ball toward the teammate nearest the
 * aim line (the ray from the player through the mouse), leading the
 * receiver slightly. With no teammate, nudge the ball toward the aim.
 * @param {object} state - The game state.
 * @param {object} player - The passer.
 * @param {object} input - The tick input.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the ball was kicked.
 */
function tryPass(state, player, input, ctx) {
  if (player.kickCd > 0 || ballDistance(state, player) > KICK_RANGE) {
    return false;
  }
  const ball = state.ball;
  const aimDir = aimDirection(player, input);
  let best = null;
  let bestScore = Infinity;
  for (const mate of state.players) {
    if (mate.id === player.id || mate.team !== player.team) {
      continue;
    }
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const along = dx * aimDir.x + dy * aimDir.y;
    const perp = Math.abs(dx * aimDir.y - dy * aimDir.x);
    const rayDist = along > -20 ? perp : Math.hypot(dx, dy) + 200;
    const score = rayDist - Math.max(0, along) * 0.08;
    if (score < bestScore) {
      bestScore = score;
      best = mate;
    }
  }

  let dir;
  let speed;
  let targetId = null;
  if (best) {
    const dist = Math.hypot(best.x - player.x, best.y - player.y);
    const lead = clamp(dist / 680, 0, 0.75) * 0.8;
    const targetX = best.x + (best.vx || 0) * lead;
    const targetY = best.y + (best.vy || 0) * lead;
    let dx = targetX - player.x;
    let dy = targetY - player.y;
    const length = Math.hypot(dx, dy) || 1;
    dir = { x: dx / length, y: dy / length };
    speed = clamp(500 + dist * 0.32, PASS_SPEED_MIN, PASS_SPEED_MAX);
    targetId = best.id;
  } else {
    dir = aimDir;
    speed = 430;
  }

  ball.vx = dir.x * speed;
  ball.vy = dir.y * speed;
  ball.curveTime = 0;
  ball.curvePower = 0;
  ball.curveBy = null;
  player.kickCd = 0.35;
  player.touchCd = 0.2;
  noteKick(state, player, 'pass', ctx.time);
  ctx.emit('kick', {
    playerId: player.id,
    kind: 'pass',
    toId: targetId,
    power: Math.round((speed / PASS_SPEED_MAX) * 100) / 100,
    x: Math.round(ball.x),
    y: Math.round(ball.y),
  });
  return true;
}

/**
 * Try a charged shot toward the aim point. Power grows with the hold
 * time between the minimum and full charge; a real charge also arms
 * the curve (aftertouch) stretch.
 * @param {object} state - The game state.
 * @param {object} player - The shooter.
 * @param {object} input - The tick input.
 * @param {number} charge - Seconds the primary button was held.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the ball was kicked.
 */
function tryShot(state, player, input, charge, ctx) {
  if (player.kickCd > 0 || player.stunTime > 0
    || ballDistance(state, player) > KICK_RANGE) {
    return false;
  }
  const ball = state.ball;
  const dir = aimDirection(player, input);
  const rawFrac = clamp(
    (charge - SHOT_CHARGE_DELAY) / (SHOT_CHARGE_SECONDS - SHOT_CHARGE_DELAY),
    0,
    1,
  );
  const frac = rawFrac * rawFrac * (3 - 2 * rawFrac);
  const speed = SHOT_SPEED_MIN + (SHOT_SPEED_MAX - SHOT_SPEED_MIN) * frac;
  ball.vx = dir.x * speed;
  ball.vy = dir.y * speed;
  if (frac >= 0.2) {
    ball.curveTime = CURVE_SECONDS;
    ball.curvePower = frac;
    ball.curveBy = player.id;
  } else {
    ball.curveTime = 0;
    ball.curvePower = 0;
    ball.curveBy = null;
  }
  player.kickCd = 0.35;
  player.touchCd = 0.2;
  noteKick(state, player, 'shot', ctx.time);
  ctx.emit('kick', {
    playerId: player.id,
    kind: 'shot',
    power: Math.round(frac * 100) / 100,
    x: Math.round(ball.x),
    y: Math.round(ball.y),
  });
  return true;
}

/**
 * Update charge state from the primary button. Runs before movement so
 * the charging speed factor applies this tick; the release is stored
 * as a pending shot for executeKicks to fire after movement.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateChargeStates(state, inputs, ctx) {
  for (const player of state.players) {
    const input = inputs[player.id];
    if (player.stunTime > 0) {
      player.charging = false;
      player.chargeTime = 0;
      player.pendingShotCharge = null;
      continue;
    }
    if (input && input.down && input.down.primary === true) {
      player.charging = true;
      player.chargeTime = Math.min(
        SHOT_CHARGE_SECONDS + 0.3,
        (player.chargeTime || 0) + ctx.dt,
      );
    } else if (player.charging) {
      player.pendingShotCharge = player.chargeTime || 0;
      player.charging = false;
      player.chargeTime = 0;
    }
  }
}

/**
 * Fire pending kicks after movement: a quick pass (secondary press)
 * takes priority, otherwise a released charge becomes a shot.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function executeKicks(state, inputs, ctx) {
  for (const player of state.players) {
    const input = inputs[player.id];
    let kicked = false;
    if (input && input.pressed && input.pressed.secondary === true
      && player.stunTime <= 0) {
      kicked = tryPass(state, player, input, ctx);
    }
    if (!kicked && typeof player.pendingShotCharge === 'number') {
      tryShot(state, player, input, player.pendingShotCharge, ctx);
    }
    player.pendingShotCharge = null;
  }
}

/**
 * Resolve dash tackles after movement. A dash into the ball carrier
 * knocks the ball loose and stuns the carrier; a dash into anyone
 * else, or a dash that whiffs entirely, stuns the tackler.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function resolveTackles(state, ctx) {
  const ball = state.ball;
  for (const tackler of state.players) {
    if ((!tackler.dashActive && !tackler.dashEnded) || tackler.dashHitDone) {
      continue;
    }
    let victim = null;
    let bestDist = PLAYER_R * 2 + 10;
    for (const other of state.players) {
      if (other.id === tackler.id || other.team === tackler.team) {
        continue;
      }
      const dist = Math.hypot(other.x - tackler.x, other.y - tackler.y);
      if (dist < bestDist) {
        bestDist = dist;
        victim = other;
      }
    }

    if (victim) {
      tackler.dashHitDone = true;
      const carrierDist = Math.hypot(ball.x - victim.x, ball.y - victim.y);
      if (!ball.inNet && carrierDist <= CARRIER_RANGE) {
        victim.stunTime = Math.max(victim.stunTime || 0, TACKLE_STUN);
        victim.charging = false;
        victim.chargeTime = 0;
        victim.pendingShotCharge = null;
        victim.dashTime = 0;
        victim.dashActive = false;
        victim.touchCd = Math.max(victim.touchCd || 0, 0.25);
        let awayX = ball.x - victim.x;
        let awayY = ball.y - victim.y;
        const awayLen = Math.hypot(awayX, awayY);
        if (awayLen > 0.001) {
          awayX /= awayLen;
          awayY /= awayLen;
        } else {
          awayX = tackler.dashDx;
          awayY = tackler.dashDy;
        }
        ball.vx = tackler.dashDx * 400 + awayX * 120;
        ball.vy = tackler.dashDy * 400 + awayY * 120;
        ball.x = victim.x + awayX * (PLAYER_R + BALL_R + 26);
        ball.y = victim.y + awayY * (PLAYER_R + BALL_R + 26);
        ball.lastTouchId = tackler.id;
        ball.lastTouchTeam = tackler.team;
        ball.lastTouchAt = ctx.time;
        ball.passFromId = null;
        ball.passFromTeam = null;
        ball.pendingAssistId = null;
        tackler.tackles = (tackler.tackles || 0) + 1;
        ctx.emit('tackle', {
          byId: tackler.id,
          victimId: victim.id,
          success: true,
          x: Math.round(victim.x),
          y: Math.round(victim.y),
        });
        ctx.emit('feed', {
          text: `${playerName(state, ctx, tackler.id)} won the ball off ${playerName(state, ctx, victim.id)}.`,
        });
      } else {
        tackler.stunTime = Math.max(tackler.stunTime || 0, MISS_STUN);
        tackler.dashTime = 0;
        tackler.dashActive = false;
        victim.vx = (victim.vx || 0) + tackler.dashDx * 150;
        victim.vy = (victim.vy || 0) + tackler.dashDy * 150;
        ctx.emit('tackle', {
          byId: tackler.id,
          victimId: victim.id,
          success: false,
          x: Math.round(victim.x),
          y: Math.round(victim.y),
        });
      }
    } else if (tackler.dashEnded) {
      tackler.dashHitDone = true;
      tackler.stunTime = Math.max(tackler.stunTime || 0, MISS_STUN);
      ctx.emit('tackleMiss', {
        playerId: tackler.id,
        x: Math.round(tackler.x),
        y: Math.round(tackler.y),
      });
    }
  }
}

/**
 * Separate overlapping players so bodies never sink into each other.
 * @param {object} state - The game state.
 * @returns {void}
 */
export function resolvePlayerPairs(state) {
  const players = state.players;
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PLAYER_R * 2;
      if (dist >= minDist || dist < 0.001) {
        continue;
      }
      const push = ((minDist - dist) / 2) * (dx / dist);
      const pushY = ((minDist - dist) / 2) * (dy / dist);
      a.x -= push;
      a.y -= pushY;
      b.x += push;
      b.y += pushY;
    }
  }
}

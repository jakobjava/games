// Bots for Bean Football: steering around bumpers and turning the
// stored plan (see bot-plan.js) into one bot input per tick. Bots
// re-plan on their reaction timer and act on that snapshot between
// plans, so the delay is real. Everything used here is visible on
// the fixed-camera pitch.

import { clamp } from '../../src/engine/math.js';
import { PLAYER_R } from './movement.js';
import { aimWithError, settingsFor } from './bot-aim.js';
import { decide } from './bot-plan.js';

/**
 * Steer toward the planned destination, slowing near it and bending
 * around bumper props that block the way.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} memory - The bot's private memory.
 * @param {object} settings - The difficulty settings.
 * @returns {{x: number, y: number}} The move vector.
 */
function steer(state, me, memory, settings) {
  let dx = (typeof memory.destX === 'number' ? memory.destX : me.homeX) - me.x;
  let dy = (typeof memory.destY === 'number' ? memory.destY : me.homeY) - me.y;
  const len = Math.hypot(dx, dy);
  if (len <= 6) {
    return { x: 0, y: 0 };
  }
  dx /= len;
  dy /= len;
  for (const prop of state.props || []) {
    if (prop.type !== 'bumper' || prop.hidden) {
      continue;
    }
    const toX = prop.x - me.x;
    const toY = prop.y - me.y;
    const dist = Math.hypot(toX, toY);
    const reach = (prop.r || 56) + PLAYER_R + 46;
    if (dist >= reach || dist < 0.001) {
      continue;
    }
    const along = (toX / dist) * dx + (toY / dist) * dy;
    if (along < 0.45) {
      continue;
    }
    const cross = dx * (toY / dist) - dy * (toX / dist);
    const side = cross > 0 ? -1 : 1;
    const bend = (1 - dist / reach) * 1.35;
    const perpX = -dy;
    const perpY = dx;
    dx += perpX * side * bend;
    dy += perpY * side * bend;
    const newLen = Math.hypot(dx, dy) || 1;
    dx /= newLen;
    dy /= newLen;
  }
  const ease = clamp(len / 80, 0.15, 1);
  return {
    x: dx * settings.speedFactor * ease,
    y: dy * settings.speedFactor * ease,
  };
}

/**
 * Produce one bot input, honoring the reaction delay through stored
 * plans: between plans the bot keeps steering to its last destination
 * and aiming at its last aim point.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The bot simulation context, with memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) {
    return { move: { x: 0, y: 0 } };
  }
  const info = ((ctx && ctx.players) || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = (ctx && ctx.memory) || {};
  const storedAim = () => ({
    x: typeof memory.aimX === 'number' ? memory.aimX : me.x + Math.cos(me.facing) * 120,
    y: typeof memory.aimY === 'number' ? memory.aimY : me.y + Math.sin(me.facing) * 120,
  });

  if (state.phase !== 'play' || (me.stunTime || 0) > 0) {
    memory.mode = null;
    memory.passNow = false;
    return { move: { x: 0, y: 0 }, aim: { x: me.x, y: me.y } };
  }

  if (typeof memory.curveUntilTick === 'number' && ctx.tick < memory.curveUntilTick
    && memory.mode !== 'charge') {
    const aim = storedAim();
    let dx = aim.x - me.x;
    let dy = aim.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const sign = memory.curveSign || 1;
    return {
      move: {
        x: (-dy * sign + dx * 0.25) * 0.9,
        y: (dx * sign + dy * 0.25) * 0.9,
      },
      aim,
    };
  }

  if (memory.mode === 'charge') {
    if (ctx.tick >= memory.releaseTick) {
      memory.mode = null;
      memory.curveUntilTick = ctx.tick + 18;
      const aim = storedAim();
      let dx = aim.x - me.x;
      let dy = aim.y - me.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const sign = memory.curveSign || 1;
      return {
        move: {
          x: (-dy * sign + dx * 0.25) * 0.9,
          y: (dx * sign + dy * 0.25) * 0.9,
        },
        aim,
      };
    }
    if (ctx.tick >= (memory.nextThinkTick || 0)) {
      const target = {
        x: typeof memory.chargeTargetX === 'number' ? memory.chargeTargetX : me.x,
        y: typeof memory.chargeTargetY === 'number' ? memory.chargeTargetY : me.y,
      };
      const aim = aimWithError(me, target, settings.aimError, ctx);
      memory.aimX = aim.x;
      memory.aimY = aim.y;
      memory.destX = state.ball.x;
      memory.destY = state.ball.y;
      memory.nextThinkTick = ctx.tick + settings.reactTicks;
    }
    return {
      move: steer(state, me, memory, settings),
      aim: storedAim(),
      down: { primary: true },
    };
  }

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decide(state, me, settings, ctx, memory);
    memory.nextThinkTick = ctx.tick + settings.reactTicks;
    if (memory.mode === 'charge') {
      return {
        move: steer(state, me, memory, settings),
        aim: storedAim(),
        down: { primary: true },
      };
    }
    if (memory.passNow) {
      memory.passNow = false;
      return {
        move: steer(state, me, memory, settings),
        aim: storedAim(),
        down: { secondary: true },
        pressed: { secondary: true },
      };
    }
  }

  const input = { move: steer(state, me, memory, settings), aim: storedAim() };
  if (memory.dashNow) {
    memory.dashNow = false;
    input.down = { dash: true };
    input.pressed = { dash: true };
  }
  return input;
}

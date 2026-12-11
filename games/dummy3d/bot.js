import { clamp, wrapAngle } from '../../src/engine/math.js';
import { getWorld } from './arena.js';
import {
  chestPos, eyePos, forwardFromYaw, hasLineOfSight, rightFromYaw, yawToFace,
} from './kit.js';

const BOT_SETTINGS = {
  easy: { thinkTicks: 45, speed: 0.55, turnRate: 0.03, aimError: 0.18, fireAngle: 0.22, shotTicks: 30 },
  normal: { thinkTicks: 20, speed: 0.8, turnRate: 0.06, aimError: 0.08, fireAngle: 0.12, shotTicks: 20 },
  hard: { thinkTicks: 8, speed: 1, turnRate: 0.12, aimError: 0.03, fireAngle: 0.06, shotTicks: 14 },
};

/**
 * Wander the arena and tag visible opponents. The bot rethinks targets
 * on a difficulty delay, turns at a limited rate with aim error by
 * difficulty, and only fires at opponents it can actually see.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory.
 * @returns {object} A partial input with move, look and firing buttons.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) {
    return {};
  }
  const info = ctx.players.find((player) => player.id === playerId);
  const settings = BOT_SETTINGS[info ? info.difficulty : null] || BOT_SETTINGS.normal;
  const memory = ctx.memory;
  const world = getWorld();
  if (typeof memory.yaw !== 'number') {
    memory.yaw = me.yaw;
  }

  if (ctx.tick >= (memory.nextThinkTick || 0) || memory.targetId === undefined) {
    let nearest = null;
    let nearestDistanceSq = Infinity;
    for (const other of state.players) {
      if (other.id === playerId || !hasLineOfSight(world, me, other)) {
        continue;
      }
      const dx = other.pos.x - me.pos.x;
      const dz = other.pos.z - me.pos.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < nearestDistanceSq) {
        nearestDistanceSq = distanceSq;
        nearest = other;
      }
    }
    if (nearest) {
      memory.targetId = nearest.id;
      memory.wanderX = null;
    } else {
      memory.targetId = null;
      memory.wanderX = ctx.rng.range(-9, 9);
      memory.wanderZ = ctx.rng.range(-9, 9);
    }
    memory.aimError = ctx.rng.range(-settings.aimError, settings.aimError);
    memory.nextThinkTick = ctx.tick + settings.thinkTicks;
  }

  const targetPlayer = memory.targetId
    ? state.players.find((player) => player.id === memory.targetId)
    : null;
  const goal = targetPlayer
    ? targetPlayer.pos
    : { x: memory.wanderX ?? me.pos.x, z: memory.wanderZ ?? me.pos.z };
  const dx = goal.x - me.pos.x;
  const dz = goal.z - me.pos.z;
  const distance = Math.hypot(dx, dz);

  const plainYaw = yawToFace(me.pos, goal);
  const desiredYaw = wrapAngle(plainYaw + (memory.aimError || 0));
  const turn = clamp(wrapAngle(desiredYaw - memory.yaw), -settings.turnRate, settings.turnRate);
  memory.yaw = wrapAngle(memory.yaw + turn);

  const eye = eyePos(me);
  const goalY = targetPlayer ? chestPos(targetPlayer).y : eye.y;
  memory.pitch = clamp(Math.atan2(goalY - eye.y, Math.max(0.1, distance)), -1.4, 1.4);

  let move = { x: 0, y: 0 };
  if (distance > 1.2) {
    const unitX = dx / distance;
    const unitZ = dz / distance;
    const forward = forwardFromYaw(memory.yaw);
    const right = rightFromYaw(memory.yaw);
    move = {
      x: (unitX * right.x + unitZ * right.z) * settings.speed,
      y: -(unitX * forward.x + unitZ * forward.z) * settings.speed,
    };
  }

  let fire = false;
  if (targetPlayer && ctx.tick >= (memory.nextShotTick || 0)) {
    const aligned = Math.abs(wrapAngle(plainYaw - memory.yaw)) <= settings.fireAngle;
    if (aligned && distance <= 35 && hasLineOfSight(world, me, targetPlayer)) {
      fire = true;
      memory.nextShotTick = ctx.tick + settings.shotTicks;
    }
  }

  return {
    move,
    look: { yaw: memory.yaw, pitch: memory.pitch },
    down: { primary: fire },
    pressed: {
      primary: fire,
      jump: Boolean(me.grounded && ctx.rng.next() < 0.005),
    },
  };
}

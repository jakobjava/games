import { clamp, wrapAngle } from '../../src/engine/math.js';
import { groundHeightAt } from '../../src/engine/world3d.js';
import { mapById, getMapWorld } from './maps/index.js';
import { MAIN_WEAPONS, WEAPONS, moveFracForPlayer, recoilOffset } from './weapons.js';
import {
  settingsFor, decideBot, pickRecoveryDirection, yawTo, worldToMove,
} from './bot-nav.js';

const IDEAL_RANGE = { zapper: 16, boomer: 8, longshot: 26, pop: 12 };

/**
 * Choose this life's loadout for a dead bot (hard bots favour the Longshot).
 * @param {object} me - The bot player, currently dead.
 * @param {object} ctx - The bot context.
 * @param {object} settings - Difficulty settings.
 * @returns {void}
 */
function chooseLoadout(me, ctx, settings) {
  const memory = ctx.memory;
  if (memory.loadoutDeaths === me.deaths && memory.desiredLoadout) return;
  memory.loadoutDeaths = me.deaths;
  const roll = ctx.rng.next();
  let cumulative = 0;
  let picked = MAIN_WEAPONS[0];
  for (let i = 0; i < MAIN_WEAPONS.length; i += 1) {
    cumulative += settings.loadoutWeights[i] || 0;
    if (roll <= cumulative) {
      picked = MAIN_WEAPONS[i];
      break;
    }
  }
  memory.desiredLoadout = picked;
}

/**
 * Produce one bot input, honoring the reaction delay through snapshot
 * decisions made on the think timer.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The bot context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) {
    return { move: { x: 0, y: 0 } };
  }
  if (state.finale) {
    return {
      move: { x: 0, y: 0 },
      look: { yaw: me.yaw || 0, pitch: me.pitch || 0 },
    };
  }
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || (ctx.memory = {});
  const map = mapById(state.mapId);
  const world = getMapWorld(map);

  if (typeof memory.aimYaw !== 'number') {
    memory.aimYaw = me.yaw || 0;
    memory.aimPitch = me.pitch || 0;
  }

  // While dead: pick a loadout with A/D pulses, one step per two ticks.
  if (!me.alive) {
    chooseLoadout(me, ctx, settings);
    memory.chargingBot = false;
    memory.wantSwap = false;
    const desired = MAIN_WEAPONS.indexOf(memory.desiredLoadout || me.loadout);
    const current = MAIN_WEAPONS.indexOf(me.loadout);
    if (desired < 0 || current < 0 || desired === current) {
      memory.deadPulse = false;
      return {
        move: { x: 0, y: 0 },
        look: { yaw: memory.aimYaw, pitch: memory.aimPitch },
      };
    }
    memory.deadPulse = !memory.deadPulse;
    if (!memory.deadPulse) {
      return {
        move: { x: 0, y: 0 },
        look: { yaw: memory.aimYaw, pitch: memory.aimPitch },
      };
    }
    const diff = ((desired - current) % 3 + 3) % 3;
    return {
      move: { x: diff === 1 ? 1 : -1, y: 0 },
      look: { yaw: memory.aimYaw, pitch: memory.aimPitch },
    };
  }

  // Think on a timer; act on the snapshot in between.
  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decideBot(state, me, ctx, settings, map, world);
    memory.nextThinkTick = ctx.tick + settings.reactTicks;
  }

  const down = {};
  const pressed = {};

  // Aim: turn toward the snapshot point (with its stored error) at a
  // difficulty-limited rate.
  let desiredYaw;
  let desiredPitch = 0;
  let perfectYaw = memory.aimYaw;
  let propAim = false;
  if (memory.visibleId && memory.targetPos) {
    const headY = memory.targetPos.y + (memory.targetCrouch ? 0.93 : 1.48);
    const chestY = memory.targetPos.y + 1.0;
    const aimPoint = {
      x: memory.targetPos.x,
      y: memory.aimHead ? headY : chestY,
      z: memory.targetPos.z,
    };
    // Shooting a barrel beside the target instead of the target.
    if (memory.propTargetId && memory.propTargetPos) {
      aimPoint.x = memory.propTargetPos.x;
      aimPoint.y = memory.propTargetPos.y;
      aimPoint.z = memory.propTargetPos.z;
      propAim = true;
    }
    perfectYaw = yawTo(me.pos, aimPoint);
    const horiz = Math.hypot(aimPoint.x - me.pos.x, aimPoint.z - me.pos.z) || 0.001;
    // Pull against the fixed recoil climb by a difficulty-shaped amount,
    // the way a player learns to compensate a burst.
    const recoil = recoilOffset(
      me.currentWeapon,
      me.recoilIndex || 0,
      moveFracForPlayer(me),
      me.currentWeapon === 'longshot' ? (memory.chargeFracBot || 0.7) : 1,
    );
    const compensation = (settings.recoilCompensation || 0) * (propAim ? 0.3 : 1);
    desiredYaw = perfectYaw + (memory.aimErrYaw || 0) - recoil.x * compensation;
    desiredPitch = clamp(
      Math.atan2(aimPoint.y - (me.pos.y + 1.55), horiz) + (memory.aimErrPitch || 0)
        - recoil.y * compensation,
      -1.5, 1.5,
    );
  } else {
    const ahead = memory.path && memory.path[memory.pathIndex]
      ? memory.path[memory.pathIndex]
      : memory.dest;
    if (ahead && Math.hypot(ahead.x - me.pos.x, ahead.z - me.pos.z) > 0.5) {
      desiredYaw = yawTo(me.pos, ahead);
    } else {
      desiredYaw = memory.aimYaw;
    }
  }
  const maxTurn = settings.turnRate * (ctx.dt || 1 / 60);
  memory.aimYaw += clamp(wrapAngle(desiredYaw - memory.aimYaw), -maxTurn, maxTurn);
  memory.aimPitch += clamp(desiredPitch - memory.aimPitch, -maxTurn, maxTurn);

  const aimError = Math.abs(wrapAngle(memory.aimYaw - perfectYaw));
  const acquired = (memory.visibleId || memory.propTargetId)
    && ctx.tick >= ((memory.propTargetId
      ? (memory.propTargetSinceTick || 0)
      : (memory.targetSinceTick || 0)) + settings.reactTicks);
  const shotDist = memory.propTargetId
    ? (memory.propDist || 0)
    : (memory.visibleDist || 0);
  const weaponId = me.currentWeapon;
  const ammo = me.ammo[weaponId] || 0;
  const def = WEAPONS[weaponId];

  // Firing, per blaster personality.
  if (weaponId === 'longshot') {
    if (memory.chargingBot) {
      if (ctx.tick >= (memory.releaseTick || 0) || !memory.visibleId) {
        memory.chargingBot = false;
      } else {
        down.primary = true;
        down.secondary = true;
      }
    } else if (acquired && aimError < settings.fireAngle && ammo > 0
      && shotDist > 6 && (me.fireTimer || 0) <= 0) {
      const frac = difficulty === 'easy'
        ? ctx.rng.range(0.35, 0.65)
        : (difficulty === 'hard' ? ctx.rng.range(0.85, 1) : ctx.rng.range(0.6, 0.95));
      memory.chargingBot = true;
      memory.chargeFracBot = frac;
      memory.releaseTick = ctx.tick + Math.max(4, Math.round(frac * 48));
      down.primary = true;
      down.secondary = true;
    }
  } else if (acquired && aimError < settings.fireAngle) {
    if (def && def.auto) {
      const inRange = weaponId === 'boomer'
        ? shotDist < 20
        : shotDist < 45;
      if (inRange && ammo > 0) {
        down.primary = true;
      }
    } else if (weaponId === 'pop' && ammo > 0 && ctx.tick >= (memory.nextPopTick || 0)) {
      down.primary = true;
      pressed.primary = true;
      memory.nextPopTick = ctx.tick + 12;
    }
  }

  // Reload when empty, or topping up while nothing is on screen.
  if (ammo <= 0 && (me.reloadTimer || 0) <= 0) {
    down.reload = true;
    pressed.reload = true;
    memory.chargingBot = false;
  } else if (!memory.visibleId && def && ammo > 0 && ammo <= Math.ceil(def.magazine * 0.25)
    && (me.reloadTimer || 0) <= 0) {
    down.reload = true;
    pressed.reload = true;
  }

  // Swap pulses set at think time.
  if (memory.wantSwap && ctx.tick - (memory.lastSwapTick || -1000) > 30) {
    memory.wantSwap = false;
    memory.lastSwapTick = ctx.tick;
    down.alt = true;
    pressed.alt = true;
    memory.chargingBot = false;
  }

  // Movement intent.
  let moveInput = { x: 0, y: 0 };
  let wantSprint = false;
  if (memory.intent === 'fight' && memory.targetPos) {
    const dx = memory.targetPos.x - me.pos.x;
    const dz = memory.targetPos.z - me.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const ideal = IDEAL_RANGE[weaponId] || 14;
    const toTarget = { x: dx / dist, z: dz / dist };
    const strafe = { x: -toTarget.z * (memory.strafeDir || 1), z: toTarget.x * (memory.strafeDir || 1) };
    let radial = 0;
    if (dist > ideal + 2) radial = 1;
    else if (dist < ideal - 3) radial = -0.7;
    const dir = {
      x: toTarget.x * radial + strafe.x * (radial === 0 ? 1 : 0.45),
      z: toTarget.z * radial + strafe.z * (radial === 0 ? 1 : 0.45),
    };
    const len = Math.hypot(dir.x, dir.z) || 1;
    memory.moveDirWorld = { x: dir.x / len, z: dir.z / len };
    moveInput = worldToMove({ x: (dir.x / len) * settings.speedScale, z: (dir.z / len) * settings.speedScale }, memory.aimYaw);
    if (memory.crouchMode && !down.primary) {
      down.crouch = true;
    }
  } else if (memory.path && memory.pathIndex < memory.path.length) {
    // Follow waypoints, requesting a jump up onto a higher next waypoint.
    while (memory.pathIndex < memory.path.length) {
      const wp = memory.path[memory.pathIndex];
      const horiz = Math.hypot(wp.x - me.pos.x, wp.z - me.pos.z);
      if (horiz < 1.1 && Math.abs(wp.y - me.pos.y) < 1.4) {
        memory.pathIndex += 1;
        continue;
      }
      break;
    }
    const wp = memory.dest && memory.pathIndex >= memory.path.length
      ? memory.dest
      : memory.path[memory.pathIndex];
    if (wp) {
      const dx = wp.x - me.pos.x;
      const dz = wp.z - me.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.4) {
        memory.moveDirWorld = { x: dx / dist, z: dz / dist };
        moveInput = worldToMove(
          { x: (dx / dist) * settings.speedScale, z: (dz / dist) * settings.speedScale },
          memory.aimYaw,
        );
        wantSprint = dist > 8 && memory.intent !== 'fight';
        if (wp.y - me.pos.y > 0.5 && dist < 2.4 && me.grounded
          && ctx.tick >= (memory.nextJumpTick || 0)) {
          down.jump = true;
          memory.nextJumpTick = ctx.tick + 30;
        }
      }
    }
    // Hard bots slide along straight roam runs; normal bots sometimes.
    if (wantSprint && me.grounded && ctx.tick >= (memory.nextSlideTick || 0)
      && ctx.rng.chance(settings.slideChance * 0.05) && !memory.lastCrouchOut) {
      down.crouch = true;
      pressed.crouch = true;
      memory.nextSlideTick = ctx.tick + 240;
    }
  }

  // Stuck against a wall while trying to move: sidestep along it (with a
  // hopeful jump) and repath via a detour point, instead of pushing forever.
  // Measure actual displacement since the last call: velocity stays high
  // while pushing into a wall (the mover keeps the wish velocity), so a
  // velocity check alone never notices being stuck.
  if (typeof memory.stuckX !== 'number') {
    memory.stuckX = me.pos.x;
    memory.stuckZ = me.pos.z;
    memory.stuckTicks = 0;
  }
  const travelled = Math.hypot(me.pos.x - memory.stuckX, me.pos.z - memory.stuckZ);
  if (memory.wantedMove && me.grounded && travelled < 0.015) {
    memory.stuckTicks = (memory.stuckTicks || 0) + 1;
  } else {
    memory.stuckTicks = 0;
  }
  memory.stuckX = me.pos.x;
  memory.stuckZ = me.pos.z;
  if ((memory.stuckTicks || 0) > 25 && ctx.tick - (memory.lastRecoverTick || -1000) > 60) {
    const dir = pickRecoveryDirection(me, world, memory, ctx);
    memory.recoverDir = dir;
    memory.recoverUntilTick = ctx.tick + 50;
    memory.lastRecoverTick = ctx.tick;
    memory.stuckTicks = 0;
    const detourX = clamp(me.pos.x + dir.x * 7, -28, 28);
    const detourZ = clamp(me.pos.z + dir.z * 7, -28, 28);
    const detourY = groundHeightAt(world, detourX, detourZ, me.pos.y + 2);
    memory.dest = {
      x: detourX,
      y: detourY === null ? me.pos.y : detourY,
      z: detourZ,
    };
    memory.intent = 'roam';
    memory.pathKey = '';
    down.jump = true;
    memory.nextJumpTick = ctx.tick + 30;
  }
  if (memory.recoverDir && ctx.tick < (memory.recoverUntilTick || 0)) {
    moveInput = worldToMove(
      { x: memory.recoverDir.x * settings.speedScale, z: memory.recoverDir.z * settings.speedScale },
      memory.aimYaw,
    );
    wantSprint = false;
    memory.moveDirWorld = { ...memory.recoverDir };
  }
  memory.wantedMove = Math.hypot(moveInput.x, moveInput.y) > 0.35;

  if (wantSprint) {
    down.dash = true;
  }
  memory.lastCrouchOut = Boolean(down.crouch);

  const input = {
    move: moveInput,
    look: { yaw: memory.aimYaw, pitch: memory.aimPitch },
  };
  if (Object.keys(down).length > 0) input.down = down;
  if (Object.keys(pressed).length > 0) input.pressed = pressed;
  return input;
}

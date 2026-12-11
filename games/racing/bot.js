// Drift Derby bots: follow the precomputed racing line with a reaction
// delay, brake for corners, drift when the bend is big enough, and (hard
// only) take shortcuts. Difficulty sets speed use, line noise, reaction
// time and drift timing. Bots only use their own kart, the public track
// geometry and the visible positions of the other karts.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import { TOP_SPEED } from './kart.js';
import { getTrack } from './tracks/index.js';
import { forwardDistance, sampleAtDistance } from './track.js';
import { surfaceAt } from './track-query.js';

const SETTINGS = {
  easy: {
    delayTicks: 27, speedUse: 0.88, cornerFactor: 0.92, brakeRate: 0.4,
    lineNoise: 70, lookahead: 0.85, driftChance: 0.45, driftAngle: 1.0,
    driftDuration: 0.8, brakeStrength: 0.8, reverseTicks: 34,
  },
  normal: {
    delayTicks: 16, speedUse: 0.95, cornerFactor: 0.97, brakeRate: 0.55,
    lineNoise: 34, lookahead: 1, driftChance: 0.75, driftAngle: 0.62,
    driftDuration: 1.35, brakeStrength: 0.9, reverseTicks: 44,
  },
  hard: {
    delayTicks: 9, speedUse: 1, cornerFactor: 0.96, brakeRate: 0.56,
    lineNoise: 14, lookahead: 1.12, driftChance: 0.95, driftAngle: 0.38,
    driftDuration: 1.95, brakeStrength: 1, reverseTicks: 54,
  },
};

const CORNER_SURFACE_FACTOR = {
  road: 1, dirt: 0.95, grass: 0.9, sand: 0.86, ice: 0.76, snow: 0.9,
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
 * Speed a corner sample allows, before braking distance is considered.
 * @param {number} kappa - Signed curvature at the sample.
 * @param {object} settings - The difficulty settings.
 * @param {number} surfaceFactor - Corner factor for the surface under the kart.
 * @returns {number} The corner speed in px/s.
 */
function cornerSpeedFor(kappa, settings, surfaceFactor) {
  return (TOP_SPEED / (1 + Math.abs(kappa) * 450)) * settings.cornerFactor * surfaceFactor;
}

/**
 * Choose the target point, target speed and drift intent at a think tick.
 * @param {object} state - The game state.
 * @param {object} me - The bot kart.
 * @param {object} track - The runtime track.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @param {object} settings - The difficulty settings.
 * @param {string} difficulty - The bot difficulty.
 * @returns {void}
 */
function decide(state, me, track, ctx, settings, difficulty) {
  const memory = ctx.memory;
  const speed = Math.hypot(me.vx, me.vy);
  const surface = surfaceAt(track, me.x, me.y, me.sampleIndex);
  const surfaceFactor = CORNER_SURFACE_FACTOR[me.surface] || 1;

  // Stuck detection: barely moved since the last think while trying to go.
  if (typeof memory.lastThinkX === 'number' && ctx.tick > 150) {
    const moved = Math.hypot(me.x - memory.lastThinkX, me.y - memory.lastThinkY);
    if (moved < 28 && speed < 60 && ctx.tick >= (memory.reverseUntilTick || 0)) {
      memory.reverseUntilTick = ctx.tick + settings.reverseTicks;
    }
  }
  memory.lastThinkX = me.x;
  memory.lastThinkY = me.y;

  memory.lineNoise = ctx.rng.range(-settings.lineNoise, settings.lineNoise);
  const lookahead = clamp(speed * 0.55, 220, 680) * settings.lookahead;
  const at = sampleAtDistance(track, me.distAlong + lookahead);
  let targetX = at.lineX + at.nx * memory.lineNoise;
  let targetY = at.lineY + at.ny * memory.lineNoise;

  // Nudge wide of a kart sitting on the line ahead (minimap-visible info).
  const fx = Math.cos(me.angle);
  const fy = Math.sin(me.angle);
  const nx = -fy;
  const ny = fx;
  for (const other of state.karts) {
    if (other.id === me.id) continue;
    const dx = other.x - me.x;
    const dy = other.y - me.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10 || dist > 260) continue;
    const ahead = (dx * fx + dy * fy) / dist;
    const side = (dx * nx + dy * ny) / dist;
    if (ahead > 0.55 && Math.abs(side) < 0.5) {
      const push = side >= 0 ? -95 : 95;
      targetX += nx * push;
      targetY += ny * push;
    }
  }
  memory.targetX = targetX;
  memory.targetY = targetY;

  // Target speed: the tightest corner ahead, eased by braking distance.
  let allowed = TOP_SPEED * settings.speedUse * surface.props.speed;
  if (me.finished) allowed *= 0.85;
  for (const aheadDist of [150, 350, 550, 800, 1100]) {
    const sample = sampleAtDistance(track, me.distAlong + aheadDist);
    const corner = cornerSpeedFor(sample.curvature, settings, surfaceFactor);
    const allowedHere = corner + Math.max(0, aheadDist - 100) * settings.brakeRate;
    if (allowedHere < allowed) allowed = allowedHere;
  }
  memory.targetSpeed = allowed;

  // Drift intent from the total bend over the next stretch of road.
  const near = sampleAtDistance(track, me.distAlong + 120);
  const far = sampleAtDistance(track, me.distAlong + 700);
  const bend = Math.abs(wrapAngle(
    Math.atan2(far.ty, far.tx) - Math.atan2(near.ty, near.tx),
  ));
  const newDriftWanted = !me.finished
    && bend > settings.driftAngle
    && speed > 290
    && ctx.rng.chance(settings.driftChance);
  // A drift already running is held until its release time (or a clear
  // overshoot): replanning mid-corner would cut the charge short.
  if (me.drifting && typeof memory.driftReleaseTick === 'number') {
    memory.driftWanted = true;
  } else {
    memory.driftWanted = newDriftWanted;
    if (!newDriftWanted) memory.driftReleaseTick = null;
  }

  // Hard bots take shortcuts: aim at the entry, then the exit rejoin.
  if (difficulty === 'hard') {
    let active = null;
    for (const shortcut of track.shortcuts) {
      if (memory.shortcutId === shortcut.id) {
        active = shortcut;
        break;
      }
      const entryAhead = forwardDistance(track, me.distAlong, shortcut.entryDist);
      if (entryAhead < 650 && entryAhead > 0) {
        active = shortcut;
        memory.shortcutId = shortcut.id;
        break;
      }
    }
    if (active) {
      const missedEntry = !me.inShortcut
        && forwardDistance(track, active.entryDist, me.distAlong) > 260
        && forwardDistance(track, active.entryDist, me.distAlong)
          < forwardDistance(track, active.entryDist, active.exitDist);
      const passedExit = missedEntry
        || forwardDistance(track, active.entryDist, me.distAlong)
          > forwardDistance(track, active.entryDist, active.exitDist) + 180;
      if (passedExit) {
        memory.shortcutId = null;
      } else if (!me.inShortcut) {
        memory.targetX = active.points[0].x;
        memory.targetY = active.points[0].y;
      } else {
        const exit = active.points[active.points.length - 1];
        const rejoin = sampleAtDistance(track, active.exitDist + 260);
        if (Math.hypot(me.x - exit.x, me.y - exit.y) < 220) {
          memory.targetX = rejoin.lineX;
          memory.targetY = rejoin.lineY;
        } else {
          memory.targetX = exit.x;
          memory.targetY = exit.y;
        }
      }
      memory.targetSpeed = Math.min(memory.targetSpeed, TOP_SPEED * 0.62);
    }
  }
}

/**
 * Produce one bot input, honoring the reaction delay through stored plans.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot kart id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = (state.karts || []).find((kart) => kart.id === playerId);
  if (!me) return { move: { x: 0, y: 0 } };
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const track = getTrack(state.trackId);
  const memory = ctx.memory || (ctx.memory = {});
  memory.difficulty = difficulty;

  const hasTarget = typeof memory.targetX === 'number';
  const targetDist = hasTarget ? Math.hypot(memory.targetX - me.x, memory.targetY - me.y) : 0;
  if (!hasTarget || ctx.tick >= (memory.nextThinkTick || 0) || targetDist < 130) {
    decide(state, me, track, ctx, settings, difficulty);
    memory.nextThinkTick = ctx.tick + settings.delayTicks;
  }

  const fx = Math.cos(me.angle);
  const fy = Math.sin(me.angle);
  const forwardSpeed = me.vx * fx + me.vy * fy;
  const speed = Math.hypot(me.vx, me.vy);
  const toTarget = Math.atan2(memory.targetY - me.y, memory.targetX - me.x);
  const diff = wrapAngle(toTarget - me.angle);

  let steer = clamp(diff * 2.2, -1, 1);
  let throttle;
  let dash = false;

  if (ctx.tick < (memory.reverseUntilTick || 0)) {
    // Back out of a wall, nose swinging away from the target side.
    throttle = -0.85;
    steer = diff >= 0 ? -0.8 : 0.8;
    memory.driftWanted = false;
    memory.driftReleaseTick = null;
    memory.driftSign = null;
  } else {
    const targetSpeed = typeof memory.targetSpeed === 'number' ? memory.targetSpeed : TOP_SPEED;
    if (forwardSpeed < targetSpeed - 25) {
      throttle = forwardSpeed < targetSpeed - 140
        ? 1
        : clamp((targetSpeed - forwardSpeed) / 140, 0.15, 1);
    } else {
      throttle = -clamp(((forwardSpeed - targetSpeed) / 220) * settings.brakeStrength, 0.2, 1);
    }

    const pidSteer = steer;
    if (me.drifting && typeof memory.driftReleaseTick === 'number') {
      const overshot = typeof memory.driftSign === 'number'
        && memory.driftSign * diff < -0.7;
      if (ctx.tick >= memory.driftReleaseTick || overshot) {
        memory.driftWanted = false;
        memory.driftReleaseTick = null;
        memory.driftSign = null;
      } else {
        // Hold the drift into the corner; small counter-steer from the
        // heading PID would otherwise fizzle the charge.
        dash = true;
        const sign = typeof memory.driftSign === 'number' ? memory.driftSign : Math.sign(pidSteer) || 1;
        memory.driftSign = sign;
        steer = Math.sign(pidSteer) === sign
          ? sign * Math.max(Math.abs(pidSteer), 0.45)
          : sign * 0.5;
      }
    } else if (memory.driftWanted && Math.abs(pidSteer) > 0.35 && speed > 260) {
      dash = true;
      memory.driftSign = Math.sign(pidSteer);
      memory.driftReleaseTick = ctx.tick + Math.round(settings.driftDuration * 60);
      steer = memory.driftSign * Math.max(Math.abs(pidSteer), 0.45);
    } else if (!me.drifting) {
      memory.driftReleaseTick = null;
      memory.driftSign = null;
    }
  }

  // Keep the move vector inside the unit length the input contract allows.
  let moveX = steer;
  let moveY = -throttle;
  const len = Math.hypot(moveX, moveY);
  if (len > 1) {
    moveX /= len;
    moveY /= len;
  }
  const input = { move: { x: moveX, y: moveY } };
  if (dash) input.down = { dash: true };
  return input;
}

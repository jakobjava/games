// Drift Derby bots: follow the optimized racing line from bot-line.js
// with a speed profile that brakes before corners, plan drifts per
// corner so releases pay level 2 or 3 boosts, aim for boost pads, take
// shortcuts that actually save time, overtake blocked karts on the
// side with room, and recover after bumps and wall hits. Difficulty
// sets speed use, corner scale, braking, line wander, reaction delay
// and drift ambition. 'perfect' is hard with zero noise, used by the
// lap-time bench as the scripted perfect-line driver.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import { TOP_SPEED } from './kart.js';
import { getTrack } from './tracks/index.js';
import {
  getLinePack, lineAtDistance, packForwardDistance, pointOnShortcut,
  shortcutArcAt, toPackDistance,
} from './bot-line.js';
import { findNextCorner, getSpeedProfile, speedAtDistance } from './bot-plan.js';

const SETTINGS = {
  easy: {
    delayTicks: 26, speedUse: 0.9, cornerScale: 1.18, brakeDecel: 600, accel: 470,
    lineBias: 64, lookaheadScale: 0.84,
    driftChance: 0.45, driftLevelCap: 1, driftMinBend: 0.55, kappaThresh: 0.0016,
    driftMinSpeed: 300, driftStartScale: 0.6, driftCooldownTicks: 72,
    reverseTicks: 38, recoverTicks: 54,
    overtakeRange: 320, overtakeOffset: 110,
    shortcutMaxRatio: 0, shortcutSpeedScale: 0.9,
  },
  normal: {
    delayTicks: 14, speedUse: 0.94, cornerScale: 1.45, brakeDecel: 860, accel: 560,
    lineBias: 38, lookaheadScale: 0.96,
    driftChance: 0.8, driftLevelCap: 2, driftMinBend: 0.4, kappaThresh: 0.0012,
    driftMinSpeed: 270, driftStartScale: 0.82, driftCooldownTicks: 56,
    reverseTicks: 48, recoverTicks: 36,
    overtakeRange: 380, overtakeOffset: 125,
    shortcutMaxRatio: 0.86, shortcutSpeedScale: 0.94,
  },
  hard: {
    delayTicks: 7, speedUse: 1, cornerScale: 1.75, brakeDecel: 1100, accel: 640,
    lineBias: 13, lookaheadScale: 1.08,
    driftChance: 0.97, driftLevelCap: 3, driftMinBend: 0.28, kappaThresh: 0.0009,
    driftMinSpeed: 240, driftStartScale: 1, driftCooldownTicks: 42,
    reverseTicks: 58, recoverTicks: 24,
    overtakeRange: 430, overtakeOffset: 140,
    shortcutMaxRatio: 0.97, shortcutSpeedScale: 1,
  },
  perfect: {
    delayTicks: 3, speedUse: 1, cornerScale: 1.75, brakeDecel: 1100, accel: 640,
    lineBias: 0, lookaheadScale: 1.08,
    driftChance: 1, driftLevelCap: 3, driftMinBend: 0.28, kappaThresh: 0.0009,
    driftMinSpeed: 240, driftStartScale: 1, driftCooldownTicks: 42,
    reverseTicks: 58, recoverTicks: 24,
    overtakeRange: 430, overtakeOffset: 140,
    shortcutMaxRatio: 0.97, shortcutSpeedScale: 1,
  },
};

/**
 * Pick the bot settings for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal', 'hard' or 'perfect'.
 * @returns {object} The settings row.
 */
function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Slow wander of the target lateral offset, so easier bots weave a
 * little off the perfect line instead of jittering every think tick.
 * @param {object} memory - The bot memory.
 * @param {object} ctx - The simulation context, with per-bot rng.
 * @param {object} settings - The difficulty settings.
 * @returns {void}
 */
function updateBias(memory, ctx, settings) {
  if (typeof memory.biasTarget !== 'number' || ctx.rng.chance(0.2)) {
    memory.biasTarget = ctx.rng.range(-settings.lineBias, settings.lineBias);
  }
  memory.bias = (memory.bias || 0)
    + ((memory.biasTarget || 0) - (memory.bias || 0)) * 0.4;
}

/**
 * Plan the next shortcut commitment, or return the active shortcut.
 * @param {object} me - The bot kart.
 * @param {object} pack - The line pack.
 * @param {object} memory - The bot memory.
 * @param {object} settings - The difficulty settings.
 * @param {number} myDist - My pack distance.
 * @returns {?object} The shortcut plan to follow, or null.
 */
function activeShortcut(me, pack, memory, settings, myDist) {
  if (settings.shortcutMaxRatio <= 0) return null;
  if (!memory.shortcutDone) memory.shortcutDone = {};
  let plan = pack.shortcuts.find((candidate) => candidate.id === memory.shortcutId) || null;
  if (!plan) {
    for (const candidate of pack.shortcuts) {
      if (candidate.ratio >= settings.shortcutMaxRatio) continue;
      const doneAt = memory.shortcutDone[candidate.id] || 0;
      if (me.totalProgress < doneAt) continue;
      const ahead = packForwardDistance(pack, myDist, candidate.entryPackDist);
      if (ahead < 650) {
        plan = candidate;
        memory.shortcutId = candidate.id;
        break;
      }
    }
    if (!plan) return null;
  }
  const passedEntry = packForwardDistance(pack, plan.entryPackDist, myDist);
  const missed = !me.inShortcut && passedEntry > 240 && passedEntry < plan.mainLength;
  const passedExit = !me.inShortcut && passedEntry > plan.mainLength + 220;
  if (missed || passedExit) {
    memory.shortcutDone[plan.id] = me.totalProgress + pack.length * 0.85;
    memory.shortcutId = null;
    return null;
  }
  return plan;
}

/**
 * Choose target point, target speed and drift intent at a think tick.
 * @param {object} state - The game state.
 * @param {object} me - The bot kart.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @param {object} settings - The difficulty settings.
 * @param {string} difficulty - The bot difficulty.
 * @returns {void}
 */
function decide(state, me, track, pack, ctx, settings, difficulty) {
  const memory = ctx.memory;
  const speed = Math.hypot(me.vx, me.vy);
  const myDist = toPackDistance(pack, me.distAlong);
  memory.shortcutMode = false;
  memory.driftPlan = null;

  // Stuck detection: barely progressed since the last think at speed.
  if (typeof memory.lastProgress === 'number' && ctx.tick > 150) {
    const progressed = me.totalProgress - memory.lastProgress;
    const elapsed = ctx.tick - (memory.lastThinkTick || 0);
    if (progressed < 26 && elapsed >= 18 && speed < 85) {
      memory.reverseUntilTick = ctx.tick + settings.reverseTicks;
    }
  }
  memory.lastProgress = me.totalProgress;
  memory.lastThinkTick = ctx.tick;
  updateBias(memory, ctx, settings);

  const profile = getSpeedProfile(track, pack, difficulty, {
    cornerScale: settings.cornerScale,
    topSpeed: TOP_SPEED * settings.speedUse,
    brakeDecel: settings.brakeDecel,
    accel: settings.accel,
  });

  // Shortcut mode wins over the main line while it is active.
  const plan = activeShortcut(me, pack, memory, settings, myDist);
  if (plan) {
    memory.shortcutMode = true;
    const look = clamp(170 + speed * 0.45, 230, 540);
    if (!me.inShortcut) {
      const entry = pointOnShortcut(plan, Math.min(150, plan.cutLength * 0.4));
      memory.targetX = entry.x;
      memory.targetY = entry.y;
      memory.targetSpeed = Math.min(plan.capSpeed, TOP_SPEED * 0.82) * settings.shortcutSpeedScale;
    } else {
      const arc = shortcutArcAt(plan, me.x, me.y);
      if (arc > plan.cutLength - 270) {
        const rejoin = lineAtDistance(track, pack, plan.exitPackDist + 340);
        memory.targetX = rejoin.lineX;
        memory.targetY = rejoin.lineY;
      } else {
        const ahead = pointOnShortcut(plan, arc + look);
        memory.targetX = ahead.x;
        memory.targetY = ahead.y;
      }
      memory.targetSpeed = plan.capSpeed * settings.shortcutSpeedScale;
    }
    return;
  }

  // Main line: pure-pursuit target on the optimized line.
  const lookahead = clamp(200 + speed * 0.52, 260, 800) * settings.lookaheadScale;
  const at = lineAtDistance(track, pack, myDist + lookahead);
  const limit = at.w * 0.8;
  let extra = memory.bias || 0;

  // Overtaking: a kart ahead on our line gets passed on the roomy side,
  // biased to the inside of the next bend, until the pass completes.
  let followSpeed = null;
  let blocker = null;
  let blockerDist = Infinity;
  let blockerLat = 0;
  for (const other of state.karts) {
    if (other.id === me.id || other.inShortcut) continue;
    const otherDist = toPackDistance(pack, other.distAlong);
    const fwd = packForwardDistance(pack, myDist, otherDist);
    if (fwd < 35 || fwd > settings.overtakeRange || fwd >= blockerDist) continue;
    const otherAt = lineAtDistance(track, pack, otherDist);
    const otherLat = (other.x - otherAt.x) * otherAt.nx + (other.y - otherAt.y) * otherAt.ny;
    if (Math.abs(otherLat - otherAt.offset) > 150) continue;
    blocker = other;
    blockerDist = fwd;
    blockerLat = otherLat;
  }
  if (blocker) {
    if (memory.overtakeFor !== blocker.id || ctx.tick >= (memory.overtakeUntil || 0)) {
      const inside = Math.sign(at.kappa);
      const scorePos = (limit - blockerLat) + (inside > 0 ? 70 : -30);
      const scoreNeg = (blockerLat + limit) + (inside < 0 ? 70 : -30);
      memory.overtakeSide = scorePos >= scoreNeg ? 1 : -1;
      memory.overtakeFor = blocker.id;
      memory.overtakeUntil = ctx.tick + 110;
    }
    const side = memory.overtakeSide || 1;
    const desired = clamp(
      blockerLat + side * (settings.overtakeOffset + 55), -limit, limit,
    );
    extra += desired - at.offset;
    memory.overtakeExtra = extra - (memory.bias || 0);
    if (blockerDist < 180) {
      followSpeed = Math.hypot(blocker.vx, blocker.vy) + 30;
    }
  } else {
    memory.overtakeExtra = (memory.overtakeExtra || 0) * 0.5;
    extra += memory.overtakeExtra || 0;
    memory.overtakeFor = null;
  }
  const totalLat = clamp(at.offset + extra, -limit, limit);
  const lateralExtra = totalLat - at.offset;
  memory.targetX = at.lineX + at.nx * lateralExtra;
  memory.targetY = at.lineY + at.ny * lateralExtra;

  // Boost pads near the line are worth a small deviation: aim straight
  // at the pad center once close enough that the detour is trivial.
  let padTarget = null;
  let padFwd = Infinity;
  for (const pad of pack.pads) {
    if (pad.lineDist > 340) continue;
    const fwd = packForwardDistance(pack, myDist, pad.distAlong);
    if (fwd < 330 && fwd > 0 && fwd < padFwd) {
      padTarget = pad;
      padFwd = fwd;
    }
  }
  if (padTarget) {
    memory.targetX = padTarget.x;
    memory.targetY = padTarget.y;
  }

  // Speed from the difficulty profile, with reaction lead and caps for
  // recovery, following a blocker too closely, and facing backwards.
  const lead = speed * (settings.delayTicks / 60) * 0.55;
  let targetSpeed = speedAtDistance(track, pack, profile, myDist + lead);
  if (me.finished) targetSpeed *= 0.88;
  if (ctx.tick < (memory.recoverUntilTick || 0)) targetSpeed *= 0.74;
  if (followSpeed !== null) targetSpeed = Math.min(targetSpeed, followSpeed);
  const headingDiff = Math.abs(wrapAngle(
    Math.atan2(memory.targetY - me.y, memory.targetX - me.x) - me.angle,
  ));
  if (headingDiff > 1.2) targetSpeed = Math.min(targetSpeed, 270);
  if (headingDiff > 2.6 && speed < 70 && ctx.tick > 120) {
    memory.reverseUntilTick = ctx.tick + Math.round(settings.reverseTicks * 0.7);
  }
  memory.targetSpeed = targetSpeed;

  // Drift planning: size up the next corner and pick the boost level
  // its traversal time can actually pay for.
  if (!me.finished && !me.drifting && ctx.tick >= (memory.driftCooldownUntil || 0)) {
    const corner = findNextCorner(
      track, pack, profile, myDist + 90, settings.kappaThresh, 1500,
    );
    if (corner && corner.bend >= settings.driftMinBend) {
      const key = `${Math.round(corner.entryDist / 50)}:${me.lap}`;
      if (memory.driftCornerKey !== key) {
        memory.driftCornerKey = key;
        memory.driftCornerAccepted = ctx.rng.chance(settings.driftChance);
      }
      if (memory.driftCornerAccepted) {
        const estimate = (corner.length / Math.max(160, corner.avgSpeed)) * 1.07;
        const levelCap = settings.driftLevelCap;
        let level = 0;
        let duration = 0;
        if (levelCap >= 3 && estimate >= 1.68) {
          level = 3;
          duration = 1.84;
        } else if (levelCap >= 2 && estimate >= 1.1) {
          level = 2;
          duration = 1.24;
        } else if (estimate >= 0.52) {
          level = 1;
          duration = 0.64;
        }
        if (level > 0) {
          memory.driftPlan = {
            sign: corner.sign,
            entryDist: corner.entryDist,
            durationTicks: Math.round(duration * 60),
            level,
          };
        }
      }
    }
  }
}

/**
 * Produce one bot input, honoring the reaction delay through stored
 * plans: steering and throttle run every tick against the last plan,
 * while target, speed and drift intent refresh at difficulty intervals.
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
  const pack = getLinePack(track);
  const memory = ctx.memory || (ctx.memory = {});
  memory.difficulty = difficulty;
  if (typeof memory.bias !== 'number') memory.bias = 0;

  const speed = Math.hypot(me.vx, me.vy);
  // Bump and wall-hit recovery: a sudden velocity change means the
  // plan no longer matches the kart; slow down and rejoin the line.
  if (typeof memory.prevVx === 'number') {
    const dv = Math.hypot(me.vx - memory.prevVx, me.vy - memory.prevVy);
    if (dv > 160 && speed < (memory.prevSpeed || 0) - 70) {
      memory.recoverUntilTick = ctx.tick + settings.recoverTicks;
      memory.driftPlan = null;
      memory.activeDrift = null;
    }
  }
  memory.prevVx = me.vx;
  memory.prevVy = me.vy;
  memory.prevSpeed = speed;

  const hasTarget = typeof memory.targetX === 'number';
  const targetDist = hasTarget ? Math.hypot(memory.targetX - me.x, memory.targetY - me.y) : 0;
  if (!hasTarget || ctx.tick >= (memory.nextThinkTick || 0) || targetDist < 120) {
    decide(state, me, track, pack, ctx, settings, difficulty);
    memory.nextThinkTick = ctx.tick + settings.delayTicks;
  }

  const fx = Math.cos(me.angle);
  const fy = Math.sin(me.angle);
  const forwardSpeed = me.vx * fx + me.vy * fy;
  const toTarget = Math.atan2(memory.targetY - me.y, memory.targetX - me.x);
  const diff = wrapAngle(toTarget - me.angle);
  const recovering = ctx.tick < (memory.recoverUntilTick || 0);

  let steer = clamp(diff * (recovering ? 2.6 : 2.3), -1, 1);
  let throttle;
  let dash = false;

  if (ctx.tick < (memory.reverseUntilTick || 0)) {
    throttle = -0.85;
    steer = diff >= 0 ? -0.85 : 0.85;
    memory.driftPlan = null;
    memory.activeDrift = null;
  } else {
    const targetSpeed = typeof memory.targetSpeed === 'number'
      ? memory.targetSpeed : TOP_SPEED;
    const err = targetSpeed - forwardSpeed;
    if (err > 30) {
      throttle = err > 180 ? 1 : clamp(err / 180, 0.3, 1);
    } else if (err < -30) {
      throttle = clamp(err / 180, -1, -0.25);
    } else {
      throttle = 0.15;
    }

    if (me.drifting) {
      const active = memory.activeDrift;
      const durationTicks = active ? active.durationTicks : 76;
      const sign = active ? active.sign : Math.sign(steer) || 1;
      const kappaHere = lineAtDistance(track, pack, toPackDistance(pack, me.distAlong)).kappa;
      const cornerFlipped = me.driftTime >= 0.62
        && Math.sign(kappaHere) === -sign
        && Math.abs(kappaHere) > settings.kappaThresh * 1.6;
      if (me.driftTime * 60 >= durationTicks || cornerFlipped) {
        memory.activeDrift = null;
        memory.driftCooldownUntil = ctx.tick + settings.driftCooldownTicks;
      } else {
        // Hold dash to keep charging, but steer by pursuit: heading
        // must follow the track around the bend, so countersteer as
        // the slide develops instead of winding the kart into a spin.
        // The magnitude floor keeps the physics drift alive.
        dash = true;
        if (Math.abs(steer) < 0.38) {
          const dirSign = diff * sign < -0.9
            ? Math.sign(diff)
            : sign;
          steer = dirSign * 0.38;
        }
      }
    } else if (
      memory.driftPlan && !recovering && !memory.shortcutMode
      && ctx.tick >= (memory.driftCooldownUntil || 0)
    ) {
      const plan = memory.driftPlan;
      const myDist = toPackDistance(pack, me.distAlong);
      let toEntry = packForwardDistance(pack, myDist, plan.entryDist);
      if (toEntry > pack.length / 2) toEntry -= pack.length;
      const startWindow = clamp(speed * 0.3, 110, 360) * settings.driftStartScale;
      if (toEntry < -450) {
        memory.driftPlan = null;
      } else if (
        toEntry <= startWindow && speed > settings.driftMinSpeed
        && Math.sign(steer) === plan.sign && Math.abs(steer) > 0.28
      ) {
        dash = true;
        memory.activeDrift = { sign: plan.sign, durationTicks: plan.durationTicks };
        steer = plan.sign * Math.max(Math.abs(steer), 0.5);
        memory.driftPlan = null;
      }
    }
  }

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

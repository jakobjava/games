// Drift Derby bots: hard and perfect follow the offline-optimized
// driving per track (bot-optimum.js, produced by
// tools/optimize-racing.mjs from simulated laps) over the racing
// line from bot-line.js, normal follows it scaled back and easy
// keeps cautious base settings. They brake before corners, plan
// drifts per corner so releases pay level 2 or 3 boosts, aim for
// boost pads, take shortcuts that actually save time, overtake on
// the side with room, cover the inside against followers, and
// recover after bumps and wall hits. 'perfect' is the optimum with
// zero noise, used by the lap-time bench.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import { movingBlockPosition } from '../../src/props/index.js';
import { TOP_SPEED, TRICK_TIME } from './kart.js';
import { getTrack } from './tracks/index.js';
import { settingsFor, settingsWithOverride } from './bot-settings.js';
import {
  getLinePack, lineAtDistance, packForwardDistance, pointOnShortcut,
  shortcutArcAt, toPackDistance,
} from './bot-line.js';
import { findNextCorner, getSpeedProfile, speedAtDistance } from './bot-plan.js';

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
 * The teleporter plan this bot is committed to, if any: entered when
 * the entry portal is close ahead and the cut beats the main road,
 * cleared (used or missed) once the kart is past the exit.
 * @param {object} me - The bot kart.
 * @param {object} pack - The line pack.
 * @param {object} memory - The bot memory.
 * @param {object} settings - The difficulty settings.
 * @param {number} myDist - My pack distance.
 * @returns {?object} The teleporter plan to aim at, or null.
 */
function activeTeleporter(me, pack, memory, settings, myDist) {
  if (!settings.teleportMaxRatio || settings.teleportMaxRatio <= 0) return null;
  if (!memory.teleportDoneAt) memory.teleportDoneAt = {};
  let plan = (pack.teleporters || []).find((candidate) => candidate.id === memory.teleportId) || null;
  if (!plan) {
    for (const candidate of pack.teleporters || []) {
      if (candidate.ratio >= settings.teleportMaxRatio) continue;
      if (me.totalProgress < (memory.teleportDoneAt[candidate.id] || 0)) continue;
      if (packForwardDistance(pack, myDist, candidate.entryPackDist) < 700) {
        plan = candidate;
        memory.teleportId = candidate.id;
        break;
      }
    }
    if (!plan) return null;
  }
  const pastExit = packForwardDistance(pack, plan.exitPackDist, myDist);
  const passedEntry = packForwardDistance(pack, plan.entryPackDist, myDist);
  const used = pastExit < 600 && passedEntry > plan.mainLength * 0.5;
  const missed = passedEntry > 300 && passedEntry < plan.mainLength && pastExit > 600;
  if (used || missed) {
    memory.teleportDoneAt[plan.id] = me.totalProgress + pack.length * 0.85;
    memory.teleportId = null;
    return null;
  }
  return plan;
}

/**
 * Steer around solid moving hazards (wrecking balls, traffic blocks,
 * spinners, bumpers, barrels and crates) by shifting the pursuit
 * target to the roomy side of the hazard and capping speed when it
 * fills the road ahead. Moving blocks are predicted half a second
 * ahead because they are pure functions of time.
 * @param {object} state - The game state.
 * @param {object} me - The bot kart.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @returns {void}
 */
function applyHazards(state, me, track, pack, ctx, settings) {
  memoryResetHazard(ctx);
  const props = (state && state.props) || [];
  if (props.length === 0) return;
  const memory = ctx.memory;
  const range = settings.hazardRange || 420;
  const myDist = toPackDistance(pack, me.distAlong);
  const here = lineAtDistance(track, pack, myDist);
  const myLat = (me.x - here.x) * here.nx + (me.y - here.y) * here.ny;
  const speed = Math.hypot(me.vx, me.vy);
  const dirX = speed > 80 ? me.vx / speed : Math.cos(me.angle);
  const dirY = speed > 80 ? me.vy / speed : Math.sin(me.angle);
  for (const prop of props) {
    if (prop.hidden) continue;
    let hx = prop.x;
    let hy = prop.y;
    let radius = 60;
    let slowCap = TOP_SPEED * 0.8;
    if (prop.type === 'movingBlock') {
      const soon = movingBlockPosition(prop, (ctx.time || 0) + 0.45);
      hx = soon.x;
      hy = soon.y;
      radius = Math.hypot(prop.w || 180, prop.h || 180) / 2;
      slowCap = TOP_SPEED * (settings.hazardSlow || 0.55);
    } else if (prop.type === 'spinner') {
      radius = (prop.w || 290) / 2;
      slowCap = TOP_SPEED * (settings.hazardSlow || 0.55);
    } else if (prop.type === 'bumper') {
      radius = prop.r || 56;
    } else if (prop.type === 'barrel') {
      radius = prop.r || 46;
    } else if (prop.type === 'crate' || prop.type === 'glass') {
      radius = Math.hypot(prop.w || 110, prop.h || 110) / 2;
    } else if (prop.type === 'conveyor') {
      // An opposing belt is a treadmill a slow kart may never beat:
      // steer around its end instead of crawling through it. A belt
      // pushing with travel is ignored (free speed).
      const beltDot = Math.cos(prop.angle || 0) * dirX + Math.sin(prop.angle || 0) * dirY;
      if (beltDot > -0.25) continue;
      radius = Math.hypot(prop.w || 300, prop.h || 190) / 2;
      slowCap = TOP_SPEED;
    } else if (prop.type === 'teleporter') {
      // Portals not currently being entered are hazards: driving
      // through the exit portal would teleport the kart backwards.
      if (memory.teleportMode) continue;
      radius = prop.r || 62;
      slowCap = TOP_SPEED;
    } else {
      continue;
    }
    const dx = hx - me.x;
    const dy = hy - me.y;
    const dist = Math.hypot(dx, dy);
    const reach = range + radius;
    if (dist >= reach) continue;
    const dot = dist > 1 ? (dx * dirX + dy * dirY) / dist : 1;
    if (dist > 190 && dot < 0.18) continue;
    const strength = clamp(1 - dist / reach, 0, 1);
    if (strength <= 0) continue;
    const hazardLat = (hx - here.x) * here.nx + (hy - here.y) * here.ny;
    const side = hazardLat >= myLat ? -1 : 1;
    const push = side * strength * (200 + radius * 0.9);
    if (typeof memory.targetX === 'number') {
      memory.targetX += here.nx * push;
      memory.targetY += here.ny * push;
    }
    if (dist < radius + 230) {
      memory.hazardCap = Math.min(memory.hazardCap || Infinity, slowCap);
    }
  }
  // Dropped oils and travelling shells are hazards too: shift the
  // target aside when one lies on the line ahead.
  const movers = [];
  for (const oil of (state && state.oils) || []) {
    if ((ctx.time || 0) < (oil.armAt || 0)) continue;
    movers.push({ x: oil.x, y: oil.y, radius: 54 });
  }
  for (const shell of (state && state.shells) || []) {
    if (shell.ownerId === me.id && (shell.age || 0) < 0.6) continue;
    movers.push({ x: shell.x, y: shell.y, radius: 58 });
  }
  for (const hazard of movers) {
    const dx = hazard.x - me.x;
    const dy = hazard.y - me.y;
    const dist = Math.hypot(dx, dy);
    const reach = range + hazard.radius;
    if (dist >= reach) continue;
    const dot = dist > 1 ? (dx * dirX + dy * dirY) / dist : 1;
    if (dist > 190 && dot < 0.18) continue;
    const strength = clamp(1 - dist / reach, 0, 1);
    if (strength <= 0) continue;
    const hazardLat = (hazard.x - here.x) * here.nx + (hazard.y - here.y) * here.ny;
    const side = hazardLat >= myLat ? -1 : 1;
    const push = side * strength * (200 + hazard.radius * 0.9);
    if (typeof memory.targetX === 'number') {
      memory.targetX += here.nx * push;
      memory.targetY += here.ny * push;
    }
    if (dist < hazard.radius + 200) {
      memory.hazardCap = Math.min(memory.hazardCap || Infinity, TOP_SPEED * 0.85);
    }
  }
}

/**
 * Clear the per-think hazard speed cap.
 * @param {object} ctx - The simulation context, with per-bot memory.
 * @returns {void}
 */
function memoryResetHazard(ctx) {
  if (ctx.memory) ctx.memory.hazardCap = null;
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
  memory.teleportMode = false;
  memory.hazardCap = null;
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

  // Item judgement: spend a held item when the race picture says
  // it pays (a rival close behind for oil or shield, one ahead in
  // range for a shell or magnet, a straight for a boost, a boost
  // gate ahead on a shortcut for the boost item). Easier bots
  // hesitate: the chance roll is their difficulty.
  memory.useItem = false;
  if (me.item && (settings.itemChance || 0) > 0 && ctx.rng.chance(settings.itemChance)) {
    let aheadGap = Infinity;
    let behindGap = Infinity;
    for (const other of state.karts || []) {
      if (other.id === me.id) continue;
      if ((other.level || 0) !== (me.level || 0)) continue;
      const otherDist = toPackDistance(pack, other.distAlong);
      aheadGap = Math.min(aheadGap, packForwardDistance(pack, myDist, otherDist));
      behindGap = Math.min(behindGap, packForwardDistance(pack, otherDist, myDist));
    }
    const kappaAhead = Math.abs(lineAtDistance(track, pack, myDist + 350).kappa);
    let gateAhead = false;
    if (me.inShortcut) {
      for (const candidate of pack.shortcuts) {
        if (typeof candidate.boostGateArc !== 'number') continue;
        const arc = shortcutArcAt(candidate, me.x, me.y);
        if (arc < candidate.boostGateArc && candidate.boostGateArc - arc < 650) gateAhead = true;
      }
    }
    if (me.item === 'boost') {
      memory.useItem = (speed > 260 && kappaAhead < 0.0011)
        || gateAhead
        || ((me.place || 1) >= 6 && speed > 320);
    } else if (me.item === 'shield') {
      memory.useItem = behindGap < 520;
    } else if (me.item === 'oil') {
      memory.useItem = behindGap < 420;
    } else if (me.item === 'shell') {
      memory.useItem = aheadGap < 950;
    } else if (me.item === 'magnet') {
      memory.useItem = aheadGap < 780;
    }
  }

  const profileKey = [
    difficulty,
    Math.round(settings.cornerScale * 100),
    Math.round(settings.brakeDecel),
    Math.round(settings.accel),
    Math.round(settings.speedUse * 100),
  ].join(':');
  const profile = getSpeedProfile(track, pack, profileKey, {
    cornerScale: settings.cornerScale,
    topSpeed: TOP_SPEED * settings.speedUse,
    brakeDecel: settings.brakeDecel,
    accel: settings.accel,
  });

  // Teleporter entry wins over everything while committed: aim at
  // the entry portal at racing speed and let the props library move
  // the kart (keeping its velocity) to the exit.
  const teleporter = activeTeleporter(me, pack, memory, settings, myDist);
  if (teleporter) {
    memory.shortcutMode = true;
    memory.teleportMode = true;
    memory.targetX = teleporter.entry.x;
    memory.targetY = teleporter.entry.y;
    memory.targetSpeed = speedAtDistance(track, pack, profile, myDist + 180);
    applyHazards(state, me, track, pack, ctx, settings);
    if (memory.hazardCap) {
      memory.targetSpeed = Math.min(memory.targetSpeed, memory.hazardCap);
    }
    return;
  }

  // Boost gate recovery: a kart inside a gated shortcut without a
  // boost (committed to the shortcut or merely clipped through its
  // mouth) aims for the gate pad first, because the gate ahead
  // only lets boosted karts through and bouncing off it forever
  // would loop. This wins over the shortcut and main-line plans.
  if (me.inShortcut && (me.boostTime || 0) <= 0 && me.hopTime <= 0) {
    for (const candidate of pack.shortcuts) {
      if (typeof candidate.boostGateArc !== 'number') continue;
      const arc = shortcutArcAt(candidate, me.x, me.y);
      if (arc >= candidate.boostGateArc - 10) continue;
      const onCut = pointOnShortcut(candidate, arc);
      if (Math.hypot(me.x - onCut.x, me.y - onCut.y) > candidate.w + candidate.runoff) continue;
      memory.shortcutMode = true;
      const padPoint = pointOnShortcut(candidate, candidate.gatePadArc || 0);
      memory.targetX = padPoint.x;
      memory.targetY = padPoint.y;
      memory.targetSpeed = candidate.capSpeed * settings.shortcutSpeedScale;
      applyHazards(state, me, track, pack, ctx, settings);
      if (memory.hazardCap) {
        memory.targetSpeed = Math.min(memory.targetSpeed, memory.hazardCap);
      }
      return;
    }
  }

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
      // Boost gate: an unboosted kart aims for the gate pad just
      // before the gate, because the gate only lets boosted karts
      // through.
      if (typeof plan.boostGateArc === 'number' && (me.boostTime || 0) <= 0 && me.hopTime <= 0) {
        const arc = shortcutArcAt(plan, me.x, me.y);
        if (arc < plan.boostGateArc - 10) {
          const padPoint = pointOnShortcut(plan, plan.gatePadArc || 0);
          memory.targetX = padPoint.x;
          memory.targetY = padPoint.y;
        }
      }
    }
    applyHazards(state, me, track, pack, ctx, settings);
    if (memory.hazardCap) {
      memory.targetSpeed = Math.min(memory.targetSpeed, memory.hazardCap);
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
    if ((other.level || 0) !== (me.level || 0)) continue;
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
    // Draft first: tuck in behind for a second to charge the
    // slipstream boost, then overtake with the extra pace. The
    // roll is per rival and per difficulty, so easy bots often
    // just dive past without drafting.
    let drafting = false;
    if ((settings.draftChance || 0) > 0 && blockerDist > 115 && blockerDist < 340
      && (me.slipTime || 0) < 1 && (me.slipCd || 0) <= 0) {
      if (memory.draftFor !== blocker.id) {
        memory.draftFor = blocker.id;
        memory.draftRoll = ctx.rng.chance(settings.draftChance);
      }
      drafting = Boolean(memory.draftRoll);
    } else {
      memory.draftFor = null;
    }
    if (drafting) {
      extra += blockerLat - at.offset;
      memory.overtakeExtra = extra - (memory.bias || 0);
      if (blockerDist < 210) {
        followSpeed = Math.hypot(blocker.vx, blocker.vy) + 25;
      }
    } else if (memory.overtakeFor !== blocker.id || ctx.tick >= (memory.overtakeUntil || 0)) {
      const inside = Math.sign(at.kappa);
      const scorePos = (limit - blockerLat) + (inside > 0 ? 70 : -30);
      const scoreNeg = (blockerLat + limit) + (inside < 0 ? 70 : -30);
      memory.overtakeSide = scorePos >= scoreNeg ? 1 : -1;
      memory.overtakeFor = blocker.id;
      memory.overtakeUntil = ctx.tick + 110;
    }
    if (!drafting) {
      const side = memory.overtakeSide || 1;
      const desired = clamp(
        blockerLat + side * (settings.overtakeOffset + 55), -limit, limit,
      );
      extra += desired - at.offset;
      memory.overtakeExtra = extra - (memory.bias || 0);
      if (blockerDist < 180) {
        followSpeed = Math.hypot(blocker.vx, blocker.vy) + 30;
      }
    }
  } else {
    memory.overtakeExtra = (memory.overtakeExtra || 0) * 0.5;
    extra += memory.overtakeExtra || 0;
    memory.overtakeFor = null;
    // Defence: a rival closing from behind gets the inside of the next
    // bend covered for a moment, so passes have to go the long way.
    if (difficulty === 'hard' || difficulty === 'perfect' || difficulty === 'normal') {
      let followerClose = false;
      for (const other of state.karts) {
        if (other.id === me.id || other.inShortcut) continue;
        if ((other.level || 0) !== (me.level || 0)) continue;
        const otherDist = toPackDistance(pack, other.distAlong);
        const behind = packForwardDistance(pack, otherDist, myDist);
        if (behind < 40 || behind > 260) continue;
        const otherAt = lineAtDistance(track, pack, otherDist);
        const otherLat = (other.x - otherAt.x) * otherAt.nx + (other.y - otherAt.y) * otherAt.ny;
        if (Math.abs(otherLat - at.offset) < 190) followerClose = true;
      }
      if (followerClose) {
        const insideSign = Math.sign(at.kappa) || Math.sign(at.offset) || 1;
        extra += insideSign * (difficulty === 'normal' ? 55 : 85);
      }
    }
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
    if ((pad.trackLevel || 0) !== (me.level || 0)) continue;
    if (pad.lineDist > (settings.padAimDist || 340)) continue;
    const fwd = packForwardDistance(pack, myDist, pad.distAlong);
    if (fwd < (settings.padAimRange || 330) && fwd > 0 && fwd < padFwd) {
      padTarget = pad;
      padFwd = fwd;
    }
  }
  if (padTarget) {
    memory.targetX = padTarget.x;
    memory.targetY = padTarget.y;
  }

  // Empty hands? Aim for the next item box row like a boost pad.
  if (!me.item && pack.boxes) {
    let boxTarget = null;
    let boxFwd = Infinity;
    for (const box of pack.boxes) {
      if ((box.trackLevel || 0) !== (me.level || 0)) continue;
      const fwd = packForwardDistance(pack, myDist, box.distAlongPack);
      if (fwd > 0 && fwd < (settings.boxAimRange || 300) && fwd < boxFwd) {
        boxTarget = box;
        boxFwd = fwd;
      }
    }
    if (boxTarget) {
      memory.targetX = boxTarget.x;
      memory.targetY = boxTarget.y;
    }
  }

  // Solid hazards on or near the line (moving blocks, spinners,
  // bumpers, barrels, crates) shift the target aside and cap speed
  // when they fill the road; this is what lets bots time a wrecking
  // ball or thread pinball bumpers instead of blundering into them.
  applyHazards(state, me, track, pack, ctx, settings);

  // Speed from the difficulty profile, with reaction lead and caps for
  // recovery, following a blocker too closely, and facing backwards.
  const lead = speed * (settings.delayTicks / 60) * 0.55;
  let targetSpeed = speedAtDistance(track, pack, profile, myDist + lead);
  if (me.finished) targetSpeed *= 0.88;
  if (memory.hazardCap) targetSpeed = Math.min(targetSpeed, memory.hazardCap);
  if (ctx.tick < (memory.recoverUntilTick || 0)) targetSpeed *= (settings.recoverSlow || 0.74);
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
        const scale = typeof settings.driftDurationScale === 'number'
          ? settings.driftDurationScale : 1;
        if (levelCap >= 3 && estimate >= 1.68) {
          level = 3;
          duration = Math.max(1.84, 1.84 * scale);
        } else if (levelCap >= 2 && estimate >= 1.1) {
          level = 2;
          duration = Math.max(1.24, 1.24 * scale);
        } else if (estimate >= 0.52) {
          level = 1;
          duration = Math.max(0.64, 0.64 * scale);
        }
        if (level > 0) {
          // Per-corner tuning from the offline optimum: this corner's
          // own drift start and release multipliers, when searched.
          const tuningKey = `${Math.round(corner.entryDist / 50)}`;
          const tuning = settings.driftCorners ? settings.driftCorners[tuningKey] : null;
          const tunedDuration = duration * (tuning && tuning.dur ? tuning.dur : 1);
          memory.driftPlan = {
            sign: corner.sign,
            entryDist: corner.entryDist,
            durationTicks: Math.round(tunedDuration * 60),
            level,
            startScaleMul: tuning && tuning.start ? tuning.start : 1,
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
  return botInputWith(state, playerId, ctx, null);
}

/**
 * Produce one bot input with explicit settings overrides merged over
 * the perfect-line base. The offline optimizer uses this to evaluate
 * candidate driving from real simulated laps; the game itself passes
 * null and lets the difficulty (plus the generated optimum) decide.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot kart id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @param {?object} override - Settings fields to override, or null.
 * @returns {object} A partial input.
 */
export function botInputWith(state, playerId, ctx, override) {
  const me = (state.karts || []).find((kart) => kart.id === playerId);
  if (!me) return { move: { x: 0, y: 0 } };
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = override
    ? settingsWithOverride(override)
    : settingsFor(difficulty, state.trackId);
  const track = getTrack(state.trackId);
  const pack = getLinePack(track, settings.lineParams);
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
      const startWindow = clamp(speed * 0.3, 110, 360) * settings.driftStartScale
        * (plan.startScaleMul || 1);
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

  // Spend the held item when the last think said the moment pays.
  // (Pressed edges are what the rules read, so set both down and
  // pressed; a held button alone would never fire the item.)
  if (me.item && memory.useItem) {
    input.down = { ...(input.down || {}), ability: true };
    input.pressed = { ...(input.pressed || {}), ability: true };
    memory.useItem = false;
  }

  // Air tricks: on entering a flight, roll once per hop; press
  // jump early enough in the air for the trick to complete before
  // landing (landing mid-trick fails it, so late presses are held).
  const airNow = me.airTime || 0;
  if (airNow > 0 && !(memory.prevAirTime > 0)) {
    const chance = settings.trickChance || 0;
    memory.wantTrick = chance >= 1 || (chance > 0 && ctx.rng.chance(chance));
  }
  memory.prevAirTime = airNow;
  if (memory.wantTrick && me.hopTime > TRICK_TIME + 0.06 && !me.trickT && !me.trickDone) {
    input.down = { ...(input.down || {}), jump: true };
    input.pressed = { ...(input.pressed || {}), jump: true };
    memory.wantTrick = false;
  }

  return input;
}

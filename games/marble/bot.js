import { clamp, wrapAngle } from '../../src/engine/math.js';
import { courseById } from './courses/index.js';
import { closestOnPath } from './courses/build.js';
import { moverCenterAt } from './elements.js';
import { spinnerAngleAt } from '../../src/props/geometry.js';
import {
  ROLL_DECEL, ROLL_DAMP, GROUND_FORCE,
} from './movement.js';
import {
  SETTINGS, featureProgs, mainSampleAt, pointAhead, curvatureAt, yawTo, worldToMove,
} from './bot-helpers.js';

// Bots follow the course ribbon: they chase a lookahead sample on the main
// track (or on a shortcut beam when on one), cap speed for curvature ahead
// (banked and walled sections allow more), brake downhill through the
// velocity controller, hop gaps, time spinners, wait for and ride moving
// blocks, and take shortcuts on hard. Difficulty sets cruise speed, think
// delay, line error and cornering aggression.

/**
 * Decide the bot's current target on the think timer.
 * @param {object} me - The bot marble.
 * @param {object} ctx - The bot context.
 * @param {object} settings - Difficulty settings.
 * @param {object} course - The course definition.
 * @returns {void}
 */
function decideTarget(me, ctx, settings, course) {
  const memory = ctx.memory;
  const feats = featureProgs(course);
  memory.holdTarget = false;
  memory.moverMode = null;
  memory.noHop = false;
  memory.wantDash = ctx.rng.chance(settings.dashChance);

  if (memory.lastCheckpoint !== me.checkpoint) {
    memory.lastCheckpoint = me.checkpoint;
    memory.shortcutWanted = false;
    memory.stuckTicks = 0;
  }

  // Moving blocks: wait for the platform, ride it, roll off at the far end.
  for (const info of feats.movers) {
    const { prop, index } = info;
    if (me.progress < info.entryProg - 22 || me.progress > info.exitProg + 10) continue;
    const centre = moverCenterAt(prop, ctx.time);
    if (me.onMover === index && me.surfKind === 'mover') {
      memory.moverMode = 'ride';
      const toDist = Math.hypot(centre.x - prop.tx, centre.z - prop.tz);
      if (toDist < 2.4) {
        memory.moverMode = 'exit';
        memory.target = { x: prop.tx, y: prop.ty + (prop.h || 0), z: prop.tz };
        const ahead = mainSampleAt(course, info.exitProg + 5);
        memory.target = { x: ahead.x, y: ahead.y, z: ahead.z };
      } else {
        memory.target = { x: centre.x, y: centre.y + (prop.h || 0), z: centre.z };
      }
      memory.targetRisky = true;
      return;
    }
    if (me.progress < info.entryProg + 2.5 && me.progress > info.entryProg - 22) {
      memory.moverMode = 'wait';
      const fromDist = Math.hypot(centre.x - prop.sx, centre.z - prop.sz);
      const travel = Math.hypot(prop.tx - prop.sx, prop.tz - prop.sz);
      // Board while the platform is still near its dock (its near edge is
      // over the track): the eased motion dwells at the ends, but a centre
      // threshold of 2 m closes before a marble from a hold point arrives.
      if (fromDist < Math.max(2.6, travel * 0.42)) {
        memory.moverMode = 'board';
        memory.target = { x: centre.x, y: centre.y + (prop.h || 0), z: centre.z };
      } else {
        const hold = mainSampleAt(course, Math.max(0, info.entryProg - 1.6));
        memory.holdTarget = true;
        memory.target = { x: hold.x, y: hold.y, z: hold.z };
      }
      memory.targetRisky = true;
      return;
    }
  }

  // Shortcut beams on hard: commit when the entry ramp comes up.
  if (settings.shortcut) {
    const alts = course.altTracks || [];
    for (let a = 0; a < alts.length; a += 1) {
      const alt = alts[a];
      if ((me.trackId || 0) === a + 1) {
        memory.shortcutWanted = true;
        memory.noHop = true;
        const point = pointAhead(course, me, settings.lookahead);
        memory.target = { x: point.x, y: point.y, z: point.z };
        memory.targetRisky = (point.halfW || 3) < 1.8;
        return;
      }
      if ((me.trackId || 0) === 0 && me.progress > alt.entryProg - 30
        && me.progress < alt.entryProg + 1) {
        if (!memory.shortcutWanted) memory.shortcutWanted = ctx.rng.chance(0.85);
        if (memory.shortcutWanted) {
          // Steer onto the entry ramp itself first (where it is still at
          // track level), then follow the beam samples up and along.
          const entry = alt.samples[0];
          const dEntry = Math.hypot(entry.x - me.pos.x, entry.z - me.pos.z);
          if (dEntry > 4) {
            memory.target = { x: entry.x, y: entry.y, z: entry.z };
          } else {
            let nearest = 0;
            let bestDist = Infinity;
            alt.samples.forEach((sample, index) => {
              const distSq = (sample.x - me.pos.x) ** 2 + (sample.z - me.pos.z) ** 2;
              if (distSq < bestDist) { bestDist = distSq; nearest = index; }
            });
            const point = alt.samples[Math.min(alt.samples.length - 1, nearest + 3)];
            memory.target = { x: point.x, y: point.y, z: point.z };
          }
          memory.noHop = true;
          memory.targetRisky = true;
          return;
        }
      }
      if (me.progress > alt.entryProg + 6 && me.progress < alt.exitProg) {
        memory.shortcutWanted = false;
      }
    }
  }
  memory.shortcutWanted = Boolean(memory.shortcutWanted && (me.trackId || 0) > 0);
  if ((me.trackId || 0) === 0) memory.shortcutWanted = false;

  // Pure-pursuit lookahead scales with speed, so tight curves are followed
  // along the ribbon instead of cut across the chord.
  const pursuit = clamp(Math.hypot(me.vel.x, me.vel.z) * 0.85, 5, settings.lookahead);
  let point = pointAhead(course, me, pursuit);
  // Aim at the landing sample while a gap is next, to line up the far edge.
  for (const gap of course.gaps) {
    if (me.progress < gap.s0 + 0.5 && me.progress + settings.lookahead + 2 > gap.s0) {
      point = mainSampleAt(course, gap.s1 + 2.5);
      break;
    }
  }
  const dx = point.x - me.pos.x;
  const dz = point.z - me.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const riskyPoint = (point.halfW || 5) < 1.7 || (point.noSurf === true);
  const errorScale = riskyPoint ? 0.25 : 1;
  const offset = ctx.rng.range(-settings.lineError, settings.lineError) * errorScale;
  memory.target = {
    x: point.x + (-dz / dist) * offset,
    y: point.y,
    z: point.z + (dx / dist) * offset,
  };
  memory.targetRisky = riskyPoint;

  // Spinner lanes: aim beside the hub (the bar's surface velocity is zero
  // at its centre, so the hub lane is a trap), and hold before the bar if
  // it will sweep this lane when the bot would arrive there.
  const speedNow = Math.hypot(me.vel.x, me.vel.z);
  for (const info of feats.spinners) {
    const ahead = info.prog - me.progress;
    if (ahead < 4 || ahead > 22) continue;
    const spinSample = mainSampleAt(course, info.prog);
    const marbleLat = (me.pos.x - spinSample.x) * spinSample.rx
      + (me.pos.z - spinSample.z) * spinSample.rz;
    // Choose a lane once per approach and keep it (no dancing at the hub).
    if (!memory.spinnerLane || memory.spinnerLane.prog !== info.prog) {
      memory.spinnerLane = {
        prog: info.prog,
        side: marbleLat >= 0 ? 1 : -1,
      };
    }
    const laneSide = memory.spinnerLane.side;
    memory.target = {
      x: memory.target.x + spinSample.rx * laneSide * 2.3,
      y: memory.target.y,
      z: memory.target.z + spinSample.rz * laneSide * 2.3,
    };
    memory.targetRisky = true;
    const arrival = ahead / Math.max(4, speedNow);
    const angle = spinnerAngleAt(info.prop, ctx.time + arrival);
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const half = (info.prop.w || 6) / 2;
    const ax = info.prop.x - dirX * half;
    const az = info.prop.z - dirZ * half;
    const abx = dirX * (info.prop.w || 6);
    const abz = dirZ * (info.prop.w || 6);
    const lenSq = abx * abx + abz * abz;
    const t = clamp(((memory.target.x - ax) * abx + (memory.target.z - az) * abz) / lenSq, 0, 1);
    const laneDist = Math.hypot(memory.target.x - (ax + abx * t), memory.target.z - (az + abz * t));
    if (laneDist < 1.7) {
      const hold = mainSampleAt(course, Math.max(0, info.prog - 4.5));
      memory.holdTarget = true;
      memory.target = { x: hold.x, y: hold.y, z: hold.z };
      break;
    }
  }
}

/**
 * Produce a bot input: chase the snapshot target with a velocity
 * controller (which brakes downhill), cap speed for curves ahead, hop
 * gaps, and ride moving blocks.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The bot context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return { move: { x: 0, y: 0 } };
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = SETTINGS[difficulty] || SETTINGS.normal;
  const memory = ctx.memory || (ctx.memory = {});
  const course = courseById(state.courseId);
  const dt = ctx.dt || 1 / 60;

  if (typeof memory.yaw !== 'number') memory.yaw = me.yaw || 0;
  // After a spawn/respawn the marble re-anchors to the course heading:
  // adopt that yaw so mouse-delta turning tracks the bot's own heading.
  if (me.lookAnchorPending) memory.yaw = me.yaw || 0;
  if (me.finished || (me.respawnTimer || 0) > 0) {
    return { move: { x: 0, y: 0 }, look: { yaw: memory.yaw, pitch: 0 } };
  }

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decideTarget(me, ctx, settings, course);
    memory.nextThinkTick = ctx.tick + settings.thinkTicks;
  }
  const target = memory.target || { x: me.pos.x, y: me.pos.y, z: me.pos.z - 5 };
  const speedNow = Math.hypot(me.vel.x, me.vel.z);

  // Recovery from being wedged: drive sideways for a short burst.
  if (speedNow < 0.8 && me.grounded && ctx.tick >= (memory.recoverUntilTick || 0)) {
    memory.stuckTicks = (memory.stuckTicks || 0) + 1;
  } else if (speedNow >= 1.2 || !me.grounded) {
    memory.stuckTicks = 0;
  }
  if ((memory.stuckTicks || 0) > 55 && ctx.tick >= (memory.recoverUntilTick || 0)) {
    const side = ctx.rng.chance(0.5) ? 1 : -1;
    const dx = target.x - me.pos.x;
    const dz = target.z - me.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    memory.recoverDir = { x: (-dz / len) * side, z: (dx / len) * side };
    memory.recoverUntilTick = ctx.tick + 45;
    memory.stuckTicks = 0;
  }
  const recovering = memory.recoverDir && ctx.tick < (memory.recoverUntilTick || 0);

  // Progress-stall recovery: a marble can churn its wheels against a guard
  // wall at speed while making no progress. Detect that by progress, not
  // speed, and reverse back along the track to unwedge.
  if (memory.stallTick === undefined) {
    memory.stallTick = ctx.tick;
    memory.stallProg = me.progress || 0;
  }
  if (ctx.tick - memory.stallTick >= 150) {
    const gained = (me.progress || 0) - (memory.stallProg || 0);
    if (gained < 0.8 && !memory.moverMode && !memory.holdTarget && me.surfKind !== 'disc'
      && ctx.tick >= (memory.unstuckUntil || 0)
      && ctx.tick >= (memory.stallCooldownUntil || 0)) {
      const sample = course.samples[typeof me.mainIndex === 'number' ? me.mainIndex : 0];
      if (sample) {
        memory.unstuckDir = { x: -sample.hx, z: -sample.hz };
        memory.unstuckUntil = ctx.tick + 42;
        // Cooldown so a recovery that itself loses progress cannot retrigger
        // in a loop: forward driving gets several seconds to regain ground.
        memory.stallCooldownUntil = ctx.tick + 42 + 300;
      }
    }
    memory.stallTick = ctx.tick;
    memory.stallProg = me.progress || 0;
  }
  const unstuck = memory.unstuckDir && ctx.tick < (memory.unstuckUntil || 0) && !recovering;

  let dirX;
  let dirZ;
  let desiredSpeed;
  if (unstuck) {
    dirX = memory.unstuckDir.x;
    dirZ = memory.unstuckDir.z;
    desiredSpeed = 4.5;
  } else if (recovering) {
    dirX = memory.recoverDir.x;
    dirZ = memory.recoverDir.z;
    desiredSpeed = 5;
  } else {
    const dx = target.x - me.pos.x;
    const dz = target.z - me.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    dirX = dx / dist;
    dirZ = dz / dist;
    desiredSpeed = memory.targetRisky ? settings.riskSpeed : settings.speed;

    // Cap speed for the tightest curve within the braking horizon.
    const horizon = mainSampleAt(course, (me.progress || 0) + settings.lookahead * 2 + 8);
    const horizonIndex = horizon.mainIndex !== undefined ? horizon.mainIndex
      : closestOnPath(course.samples, course.cum, horizon).index;
    let maxCurve = 0;
    const startIndex = typeof me.mainIndex === 'number' ? me.mainIndex : 0;
    for (let i = startIndex; i <= Math.min(horizonIndex, course.samples.length - 1); i += 2) {
      maxCurve = Math.max(maxCurve, curvatureAt(course, i));
    }
    if (maxCurve > 0.015) {
      let latAccel = settings.latAccel;
      const hereSample = course.samples[startIndex];
      if (hereSample && (hereSample.guard || (hereSample.sideRise || 0) > 0.8)) latAccel *= 1.9;
      const curveSpeed = Math.sqrt(latAccel / maxCurve);
      desiredSpeed = Math.min(desiredSpeed, Math.max(4.5, curveSpeed));
    }

    // Platform sections are taken gently.
    const feats = featureProgs(course);
    for (const info of feats.discs) {
      if (Math.abs(info.prog - me.progress) < 7) desiredSpeed = Math.min(desiredSpeed, 8);
    }
    for (const info of feats.seesaws) {
      if (Math.abs(info.prog - me.progress) < 7) desiredSpeed = Math.min(desiredSpeed, 7.5);
    }
    // Enough speed to clear the next gap when close to its edge.
    for (const gap of course.gaps) {
      if (me.progress < gap.s0 && gap.s0 - me.progress < 14) {
        desiredSpeed = Math.max(desiredSpeed, Math.min(16, 7 + gap.len * 1.5));
      }
    }

    if (memory.holdTarget) desiredSpeed = clamp(dist * 0.9, 0, 3.5);
    if (memory.moverMode === 'ride') desiredSpeed = clamp(dist * 0.7, 0, 2);
    if (memory.moverMode === 'exit') desiredSpeed = 5.5;
    if (memory.moverMode === 'board') desiredSpeed = clamp(dist * 1.2, 2, 5.5);
  }

  const desiredVelX = dirX * desiredSpeed;
  const desiredVelZ = dirZ * desiredSpeed;

  const desiredYaw = (recovering || unstuck)
    ? Math.atan2(-dirX, -dirZ)
    : yawTo(me.pos, target);
  const maxTurn = settings.turnRate * dt;
  memory.yaw = wrapAngle(memory.yaw + clamp(wrapAngle(desiredYaw - memory.yaw), -maxTurn, maxTurn));

  // Velocity controller with a friction feedforward: downhill gravity does
  // part of the work and the error term brakes when too fast.
  const feed = clamp((ROLL_DECEL + ROLL_DAMP * desiredSpeed) / GROUND_FORCE, 0, 1)
    * clamp(desiredSpeed / 2, 0, 1);
  let wishX = dirX * feed + (desiredVelX - me.vel.x) * settings.gain;
  let wishZ = dirZ * feed + (desiredVelZ - me.vel.z) * settings.gain;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }
  const move = worldToMove({ x: wishX, z: wishZ }, memory.yaw);

  const down = {};
  const pressed = {};

  // Hop gaps at their edge, and hop when a step ahead shows no surface.
  if (me.grounded && !memory.moverMode && !memory.noHop && !memory.holdTarget && !recovering && !unstuck
    && ctx.tick >= (memory.nextHopTick || 0)) {
    let wantHop = speedNow > 3 && course.gaps.some((gap) => (
      me.progress >= gap.s0 - 1.3 && me.progress <= gap.s0 + 0.6
    ));
    if (!wantHop && speedNow > 2.5) {
      const aheadDist = clamp(speedNow * 0.14, 0.8, 1.4);
      const ahead = mainSampleAt(course, (me.progress || 0) + aheadDist + 1);
      const ax = me.pos.x + dirX * aheadDist;
      const az = me.pos.z + dirZ * aheadDist;
      const lat = (ax - ahead.x) * ahead.rx + (az - ahead.z) * ahead.rz;
      wantHop = Math.abs(lat) > (ahead.halfW || 3) + 0.3 || ahead.noSurf;
    }
    if (wantHop) {
      pressed.jump = true;
      down.jump = true;
      memory.nextHopTick = ctx.tick + 25;
    }
  }
  if (recovering && me.grounded && ctx.tick >= (memory.nextHopTick || 0)) {
    pressed.jump = true;
    down.jump = true;
    memory.nextHopTick = ctx.tick + 25;
  }

  // Dash on straights when the snapshot decided to.
  if (memory.wantDash && !memory.targetRisky && !memory.holdTarget && !memory.moverMode
    && me.grounded && (me.dashCd || 0) <= 0 && speedNow > 3.5
    && speedNow < desiredSpeed - 0.5) {
    const align = (me.vel.x * dirX + me.vel.z * dirZ) / (speedNow || 1);
    if (align > 0.9) {
      pressed.dash = true;
      down.dash = true;
    }
  }

  const input = { move, look: { yaw: memory.yaw, pitch: 0 } };
  if (Object.keys(down).length > 0) input.down = down;
  if (Object.keys(pressed).length > 0) input.pressed = pressed;
  return input;
}

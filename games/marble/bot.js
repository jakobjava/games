import { clamp, wrapAngle } from '../../src/engine/math.js';
import { groundHeightAt } from '../../src/engine/world3d.js';
import { courseById, getCourseWorld } from './courses/index.js';
import { closestOnPath } from './courses/build.js';
import { ferryCenterAt, spinnerAngleAt } from './elements.js';
import {
  groundVectors, ROLL_DECEL, ROLL_DAMP, GROUND_FORCE,
} from './movement.js';

const SETTINGS = {
  easy: {
    thinkTicks: 36, speed: 6.5, riskSpeed: 4, lookahead: 6, lineError: 1.5,
    turnRate: 2.4, gain: 0.3, dashChance: 0, shortcut: false,
  },
  normal: {
    thinkTicks: 18, speed: 8.5, riskSpeed: 4.8, lookahead: 9, lineError: 0.8,
    turnRate: 4, gain: 0.38, dashChance: 0.35, shortcut: false,
  },
  hard: {
    thinkTicks: 9, speed: 10.5, riskSpeed: 6.2, lookahead: 12, lineError: 0.25,
    turnRate: 6, gain: 0.45, dashChance: 0.8, shortcut: true,
  },
};

const ferryInfoCache = new Map();
const gapInfoCache = new Map();

/**
 * Yaw that faces from one point toward another.
 * @param {object} from - Start point {x, z}.
 * @param {object} to - Target point {x, z}.
 * @returns {number} The yaw in radians.
 */
function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/**
 * Ferry entry/exit progress values for a course, computed once.
 * @param {object} course - The course definition.
 * @returns {Array<object>} Ferry info rows with entry/exit progress.
 */
function ferryInfos(course) {
  let infos = ferryInfoCache.get(course.id);
  if (infos) return infos;
  infos = course.movers.map((mover) => ({
    mover,
    entryProgress: closestOnPath(course.path, course.cum, {
      x: mover.entryX, y: mover.topY, z: mover.nearZ,
    }).progress,
    exitProgress: closestOnPath(course.path, course.cum, {
      x: mover.exitX, y: mover.topY, z: mover.farZ,
    }).progress,
  }));
  ferryInfoCache.set(course.id, infos);
  return infos;
}

/**
 * Gap entry/exit progress values and landing points for a course.
 * @param {object} course - The course definition.
 * @returns {Array<object>} Gap info rows.
 */
function gapInfos(course) {
  let infos = gapInfoCache.get(course.id);
  if (infos) return infos;
  infos = course.gaps.map((gap) => {
    const nearProgress = closestOnPath(course.path, course.cum, {
      x: gap.x, y: gap.y, z: gap.z,
    }).progress;
    const farProgress = closestOnPath(course.path, course.cum, {
      x: gap.x, y: gap.y - gap.drop, z: gap.z - gap.len,
    }).progress;
    let landing = course.path[course.path.length - 1];
    for (let index = 0; index < course.path.length; index += 1) {
      if (course.cum[index] >= farProgress + 1) {
        landing = course.path[index];
        break;
      }
    }
    return { gap, nearProgress, farProgress, landing };
  });
  gapInfoCache.set(course.id, infos);
  return infos;
}

/**
 * First path point at least dist metres of progress ahead.
 * @param {object} course - The course definition.
 * @param {object} marble - The bot marble.
 * @param {number} dist - Lookahead distance in metres.
 * @returns {object} The target path point.
 */
function pointAhead(course, marble, dist) {
  const targetProgress = marble.progress + dist;
  let index = marble.pathIndex;
  while (index < course.path.length - 1 && course.cum[index] < targetProgress) {
    index += 1;
  }
  return course.path[index];
}

/**
 * Convert a desired world force direction into a move input for a yaw.
 * @param {object} dir - Desired force {x, z}, length at most 1.
 * @param {number} yaw - Current camera yaw.
 * @returns {{x: number, y: number}} Move input (y negative is forward).
 */
function worldToMove(dir, yaw) {
  const { forward, right } = groundVectors(yaw);
  return {
    x: dir.x * right.x + dir.z * right.z,
    y: -(dir.x * forward.x + dir.z * forward.z),
  };
}

/**
 * Decide the bot's current target on the think timer: a spline point ahead
 * (with a difficulty line offset), a shortcut point on hard, or a ferry
 * phase target. Between thinks the snapshot target is chased.
 * @param {object} state - The game state.
 * @param {object} me - The bot marble.
 * @param {object} ctx - The bot context.
 * @param {object} settings - Difficulty settings.
 * @param {object} course - The course definition.
 * @returns {void}
 */
function decideTarget(state, me, ctx, settings, course) {
  const memory = ctx.memory;
  memory.holdTarget = false;
  memory.ferryTarget = false;
  memory.ferryExit = false;
  memory.spinHold = false;
  memory.wantDash = ctx.rng.chance(settings.dashChance);

  if (memory.lastCheckpoint !== me.checkpoint) {
    memory.lastCheckpoint = me.checkpoint;
    memory.shortcutActive = false;
    memory.stuckTicks = 0;
  }

  // Ferry phases take over near a ferry gap.
  for (const info of ferryInfos(course)) {
    const { mover } = info;
    if (me.progress < info.entryProgress - 45 || me.progress > info.exitProgress + 8) {
      continue;
    }
    const centre = ferryCenterAt(mover, ctx.time);
    if (me.onMover === mover.id) {
      memory.ferryTarget = true;
      if (Math.abs(centre.x - mover.exitX) < 2.2) {
        memory.ferryExit = true;
        memory.target = { x: mover.exitX, y: mover.topY, z: mover.farZ - 4 };
      } else {
        memory.target = { x: centre.x, y: centre.y, z: centre.z };
      }
      return;
    }
    if (me.pos.z > mover.farZ && me.progress < info.exitProgress) {
      memory.ferryTarget = true;
      if (Math.abs(centre.x - mover.entryX) < 2.2) {
        memory.target = { x: centre.x, y: centre.y, z: centre.z };
      } else {
        memory.holdTarget = true;
        memory.target = { x: mover.entryX, y: mover.topY, z: mover.nearZ - 3.5 };
      }
      return;
    }
  }

  // Hard bots take beam shortcuts when one starts ahead.
  if (settings.shortcut) {
    for (const shortcut of course.shortcuts) {
      const entryProgress = course.cum[shortcut.entryIndex] || 0;
      const exitProgress = course.cum[shortcut.exitIndex] || 0;
      const inZone = me.progress > entryProgress - 40 && me.progress < exitProgress + 4;
      if (!inZone) continue;
      if (me.progress < entryProgress - 6 && !memory.shortcutActive) continue;
      if (me.progress > exitProgress) {
        memory.shortcutActive = false;
        continue;
      }
      // Fallen back to the main surface beside the beam: give up the line.
      const mainY = shortcut.points[0].y;
      if (memory.shortcutActive && me.grounded && Math.abs(me.pos.y - 0.5 - mainY) < 0.4
        && me.pos.z < shortcut.entry.z - 4) {
        memory.shortcutActive = false;
        continue;
      }
      memory.shortcutActive = true;
      let nearest = 0;
      let bestDistSq = Infinity;
      shortcut.points.forEach((point, index) => {
        const distSq = (point.x - me.pos.x) ** 2 + (point.z - me.pos.z) ** 2;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = index;
        }
      });
      memory.target = shortcut.points[Math.min(shortcut.points.length - 1, nearest + 2)];
      memory.targetRisky = true;
      return;
    }
  }
  memory.shortcutActive = false;
  memory.targetRisky = false;

  let point = pointAhead(course, me, settings.lookahead);
  // Aim at the landing point while a gap is next, so the bot lines up
  // with the far edge instead of cutting diagonally across the void.
  let landing = false;
  for (const info of gapInfos(course)) {
    if (me.progress < info.nearProgress + 0.5
      && me.progress + settings.lookahead > info.nearProgress) {
      point = info.landing;
      landing = true;
      break;
    }
  }
  // Line error perpendicular to the travel direction, by difficulty. Beam
  // and risky points get a much tighter line so the bot stays on them.
  const dx = point.x - me.pos.x;
  const dz = point.z - me.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const errorScale = point.risk ? 0.3 : (landing ? 0.4 : 1);
  const offset = ctx.rng.range(-settings.lineError, settings.lineError) * errorScale;
  memory.lineOffset = offset;
  memory.target = {
    x: point.x + (-dz / dist) * offset,
    y: point.y,
    z: point.z + (dx / dist) * offset,
  };
  memory.targetRisky = Boolean(point.risk);

  // Spinner timing: hold before the bar if it will sweep this lane when
  // the bot would arrive there.
  const speedNow = Math.hypot(me.vel.x, me.vel.z);
  for (const spinner of course.spinners) {
    const ahead = me.pos.z - spinner.z;
    if (ahead < 6 || ahead > 16) continue;
    if (Math.abs(me.pos.x - spinner.x) > 6) continue;
    const arrival = ahead / Math.max(4, speedNow);
    const angle = spinnerAngleAt(spinner, ctx.time + arrival);
    const ax = spinner.x - Math.cos(angle) * spinner.halfLen;
    const az = spinner.z - Math.sin(angle) * spinner.halfLen;
    const abx = Math.cos(angle) * spinner.halfLen * 2;
    const abz = Math.sin(angle) * spinner.halfLen * 2;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 0
      ? clamp(((memory.target.x - ax) * abx + (spinner.z - az) * abz) / lenSq, 0, 1)
      : 0;
    const closestX = ax + abx * t;
    const closestZ = az + abz * t;
    const laneDist = Math.hypot(memory.target.x - closestX, spinner.z - closestZ);
    if (laneDist < 1.9) {
      memory.spinHold = true;
      memory.holdTarget = true;
      memory.target = { x: memory.target.x, y: spinner.y - 0.78, z: spinner.z + 4.5 };
      break;
    }
  }
  void state;
}

/**
 * Produce a bot input: chase the snapshot target with a velocity
 * controller, turn the camera toward it at a limited rate, hop gaps,
 * slow for risky spline points and ride ferries.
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
  const world = getCourseWorld(course);
  const dt = ctx.dt || 1 / 60;

  if (typeof memory.yaw !== 'number') memory.yaw = me.yaw || 0;
  if (me.finished || (me.respawnTimer || 0) > 0) {
    return { move: { x: 0, y: 0 }, look: { yaw: memory.yaw, pitch: 0 } };
  }

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decideTarget(state, me, ctx, settings, course);
    memory.nextThinkTick = ctx.tick + settings.thinkTicks;
  }
  const target = memory.target || { x: me.pos.x, y: me.pos.y, z: me.pos.z - 5 };

  // Recovery from being wedged: drive sideways for a short burst.
  const speedNow = Math.hypot(me.vel.x, me.vel.z);
  if (memory.target && speedNow < 0.8 && me.grounded && ctx.tick >= (memory.recoverUntilTick || 0)) {
    memory.stuckTicks = (memory.stuckTicks || 0) + 1;
  } else if (speedNow >= 1.2 || !me.grounded) {
    memory.stuckTicks = 0;
  }
  if ((memory.stuckTicks || 0) > 50 && ctx.tick >= (memory.recoverUntilTick || 0)) {
    const side = ctx.rng.chance(0.5) ? 1 : -1;
    const dx = target.x - me.pos.x;
    const dz = target.z - me.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    memory.recoverDir = { x: (-dz / len) * side, z: (dx / len) * side };
    memory.recoverUntilTick = ctx.tick + 45;
    memory.stuckTicks = 0;
  }
  const recovering = memory.recoverDir && ctx.tick < (memory.recoverUntilTick || 0);

  // Desired velocity toward the target (or the recovery direction).
  let dirX;
  let dirZ;
  let desiredSpeed;
  if (recovering) {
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
    if (memory.holdTarget) desiredSpeed = clamp(dist * 0.9, 0, 3.5);
    if (memory.ferryTarget && me.onMover >= 0) {
      // Creep to the ferry centre while riding; roll off once it docks.
      // The platform carry moves the marble, so no drift is added here.
      desiredSpeed = memory.ferryExit ? 5 : clamp(dist * 0.7, 0, 2);
    }
    // Slow for the turn toward a far lookahead point.
    const far = pointAhead(course, me, settings.lookahead * 2);
    const farDx = far.x - me.pos.x;
    const farDz = far.z - me.pos.z;
    const farLen = Math.hypot(farDx, farDz) || 1;
    const turnCos = clamp((dirX * farDx + dirZ * farDz) / farLen, -1, 1);
    const turnAngle = Math.acos(turnCos);
    if (turnAngle > 0.35) desiredSpeed *= clamp(1 - (turnAngle - 0.35) * 0.5, 0.45, 1);
  }

  const desiredVelX = dirX * desiredSpeed;
  const desiredVelZ = dirZ * desiredSpeed;

  // Camera yaw chases the travel direction at a limited turn rate.
  const desiredYaw = recovering
    ? Math.atan2(-dirX, -dirZ)
    : yawTo(me.pos, target);
  const maxTurn = settings.turnRate * dt;
  memory.yaw = wrapAngle(memory.yaw + clamp(wrapAngle(desiredYaw - memory.yaw), -maxTurn, maxTurn));

  // Velocity controller with a friction feedforward: the force needed to
  // hold the desired speed against rolling resistance, plus a correction
  // from the velocity error. Pure error control would droop well below
  // the desired speed (friction needs constant force to hold speed).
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

  // Hop gaps: just before a recorded gap edge, or when no ground shows a
  // short step ahead (track edges and beam ends), while moving.
  if (me.grounded && !memory.ferryTarget && !memory.holdTarget && !recovering
    && ctx.tick >= (memory.nextHopTick || 0)) {
    let wantHop = speedNow > 3 && gapInfos(course).some((info) => (
      me.progress >= info.nearProgress - 1.1 && me.progress <= info.nearProgress + 0.4
    ));
    if (!wantHop && speedNow > 2.5) {
      const aheadDist = clamp(speedNow * 0.13, 0.7, 1.2);
      const ground = groundHeightAt(
        world, me.pos.x + dirX * aheadDist, me.pos.z + dirZ * aheadDist, me.pos.y + 0.4,
      );
      wantHop = ground === null;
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
  if (memory.wantDash && !memory.targetRisky && !memory.holdTarget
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

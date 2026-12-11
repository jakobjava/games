// Hook Rush bots: when a bot hooks a ring it simulates its own swing
// ahead, tries candidate release ticks, flies each one out in
// simulation and keeps the release that catches the next ring soonest
// and furthest on (the short top line counts extra on hard). Timing
// noise, reaction delay and hook distance separate the difficulties.
// Bots only ever read racer positions, velocities and the public
// course, exactly what a human sees on screen.

import { getCourse, anchorPosition } from './courses.js';
import {
  HOOK_RANGE, MIN_ROPE, findTarget, stepFlight, stepSwing, swingAngle,
} from './physics.js';

const SETTINGS = {
  easy: {
    delayTicks: 24, releaseNoise: 10, hookDist: 685, pumpChance: 0.32,
    topLine: false, runScale: 0.82, postReleaseTicks: 7,
  },
  normal: {
    delayTicks: 17, releaseNoise: 13, hookDist: 675, pumpChance: 0.55,
    topLine: false, runScale: 0.94, postReleaseTicks: 6,
  },
  hard: {
    delayTicks: 6, releaseNoise: 2, hookDist: 720, pumpChance: 0.62,
    topLine: true, runScale: 1, postReleaseTicks: 2,
  },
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
 * Distance from a point to an anchor ring right now.
 * @param {object} course - The course definition.
 * @param {number} anchorIndex - The anchor index.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} time - Seconds since play started.
 * @returns {number} The distance, or Infinity for a bad index.
 */
function distToAnchor(course, anchorIndex, x, y, time) {
  const anchor = course.anchors[anchorIndex];
  if (!anchor) return Infinity;
  const pos = anchorPosition(anchor, time);
  return Math.hypot(pos.x - x, pos.y - y);
}

const boostCache = new Map();

/**
 * The boost strips of a course, cached per course id.
 * @param {object} course - The course definition.
 * @returns {Array<object>} The boost prop definitions.
 */
function boostsOf(course) {
  if (!boostCache.has(course.id)) {
    boostCache.set(course.id, (course.propDefs || []).filter((prop) => prop.type === 'boost'));
  }
  return boostCache.get(course.id);
}

/**
 * Apply boost strips to a simulated flyer, mirroring the props
 * library: accelerate along the chevrons up to the strip's max speed
 * while the flyer is inside the strip.
 * @param {object} course - The course definition.
 * @param {object} flyer - The simulated racer {x, y, vx, vy}.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function applyBoosts(course, flyer, dt) {
  for (const boost of boostsOf(course)) {
    const cos = Math.cos(boost.angle || 0);
    const sin = Math.sin(boost.angle || 0);
    const dx = flyer.x - boost.x;
    const dy = flyer.y - boost.y;
    const alongPos = dx * cos + dy * sin;
    const perpPos = -dx * sin + dy * cos;
    if (Math.abs(alongPos) > (boost.w || 280) / 2 + 11) continue;
    if (Math.abs(perpPos) > (boost.h || 84) / 2 + 11) continue;
    const alongNow = flyer.vx * cos + flyer.vy * sin;
    const maxSpeed = boost.maxSpeed || 1180;
    if (alongNow >= maxSpeed) continue;
    const delta = Math.min(maxSpeed - alongNow, (boost.accel || 1900) * dt);
    flyer.vx += cos * delta;
    flyer.vy += sin * delta;
  }
}

/**
 * Score one simulated flight after a candidate release: flying into
 * the void is terrible, catching the next ring pays its progress,
 * and hard bots get a bonus for catching the high shortcut line.
 * @param {object} course - The course definition.
 * @param {object} start - The release state {x, y, vx, vy}.
 * @param {number} startTime - Seconds since play started at release.
 * @param {object} settings - The difficulty settings.
 * @returns {{score: number, catchAnchor: number}} The flight score.
 */
function scoreFlight(course, start, startTime, settings) {
  const flyer = { x: start.x, y: start.y, vx: start.vx, vy: start.vy };
  const line = settings.topLine ? null : 'main';
  let streakAnchor = -1;
  let streak = 0;
  let prevX = flyer.x;
  for (let tick = 1; tick <= 105; tick += 1) {
    stepFlight(flyer, 1 / 60);
    applyBoosts(course, flyer, 1 / 60);
    const time = startTime + tick / 60;
    if (prevX < course.finishX && flyer.x >= course.finishX) {
      return { score: flyer.x + 1200, catchAnchor: -1 };
    }
    prevX = flyer.x;
    if (flyer.y > course.killY - 30) {
      return { score: flyer.x - 3200, catchAnchor: -1 };
    }
    if (tick >= settings.postReleaseTicks) {
      const caught = findTarget(course, flyer.x, flyer.y, time, {
        line, maxDist: settings.hookDist,
      });
      if (caught >= 0) {
        const anchor = course.anchors[caught];
        const pos = anchorPosition(anchor, time);
        const dist = distToAnchor(course, caught, flyer.x, flyer.y, time);
        // A catch only counts when the bot can really take it after
        // its reaction delay and release noise: comfortably inside
        // rope range, still ahead, and in that window for three
        // ticks running, not a graze past the ring.
        if (dist >= MIN_ROPE + 120 && pos.x >= flyer.x + 90) {
          streak = caught === streakAnchor ? streak + 1 : 1;
          streakAnchor = caught;
          if (streak >= 3) {
            let score = anchor.x + 520 - dist * 0.35 - tick * 1.4;
            if (anchor.line === 'top') score += 220;
            return { score, catchAnchor: caught };
          }
        } else {
          streakAnchor = -1;
          streak = 0;
        }
      } else {
        streakAnchor = -1;
        streak = 0;
      }
    }
    if (flyer.x < start.x - 520) break;
  }
  const near = findTarget(course, flyer.x, flyer.y, startTime + 105 / 60, {
    maxDist: HOOK_RANGE,
  });
  let score = flyer.x - 1400;
  if (near >= 0) {
    score -= distToAnchor(course, near, flyer.x, flyer.y, startTime + 105 / 60) * 0.25;
  }
  return { score, catchAnchor: -1 };
}

/**
 * Plan one swing: simulate the pendulum ahead, test release points in
 * the forward part of the arc, and store the winning release tick.
 * @param {object} me - The bot racer state.
 * @param {object} course - The course definition.
 * @param {object} ctx - The simulation context, with per-bot rng.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot's private memory.
 * @returns {void}
 */
function planSwing(me, course, ctx, settings, memory) {
  const pump = ctx.rng.chance(settings.pumpChance);
  memory.pump = pump;
  memory.planAnchor = me.anchor;
  memory.planTick = ctx.tick;
  memory.intendedAnchor = -1;

  const sim = {
    x: me.x, y: me.y, vx: me.vx, vy: me.vy,
    anchor: me.anchor, ropeLen: me.ropeLen,
  };
  const snapshots = [];
  const maxTicks = 165;
  for (let offset = 0; offset <= maxTicks; offset += 1) {
    const angle = swingAngle(sim, course, ctx.time + offset * ctx.dt);
    if (offset % 3 === 0) {
      snapshots.push({
        offset, angle,
        x: sim.x, y: sim.y, vx: sim.vx, vy: sim.vy,
      });
    }
    if (offset > 24 && angle > 1.35) break;
    if (offset > 30 && sim.vx < -160 && angle > 0.9) break;
    stepSwing(sim, course, ctx.time + offset * ctx.dt, ctx.dt, pump ? 1 : 0);
  }

  // Snapshots are stored every three ticks; find the one nearest a
  // wanted offset, for the release-noise robustness check below.
  const snapAt = (wanted) => {
    let best = snapshots[0];
    for (const candidate of snapshots) {
      if (Math.abs(candidate.offset - wanted) < Math.abs(best.offset - wanted)) {
        best = candidate;
      }
    }
    return best;
  };

  let bestOffset = 40;
  let bestScore = -Infinity;
  let bestCatch = -1;
  for (const snap of snapshots) {
    if (snap.offset < 6) continue;
    if (snap.angle < -0.95 || snap.angle > 1.3) continue;
    // Score the release by its worst flight across the timing-noise
    // window, not its perfect-timing flight: a release that only
    // catches when timed to the tick is a fall waiting to happen on
    // wide gaps. The centre flight still names the intended ring.
    const noise = settings.releaseNoise;
    const probes = [snapAt(snap.offset - noise), snap, snapAt(snap.offset + noise)];
    let worst = Infinity;
    let allCatch = true;
    let centreCatch = -1;
    let bad = false;
    probes.forEach((probe, probeIndex) => {
      const outcome = scoreFlight(
        course, probe, ctx.time + probe.offset * ctx.dt, settings,
      );
      if (outcome.catchAnchor === me.anchor) bad = true;
      if (outcome.catchAnchor < 0) allCatch = false;
      if (probeIndex === 1) centreCatch = outcome.catchAnchor;
      if (outcome.score < worst) worst = outcome.score;
    });
    // Re-catching the ring just released from is never a plan.
    if (bad) continue;
    // Charge the swing time against the score: a lofty late release
    // that catches the same ring closer must beat the cycle time it
    // spends getting there, or the planner picks slow swings.
    const totalScore = worst - snap.offset * 4;
    if (totalScore > bestScore + 1) {
      bestScore = totalScore;
      bestOffset = snap.offset;
      bestCatch = allCatch ? centreCatch : -1;
    }
  }

  const noise = Math.round(ctx.rng.range(-settings.releaseNoise, settings.releaseNoise));
  memory.releaseTick = ctx.tick + Math.max(6, bestOffset + noise);
  memory.intendedAnchor = bestCatch;
}

/**
 * Produce one bot input for this game.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = (state.racers || []).find((racer) => racer.id === playerId);
  if (!me) return { move: { x: 0, y: 0 } };
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || (ctx.memory = {});
  const course = getCourse(state.courseId);
  const aim = {
    x: me.x + Math.cos(me.facing || 0) * 120,
    y: me.y + Math.sin(me.facing || 0) * 120,
  };

  if (!me.alive || me.finished || state.phase !== 'race') {
    memory.planAnchor = -1;
    memory.wasDead = !me.finished;
    return { move: { x: 0, y: 0 }, aim };
  }

  // Anti-trap: if no forward progress for six seconds, drop the
  // current ring and refuse it for a while, so a bad loop breaks
  // instead of swinging in place until the time limit. Progress is
  // measured from the last respawn point, so re-traversing a section
  // after a fall never counts as stuck.
  if (memory.wasDead) {
    memory.wasDead = false;
    memory.maxXSeen = me.x;
    memory.progressTick = ctx.tick;
    memory.banAnchor = -1;
    memory.banUntilTick = 0;
  }
  if (typeof memory.maxXSeen !== 'number') {
    memory.maxXSeen = me.x;
    memory.progressTick = ctx.tick;
  }
  if (me.x > memory.maxXSeen + 150) {
    memory.maxXSeen = me.x;
    memory.progressTick = ctx.tick;
  }
  if (ctx.tick - memory.progressTick > 360) {
    memory.progressTick = ctx.tick;
    memory.maxXSeen = me.x;
    const banIdx = me.anchor >= 0
      ? me.anchor
      : findTarget(course, me.x, me.y, ctx.time);
    if (banIdx >= 0) {
      memory.banAnchor = banIdx;
      memory.banUntilTick = ctx.tick + 170;
    }
    if (me.anchor >= 0) {
      return { move: { x: 0, y: 0 }, aim };
    }
  }
  const ban = (memory.banUntilTick || 0) > ctx.tick ? memory.banAnchor : -1;
  // Bots do not hook a ring another racer is hanging from: they aim
  // for the next free ring instead of stealing it back and forth.
  // (A human can still steal from a bot; the bot then moves on.)
  const occupied = [];
  for (const other of state.racers || []) {
    if (other.id !== playerId && other.anchor >= 0 && other.alive) {
      occupied.push(other.anchor);
    }
  }
  if (ban >= 0) occupied.push(ban);

  if (me.anchor >= 0) {
    memory.wasGrounded = false;
    memory.wasSwinging = true;
    memory.freeSinceTick = -1;
    if (memory.planAnchor !== me.anchor) {
      planSwing(me, course, ctx, settings, memory);
    }
    const held = ctx.tick < (memory.releaseTick || 0)
      && ctx.tick - (memory.planTick || ctx.tick) <= 180;
    return {
      move: { x: 0, y: memory.pump ? -1 : 0 },
      aim,
      down: held ? { primary: true } : {},
    };
  }
  memory.planAnchor = -1;

  if (me.grounded) {
    memory.wasSwinging = false;
    if (!memory.wasGrounded) {
      memory.wasGrounded = true;
      memory.groundSinceTick = ctx.tick;
    }
    const input = { move: { x: settings.runScale, y: 0 }, aim };
    const reacted = ctx.tick >= (memory.groundSinceTick || 0) + settings.delayTicks;
    if (reacted && me.hookCd <= 0) {
      const target = findTarget(course, me.x, me.y, ctx.time, {
        line: settings.topLine ? null : 'main',
        maxDist: settings.hookDist,
        exclude: occupied,
      });
      if (target >= 0) input.down = { primary: true };
    }
    return input;
  }
  memory.wasGrounded = false;

  if (memory.freeSinceTick === undefined || memory.freeSinceTick < 0) {
    memory.freeSinceTick = ctx.tick;
    // A planned release is anticipated, so the next hook only waits
    // the short post-release delay; a fresh spawn or landing waits
    // the full reaction delay.
    const wait = memory.wasSwinging ? settings.postReleaseTicks : settings.delayTicks;
    memory.hookReadyTick = ctx.tick + wait;
    memory.wasSwinging = false;
  }
  const input = { move: { x: 0, y: 0 }, aim };
  if (ctx.tick < (memory.hookReadyTick || 0) || me.hookCd > 0) {
    return input;
  }

  let target = -1;
  const intended = memory.intendedAnchor;
  if (typeof intended === 'number' && intended >= 0 && !occupied.includes(intended)) {
    const dist = distToAnchor(course, intended, me.x, me.y, ctx.time);
    const anchor = course.anchors[intended];
    const pos = anchor ? anchorPosition(anchor, ctx.time) : null;
    if (pos && pos.x >= me.x - 40 && dist >= MIN_ROPE && dist <= settings.hookDist) {
      target = intended;
    } else if (pos && pos.x < me.x - 80) {
      memory.intendedAnchor = -1;
    }
  }
  if (target < 0) {
    target = findTarget(course, me.x, me.y, ctx.time, {
      line: settings.topLine ? null : 'main',
      maxDist: settings.hookDist,
      exclude: occupied,
    });
  }
  // Emergency grab: falling below the line with the planned ring
  // still ahead but just out of hook distance, take the long rope
  // (up to the human range) instead of the void.
  if (target < 0 && me.vy > 250 && typeof intended === 'number'
    && intended >= 0 && !occupied.includes(intended)) {
    const dist = distToAnchor(course, intended, me.x, me.y, ctx.time);
    const anchor = course.anchors[intended];
    const pos = anchor ? anchorPosition(anchor, ctx.time) : null;
    if (pos && pos.x >= me.x - 40 && dist >= MIN_ROPE && dist <= HOOK_RANGE) {
      target = intended;
    }
  }
  if (target < 0 && me.vy > 400) {
    target = findTarget(course, me.x, me.y, ctx.time, {
      line: settings.topLine ? null : 'main',
      maxDist: HOOK_RANGE,
      exclude: occupied,
    });
  }
  if (target >= 0) {
    input.down = { primary: true, jump: false };
  }
  return input;
}

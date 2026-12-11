// Chaos Golf bots.
//
// A bot plans each shot by simulating candidate shots with the real
// physics and scoring where the ball ends up, using the distance grid
// from grid.js. Bots produce real inputs: press primary with the aim
// at the pull-back point, hold for a few ticks, then release.

import { clamp } from '../../src/engine/math.js';
import { getHole } from './holes/index.js';
import { descentPath, getDistanceGrid, gridDistanceAt } from './grid.js';
import {
  MAX_PULL, MAX_SPEED, REST_SPEED, SINK_SPEED,
  isResting, stepBall, surfaceAt,
} from './physics.js';

const DT = 1 / 60;
const MAX_SIM_TICKS = 360;

const DIFFICULTIES = {
  easy: {
    candidates: 10, angleError: 0.2, speedError: 0.3,
    thinkMin: 1.5, thinkMax: 2.5, randomShare: 0.45, spread: 1.25,
    speedFactors: [0.7, 1, 1.35],
  },
  normal: {
    candidates: 40, angleError: 0.09, speedError: 0.15,
    thinkMin: 1, thinkMax: 2, randomShare: 0.4, spread: 0.9,
    speedFactors: [0.65, 0.85, 1, 1.15, 1.35],
  },
  hard: {
    candidates: 120, angleError: 0.025, speedError: 0.05,
    thinkMin: 0.6, thinkMax: 1.2, randomShare: 0.4, spread: 0.65,
    speedFactors: [0.5, 0.7, 0.85, 1, 1.12, 1.25, 1.4],
  },
};

/**
 * Estimate the launch speed that rolls a given distance on a surface.
 * @param {number} distance - The distance to roll in pixels.
 * @param {number} friction - The surface friction in px/s^2.
 * @returns {number} The speed in px/s, clamped to a shootable range.
 */
function speedToTravel(distance, friction) {
  return clamp(Math.sqrt(2 * friction * Math.max(0, distance)), 70, MAX_SPEED);
}

/**
 * Pick evenly spaced entries from a list.
 * @param {Array} list - The list to sample.
 * @param {number} count - How many entries to keep.
 * @returns {Array} The sampled entries.
 */
function pickEvenly(list, count) {
  if (list.length <= count) return list.slice();
  if (count <= 1) return [list[0]];
  const picked = [];
  for (let i = 0; i < count; i += 1) {
    picked.push(list[Math.round((i * (list.length - 1)) / (count - 1))]);
  }
  return picked;
}

/**
 * Generate the candidate shots for one plan: direct and path-waypoint shots
 * at several powers, plus some exploratory random shots.
 * @param {object} settings - The difficulty settings.
 * @param {object} hole - The hole definition.
 * @param {object} grid - The distance grid.
 * @param {object} ball - The bot's ball.
 * @param {object} rng - The bot rng.
 * @returns {Array} Candidate shots as {vx, vy}.
 */
function generateCandidates(settings, hole, grid, ball, rng) {
  const cup = hole.cup;
  const startDist = gridDistanceAt(grid, ball.x, ball.y);
  const friction = surfaceAt(hole, ball).friction;
  const cupAngle = Math.atan2(cup.y - ball.y, cup.x - ball.x);

  let gradientAngle = cupAngle;
  if (startDist > 80) {
    let bestValue = Infinity;
    let bestX = ball.x;
    let bestY = ball.y;
    for (let i = 0; i < 16; i += 1) {
      const angle = (i * Math.PI * 2) / 16;
      const sampleX = ball.x + Math.cos(angle) * 60;
      const sampleY = ball.y + Math.sin(angle) * 60;
      const value = gridDistanceAt(grid, sampleX, sampleY);
      if (value < bestValue) {
        bestValue = value;
        bestX = sampleX;
        bestY = sampleY;
      }
    }
    gradientAngle = Math.atan2(bestY - ball.y, bestX - ball.x);
  }

  const baseCupSpeed = speedToTravel(startDist, friction);
  const structured = [];
  const addShot = (angle, speed) => {
    const clamped = clamp(speed, 70, MAX_SPEED);
    structured.push({ vx: Math.cos(angle) * clamped, vy: Math.sin(angle) * clamped });
  };

  // Direct shots at the cup at several powers.
  for (const factor of settings.speedFactors) {
    addShot(cupAngle, baseCupSpeed * factor);
  }
  // Shots that arrive at the cup just slow enough to sink.
  const arriveSpeed = clamp(
    Math.sqrt(SINK_SPEED * SINK_SPEED + 2 * friction * Math.max(0, startDist)),
    70, MAX_SPEED,
  );
  for (const factor of [0.9, 1, 1.1]) {
    addShot(cupAngle, arriveSpeed * factor);
  }

  // Shots along the grid path: near waypoint, bends and the cup end.
  const path = descentPath(grid, hole, ball);
  const waypointIndexes = new Set();
  if (path.length > 1) {
    waypointIndexes.add(Math.min(path.length - 1, 8));
    waypointIndexes.add(Math.floor(path.length * 0.35));
    waypointIndexes.add(Math.floor(path.length * 0.7));
    waypointIndexes.add(path.length - 1);
  }
  for (const waypointIndex of waypointIndexes) {
    const waypoint = path[waypointIndex];
    if (!waypoint) continue;
    const angle = Math.atan2(waypoint.y - ball.y, waypoint.x - ball.x);
    const travelled = Math.max(60, startDist - gridDistanceAt(grid, waypoint.x, waypoint.y));
    const baseSpeed = speedToTravel(travelled, friction);
    for (const factor of settings.speedFactors) {
      addShot(angle, baseSpeed * factor);
    }
    addShot(angle, baseCupSpeed * 1.05);
  }

  // Gradient shots and a few bank shots.
  for (const offset of [-0.35, 0, 0.35]) {
    addShot(gradientAngle + offset, baseCupSpeed * 0.8);
    addShot(gradientAngle + offset, baseCupSpeed * 1.05);
  }
  for (const offset of [-1, 1]) {
    addShot(cupAngle + offset, baseCupSpeed);
    addShot(cupAngle + offset, baseCupSpeed * 1.2);
  }

  const randomCount = Math.round(settings.candidates * settings.randomShare);
  const structuredQuota = Math.max(1, settings.candidates - randomCount);
  const candidates = pickEvenly(structured, structuredQuota);

  for (let i = 0; i < randomCount; i += 1) {
    if (rng.next() < 0.7) {
      const angle = gradientAngle + rng.range(-settings.spread, settings.spread);
      const speed = clamp(baseCupSpeed * rng.range(0.35, 1.3), 70, MAX_SPEED);
      candidates.push({ vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    } else {
      const angle = rng.range(-Math.PI, Math.PI);
      const speed = rng.range(250, MAX_SPEED);
      candidates.push({ vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
  }
  return candidates;
}

/**
 * Simulate one candidate shot and score where the ball ends up.
 * @param {object} ball - The bot's ball at the shot start.
 * @param {object} hole - The hole definition.
 * @param {object} grid - The distance grid.
 * @param {number} time - The shot time (for windmills and movers).
 * @param {{vx: number, vy: number}} shot - The candidate velocity.
 * @returns {{score: number, sunk: boolean}} The score (lower is better).
 */
function simulateCandidate(ball, hole, grid, time, shot) {
  const clone = {
    id: ball.id,
    x: ball.x, y: ball.y, vx: shot.vx, vy: shot.vy,
    sunk: false, splashed: false, ghost: false,
    teleCooldown: ball.teleCooldown || 0, cupInside: false,
  };
  const events = [];
  let ticks = 0;
  for (let tick = 0; tick < MAX_SIM_TICKS; tick += 1) {
    ticks = tick;
    stepBall(clone, hole, time + tick * DT, DT, events);
    if (clone.sunk) {
      return { score: -100000 + tick * 10, sunk: true };
    }
    if (clone.splashed) {
      return { score: 8000, sunk: false };
    }
    if (isResting(clone, hole)) {
      ticks = tick;
      break;
    }
  }
  const distance = gridDistanceAt(grid, clone.x, clone.y);
  const speed = Math.hypot(clone.vx, clone.vy);
  const stillMoving = ticks >= MAX_SIM_TICKS - 1 ? speed * 0.8 : 0;
  return { score: distance + stillMoving, sunk: false };
}

/**
 * Plan one shot: pick the best simulated candidate, then add aim error.
 * @param {object} state - The game state.
 * @param {object} ball - The bot's ball.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @returns {?object} The plan as {angle, speed, pull}, or null.
 */
function planShot(state, ball, ctx, settings) {
  const hole = getHole(state.holeId);
  if (!hole) return null;
  const grid = getDistanceGrid(hole);
  const candidates = generateCandidates(settings, hole, grid, ball, ctx.rng);
  const shotTime = ctx.time + 0.05;

  let best = null;
  let bestScore = Infinity;
  let bestSunk = false;
  for (const candidate of candidates) {
    const outcome = simulateCandidate(ball, hole, grid, shotTime, candidate);
    if (outcome.score < bestScore) {
      bestScore = outcome.score;
      best = candidate;
      bestSunk = outcome.sunk;
    }
  }
  if (!best) return null;

  let angle = Math.atan2(best.vy, best.vx);
  let speed = Math.hypot(best.vx, best.vy);

  // Hard bots sometimes go for a bump on a rival ball sitting near the cup.
  if (ctx.players && bestSunk === false) {
    const difficulty = settings.difficultyName;
    if (difficulty === 'hard') {
      let target = null;
      let targetCupDistance = Infinity;
      for (const other of state.balls || []) {
        if (other.id === ball.id || other.sunk || other.capped || other.ghost) continue;
        if (Math.hypot(other.vx, other.vy) >= REST_SPEED) continue;
        const cupDistance = Math.hypot(other.x - hole.cup.x, other.y - hole.cup.y);
        const myDistance = Math.hypot(other.x - ball.x, other.y - ball.y);
        if (cupDistance < 140 && myDistance > 150 && myDistance < 750
          && cupDistance < targetCupDistance) {
          target = other;
          targetCupDistance = cupDistance;
        }
      }
      if (target && ctx.rng.chance(0.5)) {
        const friction = surfaceAt(hole, ball).friction;
        const distance = Math.hypot(target.x - ball.x, target.y - ball.y);
        angle = Math.atan2(target.y - ball.y, target.x - ball.x);
        speed = clamp(speedToTravel(distance + 80, friction), 200, MAX_SPEED);
      }
    }
  }

  angle += ctx.rng.range(-settings.angleError, settings.angleError);
  speed *= ctx.rng.range(1 - settings.speedError, 1 + settings.speedError);
  speed = clamp(speed, 70, MAX_SPEED);
  const pull = clamp((speed / MAX_SPEED) * MAX_PULL, 18, MAX_PULL);
  return { angle, speed: (pull / MAX_PULL) * MAX_SPEED, pull };
}

/**
 * Thinking time for a bot, in ticks, from its difficulty.
 * @param {object} settings - The difficulty settings.
 * @param {object} rng - The bot rng.
 * @returns {number} The delay in ticks.
 */
function thinkingTicks(settings, rng) {
  return Math.round(rng.range(settings.thinkMin, settings.thinkMax) * 60);
}

/**
 * Produce one tick of input for a bot: wait, think, press, hold, release.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input with aim and primary button state.
 */
export function botTurn(state, playerId, ctx) {
  const ball = (state.balls || []).find((entry) => entry.id === playerId);
  const aimHome = ball ? { x: ball.x, y: ball.y } : { x: 0, y: 0 };
  const empty = {
    move: { x: 0, y: 0 }, aim: aimHome,
    down: { primary: false }, pressed: { primary: false },
  };
  if (!ball || !ctx || !ctx.memory) return empty;

  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficultyName = info && DIFFICULTIES[info.difficulty] ? info.difficulty : 'normal';
  const settings = { ...DIFFICULTIES[difficultyName], difficultyName };
  const memory = ctx.memory;

  if (memory.holeId !== state.holeId) {
    memory.holeId = state.holeId;
    memory.mode = 'idle';
    memory.plan = null;
    memory.nextThinkTick = ctx.tick + thinkingTicks(settings, ctx.rng);
    memory.holdCount = 0;
  }

  if (ball.sunk || ball.capped || state.phase !== 'play') {
    memory.mode = 'idle';
    memory.plan = null;
    return empty;
  }

  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
  if (speed >= REST_SPEED) {
    if (memory.mode !== 'wait') {
      memory.mode = 'wait';
      memory.plan = null;
    }
    return empty;
  }

  // The ball is resting.
  if (memory.mode === 'hold' && memory.plan) {
    memory.holdCount = (memory.holdCount || 0) + 1;
    const aim = { x: memory.plan.aimX, y: memory.plan.aimY };
    if (memory.holdCount < 3) {
      return {
        move: { x: 0, y: 0 }, aim,
        down: { primary: true }, pressed: { primary: false },
      };
    }
    memory.mode = 'wait';
    memory.plan = null;
    return {
      move: { x: 0, y: 0 }, aim,
      down: { primary: false }, pressed: { primary: false },
    };
  }

  if (memory.mode === 'wait') {
    memory.mode = 'idle';
    memory.nextThinkTick = ctx.tick + thinkingTicks(settings, ctx.rng);
  }
  if (memory.mode === undefined) {
    memory.mode = 'idle';
    memory.nextThinkTick = ctx.tick + thinkingTicks(settings, ctx.rng);
  }
  if (ctx.tick < (memory.nextThinkTick || 0)) return empty;

  const plan = planShot(state, ball, ctx, settings);
  if (!plan) return empty;
  const aimX = ball.x - Math.cos(plan.angle) * plan.pull;
  const aimY = ball.y - Math.sin(plan.angle) * plan.pull;
  memory.plan = { ...plan, aimX, aimY };
  memory.mode = 'hold';
  memory.holdCount = 0;
  return {
    move: { x: 0, y: 0 },
    aim: { x: aimX, y: aimY },
    down: { primary: true },
    pressed: { primary: true },
  };
}

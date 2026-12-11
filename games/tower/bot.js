// Junk Tower bots: time each drop so the crane crosses the centre of
// the tower top, with aim noise, reaction delay and rotation skill
// set by difficulty. They only read what is visible on the lane.

import { clamp } from '../../src/engine/math.js';
import { bestRotationSteps, objectById, rotatedPoints } from './objects.js';
import { CRANE_AMPLITUDE } from './physics.js';

const DIFFICULTIES = {
  easy: {
    noise: 2.0,
    delayMin: 0.9,
    delayMax: 1.4,
    tolerance: 0.3,
    rotate: 'none',
    smartTarget: false,
    gateSpeed: 0,
    gateMaxTicks: 0,
    maxHoldTicks: 480,
    rotateEveryTicks: 5,
  },
  normal: {
    noise: 0.85,
    delayMin: 0.28,
    delayMax: 0.48,
    tolerance: 0.2,
    rotate: 'easy',
    smartTarget: true,
    gateSpeed: 2.5,
    gateMaxTicks: 360,
    maxHoldTicks: 420,
    rotateEveryTicks: 4,
  },
  hard: {
    stopAfterSeconds: 84,
    noise: 0.08,
    delayMin: 0.03,
    delayMax: 0.08,
    tolerance: 0.05,
    rotate: 'best',
    smartTarget: true,
    gateSpeed: 1.2,
    gateMaxTicks: 480,
    maxHoldTicks: 540,
    rotateEveryTicks: 2,
  },
};

/**
 * Measure the top surface of a resting object.
 * @param {object} entry - The mirrored object entry.
 * @returns {{x: number, width: number}} The surface centre x and width.
 */
function topSurface(entry) {
  const def = objectById(entry.type);
  if (def.shape === 'circle') return { x: entry.x, width: 0 };
  const points = rotatedPoints(def, entry.angle);
  let topY = -Infinity;
  for (const point of points) topY = Math.max(topY, point[1]);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const point of points) {
    if (point[1] >= topY - 0.12) {
      minX = Math.min(minX, point[0]);
      maxX = Math.max(maxX, point[0]);
    }
  }
  if (maxX === -Infinity) return { x: entry.x, width: 0 };
  return { x: entry.x + (minX + maxX) / 2, width: maxX - minX };
}

/**
 * Find a lane's target x: the centre of the tower's top surface.
 * Smart bots aim at the highest resting surface wide enough to
 * build on, skipping pointy tops; others aim at the highest object.
 * @param {object} lane - The lane state.
 * @param {boolean} smart - Whether to skip narrow tops.
 * @returns {number} The target x in metres.
 */
function towerTargetX(lane, smart) {
  const resting = lane.objects.filter((entry) => entry.resting)
    .sort((first, second) => second.topY - first.topY);
  if (resting.length > 0) {
    if (smart) {
      for (const entry of resting) {
        const surface = topSurface(entry);
        if (surface.width >= 0.8) return surface.x;
      }
    }
    return topSurface(resting[0]).x;
  }
  let best = null;
  for (const entry of lane.objects) {
    if (!best || entry.topY > best.topY) best = entry;
  }
  return best ? topSurface(best).x : 0;
}

/**
 * Whether a loose object is still moving above the resting tower.
 * @param {object} lane - The lane state.
 * @param {number} gateSpeed - The speed that counts as unsettled.
 * @returns {boolean} True when the bot should wait a moment.
 */
function towerUnsettled(lane, gateSpeed) {
  if (!gateSpeed) return false;
  let restTop = 0;
  for (const entry of lane.objects) {
    if (entry.resting) restTop = Math.max(restTop, entry.topY);
  }
  return lane.objects.some((entry) => !entry.resting
    && Math.hypot(entry.vx, entry.vy) > gateSpeed
    && entry.topY > restTop + 0.05);
}

/**
 * Make a one-tick button input.
 * @param {string} button - The button to press.
 * @returns {object} The partial input.
 */
function pressButton(button) {
  return { pressed: { [button]: true }, down: { [button]: true } };
}

/**
 * Create the drop plan for a newly held object.
 * @param {object} memory - The bot's persistent memory.
 * @param {object} lane - The lane state.
 * @param {object} settings - The difficulty settings.
 * @param {object} rng - The bot's seeded random generator.
 * @param {number} tick - The current tick.
 * @returns {void}
 */
function makePlan(memory, lane, settings, rng, tick) {
  const def = objectById(lane.heldType);
  let desiredSteps = 0;
  if (settings.rotate === 'best') {
    desiredSteps = bestRotationSteps(def);
  } else if (settings.rotate === 'easy' && def.easy) {
    desiredSteps = bestRotationSteps(def);
  } else if (settings.rotate === 'none') {
    // Easy bots fiddle with the rotation and often leave the object
    // on a corner instead of a flat side.
    desiredSteps = rng.int(0, 7);
  }
  memory.planKey = `${lane.nextIndex}:${lane.heldType}`;
  memory.aimOffset = rng.range(-settings.noise, settings.noise);
  memory.delayTicks = Math.max(
    1,
    Math.round(rng.range(settings.delayMin, settings.delayMax) * 60),
  );
  memory.desiredSteps = desiredSteps;
  memory.prevError = null;
  memory.pendingTick = -1;
  memory.heldSinceTick = tick;
  memory.nextRotateTick = tick;
}

/**
 * Produce one tick of input for a bot player.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The bot simulation context.
 * @returns {object} A partial input with drop or rotate presses.
 */
export function botTurn(state, playerId, ctx) {
  if (!state || state.phase !== 'build' || !ctx) return {};
  const lane = (state.lanes || []).find((entry) => entry.playerId === playerId);
  if (!lane || !lane.heldType) return {};
  const player = (ctx.players || []).find((entry) => entry.id === playerId);
  const settings = DIFFICULTIES[player && player.difficulty] || DIFFICULTIES.normal;
  if (settings.stopAfterSeconds && ctx.time > settings.stopAfterSeconds) return {};
  const memory = ctx.memory || {};
  const tick = Number.isFinite(ctx.tick) ? ctx.tick : 0;
  if (memory.planKey !== `${lane.nextIndex}:${lane.heldType}`) {
    makePlan(memory, lane, settings, ctx.rng, tick);
  }

  const diff = (memory.desiredSteps - lane.heldSteps + 8) % 8;
  if (diff > 0) {
    if (tick >= (memory.nextRotateTick || 0)) {
      memory.nextRotateTick = tick + settings.rotateEveryTicks;
      memory.prevError = null;
      return pressButton('ability');
    }
    return {};
  }

  if (memory.pendingTick >= 0) {
    if (tick >= memory.pendingTick) return pressButton('primary');
    return {};
  }

  const heldAge = tick - (memory.heldSinceTick || 0);
  if (heldAge > settings.maxHoldTicks) return pressButton('primary');
  if (towerUnsettled(lane, settings.gateSpeed) && heldAge < settings.gateMaxTicks) {
    memory.prevError = null;
    return {};
  }

  const target = towerTargetX(lane, settings.smartTarget);
  const desired = clamp(
    target + memory.aimOffset,
    -CRANE_AMPLITUDE + 0.15,
    CRANE_AMPLITUDE - 0.15,
  );
  const error = lane.craneX - desired;
  const crossed = memory.prevError !== null
    && memory.prevError !== undefined
    && Math.sign(error) !== Math.sign(memory.prevError)
    && error !== 0
    && memory.prevError !== 0;
  if (crossed || Math.abs(error) <= settings.tolerance) {
    memory.pendingTick = tick + memory.delayTicks;
    memory.prevError = error;
    return {};
  }
  memory.prevError = error;
  return {};
}

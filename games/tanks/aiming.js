// Bot shot planning by casting shell paths with the simulation's own
// path code. Candidates come from direct aims, one-bounce reflections
// across wall segments and an angular sweep, refined around near misses.

import { castShellPath, distanceToPath } from './path.js';
import { wallSegmentsFromCode } from './maze.js';
import { buildObstacles, muzzlePoint, SHELL_RADIUS, SHELL_SPEED } from './shells.js';
import { MINE_BLAST_RADIUS } from './combat.js';
import { TANK_RADIUS } from './movement.js';

const CAST_DISTANCE = 2600;
const HIT_SCORE_MIN = 40;

/**
 * Whether a tank is an enemy of the given tank in this mode.
 * @param {object} me - The shooting tank.
 * @param {object} other - The candidate tank.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True for a living opponent.
 */
export function isEnemyTank(me, other, ctx) {
  if (!other || other.id === me.id || !other.alive) {
    return false;
  }
  if (ctx.mode === 'teams' && other.team === me.team) {
    return false;
  }
  return true;
}

/**
 * Enemy tanks sorted by distance from the bot.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @returns {Array<object>} Enemies nearest first.
 */
export function enemyTanks(state, me, ctx) {
  const enemies = [];
  for (const tank of state.tanks || []) {
    if (isEnemyTank(me, tank, ctx)) {
      enemies.push(tank);
    }
  }
  enemies.sort((a, b) => {
    const da = Math.hypot(a.x - me.x, a.y - me.y);
    const db = Math.hypot(b.x - me.x, b.y - me.y);
    return da - db;
  });
  return enemies;
}

/**
 * Score one firing angle by casting its shell path.
 * @param {object} state - The game state.
 * @param {object} me - The shooting tank.
 * @param {object} ctx - The simulation context.
 * @param {number} angle - Firing angle in radians.
 * @param {number} maxBounces - Bounces the cast may use.
 * @returns {{score: number, kind: string, hit: ?object, closest: number}} The scoring.
 */
export function scoreAngle(state, me, ctx, angle, maxBounces) {
  const muzzle = muzzlePoint({ x: me.x, y: me.y, turret: angle });
  const cast = castShellPath(muzzle.x, muzzle.y, angle, state.walls, buildObstacles(state), {
    maxBounces,
    maxDistance: CAST_DISTANCE,
    shellRadius: SHELL_RADIUS,
  });
  const enemies = enemyTanks(state, me, ctx);
  let closest = Infinity;
  for (const enemy of enemies) {
    const dist = distanceToPath(enemy, cast.points) - TANK_RADIUS;
    if (dist < closest) {
      closest = dist;
    }
  }
  if (!cast.hit) {
    return { score: -100 - closest, kind: 'none', hit: null, closest };
  }
  if (cast.hit.kind === 'wall') {
    return { score: -100 - closest, kind: 'wall', hit: cast.hit, closest };
  }
  if (cast.hit.kind === 'mine') {
    const mine = (state.mines || []).find((entry) => entry.id === cast.hit.id);
    if (!mine) {
      return { score: -100, kind: 'mine', hit: cast.hit, closest };
    }
    let enemyInBlast = false;
    let friendlyInBlast = false;
    for (const tank of state.tanks || []) {
      if (!tank.alive) {
        continue;
      }
      if (Math.hypot(tank.x - mine.x, tank.y - mine.y) > MINE_BLAST_RADIUS + TANK_RADIUS) {
        continue;
      }
      if (tank.id === me.id) {
        friendlyInBlast = true;
      } else if (isEnemyTank(me, tank, ctx)) {
        enemyInBlast = true;
      } else {
        friendlyInBlast = true;
      }
    }
    if (friendlyInBlast) {
      return { score: -900, kind: 'mine', hit: cast.hit, closest };
    }
    if (enemyInBlast) {
      return { score: 75 - cast.hit.dist * 0.01, kind: 'mine', hit: cast.hit, closest };
    }
    return { score: 10, kind: 'mine', hit: cast.hit, closest };
  }
  if (cast.hit.id === me.id) {
    return { score: -1000, kind: 'self', hit: cast.hit, closest };
  }
  const victim = (state.tanks || []).find((tank) => tank.id === cast.hit.id);
  if (victim && isEnemyTank(me, victim, ctx)) {
    return {
      score: 100 - cast.hit.dist * 0.01 - cast.hit.bounces * 3,
      kind: 'enemy',
      hit: cast.hit,
      closest,
    };
  }
  return { score: -900, kind: 'friendly', hit: cast.hit, closest };
}

/**
 * Predicted position of a moving enemy for a direct shot.
 * @param {object} me - The shooting tank.
 * @param {object} enemy - The enemy tank.
 * @param {number} leadFactor - How much of the flight time to lead by.
 * @returns {{x: number, y: number}} The predicted point.
 */
function predictedPoint(me, enemy, leadFactor) {
  const dist = Math.hypot(enemy.x - me.x, enemy.y - me.y);
  const flight = dist / SHELL_SPEED;
  return {
    x: enemy.x + (enemy.vx || 0) * flight * leadFactor,
    y: enemy.y + (enemy.vy || 0) * flight * leadFactor,
  };
}

/**
 * One-bounce mirror candidates: reflect an enemy across each wall segment
 * line and keep reflections whose bounce point lands on the segment.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} muzzle - The muzzle point.
 * @param {{x: number, y: number}} target - The predicted enemy point.
 * @returns {Array<number>} Candidate angles.
 */
function mirrorAngles(state, muzzle, target) {
  const angles = [];
  for (const segment of wallSegmentsFromCode(state.wallCode || '')) {
    let mirrored;
    let bounce;
    if (segment.vertical) {
      mirrored = { x: 2 * segment.line - target.x, y: target.y };
      const span = mirrored.x - muzzle.x;
      if (Math.abs(span) < 1e-9) {
        continue;
      }
      const t = (segment.line - muzzle.x) / span;
      if (t <= 0 || t >= 1) {
        continue;
      }
      bounce = muzzle.y + (mirrored.y - muzzle.y) * t;
      if (bounce < segment.from - 9 || bounce > segment.to + 9) {
        continue;
      }
    } else {
      mirrored = { x: target.x, y: 2 * segment.line - target.y };
      const span = mirrored.y - muzzle.y;
      if (Math.abs(span) < 1e-9) {
        continue;
      }
      const t = (segment.line - muzzle.y) / span;
      if (t <= 0 || t >= 1) {
        continue;
      }
      bounce = muzzle.x + (mirrored.x - muzzle.x) * t;
      if (bounce < segment.from - 9 || bounce > segment.to + 9) {
        continue;
      }
    }
    angles.push(Math.atan2(mirrored.y - muzzle.y, mirrored.x - muzzle.x));
  }
  return angles;
}

/**
 * Search for a firing angle whose cast path hits an enemy (or a mine
 * next to one) without hitting the shooter or a teammate first.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - Difficulty settings for the search.
 * @returns {?{angle: number, score: number}} The best shot, or null.
 */
export function findFiringSolution(state, me, ctx, settings) {
  const enemies = enemyTanks(state, me, ctx);
  if (enemies.length === 0) {
    return null;
  }
  const muzzle = muzzlePoint(me);
  const candidates = [];

  for (const enemy of enemies) {
    const point = predictedPoint(me, enemy, settings.lead);
    candidates.push(Math.atan2(point.y - me.y, point.x - me.x));
  }

  if (settings.mirrors) {
    for (const enemy of enemies.slice(0, 2)) {
      const point = predictedPoint(me, enemy, settings.lead);
      for (const angle of mirrorAngles(state, muzzle, point)) {
        candidates.push(angle);
      }
    }
  }

  const nearest = enemies[0];
  const direct = Math.atan2(nearest.y - me.y, nearest.x - me.x);
  const stepRad = (settings.sweepStepDeg * Math.PI) / 180;
  if (settings.sweepFull) {
    const count = Math.max(1, Math.round(360 / settings.sweepStepDeg));
    for (let index = 0; index < count; index += 1) {
      candidates.push((index * stepRad) % (Math.PI * 2));
    }
  } else {
    const steps = Math.max(1, Math.round(settings.sweepRangeDeg / settings.sweepStepDeg));
    for (let index = -steps; index <= steps; index += 1) {
      candidates.push(direct + index * stepRad);
    }
  }

  let bestHit = null;
  let bestNear = null;
  const consider = (angle) => {
    const scored = scoreAngle(state, me, ctx, angle, settings.bounceDepth);
    if (scored.kind === 'enemy' || scored.kind === 'mine') {
      if (!bestHit || scored.score > bestHit.score) {
        bestHit = { angle, score: scored.score };
      }
    }
    if (!bestNear || scored.closest < bestNear.closest) {
      bestNear = { angle, closest: scored.closest };
    }
    return scored;
  };
  for (const angle of candidates) {
    consider(angle);
  }
  if (bestHit && bestHit.score >= HIT_SCORE_MIN) {
    return bestHit;
  }

  if (settings.refine && bestNear) {
    const refineStep = (settings.refineStepDeg * Math.PI) / 180;
    const span = stepsSpan(settings);
    for (let offset = -span; offset <= span + 1e-9; offset += settings.refineStepDeg) {
      consider(bestNear.angle + (offset * Math.PI) / 180);
    }
    if (bestHit && bestHit.score >= HIT_SCORE_MIN) {
      return bestHit;
    }
  }
  return bestHit && bestHit.score >= HIT_SCORE_MIN ? bestHit : null;
}

/**
 * Angular span to refine around a near miss, in degrees.
 * @param {object} settings - Difficulty settings.
 * @returns {number} The span in degrees on each side.
 */
function stepsSpan(settings) {
  return Math.max(settings.sweepStepDeg, settings.refineStepDeg * 2);
}

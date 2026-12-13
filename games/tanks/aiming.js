// Bot shot planning by casting shell paths with the simulation's own
// path code. Candidates come from direct aims, one-bounce reflections
// across wall segments and an angular sweep, refined around near misses.

import { segmentEndpoints } from '../../src/props/index.js';
import { castShellPath, distanceToPath } from './path.js';
import {
  buildObstacles, muzzlePoint, shellCastOptions, SHELL_SPEED,
} from './shells.js';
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
  const cast = castShellPath(
    muzzle.x,
    muzzle.y,
    angle,
    state.walls,
    buildObstacles(state, me.id),
    shellCastOptions(state, { maxBounces, maxDistance: CAST_DISTANCE }),
  );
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
  if (cast.hit.kind === 'wall' || cast.hit.kind === 'gate' || cast.hit.kind === 'bumper') {
    return { score: -100 - closest, kind: 'wall', hit: cast.hit, closest };
  }
  if (cast.hit.kind === 'mine') {
    const mine = (state.mines || []).find((entry) => entry.id === cast.hit.id);
    if (!mine) {
      return { score: -100, kind: 'mine', hit: cast.hit, closest };
    }
    let enemyInBlast = false;
    let friendlyInBlast = false;
    let weakestEnemyHp = Infinity;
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
        weakestEnemyHp = Math.min(weakestEnemyHp,
          typeof tank.hp === 'number' ? tank.hp : 3);
      } else {
        friendlyInBlast = true;
      }
    }
    if (friendlyInBlast) {
      return { score: -900, kind: 'mine', hit: cast.hit, closest };
    }
    if (enemyInBlast) {
      // A mine blast deals two: against a hurt enemy it can finish.
      const base = weakestEnemyHp <= 2 ? 92 : 75;
      return { score: base - cast.hit.dist * 0.01, kind: 'mine', hit: cast.hit, closest };
    }
    return { score: 10, kind: 'mine', hit: cast.hit, closest };
  }
  if (cast.hit.kind === 'barrel') {
    const barrel = (state.props || []).find((prop) => prop.id === cast.hit.id);
    if (!barrel) {
      return { score: -100, kind: 'barrel', hit: cast.hit, closest };
    }
    const blast = barrel.blastRadius || 175;
    let enemyInBlast = false;
    let friendlyInBlast = false;
    let weakestEnemyHp = Infinity;
    for (const tank of state.tanks || []) {
      if (!tank.alive) {
        continue;
      }
      if (Math.hypot(tank.x - barrel.x, tank.y - barrel.y) > blast + TANK_RADIUS) {
        continue;
      }
      if (tank.id === me.id || !isEnemyTank(me, tank, ctx)) {
        friendlyInBlast = true;
      } else {
        enemyInBlast = true;
        weakestEnemyHp = Math.min(weakestEnemyHp,
          typeof tank.hp === 'number' ? tank.hp : 3);
      }
    }
    if (friendlyInBlast) {
      return { score: -900, kind: 'barrel', hit: cast.hit, closest };
    }
    if (enemyInBlast) {
      // A barrel blast deals two: against a hurt enemy it can finish.
      const base = weakestEnemyHp <= 2 ? 94 : 88;
      return { score: base - cast.hit.dist * 0.008, kind: 'barrel', hit: cast.hit, closest };
    }
    return { score: -40, kind: 'barrel', hit: cast.hit, closest };
  }
  if (cast.hit.kind === 'crate' || cast.hit.kind === 'glass') {
    // Breaking cover is rarely the best shot, but better than a wall.
    return { score: -60, kind: 'crate', hit: cast.hit, closest };
  }
  if (cast.hit.kind === 'switch') {
    const sw = (state.props || []).find((prop) => prop.id === cast.hit.id);
    const gate = sw
      ? (state.props || []).find((prop) => prop.type === 'gate' && prop.link === sw.link)
      : null;
    if (gate && (gate.open01 || 0) < 0.8) {
      return { score: 62, kind: 'switch', hit: cast.hit, closest };
    }
    return { score: -250, kind: 'switch', hit: cast.hit, closest };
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
 * Reflectable segments for bank-shot candidates: the long faces of wall
 * rectangles (border and cover blocks), both faces of diagonal walls,
 * and mirror-wall props. The cast validates every candidate.
 * @param {object} state - The game state.
 * @returns {Array<{ax: number, ay: number, bx: number, by: number}>} Segments.
 */
function reflectSegments(state) {
  const segments = [];
  for (const rect of state.walls || []) {
    if (rect.w >= rect.h) {
      segments.push({ ax: rect.x, ay: rect.y, bx: rect.x + rect.w, by: rect.y });
      segments.push({ ax: rect.x, ay: rect.y + rect.h, bx: rect.x + rect.w, by: rect.y + rect.h });
    } else {
      segments.push({ ax: rect.x, ay: rect.y, bx: rect.x, by: rect.y + rect.h });
      segments.push({ ax: rect.x + rect.w, ay: rect.y, bx: rect.x + rect.w, by: rect.y + rect.h });
    }
  }
  for (const diag of state.diagWalls || []) {
    if (diag.low) {
      continue;
    }
    const ux = Math.cos(diag.angle || 0);
    const uy = Math.sin(diag.angle || 0);
    const nx = -uy;
    const ny = ux;
    for (const side of [-1, 1]) {
      const ox = diag.cx + nx * side * (diag.h / 2);
      const oy = diag.cy + ny * side * (diag.h / 2);
      segments.push({
        ax: ox - ux * (diag.w / 2),
        ay: oy - uy * (diag.w / 2),
        bx: ox + ux * (diag.w / 2),
        by: oy + uy * (diag.w / 2),
      });
    }
  }
  for (const prop of state.props || []) {
    if (prop.type === 'mirror' && !prop.hidden) {
      segments.push(segmentEndpoints(prop));
    }
  }
  return segments;
}

/**
 * One-bounce mirror candidates: reflect an enemy across each reflectable
 * segment line and keep reflections whose bounce point lands on it.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} muzzle - The muzzle point.
 * @param {{x: number, y: number}} target - The predicted enemy point.
 * @returns {Array<number>} Candidate angles.
 */
function mirrorAngles(state, muzzle, target) {
  const angles = [];
  for (const segment of reflectSegments(state)) {
    const sx = segment.bx - segment.ax;
    const sy = segment.by - segment.ay;
    const lenSq = sx * sx + sy * sy;
    if (lenSq < 1e-9) {
      continue;
    }
    // Reflect the target across the segment's infinite line.
    const relX = target.x - segment.ax;
    const relY = target.y - segment.ay;
    const along = (relX * sx + relY * sy) / lenSq;
    const closestX = segment.ax + sx * along;
    const closestY = segment.ay + sy * along;
    const mirrored = { x: 2 * closestX - target.x, y: 2 * closestY - target.y };
    const spanX = mirrored.x - muzzle.x;
    const spanY = mirrored.y - muzzle.y;
    const denom = spanX * sy - spanY * sx;
    if (Math.abs(denom) < 1e-9) {
      continue;
    }
    const t = ((segment.ax - muzzle.x) * sy - (segment.ay - muzzle.y) * sx) / denom;
    if (t <= 0 || t >= 1) {
      continue;
    }
    const bounceX = muzzle.x + spanX * t;
    const bounceY = muzzle.y + spanY * t;
    const onSegment = ((bounceX - segment.ax) * sx + (bounceY - segment.ay) * sy) / lenSq;
    if (onSegment < -0.05 || onSegment > 1.05) {
      continue;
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

  // Prop-minded candidates: barrels beside enemies, closed-gate switches,
  // and shots into teleporters (the cast warps them to the paired exit).
  for (const prop of state.props || []) {
    if (prop.hidden) {
      continue;
    }
    if (prop.type === 'barrel') {
      const blast = prop.blastRadius || 175;
      const nearEnemy = enemies.some(
        (enemy) => Math.hypot(enemy.x - prop.x, enemy.y - prop.y) <= blast + 90,
      );
      if (nearEnemy) {
        candidates.push(Math.atan2(prop.y - muzzle.y, prop.x - muzzle.x));
      }
    } else if (prop.type === 'switch') {
      const gate = (state.props || []).find(
        (entry) => entry.type === 'gate' && entry.link === prop.link,
      );
      if (gate && (gate.open01 || 0) < 0.8) {
        candidates.push(Math.atan2(prop.y - muzzle.y, prop.x - muzzle.x));
      }
    } else if (prop.type === 'teleporter') {
      candidates.push(Math.atan2(prop.y - muzzle.y, prop.x - muzzle.x));
    }
  }
  if (settings.sweepFull) {
    // Exit-to-enemy directions are cheap extra guesses for portal shots.
    for (const prop of state.props || []) {
      if (prop.type !== 'teleporter' || prop.hidden) {
        continue;
      }
      for (const enemy of enemies.slice(0, 2)) {
        candidates.push(Math.atan2(enemy.y - prop.y, enemy.x - prop.x));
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
    if (scored.kind === 'enemy' || scored.kind === 'mine'
      || scored.kind === 'barrel' || scored.kind === 'switch') {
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

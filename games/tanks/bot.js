import { wrapAngle } from '../../src/engine/math.js';
import {
  ARENA_X, ARENA_Y, cellAt, cellCenter, CELL_HEIGHT, CELL_WIDTH, findCellPath,
  MAZE_HEIGHT, MAZE_WIDTH, openNeighbourCount,
} from './maze.js';
import { castShellPath } from './path.js';
import { enemyTanks, findFiringSolution, scoreAngle } from './aiming.js';
import { hasLineOfSight, steer } from './bot-move.js';
import { mineCountFor } from './combat.js';
import { shellCountFor, SHELL_RADIUS, SHELL_SPEED } from './shells.js';
import { TANK_RADIUS } from './movement.js';

const SETTINGS = {
  easy: {
    delayTicks: 27, speed: 0.82, aimNoiseDeg: 10, lead: 0.35, bounceDepth: 0,
    sweepRangeDeg: 20, sweepStepDeg: 5, sweepFull: false, mirrors: false,
    refine: false, refineStepDeg: 2, dodgeChance: 0.35, dodgeHorizon: 0.55,
    mineChance: 0.2, preferredMin: 180, preferredMax: 520, strafeChance: 0.3,
  },
  normal: {
    delayTicks: 16, speed: 0.92, aimNoiseDeg: 4, lead: 0.7, bounceDepth: 1,
    sweepRangeDeg: 40, sweepStepDeg: 4, sweepFull: false, mirrors: true,
    refine: true, refineStepDeg: 1.5, dodgeChance: 0.75, dodgeHorizon: 0.85,
    mineChance: 0.55, preferredMin: 210, preferredMax: 480, strafeChance: 0.55,
  },
  hard: {
    delayTicks: 9, speed: 1, aimNoiseDeg: 1.5, lead: 1, bounceDepth: 3,
    sweepRangeDeg: 40, sweepStepDeg: 8, sweepFull: true, mirrors: true,
    refine: true, refineStepDeg: 2, dodgeChance: 1, dodgeHorizon: 1.15,
    mineChance: 0.9, preferredMin: 240, preferredMax: 440, strafeChance: 0.7,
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
 * Closest point on a polyline to a point, with distance along the path.
 * @param {{x: number, y: number}} point - The point.
 * @param {Array<{x: number, y: number}>} points - Polyline points.
 * @returns {{dist: number, x: number, y: number, along: number, dx: number, dy: number}} Closest info.
 */
function closestOnPath(point, points) {
  let best = { dist: Infinity, x: point.x, y: point.y, along: 0, dx: 1, dy: 0 };
  let travelled = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const segLen = Math.hypot(abx, aby);
    let t = 0;
    if (segLen > 0) {
      t = Math.max(0, Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / (segLen * segLen)));
    }
    const closestX = a.x + abx * t;
    const closestY = a.y + aby * t;
    const dist = Math.hypot(point.x - closestX, point.y - closestY);
    if (dist < best.dist) {
      best = {
        dist,
        x: closestX,
        y: closestY,
        along: travelled + segLen * t,
        dx: segLen > 0 ? abx / segLen : 1,
        dy: segLen > 0 ? aby / segLen : 0,
      };
    }
    travelled += segLen;
  }
  return best;
}

/**
 * Plan a dodge from incoming shells whose cast paths cross this tank.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory to store the dodge in.
 * @returns {void}
 */
function planDodge(state, me, ctx, settings, memory) {
  memory.dodgeX = 0;
  memory.dodgeY = 0;
  memory.dodgeUntilTick = -1;
  let best = null;
  const obstacle = [{
    kind: 'tank', id: me.id, ownerId: me.id, x: me.x, y: me.y, radius: TANK_RADIUS,
  }];
  for (const shell of state.shells || []) {
    const cast = castShellPath(shell.x, shell.y, Math.atan2(shell.vy, shell.vx), state.walls, obstacle, {
      maxBounces: shell.bouncesLeft,
      maxDistance: SHELL_SPEED * settings.dodgeHorizon,
      shellRadius: SHELL_RADIUS,
    });
    const closest = closestOnPath(me, cast.points);
    const arrival = (cast.hit && cast.hit.kind === 'tank'
      ? cast.hit.dist
      : closest.along) / SHELL_SPEED;
    const threatens = cast.hit && cast.hit.kind === 'tank'
      ? true
      : closest.dist <= TANK_RADIUS + SHELL_RADIUS + 18;
    if (!threatens || arrival > settings.dodgeHorizon) {
      continue;
    }
    if (!best || arrival < best.arrival) {
      best = { arrival, closest };
    }
  }
  if (!best || !ctx.rng.chance(settings.dodgeChance)) {
    return;
  }
  const side = best.closest.dx * (me.y - best.closest.y)
    - best.closest.dy * (me.x - best.closest.x);
  const sign = Math.abs(side) > 4 ? Math.sign(side) : (memory.strafeDir || 1);
  // Perpendicular to the shell path, on the side the tank already is.
  memory.dodgeX = -best.closest.dy * sign;
  memory.dodgeY = best.closest.dx * sign;
  memory.dodgeUntilTick = ctx.tick + Math.ceil(best.arrival * 60) + 8;
}

/**
 * Pick a target: nearest by maze path, sticky, hard prefers proven killers.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {string} difficulty - The bot difficulty.
 * @param {object} memory - The bot memory.
 * @returns {{target: ?object, path: Array<object>}} Target and cell path to it.
 */
function pickTarget(state, me, ctx, difficulty, memory) {
  const enemies = enemyTanks(state, me, ctx);
  if (enemies.length === 0) {
    return { target: null, path: [] };
  }
  const myCell = cellAt(me.x, me.y);
  let best = null;
  let bestScore = Infinity;
  let bestPath = [];
  for (const enemy of enemies) {
    const path = findCellPath(state.wallCode, myCell, cellAt(enemy.x, enemy.y));
    let score = path.length * ((CELL_WIDTH + CELL_HEIGHT) / 2)
      + Math.hypot(enemy.x - me.x, enemy.y - me.y) * 0.2;
    if (memory.targetId === enemy.id) {
      score -= 60;
    }
    if (difficulty === 'hard') {
      score -= (state.roundKos[enemy.id] || 0) * 120;
    }
    if (score < bestScore) {
      bestScore = score;
      best = enemy;
      bestPath = path;
    }
  }
  return { target: best, path: bestPath };
}

/**
 * Refresh the bot plan: target, firing solution, dodge, destination, mines.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory.
 * @returns {void}
 */
function think(state, me, ctx, settings, memory) {
  const difficulty = memory.difficulty || 'normal';
  if (!memory.strafeDir) {
    memory.strafeDir = ctx.rng.chance(0.5) ? 1 : -1;
  }
  if (ctx.rng.chance(0.25)) {
    memory.strafeDir *= -1;
  }
  memory.fireAngle = null;
  memory.layMine = false;
  planDodge(state, me, ctx, settings, memory);

  const picked = pickTarget(state, me, ctx, difficulty, memory);
  const target = picked.target;
  memory.targetId = target ? target.id : null;

  const solution = findFiringSolution(state, me, ctx, settings);
  let aimAngle = me.turret;
  if (solution) {
    const noise = (ctx.rng.range(-settings.aimNoiseDeg, settings.aimNoiseDeg) * Math.PI) / 180;
    const noisyAngle = solution.angle + noise;
    aimAngle = noisyAngle;
    const rescored = scoreAngle(state, me, ctx, noisyAngle, settings.bounceDepth);
    if ((rescored.kind === 'enemy' || rescored.kind === 'mine') && rescored.score >= 40) {
      memory.fireAngle = noisyAngle;
      memory.fireExpiresTick = ctx.tick + 30;
    }
  } else if (target) {
    const dist = Math.hypot(target.x - me.x, target.y - me.y);
    const flight = dist / SHELL_SPEED;
    const leadX = target.x + (target.vx || 0) * flight * settings.lead;
    const leadY = target.y + (target.vy || 0) * flight * settings.lead;
    const noise = (ctx.rng.range(-settings.aimNoiseDeg, settings.aimNoiseDeg) * Math.PI) / 180;
    aimAngle = Math.atan2(leadY - me.y, leadX - me.x) + noise;
  }
  memory.aimAngle = aimAngle;

  let dest = {
    x: ARENA_X + MAZE_WIDTH / 2,
    y: ARENA_Y + MAZE_HEIGHT / 2,
  };
  let waypoints = [];
  if (target) {
    const dist = Math.hypot(target.x - me.x, target.y - me.y);
    const los = hasLineOfSight(state, me, target);
    dest = { x: target.x, y: target.y };
    if (los && dist > settings.preferredMax) {
      dest = { x: target.x, y: target.y };
    } else if (los && dist < settings.preferredMin) {
      const awayX = (me.x - target.x) / (dist || 1);
      const awayY = (me.y - target.y) / (dist || 1);
      dest = {
        x: me.x + awayX * 220 - awayY * memory.strafeDir * 70,
        y: me.y + awayY * 220 + awayX * memory.strafeDir * 70,
      };
    } else if (los) {
      const dirX = (target.x - me.x) / (dist || 1);
      const dirY = (target.y - me.y) / (dist || 1);
      dest = {
        x: me.x - dirY * memory.strafeDir * 150 + dirX * (dist - 320) * 0.3,
        y: me.y + dirX * memory.strafeDir * 150 + dirY * (dist - 320) * 0.3,
      };
    } else {
      waypoints = picked.path.map((cell) => cellCenter(cell.col, cell.row));
      if (waypoints.length > 0) {
        waypoints[waypoints.length - 1] = { x: target.x, y: target.y };
      }
    }

    // While reloading with an enemy watching, slip behind a wall if one
    // of the neighbouring cells breaks their line of sight.
    if (los && !solution && me.fireCd > 0.05 && ctx.rng.chance(settings.strafeChance)) {
      const myCell = cellAt(me.x, me.y);
      const neighbours = [
        { col: myCell.col + 1, row: myCell.row },
        { col: myCell.col - 1, row: myCell.row },
        { col: myCell.col, row: myCell.row + 1 },
        { col: myCell.col, row: myCell.row - 1 },
      ];
      let cover = null;
      let coverDist = Infinity;
      for (const cell of neighbours) {
        const path = findCellPath(state.wallCode, myCell, cell);
        if (path.length !== 1) {
          continue;
        }
        const center = cellCenter(cell.col, cell.row);
        if (hasLineOfSight(state, target, center)) {
          continue;
        }
        const candDist = Math.hypot(center.x - me.x, center.y - me.y);
        if (candDist < coverDist) {
          coverDist = candDist;
          cover = center;
        }
      }
      if (cover) {
        dest = cover;
        waypoints = [cover];
      }
    }

    // Mines go in corridors that an enemy's route is likely to cross.
    if (me.mineCd <= 0 && mineCountFor(state, me.id) < 2
      && dist > 180 && dist < 750 && ctx.rng.chance(settings.mineChance)) {
      const myCell = cellAt(me.x, me.y);
      const corridor = openNeighbourCount(state.wallCode, myCell) <= 2;
      const enemyPath = findCellPath(state.wallCode, cellAt(target.x, target.y), myCell);
      if (corridor && enemyPath.length <= 5) {
        memory.layMine = true;
      }
    }
  }
  memory.destX = dest.x;
  memory.destY = dest.y;
  memory.waypoints = waypoints;
}

/**
 * Produce one bot input, honoring reaction delay through stored plans.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = (state.tanks || []).find((tank) => tank.id === playerId);
  if (!me || !me.alive || state.phase !== 'play') {
    const atX = me ? me.x : 0;
    const atY = me ? me.y : 0;
    return { move: { x: 0, y: 0 }, aim: { x: atX, y: atY } };
  }
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || {};
  memory.difficulty = difficulty;

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    think(state, me, ctx, settings, memory);
    memory.nextThinkTick = ctx.tick + settings.delayTicks;
  }

  let move = { x: 0, y: 0 };
  if (ctx.tick <= (memory.dodgeUntilTick || -1)
    && (memory.dodgeX || memory.dodgeY)) {
    move = steer(state, me, { x: memory.dodgeX, y: memory.dodgeY }, settings.speed);
  } else {
    const waypoints = memory.waypoints || [];
    while (waypoints.length > 0
      && Math.hypot(waypoints[0].x - me.x, waypoints[0].y - me.y) < 34) {
      waypoints.shift();
    }
    const goalX = waypoints.length > 0
      ? waypoints[0].x
      : (typeof memory.destX === 'number' ? memory.destX : me.x);
    const goalY = waypoints.length > 0
      ? waypoints[0].y
      : (typeof memory.destY === 'number' ? memory.destY : me.y);
    const dx = goalX - me.x;
    const dy = goalY - me.y;
    if (Math.hypot(dx, dy) > 8) {
      move = steer(state, me, { x: dx, y: dy }, settings.speed);
    }
  }

  const aimAngle = typeof memory.aimAngle === 'number' ? memory.aimAngle : me.turret;
  const aim = {
    x: me.x + Math.cos(aimAngle) * 420,
    y: me.y + Math.sin(aimAngle) * 420,
  };
  const input = { move, aim };

  if (memory.fireAngle !== null && memory.fireAngle !== undefined) {
    if (ctx.tick > (memory.fireExpiresTick || 0)) {
      memory.fireAngle = null;
    } else if (Math.abs(wrapAngle(memory.fireAngle - me.turret)) <= 0.07
      && me.fireCd <= 0
      && shellCountFor(state, me.id) < 4) {
      memory.fireAngle = null;
      input.down = { primary: true };
      return input;
    }
  }

  if (memory.layMine && me.mineCd <= 0 && mineCountFor(state, me.id) < 2) {
    memory.layMine = false;
    input.down = { secondary: true };
  }
  return input;
}

import { wrapAngle } from '../../src/engine/math.js';
import { dangerAt } from '../../src/props/index.js';
import { ARENA_CX, ARENA_CY, clampToArena } from './arenas.js';
import { castShellPath } from './path.js';
import { enemyTanks, findFiringSolution, scoreAngle } from './aiming.js';
import { hasLineOfSight, steer } from './bot-move.js';
import { findNavPath, pointBlockedForTank, segmentClearForTank } from './navigate.js';
import { mineCountFor } from './combat.js';
import { canFire, RELOAD_SECONDS, shellCastOptions, SHELL_SPEED } from './shells.js';
import { MAX_TANK_HP, TANK_RADIUS } from './movement.js';
import { isPowerup, shieldActive } from './powerups.js';
import { insideSafeRect, safeRectAt } from './rounds.js';

const SETTINGS = {
  easy: {
    delayTicks: 27, speed: 0.82, aimNoiseDeg: 10, lead: 0.35, bounceDepth: 0,
    sweepRangeDeg: 20, sweepStepDeg: 5, sweepFull: false, mirrors: false,
    refine: false, refineStepDeg: 2, dodgeChance: 0.35, dodgeHorizon: 0.55,
    mineChance: 0.2, preferredMin: 180, preferredMax: 520, strafeChance: 0.3,
    barrelAware: 0.55, grabRange: 170, switchChance: 0.15, dangerWeight: 0, shrinkLead: 0,
    fireScore: 45, utilityScore: 40, shotPatienceSeconds: 0.5, finishBonus: 30,
  },
  normal: {
    delayTicks: 16, speed: 0.92, aimNoiseDeg: 4, lead: 0.7, bounceDepth: 1,
    sweepRangeDeg: 40, sweepStepDeg: 4, sweepFull: false, mirrors: true,
    refine: true, refineStepDeg: 1.5, dodgeChance: 0.75, dodgeHorizon: 0.85,
    mineChance: 0.55, preferredMin: 300, preferredMax: 540, strafeChance: 0.55,
    barrelAware: 0.85, grabRange: 380, switchChance: 0.6, dangerWeight: 3, shrinkLead: 1.5,
    fireScore: 70, utilityScore: 45, shotPatienceSeconds: 2.6, finishBonus: 80,
  },
  hard: {
    delayTicks: 9, speed: 1, aimNoiseDeg: 1.5, lead: 1, bounceDepth: 2,
    sweepRangeDeg: 40, sweepStepDeg: 8, sweepFull: true, mirrors: true,
    refine: true, refineStepDeg: 2, dodgeChance: 1, dodgeHorizon: 1.15,
    mineChance: 0.9, preferredMin: 340, preferredMax: 520, strafeChance: 0.7,
    barrelAware: 1.05, grabRange: 700, switchChance: 1, dangerWeight: 6, shrinkLead: 3,
    fireScore: 80, utilityScore: 50, shotPatienceSeconds: 3.1, finishBonus: 160,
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

// A cast score at or above this is a shot worth taking the moment
// the barrel loads; weaker shots wait out the bot's patience.
const EXCELLENT_SCORE = 98;

/**
 * Closest point on a polyline to a point, with distance along the path.
 * Warp segments (portal jumps) are skipped like in the shell cast.
 * @param {{x: number, y: number}} point - The point.
 * @param {Array<{x: number, y: number}>} points - Polyline points.
 * @returns {{dist: number, x: number, y: number, along: number, dx: number, dy: number}} Closest info.
 */
function closestOnPath(point, points) {
  let best = { dist: Infinity, x: point.x, y: point.y, along: 0, dx: 1, dy: 0 };
  let travelled = 0;
  for (let index = 1; index < points.length; index += 1) {
    const b = points[index];
    if (b.warp) {
      continue;
    }
    const a = points[index - 1];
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
    // Own shells pass through this tank, so they never need dodging.
    if (shell.ownerId === me.id) {
      continue;
    }
    const cast = castShellPath(
      shell.x,
      shell.y,
      Math.atan2(shell.vy, shell.vx),
      state.walls,
      obstacle,
      shellCastOptions(state, {
        maxBounces: shell.bouncesLeft,
        maxDistance: SHELL_SPEED * settings.dodgeHorizon,
      }),
    );
    const closest = closestOnPath(me, cast.points);
    const arrival = (cast.hit && cast.hit.kind === 'tank'
      ? cast.hit.dist
      : closest.along) / SHELL_SPEED;
    const threatens = cast.hit && cast.hit.kind === 'tank'
      ? true
      : closest.dist <= TANK_RADIUS + 7 + 18;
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
  memory.dodgeX = -best.closest.dy * sign;
  memory.dodgeY = best.closest.dx * sign;
  memory.dodgeUntilTick = ctx.tick + Math.ceil(best.arrival * 60) + 8;
}

/**
 * Total drive length of a waypoint path from a start point.
 * @param {{x: number, y: number}} from - Start point.
 * @param {Array<{x: number, y: number}>} path - Waypoints.
 * @returns {number} Length in pixels.
 */
function pathLength(from, path) {
  let total = 0;
  let prev = from;
  for (const point of path) {
    total += Math.hypot(point.x - prev.x, point.y - prev.y);
    prev = point;
  }
  return total;
}

/**
 * Pick a target: nearest by nav path (through portals and around walls),
 * sticky, hard prefers proven killers.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory.
 * @returns {{target: ?object, path: Array<object>}} Target and nav path.
 */
function pickTarget(state, me, ctx, settings, memory) {
  void ctx;
  const enemies = enemyTanks(state, me, ctx);
  if (enemies.length === 0) {
    return { target: null, path: [] };
  }
  let best = null;
  let bestScore = Infinity;
  let bestPath = [];
  for (const enemy of enemies) {
    const path = findNavPath(state, me, enemy, { dangerWeight: settings.dangerWeight });
    const drive = path.length > 0
      ? pathLength(me, path)
      : Math.hypot(enemy.x - me.x, enemy.y - me.y) * 2;
    let score = drive;
    if (memory.targetId === enemy.id) {
      score -= 60;
    }
    // A hurt enemy is worth pressing: finishing bonuses by difficulty.
    const enemyHp = typeof enemy.hp === 'number' ? enemy.hp : 3;
    score -= settings.finishBonus * Math.max(0, 3 - enemyHp);
    if (memory.difficulty === 'hard') {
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
 * Nearest useful ready pedestal within grabbing range, or null.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} settings - The difficulty settings.
 * @returns {?object} The pedestal prop, or null.
 */
function pedestalTarget(state, me, settings) {
  const now = state.roundTime || 0;
  let best = null;
  let bestDist = settings.grabRange;
  for (const prop of state.props || []) {
    if (prop.type !== 'pedestal' || !prop.ready || !isPowerup(prop.item)) {
      continue;
    }
    if (prop.item === 'triple' && (me.tripleUntil || 0) > now) continue;
    if (prop.item === 'shield' && shieldActive(me, now)) continue;
    if (prop.item === 'speed' && (me.speedUntil || 0) > now) continue;
    if (prop.item === 'homing' && me.homing) continue;
    if (prop.item === 'health'
      && (typeof me.hp === 'number' ? me.hp : MAX_TANK_HP) >= MAX_TANK_HP) continue;
    const dist = Math.hypot(prop.x - me.x, prop.y - me.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = prop;
    }
  }
  return best;
}

/**
 * A flee destination when standing in a barrel's danger zone, scaled by
 * how cautiously this difficulty minds barrels. Null when safe enough.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} settings - The difficulty settings.
 * @returns {?{x: number, y: number}} The flee point, or null.
 */
function barrelFleePoint(state, me, settings) {
  const danger = dangerAt(state.props, me.x, me.y);
  if (danger.type !== 'barrel' || !danger.propId) {
    return null;
  }
  const barrel = (state.props || []).find((prop) => prop.id === danger.propId);
  if (!barrel) {
    return null;
  }
  const blast = barrel.blastRadius || 175;
  const dist = Math.hypot(me.x - barrel.x, me.y - barrel.y);
  if (dist > (blast + TANK_RADIUS) * settings.barrelAware) {
    return null;
  }
  const awayX = dist > 1 ? (me.x - barrel.x) / dist : 1;
  const awayY = dist > 1 ? (me.y - barrel.y) / dist : 0;
  return clampToArena(me.x + awayX * 300, me.y + awayY * 300, 34, state.arenaScale || 1);
}

/**
 * A switch to drive over when a closed gate blocks the way to the target.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {{x: number, y: number}} target - The target tank.
 * @returns {?{x: number, y: number}} The switch point, or null.
 */
function switchPoint(state, me, target) {
  if (hasLineOfSight(state, me, target)) {
    return null;
  }
  for (const gate of state.props || []) {
    if (gate.type !== 'gate' || gate.hidden || (gate.open01 || 0) >= 0.8) {
      continue;
    }
    const sw = (state.props || []).find(
      (prop) => prop.type === 'switch' && prop.link === gate.link && !prop.on,
    );
    if (!sw) {
      continue;
    }
    if (Math.hypot(sw.x - me.x, sw.y - me.y) <= 640) {
      return { x: sw.x, y: sw.y };
    }
  }
  return null;
}

/**
 * Refresh the bot plan: target, firing solution, dodge, destination
 * (combat range, cover, barrels, shrink, switches, power-ups), mines.
 * @param {object} state - The game state.
 * @param {object} me - The bot tank.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory.
 * @returns {void}
 */
function think(state, me, ctx, settings, memory) {
  if (!memory.strafeDir) {
    memory.strafeDir = ctx.rng.chance(0.5) ? 1 : -1;
  }
  if (ctx.rng.chance(0.25)) {
    memory.strafeDir *= -1;
  }
  memory.fireAngle = null;
  memory.fireScore = 0;
  memory.layMine = false;
  planDodge(state, me, ctx, settings, memory);

  const picked = pickTarget(state, me, ctx, settings, memory);
  const target = picked.target;
  memory.targetId = target ? target.id : null;
  const directLos = target ? hasLineOfSight(state, me, target) : false;

  const solution = findFiringSolution(state, me, ctx, settings);
  let aimAngle = me.turret;
  if (solution) {
    const noise = (ctx.rng.range(-settings.aimNoiseDeg, settings.aimNoiseDeg) * Math.PI) / 180;
    const noisyAngle = solution.angle + noise;
    aimAngle = noisyAngle;
    const rescored = scoreAngle(state, me, ctx, noisyAngle, settings.bounceDepth);
    const utility = rescored.kind === 'mine' || rescored.kind === 'barrel'
      || rescored.kind === 'switch';
    const threshold = utility ? settings.utilityScore : settings.fireScore;
    if ((rescored.kind === 'enemy' || utility) && rescored.score >= threshold) {
      memory.fireAngle = noisyAngle;
      memory.fireScore = rescored.score;
      memory.fireExpiresTick = ctx.tick + 30;
    }
  } else if (target) {
    const dist = Math.hypot(target.x - me.x, target.y - me.y);
    const flight = dist / SHELL_SPEED;
    const leadX = target.x + (target.vx || 0) * flight * settings.lead;
    const leadY = target.y + (target.vy || 0) * flight * settings.lead;
    const noise = (ctx.rng.range(-settings.aimNoiseDeg, settings.aimNoiseDeg) * Math.PI) / 180;
    aimAngle = Math.atan2(leadY - me.y, leadX - me.x) + noise;
    // A homing charge is worth firing on sight: the missile locks itself.
    if (me.homing && directLos && dist < 850) {
      memory.fireAngle = aimAngle;
      memory.fireScore = 100;
      memory.fireExpiresTick = ctx.tick + 30;
    }
  }
  memory.aimAngle = aimAngle;

  let dest = { x: ARENA_CX, y: ARENA_CY };
  let waypoints = [];
  const now = state.roundTime || 0;
  const rect = safeRectAt(state, now + settings.shrinkLead);
  const shrinkFlee = !insideSafeRect(rect, me.x, me.y, 24);
  const barrelDest = barrelFleePoint(state, me, settings);
  const prize = pedestalTarget(state, me, settings);
  // On one hit point a bot breaks away from its target (unless a
  // health pack is the nearer prize, handled in the chain below).
  const myHp = typeof me.hp === 'number' ? me.hp : MAX_TANK_HP;
  let lowHpFlee = null;
  if (myHp <= 1 && target) {
    const awayX = me.x - target.x;
    const awayY = me.y - target.y;
    const awayLen = Math.hypot(awayX, awayY) || 1;
    lowHpFlee = {
      x: me.x + (awayX / awayLen) * 330 - (awayY / awayLen) * memory.strafeDir * 90,
      y: me.y + (awayY / awayLen) * 330 + (awayX / awayLen) * memory.strafeDir * 90,
    };
  }

  let destSet = false;
  if (shrinkFlee) {
    const inside = {
      x: Math.max(rect.x + 56, Math.min(rect.x + rect.w - 56, me.x)),
      y: Math.max(rect.y + 56, Math.min(rect.y + rect.h - 56, me.y)),
    };
    dest = {
      x: inside.x + (ARENA_CX - inside.x) * 0.3,
      y: inside.y + (ARENA_CY - inside.y) * 0.3,
    };
    destSet = true;
  } else if (barrelDest) {
    dest = barrelDest;
    destSet = true;
  } else if (prize && prize.item === 'health') {
    dest = { x: prize.x, y: prize.y };
    destSet = true;
  } else if (lowHpFlee) {
    dest = lowHpFlee;
    destSet = true;
  } else if (prize && (!solution
    || (prize.item === 'homing' && Math.hypot(prize.x - me.x, prize.y - me.y) < 300))) {
    dest = { x: prize.x, y: prize.y };
    destSet = true;
  } else if (target && ctx.rng.chance(settings.switchChance)) {
    const sw = switchPoint(state, me, target);
    if (sw) {
      dest = sw;
      destSet = true;
    }
  }

  if (target && !destSet) {
    const dist = Math.hypot(target.x - me.x, target.y - me.y);
    // Preferred ranges follow the arena scale, so engagement
    // distances stay proportional at every arena size.
    const arenaScale = state.arenaScale || 1;
    const prefMin = settings.preferredMin * arenaScale;
    const prefMax = settings.preferredMax * arenaScale;
    dest = { x: target.x, y: target.y };
    if (directLos && dist > prefMax) {
      dest = { x: target.x, y: target.y };
    } else if (directLos && dist < prefMin) {
      const awayX = (me.x - target.x) / (dist || 1);
      const awayY = (me.y - target.y) / (dist || 1);
      dest = {
        x: me.x + awayX * 220 - awayY * memory.strafeDir * 70,
        y: me.y + awayY * 220 + awayX * memory.strafeDir * 70,
      };
    } else if (directLos) {
      const dirX = (target.x - me.x) / (dist || 1);
      const dirY = (target.y - me.y) / (dist || 1);
      const centreDist = 320 * arenaScale;
      dest = {
        x: me.x - dirY * memory.strafeDir * 150 + dirX * (dist - centreDist) * 0.3,
        y: me.y + dirX * memory.strafeDir * 150 + dirY * (dist - centreDist) * 0.3,
      };
    } else {
      waypoints = picked.path.slice();
    }

    // While reloading with an enemy watching, slip out of sight: sample
    // nearby clear points the enemy cannot see, take the closest. The
    // reload second is for repositioning, shot or no shot in hand.
    if (directLos && me.fireCd > 0.05 && ctx.rng.chance(settings.strafeChance)) {
      let cover = null;
      let coverDist = Infinity;
      for (let step = 0; step < 8; step += 1) {
        const angle = (step / 8) * Math.PI * 2;
        const point = {
          x: me.x + Math.cos(angle) * 175,
          y: me.y + Math.sin(angle) * 175,
        };
        if (pointBlockedForTank(state, point.x, point.y)) {
          continue;
        }
        if (hasLineOfSight(state, target, point)) {
          continue;
        }
        const candDist = Math.hypot(point.x - me.x, point.y - me.y);
        if (candDist < coverDist) {
          coverDist = candDist;
          cover = point;
        }
      }
      if (cover) {
        dest = cover;
        waypoints = segmentClearForTank(state, me, cover) ? [cover] : [];
      }
    }

    // Mines drop behind a moving bot when an enemy is closing in.
    const speed = Math.hypot(me.vx || 0, me.vy || 0);
    if (me.mineCd <= 0 && mineCountFor(state, me.id) < 2
      && dist > 240 && dist < 720 && speed > 110
      && dangerAt(state.props, me.x, me.y).level < 0.3
      && ctx.rng.chance(settings.mineChance)) {
      memory.layMine = true;
    }
  }

  // Route around walls to the chosen destination when needed.
  if (waypoints.length === 0 && !segmentClearForTank(state, me, dest)) {
    waypoints = findNavPath(state, me, dest, { dangerWeight: settings.dangerWeight });
  }
  const clamped = clampToArena(dest.x, dest.y, 34, state.arenaScale || 1);
  memory.destX = clamped.x;
  memory.destY = clamped.y;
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
      && canFire(state, me)) {
      // Ordinary shots wait out this difficulty's patience after the
      // reload; an excellent cast may go the moment the barrel loads.
      const waited = Math.round(RELOAD_SECONDS * 60)
        + Math.round(settings.shotPatienceSeconds * 60);
      const sinceShot = typeof memory.lastShotTick === 'number'
        ? ctx.tick - memory.lastShotTick
        : Infinity;
      const allowed = (memory.fireScore || 0) >= EXCELLENT_SCORE || sinceShot >= waited;
      if (allowed) {
        memory.fireAngle = null;
        memory.lastShotTick = ctx.tick;
        input.down = { primary: true };
        return input;
      }
    }
  }

  if (memory.layMine && me.mineCd <= 0 && mineCountFor(state, me.id) < 2) {
    memory.layMine = false;
    input.down = { secondary: true };
  }
  return input;
}

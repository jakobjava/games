import { clamp } from '../../src/engine/math.js';
import {
  CENTER_X, CENTER_Y, arenaOf, clearPoint, clampToArena, getObstacles,
} from './arena.js';
import { carriesBomb, dangerLevel } from './bombs.js';
import { PLAYER_RADIUS } from './movement.js';

const SETTINGS = {
  easy: {
    delayTicks: 21, speed: 0.7, prediction: 0, dashChance: 0.3,
    chaseDashDist: 170, fleeDashDist: 150, probeDist: 70, tangent: 0.5,
    cornerBonus: 0, roomSense: false,
  },
  normal: {
    delayTicks: 16, speed: 0.85, prediction: 0.55, dashChance: 0.6,
    chaseDashDist: 230, fleeDashDist: 200, probeDist: 95, tangent: 1,
    cornerBonus: 50, roomSense: false,
  },
  hard: {
    delayTicks: 9, speed: 1, prediction: 0.9, dashChance: 0.9,
    chaseDashDist: 260, fleeDashDist: 260, probeDist: 115, tangent: 1.4,
    cornerBonus: 150, roomSense: true,
  },
};

/**
 * Distance from a point to the nearest arena wall.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {object} arena - The arena rectangle.
 * @returns {number} The wall distance in pixels.
 */
function wallDistance(x, y, arena) {
  const rect = arenaOf(arena);
  return Math.min(
    x - rect.x,
    rect.x + rect.width - x,
    y - rect.y,
    rect.y + rect.height - y,
  );
}

/**
 * Pick the bot settings for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} The settings row.
 */
function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Predict where a moving player will be when distance is closed, scaled by
 * how much prediction this difficulty is allowed to use.
 * @param {object} target - The target player.
 * @param {object} from - The chasing player.
 * @param {number} chaseSpeed - The chaser top speed.
 * @param {number} prediction - Prediction factor, 0 to 1.
 * @returns {{x: number, y: number}} The predicted point.
 */
function predictedPoint(target, from, chaseSpeed, prediction) {
  if (prediction <= 0) {
    return { x: target.x, y: target.y };
  }
  const dist = Math.hypot(target.x - from.x, target.y - from.y);
  const lead = clamp((dist / Math.max(1, chaseSpeed)) * prediction, 0, 0.9);
  return {
    x: target.x + (target.vx || 0) * lead,
    y: target.y + (target.vy || 0) * lead,
  };
}

/**
 * Find a calm destination during a break: a random clear point away from
 * obstacles, so bots spread out instead of bunching in the middle.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context, with rng.
 * @param {Array<object>} obstacles - The arena obstacles.
 * @returns {{x: number, y: number}} A clear point in the arena.
 */
function calmPoint(state, ctx, obstacles) {
  const arena = arenaOf(state.arena);
  const maxRadius = Math.max(140, Math.min(arena.width, arena.height) * 0.55);
  for (let tries = 0; tries < 8; tries += 1) {
    const angle = ctx.rng.range(0, Math.PI * 2);
    const radius = ctx.rng.range(60, maxRadius);
    const rawX = CENTER_X + Math.cos(angle) * radius;
    const rawY = CENTER_Y + Math.sin(angle) * radius;
    const point = clearPoint(obstacles, rawX, rawY, PLAYER_RADIUS, 30, arena);
    const inside = obstacles.some((obstacle) => {
      const reach = obstacle.r + PLAYER_RADIUS + 30;
      return Math.hypot(point.x - obstacle.x, point.y - obstacle.y) < reach;
    });
    if (!inside) {
      return point;
    }
  }
  return clearPoint(
    obstacles,
    CENTER_X,
    CENTER_Y - Math.min(240, arena.height * 0.27),
    PLAYER_RADIUS,
    30,
    arena,
  );
}

/**
 * Choose the flee destination for a non-carrier: away from the nearest
 * carrier, bent sideways for room, and pulled toward the center near the
 * walls so the bot does not back into a corner. Uses only the visible
 * danger tier of each fuse, never its exact remaining time.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory.
 * @param {Array<object>} obstacles - The arena obstacles.
 * @returns {{x: number, y: number}} The flee destination.
 */
function fleeDestination(state, me, ctx, settings, memory, obstacles) {
  const arena = arenaOf(state.arena);
  const threats = [];
  for (const bomb of state.bombs) {
    if (!bomb.carrierId) {
      continue;
    }
    const carrier = state.players.find((player) => player.id === bomb.carrierId);
    if (!carrier || carrier.out || carrier.id === me.id) {
      continue;
    }
    threats.push({
      player: carrier,
      danger: dangerLevel(bomb, ctx.time),
      point: predictedPoint(carrier, me, 340, settings.prediction),
    });
  }
  if (threats.length === 0) {
    memory.dashNow = false;
    return calmPoint(state, ctx, obstacles);
  }
  threats.sort((a, b) => {
    const distA = Math.hypot(a.player.x - me.x, a.player.y - me.y);
    const distB = Math.hypot(b.player.x - me.x, b.player.y - me.y);
    return distA - distB;
  });
  const nearest = threats[0];
  let awayX = me.x - nearest.point.x;
  let awayY = me.y - nearest.point.y;
  const awayLen = Math.hypot(awayX, awayY) || 1;
  awayX /= awayLen;
  awayY /= awayLen;
  // A second carrier close behind also pushes, at reduced weight.
  if (threats.length > 1) {
    let secondX = me.x - threats[1].point.x;
    let secondY = me.y - threats[1].point.y;
    const secondLen = Math.hypot(secondX, secondY) || 1;
    secondX /= secondLen;
    secondY /= secondLen;
    awayX += secondX * 0.6;
    awayY += secondY * 0.6;
  }
  const tangentX = -awayY;
  const tangentY = awayX;
  const toCenterX = CENTER_X - me.x;
  const toCenterY = CENTER_Y - me.y;
  const toCenterLen = Math.hypot(toCenterX, toCenterY) || 1;
  // Near a wall or corner, the center pull grows so the bot turns away
  // from the edge instead of being chased along it.
  const clamped = clampToArena(me.x, me.y, PLAYER_RADIUS, arena);
  const wallDist = wallDistance(clamped.x, clamped.y, arena) - PLAYER_RADIUS;
  const centerPull = clamp(1 - wallDist / 320, 0, 1) * (nearest.danger >= 3 ? 0.9 : 0.55);

  /**
   * Build a flee destination bending sideways by the given sign.
   * @param {number} sign - Tangent sign, +1 or -1.
   * @returns {{x: number, y: number}} The clear destination point.
   */
  function buildDest(sign) {
    const fleeX = awayX + tangentX * sign * 0.45 * settings.tangent
      + (toCenterX / toCenterLen) * centerPull;
    const fleeY = awayY + tangentY * sign * 0.45 * settings.tangent
      + (toCenterY / toCenterLen) * centerPull;
    const fleeLen = Math.hypot(fleeX, fleeY) || 1;
    const fleeDist = 440 * (Math.min(arena.width, arena.height) / 900);
    const rawX = me.x + (fleeX / fleeLen) * fleeDist;
    const rawY = me.y + (fleeY / fleeLen) * fleeDist;
    return clearPoint(obstacles, rawX, rawY, PLAYER_RADIUS, 24, arena);
  }

  const threatDist = Math.hypot(nearest.player.x - me.x, nearest.player.y - me.y);
  memory.dashNow = threatDist < settings.fleeDashDist
    && (me.dashCooldown || 0) <= 0
    && ctx.rng.chance(settings.dashChance);

  if (settings.roomSense) {
    // Hard bots pick the bend with more room: wall distance plus the
    // clearance to the nearest obstacle.
    const roomOf = (point) => {
      let clearance = 240;
      for (const obstacle of obstacles) {
        clearance = Math.min(
          clearance,
          Math.hypot(point.x - obstacle.x, point.y - obstacle.y) - obstacle.r,
        );
      }
      return wallDistance(point.x, point.y, arena) + clearance;
    };
    const left = buildDest(1);
    const right = buildDest(-1);
    return roomOf(right) > roomOf(left) ? right : left;
  }

  // Normal bots bend toward the center side; easy bots pick a side at random.
  let sign = 1;
  if (settings.prediction > 0) {
    sign = tangentX * toCenterX + tangentY * toCenterY < 0 ? -1 : 1;
  } else if (ctx.rng.chance(0.5)) {
    sign = -1;
  }
  return buildDest(sign);
}

/**
 * Refresh the bot plan: chase target when carrying, flee destination when
 * not. Decisions are snapshots; the bot steers to the stored point until
 * its next think, which is its reaction delay.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot memory.
 * @param {Array<object>} obstacles - The arena obstacles.
 * @returns {void}
 */
function decide(state, me, ctx, settings, memory, obstacles) {
  const arena = arenaOf(state.arena);
  memory.dashNow = false;
  const myBomb = state.bombs.find((bomb) => bomb.carrierId === me.id);
  if (myBomb) {
    const chaseSpeed = 300 * 1.12 * settings.speed;
    let best = null;
    let bestPoint = null;
    let bestDist = Infinity;
    for (const player of state.players) {
      if (player.out || player.id === me.id || carriesBomb(state, player.id)) {
        continue;
      }
      if (player.id === myBomb.lastFromId && ctx.time < myBomb.passBlockedUntil) {
        continue;
      }
      const point = predictedPoint(player, me, chaseSpeed, settings.prediction);
      const dist = Math.hypot(point.x - me.x, point.y - me.y);
      // A target near a wall has less room to escape, so it counts as
      // closer than its distance; hard bots corner their targets.
      const targetWall = Math.max(0, wallDistance(player.x, player.y, arena) - PLAYER_RADIUS);
      const corner = clamp(1 - targetWall / 300, 0, 1) * settings.cornerBonus;
      if (dist - corner < bestDist) {
        bestDist = dist - corner;
        best = player;
        bestPoint = point;
      }
    }
    if (best) {
      memory.targetId = best.id;
      memory.destX = bestPoint.x;
      memory.destY = bestPoint.y;
      const dist = Math.hypot(best.x - me.x, best.y - me.y);
      memory.dashNow = dist < settings.chaseDashDist
        && dist > 80
        && (me.dashCooldown || 0) <= 0
        && ctx.rng.chance(settings.dashChance);
      return;
    }
    // Everyone else is blocked or carrying: drift to the center.
    memory.targetId = null;
    const center = clearPoint(obstacles, CENTER_X, CENTER_Y, PLAYER_RADIUS, 24, arena);
    memory.destX = center.x;
    memory.destY = center.y;
    return;
  }

  memory.targetId = null;
  const flee = fleeDestination(state, me, ctx, settings, memory, obstacles);
  memory.destX = flee.x;
  memory.destY = flee.y;
}

/**
 * Steer toward the stored destination, probing ahead and sliding around
 * obstacles that block the straight line.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} memory - The bot memory.
 * @param {object} settings - The difficulty settings.
 * @param {Array<object>} obstacles - The arena obstacles.
 * @returns {{x: number, y: number}} The move vector.
 */
function steer(state, me, memory, settings, obstacles) {
  const destX = typeof memory.destX === 'number' ? memory.destX : CENTER_X;
  const destY = typeof memory.destY === 'number' ? memory.destY : CENTER_Y;
  let dx = destX - me.x;
  let dy = destY - me.y;
  const len = Math.hypot(dx, dy);
  if (len <= 8) {
    return { x: 0, y: 0 };
  }
  dx /= len;
  dy /= len;

  const probeX = me.x + dx * settings.probeDist;
  const probeY = me.y + dy * settings.probeDist;
  for (const obstacle of obstacles) {
    const reach = obstacle.r + PLAYER_RADIUS + 16;
    const px = probeX - obstacle.x;
    const py = probeY - obstacle.y;
    const dist = Math.hypot(px, py);
    if (dist >= reach || dist < 0.001) {
      continue;
    }
    // Aim at the probe point pushed out to the obstacle boundary, which
    // bends the path around the circle instead of into it.
    const aroundX = obstacle.x + (px / dist) * reach;
    const aroundY = obstacle.y + (py / dist) * reach;
    let bendX = aroundX - me.x;
    let bendY = aroundY - me.y;
    const bendLen = Math.hypot(bendX, bendY) || 1;
    dx = bendX / bendLen;
    dy = bendY / bendLen;
    break;
  }

  return { x: dx * settings.speed, y: dy * settings.speed };
}

/**
 * Produce one bot input, honoring reaction delay through stored decisions.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) {
    return { move: { x: 0, y: 0 } };
  }
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || {};
  memory.difficulty = difficulty;
  const obstacles = getObstacles(state.layout, state.arena);

  const storedAim = () => ({
    x: typeof memory.destX === 'number' ? memory.destX : me.x,
    y: typeof memory.destY === 'number' ? memory.destY : me.y,
  });

  if (me.out) {
    return { move: { x: 0, y: 0 }, aim: { x: me.x, y: me.y } };
  }

  if (memory.nextThinkTick === undefined || ctx.tick >= memory.nextThinkTick) {
    decide(state, me, ctx, settings, memory, obstacles);
    memory.nextThinkTick = ctx.tick + settings.delayTicks;
  }

  if ((me.freezeTime || 0) > 0) {
    memory.dashNow = false;
    return { move: { x: 0, y: 0 }, aim: storedAim() };
  }

  const input = { move: steer(state, me, memory, settings, obstacles), aim: storedAim() };
  if (memory.dashNow) {
    memory.dashNow = false;
    input.down = { dash: true };
    input.pressed = { dash: true };
  }
  return input;
}

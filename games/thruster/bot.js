import { clamp } from '../../src/engine/math.js';
import { movingBlockPosition } from '../../src/props/index.js';
import {
  CRUISE_SPEED, FIELD_BOTTOM, FIELD_TOP, GRAVITY, SHIP_R,
  THRUST_CD, THRUST_VX, THRUST_VY,
} from './flight.js';

const SETTINGS = {
  easy: {
    delayTicks: 30, noiseY: 95, thrustBias: 65, horizon: 1.0, laneStep: 82,
    pickupBonus: 0.25, avoidShips: 0.4, trimHelp: 0.35, mistake: 0.3, holdTime: 0.34,
  },
  normal: {
    delayTicks: 18, noiseY: 45, thrustBias: 32, horizon: 1.3, laneStep: 62,
    pickupBonus: 0.75, avoidShips: 0.8, trimHelp: 0.7, mistake: 0.1, holdTime: 0.4,
  },
  hard: {
    delayTicks: 10, noiseY: 16, thrustBias: 12, horizon: 1.7, laneStep: 52,
    pickupBonus: 1.0, avoidShips: 1.2, trimHelp: 1, mistake: 0, holdTime: 0.46,
  },
};

/**
 * Pick the bot settings row for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} The settings row.
 */
function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Distance from a point to an axis-aligned rectangle surface (0 inside).
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} cx - Rectangle centre x.
 * @param {number} cy - Rectangle centre y.
 * @param {number} w - Rectangle width.
 * @param {number} h - Rectangle height.
 * @returns {number} The surface distance.
 */
function rectDistance(x, y, cx, cy, w, h) {
  const dx = Math.max(Math.abs(x - cx) - w / 2, 0);
  const dy = Math.max(Math.abs(y - cy) - h / 2, 0);
  return Math.hypot(dx, dy);
}

/**
 * Collect the obstacles a ghost flight near a ship must respect.
 * @param {object} state - The game state.
 * @param {object} me - The bot ship.
 * @returns {object} Filtered obstacle lists near the ship.
 */
function nearbyObstacles(state, me) {
  const from = me.x - 220;
  const to = me.x + 1500;
  return {
    rocks: state.rocks.filter((rock) => rock.x > from - rock.r && rock.x < to + rock.r),
    walls: state.walls.filter((wall) => wall.x + wall.w / 2 > from && wall.x - wall.w / 2 < to),
    blocks: state.props.filter((prop) => prop.type === 'movingBlock'
      && prop.x + (prop.w || 0) / 2 > from && prop.x - (prop.w || 0) / 2 < to),
  };
}

/**
 * Clearance from an obstacle set at one point and future time (negative
 * when the ship circle overlaps something solid).
 * @param {object} obstacles - Filtered obstacle lists.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} time - Seconds since play started (for moving blocks).
 * @returns {number} The smallest surface clearance in pixels.
 */
function clearanceAt(obstacles, x, y, time) {
  let best = Infinity;
  for (const rock of obstacles.rocks) {
    best = Math.min(best, Math.hypot(x - rock.x, y - rock.y) - rock.r - SHIP_R);
  }
  for (const wall of obstacles.walls) {
    best = Math.min(best, rectDistance(x, y, wall.x, wall.y, wall.w, wall.h) - SHIP_R);
  }
  for (const block of obstacles.blocks) {
    const pos = movingBlockPosition(block, time);
    best = Math.min(best, rectDistance(x, y, pos.x, pos.y, block.w || 0, block.h || 0) - SHIP_R);
  }
  return best;
}

/**
 * Score one candidate lane by flying the burst physics through it in a
 * ghost simulation: thrust taps hold the lane, solids cost heavily,
 * near misses cost a little.
 * @param {object} state - The game state.
 * @param {object} me - The bot ship.
 * @param {object} obstacles - Filtered obstacle lists.
 * @param {number} laneY - The lane altitude to hold.
 * @param {number} time - Current round time.
 * @param {object} settings - The difficulty settings.
 * @returns {number} The lane score (higher is safer).
 */
function scoreLane(state, me, obstacles, laneY, time, settings) {
  const ghost = {
    x: me.x, y: me.y, vx: me.vx, vy: me.vy, cd: me.thrustCd || 0,
  };
  const dt = 1 / 30;
  const steps = Math.round(settings.horizon / dt);
  let score = -Math.abs(laneY - me.y) * 0.13 - Math.abs(laneY - 540) * 0.02;
  let minShipClearance = Infinity;
  for (let step = 0; step < steps; step += 1) {
    const aheadTime = time + step * dt;
    ghost.cd = Math.max(0, ghost.cd - dt);
    const predictedY = ghost.y + ghost.vy * 0.3 + 0.5 * GRAVITY * 0.09;
    if (ghost.cd <= 0 && ghost.vy > -170 && predictedY > laneY + 24) {
      ghost.vy += THRUST_VY;
      ghost.vx += THRUST_VX;
      ghost.cd = THRUST_CD;
    }
    let ay = GRAVITY;
    if (ghost.y < FIELD_TOP + 150) {
      ay += (FIELD_TOP + 150 - ghost.y) * 7.5;
    } else if (ghost.y > FIELD_BOTTOM - 150) {
      ay -= (ghost.y - (FIELD_BOTTOM - 150)) * 7.5;
    }
    ghost.vy = clamp(ghost.vy + ay * dt, -800, 880);
    ghost.vx = clamp(ghost.vx, -320, 1080);
    ghost.x += ghost.vx * dt;
    ghost.y += ghost.vy * dt;
    if (ghost.y < FIELD_TOP - 18) {
      ghost.y = FIELD_TOP - 18;
      ghost.vy = Math.abs(ghost.vy) * 0.3;
    } else if (ghost.y > FIELD_BOTTOM + 18) {
      ghost.y = FIELD_BOTTOM + 18;
      ghost.vy = -Math.abs(ghost.vy) * 0.3;
    }
    const clear = clearanceAt(obstacles, ghost.x, ghost.y, aheadTime);
    if (clear < 0) {
      score -= 950;
      break;
    }
    if (clear < 120) {
      score -= (120 - clear) * 0.6;
    }
    if (step % 6 === 0) {
      for (const well of state.wells) {
        const dist = Math.hypot(ghost.x - well.x, ghost.y - well.y);
        if (dist < well.r) {
          score -= 130 * (1 - dist / well.r);
        }
      }
    }
    if (step % 3 === 0 && step * dt <= 0.8) {
      const ahead = step * dt;
      for (const other of state.ships) {
        if (other.id === me.id || other.out) {
          continue;
        }
        const otherX = other.x + other.vx * ahead;
        const otherY = clamp(other.y + other.vy * ahead, FIELD_TOP, FIELD_BOTTOM);
        const shipDist = Math.hypot(ghost.x - otherX, ghost.y - otherY);
        minShipClearance = Math.min(minShipClearance, shipDist - SHIP_R * 2);
      }
    }
  }
  // One ship-proximity penalty per lane (not per sample), so avoiding
  // the pack never outweighs avoiding a rock outright.
  if (minShipClearance < 34) {
    score -= (34 - Math.max(minShipClearance, -42)) * 6 * settings.avoidShips;
  }

  // Goodies on the lane: shield bubbles, boost strips, wormhole
  // entries. The bonus fades with distance so a far-off prize does not
  // drag a ship across the whole pack.
  const goodieBonus = (ahead, base) => base * settings.pickupBonus
    * Math.max(0.15, 1 - ahead / 1600);
  for (const pickup of state.pickups) {
    if (pickup.kind === 'shield' && pickup.x > me.x && pickup.x < me.x + 1400
      && Math.abs(pickup.y - laneY) < 135) {
      score += goodieBonus(pickup.x - me.x, 120);
    }
  }
  for (const prop of state.props) {
    if (prop.type === 'boost' && prop.x > me.x && prop.x < me.x + 1400
      && Math.abs(prop.y - laneY) < 190) {
      score += goodieBonus(prop.x - me.x, 95);
    }
    if (prop.type === 'teleporter'
      && prop.x > me.x && prop.x < me.x + 1200 && Math.abs(prop.y - laneY) < 95) {
      // Only entries (the left vortex of a pair) are worth aiming for;
      // exits are where arrivals land, not goals.
      const partner = state.props.find((other) => other.type === 'teleporter'
        && other.link === prop.link && other.x < prop.x);
      if (!partner) {
        score += goodieBonus(prop.x - me.x, 105);
      }
    }
  }

  // Keep clear of nearby ships when a lane change is cheap.
  for (const other of state.ships) {
    if (other.id === me.id || other.out) {
      continue;
    }
    if (other.x > me.x - 140 && other.x < me.x + 700
      && Math.abs(other.y - laneY) < 160) {
      score -= 260 * settings.avoidShips;
    }
  }
  return score;
}

/**
 * Refresh the bot plan: pick the safest lane ahead by ghost flight, add
 * difficulty timing noise, and decide the forward trim.
 * @param {object} state - The game state.
 * @param {object} me - The bot ship.
 * @param {object} ctx - The simulation context.
 * @param {object} settings - The difficulty settings.
 * @param {object} memory - The bot's private memory.
 * @returns {void}
 */
function planAhead(state, me, ctx, settings, memory) {
  if (ctx.rng.chance(settings.mistake)) {
    // A careless moment: fly the current lane and tap late.
    memory.planY = clamp(me.y + ctx.rng.range(-settings.noiseY, settings.noiseY), 170, 910);
    memory.holdUntilTick = ctx.tick + Math.round(6 + ctx.rng.range(0, 8));
  } else {
    const obstacles = nearbyObstacles(state, me);
    let bestLane = clamp(me.y, 170, 910);
    let bestScore = -Infinity;
    for (let laneY = 175; laneY <= 905; laneY += settings.laneStep) {
      const score = scoreLane(state, me, obstacles, laneY, ctx.time, settings);
      if (score > bestScore) {
        bestScore = score;
        bestLane = laneY;
      }
    }
    memory.planY = bestLane;
    memory.holdUntilTick = ctx.tick;
  }
  memory.planY = clamp(memory.planY + ctx.rng.range(-settings.noiseY, settings.noiseY), 150, 930);
  memory.thrustBias = ctx.rng.range(-settings.thrustBias, settings.thrustBias);

  const gap = me.x - state.camX;
  let leaderX = me.x;
  for (const ship of state.ships) {
    if (!ship.out) leaderX = Math.max(leaderX, ship.x);
  }
  memory.trim = 0;
  if (gap < 760) {
    memory.trim = 1;
  } else if (leaderX - me.x > 480 && ctx.rng.chance(settings.trimHelp)) {
    memory.trim = 1;
  } else if (me.vx < CRUISE_SPEED - 110 && ctx.rng.chance(settings.trimHelp)) {
    memory.trim = 1;
  }
}

/**
 * Produce one bot input: re-plan on the difficulty reaction timer, then
 * tap thrust whenever the burst physics says the ship will sink below
 * the planned lane.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context, with per-bot memory and rng.
 * @returns {object} A partial input.
 */
export function botInput(state, playerId, ctx) {
  const me = (state.ships || []).find((ship) => ship.id === playerId);
  if (!me || me.out || state.phase !== 'play') {
    return { move: { x: 0, y: 0 } };
  }
  const info = (ctx.players || []).find((player) => player.id === playerId);
  const difficulty = info && info.difficulty ? info.difficulty : 'normal';
  const settings = settingsFor(difficulty);
  const memory = ctx.memory || (ctx.memory = {});

  if (memory.nextPlanTick === undefined) {
    // Stagger first plans by slot so the whole field does not herd
    // onto the same lane on the same tick.
    const slot = info && typeof info.slot === 'number' ? info.slot : 0;
    memory.nextPlanTick = ctx.tick + slot * 3;
  }
  if (ctx.tick >= memory.nextPlanTick) {
    planAhead(state, me, ctx, settings, memory);
    memory.nextPlanTick = ctx.tick + settings.delayTicks + ctx.rng.int(-3, 3);
  }

  let trim = memory.trim || 0;
  if (me.x - state.camX < 380) {
    trim = 1;
  }
  const held = settings.holdTime;
  const target = (typeof memory.planY === 'number' ? memory.planY : 540)
    + (memory.thrustBias || 0);
  const predictedY = me.y + me.vy * held + 0.5 * GRAVITY * held * held;
  const wantThrust = predictedY > target + 26 && me.vy > -170
    && ctx.tick >= (memory.holdUntilTick || 0);
  const input = { move: { x: trim, y: 0 } };
  if (wantThrust && (me.thrustCd || 0) <= 0) {
    input.down = { primary: true };
    input.pressed = { primary: true };
  }
  return input;
}

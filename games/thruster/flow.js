import { clamp } from '../../src/engine/math.js';
import {
  cameraMinSpeed, CRUISE_SPEED, FIELD_BOTTOM, FIELD_TOP,
} from './flight.js';
import { pruneCourse, updateMovingBlocks } from './course.js';

const FINALE_SECONDS = 3.4;
const LEADER_OFFSET = 840;
const CAMERA_MAX_SPEED = 1400;

/**
 * The leading alive ship (or the farthest ship overall when none fly).
 * @param {object} state - The game state.
 * @returns {?object} The leader ship, or null.
 */
export function leaderOf(state) {
  let leader = null;
  for (const ship of state.ships) {
    if (!ship.out && (!leader || ship.x > leader.x)) {
      leader = ship;
    }
  }
  if (leader) {
    return leader;
  }
  for (const ship of state.ships) {
    if (!leader || ship.x > leader.x) {
      leader = ship;
    }
  }
  return leader;
}

/**
 * Alive ship counts by mode.
 * @param {object} state - The game state.
 * @returns {{alive: number, aliveTeams: number}} The counts.
 */
export function aliveCounts(state) {
  let alive = 0;
  const teams = new Set();
  for (const ship of state.ships) {
    if (!ship.out) {
      alive += 1;
      teams.add(ship.team);
    }
  }
  return { alive, aliveTeams: teams.size };
}

/**
 * Display name for a player or team id.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The player or team id.
 * @returns {string} The name.
 */
export function nameOf(ctx, id) {
  const player = (ctx.players || []).find((entry) => entry.id === id);
  if (player) {
    return player.name || player.id;
  }
  const team = (ctx.teams || []).find((entry) => entry.id === id);
  return team ? (team.name || team.id) : String(id);
}

/**
 * Advance the camera: follow the leader, never backward, at least the
 * slowly rising minimum scroll speed, with the chase itself rate-capped
 * so boosts and wormholes do not snap the view.
 * @param {object} state - The game state.
 * @param {number} dt - Tick length in seconds.
 * @param {boolean} finale - True during the finale settle.
 * @returns {void}
 */
export function advanceCamera(state, dt, finale) {
  const leader = leaderOf(state);
  const target = leader ? leader.x - LEADER_OFFSET : state.camX;
  const minSpeed = finale ? 170 : cameraMinSpeed(state.time);
  const cap = finale ? 900 : CAMERA_MAX_SPEED;
  const advance = clamp(target - state.camX, minSpeed * dt, cap * dt);
  state.camX += advance;
}

/**
 * Enter the finale phase: inputs stop mattering, the winner ship loops,
 * and the ranking locks in what the play phase decided.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {string} reason - 'win', 'time' or 'out'.
 * @returns {void}
 */
export function startFinale(state, ctx, reason) {
  state.phase = 'finale';
  state.endReason = reason;
  state.finaleTime = 0;
  state.finaleAt = ctx.time;
  const alive = state.ships.filter((ship) => !ship.out);
  let loopShip = null;
  if (alive.length > 0) {
    loopShip = alive.reduce((best, ship) => (ship.x > best.x ? ship : best), alive[0]);
  }
  for (const ship of alive) {
    ship.loopX = ship.x;
    ship.loopY = ship.y;
  }
  state.loopId = loopShip ? loopShip.id : null;
  let winnerId = state.loopId;
  if (!winnerId) {
    const fallen = state.ships.slice().sort(
      (a, b) => (b.outTick - a.outTick) || (b.x - a.x),
    );
    winnerId = fallen.length > 0 ? fallen[0].id : null;
  }
  state.winnerId = winnerId;
  ctx.emit('finale', { reason, winnerId });
  if (reason === 'time') {
    ctx.emit('feed', { text: 'Time! Distance decides it now.' });
  } else if (reason === 'win' && winnerId) {
    if (ctx.mode === 'teams') {
      const ship = state.ships.find((entry) => entry.id === winnerId);
      ctx.emit('feed', { text: `${nameOf(ctx, ship ? ship.team : winnerId)} is the last team flying.` });
    } else {
      ctx.emit('feed', { text: `${nameOf(ctx, winnerId)} is the last ship flying.` });
    }
  }
}

/**
 * Step the finale: the loop ship flies its victory loop, other survivors
 * cruise gently, the camera settles behind them, then the round ends.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepFinale(state, ctx) {
  state.finaleTime += ctx.dt;
  updateMovingBlocks(state, ctx.time, ctx.dt);
  for (const ship of state.ships) {
    if (ship.out) {
      continue;
    }
    if (ship.id === state.loopId) {
      const t = state.finaleTime;
      const angle = -Math.PI / 2 + t * 2.1;
      const radius = 125;
      const cx = ship.loopX + 235 * t;
      ship.x = cx + Math.cos(angle) * radius;
      ship.y = ship.loopY + Math.sin(angle) * radius;
      ship.vx = 235 - Math.sin(angle) * radius * 2.1;
      ship.vy = Math.cos(angle) * radius * 2.1;
      ship.angle = Math.atan2(ship.vy, Math.max(ship.vx, 60));
    } else {
      ship.vy += (0 - ship.vy) * Math.min(1, 3 * ctx.dt);
      ship.vx += (CRUISE_SPEED - ship.vx) * Math.min(1, 3 * ctx.dt);
      ship.x += ship.vx * ctx.dt;
      ship.y += ship.vy * ctx.dt;
      ship.y = clamp(ship.y, FIELD_TOP + 10, FIELD_BOTTOM - 10);
      ship.angle = Math.atan2(ship.vy, Math.max(ship.vx, 60));
    }
    ship.maxX = Math.max(ship.maxX, ship.x);
  }
  advanceCamera(state, ctx.dt, true);
  pruneCourse(state, state.camX);
  if (state.finaleTime >= FINALE_SECONDS) {
    state.phase = 'done';
  }
}

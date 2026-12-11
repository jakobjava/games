// Round and match structure: short rounds on fresh mazes, first to three
// round wins or most wins after seven rounds takes the match.

import { createProps } from '../../src/props/index.js';
import {
  ARENA_CX, ARENA_CY, ARENA_IDS, arenaBounds, arenaDef, arenaScaleFor, buildArena,
} from './arenas.js';
import { playerName, statsFor } from './results.js';
import { knockOutTank, SPAWN_SHIELD_SECONDS } from './combat.js';
import { MAX_TANK_HP, TANK_RADIUS } from './movement.js';

export const ROUND_TIME_LIMIT = 60;
export const BETWEEN_SECONDS = 2.5;
export const MAX_ROUNDS = 7;
export const WINS_TO_MATCH = 3;
// Sudden death: warning first, then the safe rectangle shrinks toward the
// centre. Tanks caught outside it for a moment are knocked out.
export const SHRINK_WARN = 38;
export const SHRINK_START = 45;
export const SHRINK_END = 57;
export const SHRINK_GRACE = 1.2;
const SHRINK_INSET_FRAC = 0.22;

/**
 * Create one fresh tank for a participant at its arena spawn point.
 * @param {object} info - Participant info from the context.
 * @param {{x: number, y: number}} spawn - Spawn point.
 * @returns {object} The tank state.
 */
function createTank(info, spawn) {
  const facing = Math.atan2(ARENA_CY - spawn.y, ARENA_CX - spawn.x);
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    slot: typeof info.slot === 'number' ? info.slot : 0,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    hull: facing,
    turret: facing,
    alive: true,
    out: false,
    outTick: -1,
    hp: MAX_TANK_HP,
    invulnerableUntil: 0,
    spawnShieldUntil: SPAWN_SHIELD_SECONDS,
    fireCd: 0,
    reloadPending: false,
    mineCd: 0,
    r: TANK_RADIUS,
    tripleUntil: -1,
    shieldUntil: -1,
    shieldUp: false,
    speedUntil: -1,
    homing: false,
    outsideFor: 0,
  };
}

/**
 * The safe rectangle at a round time: the whole arena until sudden
 * death, shrinking toward the centre afterwards.
 * @param {object} state - The game state (its arena scale sets the bounds).
 * @param {number} time - Round time in seconds.
 * @returns {{x: number, y: number, w: number, h: number}} The safe rect.
 */
export function safeRectAt(state, time) {
  const scale = state && typeof state.arenaScale === 'number' ? state.arenaScale : 1;
  const bounds = arenaBounds(scale);
  const frac = Math.max(0, Math.min(1,
    (time - SHRINK_START) / Math.max(1, SHRINK_END - SHRINK_START)));
  const insetX = bounds.w * SHRINK_INSET_FRAC * frac;
  const insetY = bounds.h * SHRINK_INSET_FRAC * frac;
  return {
    x: bounds.x + insetX,
    y: bounds.y + insetY,
    w: bounds.w - insetX * 2,
    h: bounds.h - insetY * 2,
  };
}

/**
 * Whether a point is inside a safe rectangle, with an optional margin.
 * @param {{x: number, y: number, w: number, h: number}} rect - The rect.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [margin] - Inward margin in pixels.
 * @returns {boolean} True when inside.
 */
export function insideSafeRect(rect, x, y, margin = 0) {
  return x >= rect.x + margin && x <= rect.x + rect.w - margin
    && y >= rect.y + margin && y <= rect.y + rect.h - margin;
}

/**
 * Create the initial match state and start round 1.
 * @param {object} ctx - The simulation context.
 * @returns {object} The initial state.
 */
export function createMatchState(ctx) {
  const stats = {};
  for (const info of ctx.players || []) {
    stats[info.id] = { wins: 0, kos: 0, deaths: 0 };
  }
  const teamWins = {};
  for (const team of ctx.teams || []) {
    teamWins[team.id] = 0;
  }
  const state = {
    phase: 'play',
    round: 1,
    roundTime: 0,
    roundTick: 0,
    phaseLeft: 0,
    stats,
    teamWins,
    roundKos: {},
    winners: [],
    winnerTeam: null,
    arenaId: ARENA_IDS[0],
    arenaVariant: 0,
    arenaFlip: false,
    arenaScale: 1,
    lastArenaId: null,
    walls: [],
    lowWalls: [],
    diagWalls: [],
    circleWalls: [],
    props: [],
    barrelLitBy: {},
    shrinkWarned: false,
    shrinkStarted: false,
    tanks: [],
    shells: [],
    mines: [],
    nextShellId: 1,
    nextMineId: 1,
  };
  startRound(state, ctx, 1);
  return state;
}

/**
 * Reset the arena for a new round: a designed arena picked with the rng
 * (never the same twice in a row), one of its prop variants, possibly
 * mirrored, tanks at the perimeter spawns and no shells.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {number} round - The round number to start.
 * @returns {void}
 */
export function startRound(state, ctx, round) {
  state.round = round;
  state.roundTime = 0;
  state.roundTick = 0;
  state.phaseLeft = 0;
  state.phase = 'play';
  state.winners = [];
  state.winnerTeam = null;
  state.roundKos = {};
  const setting = ctx.settings && typeof ctx.settings.arena === 'string'
    ? ctx.settings.arena
    : 'random';
  let arenaId = ARENA_IDS.includes(setting)
    ? setting
    : ARENA_IDS[ctx.rng.int(0, ARENA_IDS.length - 1)];
  if (setting === 'random' && arenaId === state.lastArenaId && ARENA_IDS.length > 1) {
    const index = ARENA_IDS.indexOf(arenaId);
    arenaId = ARENA_IDS[(index + 1) % ARENA_IDS.length];
  }
  state.lastArenaId = arenaId;
  const variantCount = (arenaDef(arenaId).propSets || [[]]).length;
  const variant = variantCount > 1 ? ctx.rng.int(0, variantCount - 1) : 0;
  const flip = ctx.rng.chance(0.5);
  const scale = arenaScaleFor((ctx.players || []).length);
  const layout = buildArena(arenaId, variant, flip, scale);
  state.arenaId = layout.id;
  state.arenaVariant = layout.variant;
  state.arenaFlip = layout.flip;
  state.arenaScale = layout.scale;
  state.walls = layout.walls;
  state.lowWalls = layout.lowWalls;
  state.diagWalls = layout.diagWalls;
  state.circleWalls = layout.circleWalls;
  state.props = createProps(layout.propDefs, { dimension: '2d' });
  state.barrelLitBy = {};
  state.shrinkWarned = false;
  state.shrinkStarted = false;
  state.shells = [];
  state.mines = [];
  state.tanks = (ctx.players || []).map((info, index) => {
    return createTank(info, layout.spawns[index % layout.spawns.length]);
  });
}

/**
 * Sudden death: announce the shrink, then knock out tanks that stay
 * outside the safe rectangle beyond a short grace moment.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateShrink(state, ctx) {
  if (state.phase !== 'play') {
    return;
  }
  const time = state.roundTime || 0;
  if (time >= SHRINK_WARN && !state.shrinkWarned) {
    state.shrinkWarned = true;
    ctx.emit('shrinkWarn', { stage: 'soon', at: SHRINK_START });
    ctx.emit('feed', { text: 'Sudden death soon: the arena starts shrinking.' });
  }
  if (time >= SHRINK_START && !state.shrinkStarted) {
    state.shrinkStarted = true;
    ctx.emit('shrinkWarn', { stage: 'start', at: SHRINK_START });
    ctx.emit('feed', { text: 'Sudden death: the arena is shrinking!' });
  }
  const rect = safeRectAt(state, time);
  for (const tank of state.tanks || []) {
    if (!tank.alive) {
      continue;
    }
    if (insideSafeRect(rect, tank.x, tank.y)) {
      tank.outsideFor = Math.max(0, (tank.outsideFor || 0) - ctx.dt * 2);
    } else {
      tank.outsideFor = (tank.outsideFor || 0) + ctx.dt;
      if (tank.outsideFor > SHRINK_GRACE) {
        knockOutTank(state, tank, null, 'shrink', tank.x, tank.y, ctx);
      }
    }
  }
}

/**
 * Alive tanks grouped by team id (ffa uses each tank on its own).
 * @param {object} state - The game state.
 * @returns {Array<object>} The alive tanks.
 */
function aliveTanks(state) {
  return state.tanks.filter((tank) => tank.alive);
}

/**
 * Decide the timeout winner among the tanks still standing.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {?{winners: Array<string>, winnerTeam: ?string}} Winner or null for a draw.
 */
function timeoutOutcome(state, ctx) {
  const alive = aliveTanks(state);
  if (alive.length === 0) {
    return null;
  }
  if (ctx.mode !== 'teams') {
    let best = null;
    let bestKos = -1;
    let tied = false;
    for (const tank of alive) {
      const kos = state.roundKos[tank.id] || 0;
      if (kos > bestKos) {
        bestKos = kos;
        best = tank;
        tied = false;
      } else if (kos === bestKos) {
        tied = true;
      }
    }
    if (!best || tied) {
      return null;
    }
    return { winners: [best.id], winnerTeam: null };
  }
  const byTeam = new Map();
  for (const tank of alive) {
    if (!byTeam.has(tank.team)) {
      byTeam.set(tank.team, { count: 0, kos: 0 });
    }
    const entry = byTeam.get(tank.team);
    entry.count += 1;
    entry.kos += state.roundKos[tank.id] || 0;
  }
  let bestTeam = null;
  let bestEntry = null;
  let tied = false;
  for (const [teamId, entry] of byTeam) {
    if (!bestEntry || entry.count > bestEntry.count
      || (entry.count === bestEntry.count && entry.kos > bestEntry.kos)) {
      bestTeam = teamId;
      bestEntry = entry;
      tied = false;
    } else if (entry.count === bestEntry.count && entry.kos === bestEntry.kos) {
      tied = true;
    }
  }
  if (!bestEntry || tied) {
    return null;
  }
  return {
    winners: alive.filter((tank) => tank.team === bestTeam).map((tank) => tank.id),
    winnerTeam: bestTeam,
  };
}

/**
 * Elimination outcome: null while play continues, else the round result.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {?{winners: Array<string>, winnerTeam: ?string}} Result or null.
 */
function eliminationOutcome(state, ctx) {
  const alive = aliveTanks(state);
  if (ctx.mode === 'teams') {
    const aliveTeams = new Set(alive.map((tank) => tank.team));
    if (aliveTeams.size > 1) {
      return null;
    }
    if (alive.length === 0) {
      return { winners: [], winnerTeam: null };
    }
    const team = alive[0].team;
    return {
      winners: alive.map((tank) => tank.id),
      winnerTeam: team,
    };
  }
  if (alive.length > 1) {
    return null;
  }
  return {
    winners: alive.map((tank) => tank.id),
    winnerTeam: null,
  };
}

/**
 * Whether the match is decided with the current win counts.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the match should end now.
 */
function matchDecided(state, ctx) {
  if (state.round >= MAX_ROUNDS) {
    return true;
  }
  if (ctx.mode === 'teams') {
    for (const team of ctx.teams || []) {
      if ((state.teamWins[team.id] || 0) >= WINS_TO_MATCH) {
        return true;
      }
    }
    return false;
  }
  for (const info of ctx.players || []) {
    if (statsFor(state, info.id).wins >= WINS_TO_MATCH) {
      return true;
    }
  }
  return false;
}

/**
 * Finish the current round: award wins, emit effects, pick the next phase.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {?{winners: Array<string>, winnerTeam: ?string}} outcome - Round result.
 * @param {string} reason - 'elimination' or 'timeout'.
 * @returns {void}
 */
function finishRound(state, ctx, outcome, reason) {
  const winners = outcome ? outcome.winners.slice() : [];
  const winnerTeam = outcome ? outcome.winnerTeam : null;
  state.winners = winners;
  state.winnerTeam = winnerTeam;
  state.shells = [];
  state.mines = [];

  if (ctx.mode === 'teams') {
    if (winnerTeam !== null && winnerTeam !== undefined) {
      state.teamWins[winnerTeam] = (state.teamWins[winnerTeam] || 0) + 1;
      for (const id of winners) {
        statsFor(state, id).wins += 1;
      }
    }
  } else {
    for (const id of winners) {
      statsFor(state, id).wins += 1;
    }
  }

  ctx.emit('roundEnd', {
    round: state.round,
    winners: winners.slice(),
    winnerTeam,
    reason,
  });

  let text;
  if (winners.length === 0) {
    text = reason === 'timeout'
      ? `Round ${state.round} ran out of time with no winner.`
      : `Round ${state.round} ended in a draw. Nobody drove away.`;
  } else if (ctx.mode === 'teams') {
    const team = (ctx.teams || []).find((entry) => entry.id === winnerTeam);
    text = `${team ? team.name : 'A team'} wins round ${state.round}.`;
  } else {
    text = `${playerName(ctx, winners[0])} wins round ${state.round}.`;
  }
  ctx.emit('feed', { text });

  if (matchDecided(state, ctx)) {
    state.phase = 'over';
    state.phaseLeft = 0;
  } else {
    state.phase = 'between';
    state.phaseLeft = BETWEEN_SECONDS;
  }
}

/**
 * Advance round timing: elimination, timeouts and the break between rounds.
 * Called once per tick after combat.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateRoundPhase(state, ctx) {
  if (state.phase === 'between') {
    state.phaseLeft = Math.max(0, state.phaseLeft - ctx.dt);
    if (state.phaseLeft <= 0) {
      if (state.round >= MAX_ROUNDS) {
        state.phase = 'over';
        return;
      }
      startRound(state, ctx, state.round + 1);
      ctx.emit('roundStart', { round: state.round });
    }
    return;
  }
  if (state.phase !== 'play') {
    return;
  }
  const eliminated = eliminationOutcome(state, ctx);
  if (eliminated) {
    finishRound(state, ctx, eliminated, 'elimination');
    return;
  }
  if (state.roundTime >= ROUND_TIME_LIMIT) {
    finishRound(state, ctx, timeoutOutcome(state, ctx), 'timeout');
  }
}

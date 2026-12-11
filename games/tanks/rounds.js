// Round and match structure: short rounds on fresh mazes, first to three
// round wins or most wins after seven rounds takes the match.

import {
  ARENA_X, ARENA_Y, cellCenter, generateMazeCode, MAZE_HEIGHT, MAZE_WIDTH,
  spawnCells, wallsFromCode,
} from './maze.js';
import { playerName, statsFor } from './results.js';

export const ROUND_TIME_LIMIT = 30;
export const BETWEEN_SECONDS = 2.5;
export const MAX_ROUNDS = 7;
export const WINS_TO_MATCH = 3;

/**
 * Create one fresh tank for a participant at its spawn cell.
 * @param {object} info - Participant info from the context.
 * @param {object} spawn - Spawn cell {col, row}.
 * @returns {object} The tank state.
 */
function createTank(info, spawn) {
  const center = cellCenter(spawn.col, spawn.row);
  const facing = Math.atan2(
    ARENA_Y + MAZE_HEIGHT / 2 - center.y,
    ARENA_X + MAZE_WIDTH / 2 - center.x,
  );
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    slot: typeof info.slot === 'number' ? info.slot : 0,
    x: center.x,
    y: center.y,
    vx: 0,
    vy: 0,
    hull: facing,
    turret: facing,
    alive: true,
    out: false,
    outTick: -1,
    fireCd: 0,
    mineCd: 0,
  };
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
    walls: [],
    wallCode: '',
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
 * Reset the arena for a new round: fresh maze, tanks at spawns, no shells.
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
  state.wallCode = generateMazeCode(ctx.rng);
  state.walls = wallsFromCode(state.wallCode);
  state.shells = [];
  state.mines = [];
  const spawns = spawnCells((ctx.players || []).length);
  state.tanks = (ctx.players || []).map((info, index) => {
    return createTank(info, spawns[index % spawns.length]);
  });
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

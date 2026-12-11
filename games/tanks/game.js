import { round1, round2 } from '../../src/engine/math.js';
import { wallsFromCode } from './maze.js';
import { applyMovement, resolveTankPairs, resolveTankWalls } from './movement.js';
import { advanceShells, handleActions } from './shells.js';
import { mineCountFor, MINE_ARM_SECONDS, updateMineTouches } from './combat.js';
import { createMatchState, ROUND_TIME_LIMIT, updateRoundPhase } from './rounds.js';
import { buildResults } from './results.js';
import { botInput } from './bot.js';
import { renderTanks } from './render/draw.js';
import { onTanksEvent } from './render/effects.js';

const ROUND_SECONDS = 180;

let cachedPredictCode = null;
let cachedPredictWalls = [];

/**
 * Wall rectangles for prediction, cached per wall code.
 * @param {object} view - The latest snapshot.
 * @returns {Array<object>} Wall rectangles, possibly empty.
 */
function predictWalls(view) {
  const code = view && typeof view.walls === 'string' ? view.walls : null;
  if (code === null) {
    return [];
  }
  if (code !== cachedPredictCode) {
    cachedPredictCode = code;
    cachedPredictWalls = wallsFromCode(code);
  }
  return cachedPredictWalls;
}

/**
 * Scores per player for the scoreboard: personal wins, or the team's
 * wins for each member in teams mode.
 * @param {object} state - The game state.
 * @param {object} info - The participant info.
 * @returns {number} The score value.
 */
function scoreFor(state, info) {
  if (info.team !== null && info.team !== undefined && state.winnerTeam !== undefined
    && Object.prototype.hasOwnProperty.call(state.teamWins || {}, info.team)) {
    return state.teamWins[info.team] || 0;
  }
  const stats = state.stats ? state.stats[info.id] : null;
  return stats ? stats.wins : 0;
}

export default {
  id: 'tanks',
  title: 'Ricochet Tanks',
  tagline: 'Bounce shells around a maze and do not shoot yourself.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: ROUND_SECONDS,
  kind: 'skill',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'move', label: 'Drive' },
    { input: 'aim', label: 'Turret' },
    { input: 'primary', label: 'Fire' },
    { input: 'secondary', label: 'Mine' },
  ],
  showdown: true,
  ownTimer: true,
  settings: [],
  onLeave: 'bot',
  entities: ['tanks', 'shells'],

  /**
   * Set up the match state and the first maze round.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    return createMatchState(ctx);
  },

  /**
   * Advance driving, firing, shells, mines and round structure one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    if (state.phase === 'over') {
      return;
    }
    if (state.phase === 'between') {
      updateRoundPhase(state, ctx);
      return;
    }

    state.roundTime += ctx.dt;
    state.roundTick += 1;

    for (const tank of state.tanks) {
      if (!tank.alive) {
        continue;
      }
      applyMovement(tank, inputs[tank.id], ctx.dt, state.walls);
    }
    resolveTankPairs(state.tanks);
    for (const tank of state.tanks) {
      if (tank.alive) {
        resolveTankWalls(tank, state.walls);
      }
    }

    handleActions(state, inputs, ctx);
    advanceShells(state, ctx);
    updateMineTouches(state, ctx);
    updateRoundPhase(state, ctx);
  },

  /**
   * Produce a bot input for this game.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory and rng.
   * @returns {object} A partial input.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The match ends when the round structure declares it over.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the match is over.
   */
  isOver(state, ctx) {
    void ctx;
    return state.phase === 'over';
  },

  /**
   * Rank the whole match by round wins, knockouts, then fewer deaths.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make a compact snapshot: wall code, tanks, shells, mines and scores.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    const scores = {};
    for (const tank of state.tanks) {
      scores[tank.id] = scoreFor(state, tank);
    }
    const view = {
      phase: state.phase,
      round: state.round,
      timeLeft: round1(Math.max(0, state.phase === 'play'
        ? ROUND_TIME_LIMIT - state.roundTime
        : state.phaseLeft)),
      walls: state.wallCode,
      scores,
      winners: (state.winners || []).slice(),
      tanks: state.tanks.map((tank) => ({
        id: tank.id,
        x: round1(tank.x),
        y: round1(tank.y),
        vx: round1(tank.vx),
        vy: round1(tank.vy),
        hull: round2(tank.hull),
        turret: round2(tank.turret),
        out: !tank.alive,
        cd: round2(tank.fireCd || 0),
        mines: mineCountFor(state, tank.id),
      })),
      shells: state.shells.map((shell) => ({
        id: shell.id,
        x: round1(shell.x),
        y: round1(shell.y),
      })),
      mines: state.mines.map((mine) => ({
        id: mine.id,
        x: round1(mine.x),
        y: round1(mine.y),
        armed: state.roundTime - mine.bornAt >= MINE_ARM_SECONDS,
      })),
    };
    const teamIds = Object.keys(state.teamWins || {});
    if (teamIds.length > 0) {
      view.teamWins = {};
      for (const teamId of teamIds) {
        view.teamWins[teamId] = state.teamWins[teamId];
      }
      view.winnerTeam = state.winnerTeam;
    }
    return view;
  },

  /**
   * Draw the maze, tanks, shells, mines and HUD.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderTanks(r, view, ctx);
  },

  /**
   * React to fire, bounce, knockout, mine and round events with sound,
   * particles and camera shake.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onTanksEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local tank from its view entity.
   * @param {object} me - The local player's entity from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) {
      return;
    }
    if (typeof me.fireCd !== 'number') {
      me.fireCd = typeof me.cd === 'number' ? me.cd : 0;
    }
    if (typeof me.mineCd !== 'number') {
      me.mineCd = 0;
    }
    if (me.out) {
      me.alive = false;
    }
    applyMovement(me, input, dt, predictWalls(view));
  },
};

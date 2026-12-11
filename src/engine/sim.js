import { createRng } from './rng.js';
import { emptyInput, sanitizeInput } from './input-state.js';

const DT = 1 / 60;

/**
 * Create a headless simulation for one game round.
 * @param {object} game - The game module from the contract.
 * @param {object} options - Round setup: players, teams, mode, seed and settings.
 * @returns {object} The simulation with state, tick, time, step, isOver, results,
 *   view and drainEvents.
 */
export function createSimulation(game, options = {}) {
  const { players = [], teams = [], mode, seed, settings = {} } = options || {};
  const rootRng = createRng(seed);
  const gameRng = rootRng.fork('game');
  const botMemory = new Map();
  const botRngs = new Map();

  function isBotPlayer(player) {
    return Boolean(player && (player.isBot || (player.isBot === undefined && player.difficulty)));
  }

  for (const player of players) {
    if (isBotPlayer(player)) {
      botMemory.set(player.id, {});
      botRngs.set(player.id, rootRng.fork(player.id));
    }
  }

  let state;
  let tick = 0;
  let events = [];
  let inStep = false;

  /**
   * Record a one-shot event for clients. Only valid while the game steps.
   * @param {string} type - The event type.
   * @param {object} [data] - Event payload.
   * @returns {void}
   */
  function emit(type, data) {
    if (!inStep) {
      throw new Error('ctx.emit() can only be called during step.');
    }
    events.push({ type, data, tick });
  }

  /**
   * Build the simulation context for the current tick.
   * @param {object} rng - The rng to expose (game rng, or one bot's rng).
   * @param {object} [memory] - The bot memory, only for bot contexts.
   * @returns {object} The context passed to the game.
   */
  function makeContext(rng, memory) {
    const context = {
      mode,
      players,
      teams,
      rng,
      dt: DT,
      tick,
      time: tick * DT,
      emit,
      settings,
    };
    if (memory !== undefined) {
      context.memory = memory;
    }
    return context;
  }

  state = game.setup(makeContext(gameRng));

  /**
   * Advance the simulation by one tick.
   * @param {object} [humanInputs] - Inputs by player id for human players.
   * @returns {void}
   */
  function step(humanInputs = {}) {
    const provided = humanInputs && typeof humanInputs === 'object' ? humanInputs : {};
    const inputs = {};

    for (const player of players) {
      if (isBotPlayer(player)) {
        if (typeof game.bot === 'function') {
          const botContext = makeContext(botRngs.get(player.id), botMemory.get(player.id));
          inputs[player.id] = sanitizeInput(game.bot(state, player.id, botContext));
        } else {
          inputs[player.id] = emptyInput();
        }
      } else if (Object.prototype.hasOwnProperty.call(provided, player.id)) {
        inputs[player.id] = sanitizeInput(provided[player.id]);
      } else {
        inputs[player.id] = emptyInput();
      }
    }

    inStep = true;
    try {
      game.step(state, inputs, makeContext(gameRng));
    } finally {
      inStep = false;
    }
    tick += 1;
  }

  /**
   * Check whether the round has ended.
   * @returns {boolean} True when the round is over.
   */
  function isOver() {
    return game.isOver(state, makeContext(gameRng));
  }

  /**
   * Get the final ranking for the round.
   * @returns {object} The results from the game.
   */
  function results() {
    return game.results(state, makeContext(gameRng));
  }

  /**
   * Get the current snapshot. Falls back to the state itself without view().
   * @returns {object} The snapshot for clients.
   */
  function view() {
    return typeof game.view === 'function' ? game.view(state) : state;
  }

  /**
   * Return and clear the events emitted since the last drain.
   * @returns {Array<object>} Events as {type, data, tick} objects.
   */
  function drainEvents() {
    const drained = events;
    events = [];
    return drained;
  }

  const simulation = { step, isOver, results, view, drainEvents };
  Object.defineProperties(simulation, {
    state: {
      enumerable: true,
      get: () => state,
    },
    tick: {
      enumerable: true,
      get: () => tick,
    },
    time: {
      enumerable: true,
      get: () => tick * DT,
    },
  });
  return simulation;
}

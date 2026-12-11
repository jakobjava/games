import { createRng } from './rng.js';
import { emptyInput, sanitizeInput } from './input-state.js';

const DT = 1 / 60;
// Lag-compensation history keeps the last 60 ticks (one second) outside
// the game state, in a ring buffer indexed by tick.
const HISTORY_TICKS = 60;
const VIEW_TICK_WINDOW = 60;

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
  const lagCompensation = Boolean(game.lagCompensation && typeof game.history === 'function');
  const historySlots = new Array(HISTORY_TICKS).fill(null);
  let historyCount = 0;
  let historyNewestTick = -1;

  /**
   * Record one history snapshot in the ring buffer, replacing the oldest.
   * @param {number} atTick - The tick the snapshot belongs to.
   * @param {*} data - The game's history object for that tick.
   * @returns {void}
   */
  function recordHistory(atTick, data) {
    historySlots[atTick % HISTORY_TICKS] = { tick: atTick, data };
    if (historyCount < HISTORY_TICKS) {
      historyCount += 1;
    }
    historyNewestTick = atTick;
  }

  /**
   * Read the recorded history for a tick, clamped to the ticks available:
   * older requests get the oldest entry, newer ones the newest.
   * @param {number} requestedTick - The tick to look up.
   * @returns {*} The recorded history object, or null when nothing is recorded.
   */
  function historyAt(requestedTick) {
    if (!lagCompensation || historyCount === 0) {
      return null;
    }
    const wanted = Number.isFinite(requestedTick) ? Math.trunc(requestedTick) : tick;
    const newest = historyNewestTick;
    const oldest = newest - historyCount + 1;
    const target = Math.min(newest, Math.max(oldest, wanted));
    const entry = historySlots[target % HISTORY_TICKS];
    if (entry && entry.tick === target) {
      return entry.data;
    }
    const oldestEntry = historySlots[oldest % HISTORY_TICKS];
    return oldestEntry && oldestEntry.tick === oldest ? oldestEntry.data : null;
  }

  /**
   * Stamp a sanitized input with its view tick. Bots and host-local inputs
   * (which carry no usable view tick) see the current tick; remote inputs
   * keep theirs, clamped to the last 60 ticks.
   * @param {object} input - The sanitized tick input to stamp.
   * @param {object} raw - The input before sanitizing (for its view tick).
   * @param {boolean} isBot - True for bot inputs.
   * @returns {object} The stamped input.
   */
  function stampViewTick(input, raw, isBot) {
    const rawViewTick = raw && typeof raw === 'object' ? raw.viewTick : undefined;
    if (isBot || !Number.isFinite(rawViewTick)) {
      input.viewTick = tick;
      return input;
    }
    const wanted = Math.trunc(rawViewTick);
    input.viewTick = Math.min(tick, Math.max(tick - VIEW_TICK_WINDOW, wanted));
    return input;
  }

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
      historyAt,
      settings,
    };
    if (memory !== undefined) {
      context.memory = memory;
    }
    return context;
  }

  state = game.setup(makeContext(gameRng));
  if (lagCompensation) {
    recordHistory(0, game.history(state));
  }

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
          const botInput = game.bot(state, player.id, botContext);
          inputs[player.id] = stampViewTick(sanitizeInput(botInput), botInput, true);
        } else {
          inputs[player.id] = stampViewTick(emptyInput(), null, true);
        }
      } else if (Object.prototype.hasOwnProperty.call(provided, player.id)) {
        const providedInput = provided[player.id];
        inputs[player.id] = stampViewTick(sanitizeInput(providedInput), providedInput, false);
      } else {
        inputs[player.id] = stampViewTick(emptyInput(), null, false);
      }
    }

    inStep = true;
    try {
      game.step(state, inputs, makeContext(gameRng));
    } finally {
      inStep = false;
    }
    tick += 1;
    if (lagCompensation) {
      recordHistory(tick, game.history(state));
    }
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

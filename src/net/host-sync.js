// Host side of match sync: latest raw input per player, tick inputs, and
// the snapshot broadcast (20 Hz by default, 30 Hz when the game asks for
// `netRate: 30`). See sync.js for the full API.

import { emptyInput, rawToTickInput } from '../engine/input-state.js';
import { deepClone } from './interp.js';

const DEFAULT_SNAPSHOT_EVERY_TICKS = 3;
const IDLE_MS = 3000;
// Remote view ticks are clamped to this many ticks behind the host tick.
const VIEW_TICK_WINDOW = 60;

function defaultNow() {
  return performance.now();
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function playerIdOf(from) {
  if (from && typeof from === 'object') return from.id;
  return from;
}

/**
 * Create the host side of match sync (see the file header for the API).
 * @param {object} options - Options.
 * @param {object} options.room - A `net.js` room; listens for `in` messages.
 * @param {object} options.sim - The simulation (`view`, `drainEvents`, `tick`).
 * @param {object} [options.clock] - Clock with `hostNow()` (host clock).
 * @param {object} [options.game] - The game module; its `netRate` (20 to 30)
 *   sets the snapshot rate.
 * @param {Array<string>} [options.playerIds] - Human ids when the room does
 *   not list players; `players` (objects with `id`/`isBot`) also works.
 * @param {Function} [options.now] - Local clock in ms, overriding `clock`.
 * @returns {{getInputs: Function, tick: Function, step: Function,
 *   sendResults: Function, receiveInput: Function, destroy: Function}} Host sync.
 */
export function createHostSync({ room, sim, clock = null, game = null, playerIds, players, now, netRate } = {}) {
  const nowMs = now ?? clock?.hostNow ?? defaultNow;
  const rate = finiteNumber(netRate) && netRate > 0
    ? netRate
    : (game && finiteNumber(game.netRate) && game.netRate > 0 ? game.netRate : null);
  const snapshotEveryTicks = rate === null
    ? DEFAULT_SNAPSHOT_EVERY_TICKS
    : Math.max(1, Math.round(60 / rate));
  const stored = new Map(); // playerId -> { raw, seq, receivedAt, lastPresses }
  let listeners = [];
  let internalTick = 0;
  let cacheTick = null;
  let cacheInputs = null;
  let destroyed = false;

  function simTick() {
    return sim && finiteNumber(sim.tick) ? sim.tick : internalTick;
  }

  /**
   * Clamp a client's view tick to the last 60 ticks. Host-local inputs
   * carry no view tick and get the current tick, like bots in the sim.
   * @param {*} viewTick - The view tick from the raw input.
   * @param {number} currentTick - The host's current tick.
   * @returns {number} The clamped view tick.
   */
  function clampViewTick(viewTick, currentTick) {
    if (!finiteNumber(viewTick)) {
      return currentTick;
    }
    const wanted = Math.trunc(viewTick);
    return Math.min(currentTick, Math.max(currentTick - VIEW_TICK_WINDOW, wanted));
  }

  function knownIds() {
    const ids = new Set();
    const explicit = playerIds ?? players;
    if (Array.isArray(explicit)) {
      for (const entry of explicit) {
        if (typeof entry === 'string') ids.add(entry);
        else if (entry && entry.id && !entry.isBot) ids.add(entry.id);
      }
    }
    const roomPlayers = room?.players;
    if (Array.isArray(roomPlayers)) {
      for (const player of roomPlayers) {
        if (player && player.id && !player.isBot) ids.add(player.id);
      }
    }
    for (const id of stored.keys()) ids.add(id);
    return ids;
  }

  /**
   * Record the latest raw input of a player. Stale or repeated `seq`
   * values are dropped. Messages without a `seq` are always accepted.
   * @param {string} playerId - The sending player.
   * @param {object} raw - Raw input, optionally with `seq` (and `id`).
   * @returns {boolean} True when the input was kept.
   */
  function receiveInput(playerId, raw) {
    if (destroyed || !playerId || !raw || typeof raw !== 'object') return false;
    const seq = finiteNumber(raw.seq) ? raw.seq : null;
    const previous = stored.get(playerId);
    if (seq !== null && previous && finiteNumber(previous.seq) && seq <= previous.seq) {
      return false;
    }
    stored.set(playerId, {
      raw: deepClone(raw),
      seq: seq ?? previous?.seq ?? 0,
      receivedAt: nowMs(),
      lastPresses: previous?.lastPresses,
    });
    cacheTick = null;
    return true;
  }

  if (room && typeof room.on === 'function') {
    listeners.push(room.on('in', (data, from) => {
      const id = playerIdOf(from) ?? data?.id;
      receiveInput(id, data);
    }));
  }

  /**
   * Build tick inputs for every human player for the current sim tick.
   * Call once per step; repeated calls within the same tick return the
   * cached object so `pressed` flags are not consumed twice.
   * @returns {object} Inputs by player id, ready for `sim.step`.
   */
  function getInputs() {
    const tickKey = sim && finiteNumber(sim.tick) ? sim.tick : null;
    if (tickKey !== null && cacheTick === tickKey && cacheInputs) {
      return cacheInputs;
    }
    const inputs = {};
    const at = nowMs();
    const currentTick = simTick();
    for (const id of knownIds()) {
      const entry = stored.get(id);
      if (!entry || at - entry.receivedAt > IDLE_MS) {
        const idle = emptyInput();
        idle.viewTick = currentTick;
        inputs[id] = idle;
        continue;
      }
      // rawToTickInput sanitizes look (yaw wrap, pitch clamp); the view
      // tick is clamped here so stale or future values cannot rewind or
      // fast-forward lag compensation.
      const converted = rawToTickInput(entry.raw, entry.lastPresses);
      entry.lastPresses = converted.presses;
      converted.input.viewTick = clampViewTick(entry.raw.viewTick, currentTick);
      inputs[id] = converted.input;
    }
    cacheTick = tickKey;
    cacheInputs = inputs;
    return inputs;
  }

  function ackNow() {
    const ack = {};
    for (const id of knownIds()) {
      ack[id] = stored.get(id)?.seq ?? 0;
    }
    return ack;
  }

  /**
   * Notify the sync that one sim step has run. A `snap` message is
   * broadcast every `snapshotEveryTicks` ticks (every 3rd at 20 Hz,
   * every 2nd at 30 Hz). Returns the inputs for the next tick.
   * @returns {object} Inputs by player id (see `getInputs`).
   */
  function tick() {
    internalTick += 1;
    const currentTick = simTick();
    if (currentTick % snapshotEveryTicks === 0 && sim && typeof sim.view === 'function') {
      const events = typeof sim.drainEvents === 'function' ? sim.drainEvents() : [];
      room?.send?.('snap', {
        tick: currentTick,
        sentAt: nowMs(),
        ack: ackNow(),
        view: sim.view(),
        events,
      });
    }
    return getInputs();
  }

  /**
   * Run one sim step (`sim.step(getInputs())`) and then `tick()`.
   * @returns {object} Inputs by player id for the next tick.
   */
  function step() {
    sim.step(getInputs());
    return tick();
  }

  /**
   * Broadcast the final results on a `results` message.
   * @param {object} results - The `sim.results()` object.
   * @returns {void}
   */
  function sendResults(results) {
    room?.send?.('results', results);
  }

  return {
    getInputs,
    tick,
    step,
    sendResults,
    receiveInput,
    snapshotEveryTicks,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const off of listeners) {
        if (typeof off === 'function') off();
      }
      listeners = [];
    },
  };
}

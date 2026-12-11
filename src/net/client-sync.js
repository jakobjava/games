// Client side of match sync: input upload, snapshot buffering and
// interpolation, event delivery, prediction, and host results.
// See sync.js for the full API.

import { rawToTickInput } from '../engine/input-state.js';
import { deepClone, interpolateSnapshots } from './interp.js';

const TICK_DT = 1 / 60;
const HEARTBEAT_MS = 50;
const RENDER_DELAY_MS = 100;
const BUFFER_MS = 1000;
const EASE_MS = 100;
const MAX_PENDING = 600;

function defaultNow() {
  return performance.now();
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function stableKey(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => stableKey(entry)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const parts = Object.keys(value).sort().map((key) => `${key}:${stableKey(value[key])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Create the client side of match sync (see the file header for the API).
 * @param {object} options - Options.
 * @param {object} options.room - A `net.js` room.
 * @param {object} [options.clock] - Clock with `hostNow()`.
 * @param {object} [options.game] - The game module (`entities`, `predictSelf`).
 * @param {string} options.myId - The local player's id.
 * @param {string} [options.hostId] - The host's player id (input target).
 * @param {Function} [options.now] - Local clock in ms, overriding `clock`.
 * @returns {{sendInput: Function, getView: Function, getViewTick: Function,
 *   drainEvents: Function, onResults: Function, destroy: Function}} Client sync.
 */
export function createClientSync({ room, clock = null, game = null, myId, hostId = null, now } = {}) {
  const nowMs = now ?? clock?.hostNow ?? defaultNow;
  const entityNames = game && Array.isArray(game.entities) ? game.entities : [];
  const canPredict = Boolean(game && typeof game.predictSelf === 'function');
  let snapshots = [];
  let pendingEvents = []; // { time, event, delivered }
  let pendingInputs = []; // { seq: number|null, input }
  let lastPresses = null;
  let seq = 0;
  let lastSentAt = null;
  let lastSentKey = null;
  let lastSnapshotKey = null;
  let lastDrawnEntity = null;
  let correction = null; // { x, y, at }
  let lastResults = null;
  let hasResults = false;
  const resultsHandlers = new Set();
  let listeners = [];
  let destroyed = false;

  function trimPendingEvents() {
    if (pendingEvents.some((entry) => entry.delivered)) {
      pendingEvents = pendingEvents.filter((entry) => !entry.delivered);
    }
  }

  function onSnap(data) {
    if (destroyed || !data || typeof data !== 'object') return;
    const key = finiteNumber(data.tick) ? data.tick : null;
    const sentAt = finiteNumber(data.sentAt) ? data.sentAt : nowMs();
    if (key !== null && snapshots.some((snap) => snap.tick === key)) return;
    if (key === null && snapshots.some((snap) => snap.sentAt === sentAt)) return;
    const snapshot = {
      tick: key,
      sentAt,
      view: data.view !== undefined ? deepClone(data.view) : null,
    };
    snapshots.push(snapshot);
    snapshots.sort((a, b) => a.sentAt - b.sentAt);
    while (snapshots.length > 2 && snapshots[0].sentAt < sentAt - BUFFER_MS) {
      snapshots.shift();
    }
    const events = Array.isArray(data.events) ? data.events : [];
    for (const event of events) {
      pendingEvents.push({ time: sentAt, event: deepClone(event), delivered: false });
    }
    const ackSeq = data.ack && finiteNumber(data.ack[myId]) ? data.ack[myId] : null;
    if (ackSeq !== null) {
      pendingInputs = pendingInputs.filter(
        (entry) => !(entry.seq !== null && entry.seq <= ackSeq),
      );
    }
  }

  function onResultsMessage(data) {
    if (destroyed) return;
    lastResults = data;
    hasResults = true;
    for (const handler of [...resultsHandlers]) handler(data);
  }

  if (room && typeof room.on === 'function') {
    listeners.push(room.on('snap', (data) => onSnap(data)));
    listeners.push(room.on('results', (data) => onResultsMessage(data)));
  }

  function sendToHost(message) {
    if (!room) return;
    if (myId && hostId && myId === hostId && typeof room.sendToHost === 'function') {
      room.sendToHost('in', message);
    } else if (hostId && typeof room.send === 'function') {
      room.send('in', message, hostId);
    } else if (typeof room.sendToHost === 'function') {
      room.sendToHost('in', message);
    }
  }

  /**
   * The simulation tick being rendered at the interpolation time
   * (`hostNow() - 100 ms`), interpolated between the surrounding
   * snapshots by their host-clock times. Null before the first snapshot
   * with a tick arrives; the host then treats the input as current.
   * @returns {number|null} The render tick, or null when unknown.
   */
  function renderTick() {
    const usable = snapshots.filter((snap) => finiteNumber(snap.tick));
    if (usable.length === 0) {
      return null;
    }
    const renderTime = nowMs() - RENDER_DELAY_MS;
    const first = usable[0];
    const last = usable[usable.length - 1];
    if (!finiteNumber(renderTime) || renderTime <= first.sentAt) {
      return first.tick;
    }
    if (renderTime >= last.sentAt) {
      return last.tick;
    }
    for (let index = 0; index < usable.length - 1; index += 1) {
      const older = usable[index];
      const newer = usable[index + 1];
      if (renderTime >= older.sentAt && renderTime < newer.sentAt) {
        const span = newer.sentAt - older.sentAt;
        if (span <= 0) {
          return newer.tick;
        }
        const fraction = (renderTime - older.sentAt) / span;
        return Math.round(older.tick + (newer.tick - older.tick) * fraction);
      }
    }
    return last.tick;
  }

  /**
   * Sample the local raw input. Sends an `in` message when the input
   * changed or 50 ms have passed since the last send, and records a tick
   * input for prediction. The message carries the look angles and the
   * interpolation render tick (`viewTick`) for lag compensation.
   * @param {object} rawInput - Raw input from `input.read()`.
   * @returns {number} The last sent sequence number.
   */
  function sendInput(rawInput) {
    if (destroyed) return seq;
    const converted = rawToTickInput(rawInput, lastPresses ?? undefined);
    lastPresses = converted.presses;
    const viewTick = renderTick();
    converted.input.viewTick = viewTick;
    const raw = {
      move: converted.input.move,
      aim: converted.input.aim,
      look: converted.input.look,
      buttons: converted.input.down,
      presses: converted.presses,
      viewTick,
    };
    // Local-judgment games attach freshly judged hits (and held lanes) to
    // the raw input; they ride along unchanged and count as a change, so
    // a hit is uploaded on the next send instead of the 50 ms heartbeat.
    if (converted.input.hits !== undefined) raw.hits = converted.input.hits;
    if (converted.input.lanes !== undefined) raw.lanes = converted.input.lanes;
    const sample = { seq: null, input: converted.input };
    pendingInputs.push(sample);
    if (pendingInputs.length > MAX_PENDING) {
      pendingInputs = pendingInputs.slice(pendingInputs.length - MAX_PENDING);
    }
    const at = nowMs();
    // The view tick advances with every snapshot; leaving it out of the
    // change key keeps the 50 ms heartbeat instead of sending per snapshot.
    // It still rides along on every send the other fields trigger.
    const { viewTick: sentViewTick, ...keySource } = raw;
    const key = stableKey(keySource);
    const due = lastSentAt === null || at - lastSentAt >= HEARTBEAT_MS;
    if (key !== lastSentKey || due) {
      seq += 1;
      for (const entry of pendingInputs) {
        if (entry.seq === null) entry.seq = seq;
      }
      sendToHost({ seq, ...deepClone(raw) });
      lastSentKey = key;
      lastSentAt = at;
    }
    return seq;
  }

  function predictedEntity(newest) {
    if (!canPredict) return null;
    const listName = entityNames[0];
    const list = newest.view?.[listName];
    if (!Array.isArray(list)) return null;
    const base = list.find((entry) => entry && entry.id === myId);
    if (!base) return null;
    const predicted = deepClone(base);
    for (const entry of pendingInputs) {
      game.predictSelf(predicted, entry.input, TICK_DT, newest.view);
    }
    return predicted;
  }

  function applyPrediction(view) {
    if (!canPredict || !view) return view;
    const newest = snapshots[snapshots.length - 1];
    if (!newest) return view;
    const predicted = predictedEntity(newest);
    const listName = entityNames[0];
    const list = view[listName];
    if (!predicted || !Array.isArray(list)) return view;
    const index = list.findIndex((entry) => entry && entry.id === myId);
    if (index === -1) return view;
    const snapKey = finiteNumber(newest.tick) ? newest.tick : newest.sentAt;
    if (snapKey !== lastSnapshotKey) {
      lastSnapshotKey = snapKey;
      if (lastDrawnEntity && finiteNumber(predicted.x) && finiteNumber(predicted.y)
        && finiteNumber(lastDrawnEntity.x) && finiteNumber(lastDrawnEntity.y)) {
        correction = {
          x: lastDrawnEntity.x - predicted.x,
          y: lastDrawnEntity.y - predicted.y,
          // 3D entities also carry z (their travel axis): easing only x/y
          // snapped z to the corrected prediction at every snapshot.
          z: finiteNumber(predicted.z) && finiteNumber(lastDrawnEntity.z)
            ? lastDrawnEntity.z - predicted.z
            : 0,
          at: nowMs(),
        };
      } else {
        correction = null;
      }
    }
    const drawn = deepClone(predicted);
    if (correction) {
      const age = nowMs() - correction.at;
      if (age >= EASE_MS) {
        correction = null;
      } else if (age > 0) {
        const scale = 1 - age / EASE_MS;
        if (finiteNumber(drawn.x)) drawn.x += correction.x * scale;
        if (finiteNumber(drawn.y)) drawn.y += correction.y * scale;
        if (finiteNumber(drawn.z)) drawn.z += correction.z * scale;
      } else {
        if (finiteNumber(drawn.x)) drawn.x += correction.x;
        if (finiteNumber(drawn.y)) drawn.y += correction.y;
        if (finiteNumber(drawn.z)) drawn.z += correction.z;
      }
    }
    lastDrawnEntity = deepClone(drawn);
    list[index] = drawn;
    return view;
  }

  /**
   * The view to render now: interpolated at `hostNow() - 100 ms`, with the
   * local entity replaced by its prediction when the game supports it.
   * @returns {object|null} A fresh view, or null before the first snapshot.
   */
  function getView() {
    if (snapshots.length === 0) return null;
    const renderTime = nowMs() - RENDER_DELAY_MS;
    const view = interpolateSnapshots(snapshots, renderTime, entityNames);
    return applyPrediction(view);
  }

  /**
   * Collect events whose snapshot time has been reached, exactly once.
   * @returns {Array<object>} Undelivered events, in snapshot order.
   */
  function drainEvents() {
    const renderTime = nowMs() - RENDER_DELAY_MS;
    const due = [];
    for (const entry of pendingEvents) {
      if (!entry.delivered && entry.time <= renderTime) {
        entry.delivered = true;
        due.push(entry.event);
      }
    }
    trimPendingEvents();
    return due;
  }

  /**
   * Register a handler for the host's `results` message. If results have
   * already arrived, the handler is called with them right away.
   * @param {Function} handler - Called once with the results object.
   * @returns {Function} Unsubscribe function.
   */
  function onResults(handler) {
    if (typeof handler !== 'function') return () => {};
    resultsHandlers.add(handler);
    if (hasResults) handler(lastResults);
    return () => resultsHandlers.delete(handler);
  }

  return {
    sendInput,
    getView,
    getViewTick: renderTick,
    drainEvents,
    onResults,
    get results() {
      return lastResults;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const off of listeners) {
        if (typeof off === 'function') off();
      }
      listeners = [];
      resultsHandlers.clear();
      snapshots = [];
      pendingEvents = [];
      pendingInputs = [];
    },
  };
}

// Online side of the match scene: clock and sync setup, phase timing from
// the shared start time, players who left mid-match, and host-left signs.
// The offline match never touches this file's net objects.

import { createHostClock, createClientClock } from '../net/clock.js';
import { createHostSync, createClientSync } from '../net/sync.js';
import { createRng } from '../engine/rng.js';
import { emptyInput } from '../engine/input-state.js';
import { COUNTDOWN_SECONDS } from '../match/cards.js';
import { INTRO_START_DELAY_MS } from '../match/transitions.js';
import { enterFinalePhase, enterResultsPhase } from './match-helpers.js';

/** Seconds a client shows the host-left card before returning to the lobby. */
export const HOST_LEFT_SECONDS = 2;

const START_DELAY_MS = INTRO_START_DELAY_MS;

/**
 * Work out the intro/countdown/play phase from the shared start time.
 * The countdown occupies the last COUNTDOWN_SECONDS before `startAt`, so
 * everyone reaches play together; whatever is left before that is intro.
 * @param {number} startAt - Play start time on the host clock (ms).
 * @param {number} nowMs - Current host-clock time (ms).
 * @param {number} [countdownSeconds] - Countdown length in seconds.
 * @returns {{phase: string, phaseTime: number, remainingMs: number}} The phase.
 */
export function netTiming(startAt, nowMs, countdownSeconds = COUNTDOWN_SECONDS) {
  const remainingMs = startAt - nowMs;
  if (remainingMs > countdownSeconds * 1000) {
    return { phase: 'intro', phaseTime: 0, remainingMs };
  }
  if (remainingMs > 0) {
    return {
      phase: 'countdown',
      phaseTime: countdownSeconds - remainingMs / 1000,
      remainingMs,
    };
  }
  return { phase: 'play', phaseTime: 0, remainingMs };
}

/**
 * Set up clocks and sync for an online match. The host runs the simulation
 * through host sync (its own input is fed with `receiveInput`); clients
 * only upload input and read interpolated snapshots through client sync,
 * which also handles prediction when the game provides `predictSelf`.
 * @param {object} net - `{ room, isHost, hostId, clock, startAt }` (clock and startAt optional).
 * @param {object} options - Game, simulation, participants, myId and seed.
 * @returns {object|null} The net setup, or null when there is no room.
 */
export function setupMatchNet(net, options = {}) {
  if (!net || !net.room) return null;
  const { game = null, simulation, participants = [], myId = null } = options;
  const room = net.room;
  const isHost = net.isHost !== undefined
    ? Boolean(net.isHost)
    : (room.hostId ? room.hostId === myId : Boolean(room.isHost));
  const hostId = net.hostId ?? room.hostId ?? null;
  const clock = net.clock ?? (isHost
    ? createHostClock({ room })
    : createClientClock({ room, hostId: () => room.hostId ?? hostId }));
  const startAt = Number.isFinite(net.startAt) ? net.startAt : clock.hostNow() + START_DELAY_MS;

  let sync;
  const capturedEvents = [];
  if (isHost) {
    // Tee the events host sync drains into snapshots so the host's own
    // screen gets the same effects and feed lines as the clients.
    const teeSim = {
      get tick() {
        return simulation.tick;
      },
      view: () => simulation.view(),
      step: (inputs) => simulation.step(inputs),
      drainEvents: () => {
        const events = simulation.drainEvents();
        capturedEvents.push(...events);
        return events;
      },
    };
    sync = createHostSync({
      room,
      sim: teeSim,
      clock,
      game,
      playerIds: (participants || []).filter((player) => player && !player.isBot)
        .map((player) => player.id),
    });
  } else {
    sync = createClientSync({ room, clock, game, myId, hostId });
  }

  return {
    room,
    isHost,
    hostId,
    clock,
    startAt,
    sync,
    capturedEvents,
    /**
     * Stop syncing and stop answering clock pings.
     * @returns {void}
     */
    destroy() {
      sync.destroy();
      if (clock && typeof clock.destroy === 'function') clock.destroy();
    },
  };
}

/**
 * Remove a player entity from a simulation state array (for `onLeave: 'remove'`).
 * @param {object} state - The simulation state.
 * @param {Array<string>|string} entities - Entity array names from the game.
 * @param {string} playerId - The player to remove.
 * @returns {boolean} True when an entity was removed.
 */
export function removeLeftPlayerFromState(state, entities, playerId) {
  const listName = Array.isArray(entities) ? entities[0] : entities;
  if (!state || typeof listName !== 'string' || !Array.isArray(state[listName])) {
    return false;
  }
  const before = state[listName].length;
  state[listName] = state[listName].filter((entry) => !entry || entry.id !== playerId);
  return state[listName].length !== before;
}

/**
 * Note that a human left the match. From now on the host either hands
 * their avatar to a bot or removes it, following the game's `onLeave`.
 * @param {object} session - The match session (host side).
 * @param {string} playerId - The player who left.
 * @returns {boolean} True when newly noted.
 */
export function markLeftPlayer(session, playerId) {
  if (!session || !playerId || !session.leftPlayers || session.leftPlayers.has(playerId)) {
    return false;
  }
  const entry = {
    memory: {},
    rng: createRng(session.seed).fork(`leave:${playerId}`),
  };
  session.leftPlayers.set(playerId, entry);
  session.leftOrder.push(playerId);
  if (session.game && session.game.onLeave === 'remove') {
    removeLeftPlayerFromState(
      session.simulation ? session.simulation.state : null,
      session.game.entities,
      playerId,
    );
  }
  return true;
}

/**
 * Ask the game bot for one tick of input for a player who left, with a
 * private memory and rng kept on the host across ticks.
 * @param {object} session - The match session (host side).
 * @param {string} playerId - The player who left.
 * @param {object} entry - The left player's `{ memory, rng }` entry.
 * @returns {object} A partial bot input.
 */
export function botInputForLeftPlayer(session, playerId, entry) {
  const game = session.game;
  if (!game || typeof game.bot !== 'function' || !entry) return emptyInput();
  const players = (session.participants || []).map((player) => (player.id === playerId
    ? { ...player, isBot: true, difficulty: player.difficulty || 'normal' }
    : player));
  const context = {
    mode: session.mode,
    players,
    teams: session.teams || [],
    rng: entry.rng,
    dt: 1 / 60,
    tick: session.simulation.tick,
    time: session.simulation.time,
    emit: () => {},
    memory: entry.memory,
    settings: session.settings || {},
  };
  return game.bot(session.simulation.state, playerId, context);
}

/**
 * Fill tick inputs for every player who left: bot input for `onLeave: 'bot'`
 * games, an empty input otherwise.
 * @param {object} session - The match session (host side).
 * @param {object} inputs - Tick inputs by player id, mutated in place.
 * @returns {object} The same inputs object.
 */
export function applyLeftPlayers(session, inputs) {
  if (!session || !inputs || !session.leftOrder) return inputs;
  for (const playerId of session.leftOrder) {
    if (session.game && session.game.onLeave === 'bot') {
      inputs[playerId] = botInputForLeftPlayer(
        session,
        playerId,
        session.leftPlayers.get(playerId),
      );
    } else {
      inputs[playerId] = emptyInput();
    }
  }
  return inputs;
}

/**
 * Move players who left to the last ranking group (they are ranked last
 * in the round, per the architecture notes on leaving).
 * @param {object} results - The game's results object.
 * @param {Array<string>} leftIds - Players who left, in leaving order.
 * @returns {object} The adjusted results (a new object when changed).
 */
export function rankLeaversLast(results, leftIds) {
  if (!results || !Array.isArray(results.ranking)
    || !Array.isArray(leftIds) || leftIds.length === 0) {
    return results;
  }
  const leftSet = new Set(leftIds);
  const flat = results.ranking.flatMap((group) => (Array.isArray(group) ? group : [group]));
  const ranking = results.ranking
    .map((group) => (Array.isArray(group) ? group : [group])
      .filter((id) => !leftSet.has(id)))
    .filter((group) => group.length > 0);
  const tail = leftIds.filter((id) => flat.includes(id));
  if (tail.length > 0) ranking.push(tail);
  const output = { ...results, ranking };
  if (results.bonus && typeof results.bonus === 'object') {
    const bonus = { ...results.bonus };
    for (const id of tail) delete bonus[id];
    output.bonus = bonus;
  }
  return output;
}

/**
 * Move a client session into the host-left card: the host went away (or
 * aborted the match), so show the message briefly, then head to the lobby.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function startHostLeft(session) {
  if (!session.netSetup || session.netSetup.isHost || session.destroyed || session.done
    || session.phase === 'results' || session.phase === 'host-left') {
    return;
  }
  session.phase = 'host-left';
  session.phaseTime = 0;
}

/**
 * Take the host's results on a client: show the results card like everyone.
 * @param {object} session - The match session.
 * @param {object} results - The results from the host.
 * @returns {void}
 */
export function receiveResults(session, results) {
  if (session.destroyed || session.done || session.phase === 'results'
    || session.phase === 'finale' || session.phase === 'host-left' || !results) {
    return;
  }
  // The host flags the framework's generic finale on the results it
  // sends; without the flag the game ran its own finale in its
  // simulation, so the short results card (or the Olympiad standings)
  // follows straight away.
  if (results.finale === 'generic') {
    enterFinalePhase(session, results);
  } else {
    session.resultsData = results;
    enterResultsPhase(session);
  }
}

/**
 * The ids of the session's human participants (bots never continue).
 * @param {object} session - The match session.
 * @returns {Array<string>} Human player ids, in participant order.
 */
export function humanIds(session) {
  return ((session && session.participants) || [])
    .filter((player) => player && !player.isBot && player.id)
    .map((player) => String(player.id));
}

/**
 * Whether every human participant has pressed continue on the results
 * card (with no humans, always false: the timer decides instead).
 * @param {object} session - The match session.
 * @returns {boolean} True when all humans continued.
 */
export function allHumansContinued(session) {
  const humans = humanIds(session);
  if (humans.length === 0 || !session || !(session.continueIds instanceof Set)) {
    return false;
  }
  return humans.every((id) => session.continueIds.has(id));
}

/**
 * Note that a human pressed continue on the results card.
 * @param {object} session - The match session.
 * @param {string} playerId - The player who continued.
 * @returns {boolean} True when that completes the set of humans.
 */
export function noteContinue(session, playerId) {
  if (!session || !playerId) return false;
  if (!(session.continueIds instanceof Set)) {
    session.continueIds = new Set();
  }
  if (!humanIds(session).includes(String(playerId))) return false;
  session.continueIds.add(String(playerId));
  return allHumansContinued(session);
}

/**
 * Tell the host that the local player pressed continue on the results
 * card, so the host can finish as soon as every human has continued.
 * @param {object} session - The match session (online client side).
 * @returns {boolean} True when a message was sent.
 */
export function sendContinueMessage(session) {
  const setup = session && session.netSetup;
  const room = setup && setup.room;
  if (!setup || setup.isHost || !room || session.continueSent) return false;
  const message = { playerId: session.myId };
  if (typeof room.sendToHost === 'function') {
    room.sendToHost('matchContinue', message);
  } else if (typeof room.send === 'function' && setup.hostId) {
    room.send('matchContinue', message, setup.hostId);
  } else {
    return false;
  }
  session.continueSent = true;
  return true;
}

/**
 * Send a one-way match message from the host to every client (the
 * finale-skip and results-done broadcasts). The host never receives
 * its own message, which is fine: it acts locally at the same moment.
 * @param {object} session - The match session (host side).
 * @param {string} type - The message type.
 * @param {object} [data] - The message payload.
 * @returns {boolean} True when a message was sent.
 */
export function sendMatchMessage(session, type, data = null) {
  const setup = session && session.netSetup;
  const room = setup && setup.room;
  if (!setup || !setup.isHost || !room || typeof type !== 'string') return false;
  if (typeof room.send === 'function') {
    room.send(type, data);
    return true;
  }
  if (typeof room.broadcast === 'function') {
    room.broadcast(type, data);
    return true;
  }
  return false;
}

/**
 * Skip the shared intro (or countdown) online, host only: move the
 * shared start time so every machine enters the countdown (or play)
 * together, exactly as if the match had been started now. Clients
 * following the shared state pick the new start time up in
 * attachNetListeners. Returns false when there is nothing to skip.
 * @param {object} session - The match session.
 * @returns {boolean} True when the start time moved.
 */
export function skipOnlineStart(session) {
  const setup = session && session.netSetup;
  if (!setup || !setup.isHost || !setup.room || !setup.clock) return false;
  if (session.phase !== 'intro' && session.phase !== 'countdown') return false;
  const delayMs = session.phase === 'intro' ? COUNTDOWN_SECONDS * 1000 : 50;
  const startAt = setup.clock.hostNow() + delayMs;
  session.netStartAt = startAt;
  const room = setup.room;
  if (typeof room.sharedState === 'function') {
    const shared = room.sharedState('app');
    const current = shared && typeof shared.get === 'function' ? shared.get() : null;
    if (current && current.match) {
      shared.set({ ...current, match: { ...current.match, startAt } });
    }
  }
  return true;
}

/**
 * Whether every human participant has readied up on the intro card.
 * @param {object} session - The match session.
 * @returns {boolean} True when all humans are ready (never with none).
 */
export function allHumansIntroReady(session) {
  const humans = humanIds(session);
  if (humans.length === 0 || !session || !(session.introReadyIds instanceof Set)) {
    return false;
  }
  return humans.every((id) => session.introReadyIds.has(id));
}

/**
 * Note that a human readied up on the intro card.
 * @param {object} session - The match session.
 * @param {string} playerId - The player who readied up.
 * @returns {boolean} True when that completes the set of humans.
 */
export function noteIntroReady(session, playerId) {
  if (!session || !playerId) return false;
  if (!(session.introReadyIds instanceof Set)) {
    session.introReadyIds = new Set();
  }
  if (!humanIds(session).includes(String(playerId))) return false;
  session.introReadyIds.add(String(playerId));
  return allHumansIntroReady(session);
}

/**
 * Tell the host that the local player is ready on the intro card.
 * @param {object} session - The match session (online client side).
 * @returns {boolean} True when a message was sent.
 */
export function sendIntroReady(session) {
  const setup = session && session.netSetup;
  const room = setup && setup.room;
  if (!setup || setup.isHost || !room || !session.myId) return false;
  const message = { playerId: session.myId };
  if (typeof room.sendToHost === 'function') {
    room.sendToHost('matchIntroReady', message);
  } else if (typeof room.send === 'function' && setup.hostId) {
    room.send('matchIntroReady', message, setup.hostId);
  } else {
    return false;
  }
  return true;
}

/**
 * Broadcast the intro ready list from the host to every client, so all
 * intro cards show who is ready.
 * @param {object} session - The match session (host side).
 * @returns {boolean} True when a message was sent.
 */
export function broadcastIntroReady(session) {
  const ready = session && session.introReadyIds instanceof Set
    ? [...session.introReadyIds]
    : [];
  return sendMatchMessage(session, 'matchIntroReadyList', { ready });
}

/**
 * Move an online session through intro, countdown and play using the
 * shared start time on the host clock.
 * @param {object} session - The match session.
 * @param {object} [handlers] - Optional `playSound(name)` and `onPlay()` callbacks.
 * @returns {void}
 */
export function syncNetPhase(session, handlers = {}) {
  if (!session.netSetup
    || ['play', 'finale', 'results', 'host-left'].includes(session.phase)) {
    return;
  }
  const clock = session.netSetup.clock;
  const timing = netTiming(session.netStartAt, clock.hostNow());
  if (timing.phase === 'intro') {
    session.phase = 'intro';
    session.phaseTime = Math.max(0, (clock.hostNow() - session.netEnteredAt) / 1000);
    return;
  }
  if (timing.phase === 'countdown') {
    session.phaseTime = timing.phaseTime;
    if (session.phase !== 'countdown') {
      session.phase = 'countdown';
      const step = Math.floor(session.phaseTime);
      session.countdownSoundsPlayed = Math.min(3, step);
      if (step === 0) {
        session.countdownSoundsPlayed = 1;
        if (typeof handlers.playSound === 'function') handlers.playSound('tick');
      }
      return;
    }
    const due = session.phaseTime >= COUNTDOWN_SECONDS
      ? 3
      : Math.floor(session.phaseTime);
    while (session.countdownSoundsPlayed < due) {
      session.countdownSoundsPlayed += 1;
      if (typeof handlers.playSound === 'function') {
        handlers.playSound(session.countdownSoundsPlayed >= 3 ? 'go' : 'tick');
      }
    }
    return;
  }
  session.phase = 'play';
  session.phaseTime = 0;
  if (typeof handlers.onPlay === 'function') handlers.onPlay();
}

/**
 * Listen for host changes, shared-state aborts, results and mid-match
 * leaves, and report them through the handlers. Returns unsubscribes.
 * @param {object} session - The match session.
 * @param {object} [handlers] - Optional `onHostLeft()`, `onResults(results)`, `onAllContinue()`, `onStartAt(startAt)`, `onMatchDone()`, `onSkipFinale()`, `onIntroReady(playerId)` and `onIntroReadyList(readyIds)` callbacks.
 * @returns {Array<Function>} Cleanup functions.
 */
export function attachNetListeners(session, handlers = {}) {
  const cleanups = [];
  const setup = session.netSetup;
  if (!setup) return cleanups;
  const room = setup.room;
  const add = (off) => {
    if (typeof off === 'function') cleanups.push(off);
  };

  if (!setup.isHost) {
    add(room && typeof room.onPlayersChange === 'function'
      ? room.onPlayersChange(() => {
        const current = room.hostId ?? null;
        if (setup.hostId && current !== setup.hostId
          && typeof handlers.onHostLeft === 'function') {
          handlers.onHostLeft();
        }
      })
      : null);
    if (room && typeof room.sharedState === 'function') {
      const shared = room.sharedState('app');
      add(shared && typeof shared.onChange === 'function'
        ? shared.onChange(() => {
          const state = typeof shared.get === 'function' ? shared.get() : null;
          if (!state) return;
          if (state.scene === 'lobby'
            && typeof handlers.onHostLeft === 'function') {
            handlers.onHostLeft();
            return;
          }
          // The host skipped the shared intro: follow the new start.
          if (state.scene === 'match' && state.match
            && typeof state.match.startAt === 'number'
            && state.match.startAt !== session.netStartAt
            && typeof handlers.onStartAt === 'function') {
            handlers.onStartAt(state.match.startAt);
          }
        })
        : null);
    }
    if (room && typeof room.on === 'function') {
      add(room.on('matchDone', () => {
        if (typeof handlers.onMatchDone === 'function') handlers.onMatchDone();
      }));
      add(room.on('matchSkipFinale', () => {
        if (typeof handlers.onSkipFinale === 'function') handlers.onSkipFinale();
      }));
      add(room.on('matchIntroReadyList', (data) => {
        if (typeof handlers.onIntroReadyList === 'function') {
          handlers.onIntroReadyList(data && data.ready);
        }
      }));
    }
    if (setup.sync && typeof setup.sync.onResults === 'function') {
      setup.sync.onResults((results) => {
        if (typeof handlers.onResults === 'function') handlers.onResults(results);
      });
    }
    return cleanups;
  }

  add(room && typeof room.on === 'function'
    ? room.on('matchContinue', (data, from) => {
      const id = (data && data.playerId) || (from && from.id);
      if (id && noteContinue(session, id)
        && typeof handlers.onAllContinue === 'function') {
        handlers.onAllContinue();
      }
    })
    : null);
  add(room && typeof room.on === 'function'
    ? room.on('matchIntroReady', (data, from) => {
      const id = (data && data.playerId) || (from && from.id);
      if (id && typeof handlers.onIntroReady === 'function') {
        handlers.onIntroReady(id);
      }
    })
    : null);
  add(room && typeof room.on === 'function'
    ? room.on('matchLeave', (data, from) => {
      const id = (data && data.playerId) || (from && from.id);
      if (id) markLeftPlayer(session, id);
    })
    : null);
  add(room && typeof room.onPlayersChange === 'function'
    ? room.onPlayersChange((players) => {
      const present = new Set(
        (Array.isArray(players) ? players : []).map((player) => player && player.id),
      );
      for (const player of session.participants || []) {
        if (player && !player.isBot && !present.has(player.id)
          && player.id !== session.myId) {
          markLeftPlayer(session, player.id);
        }
      }
    })
    : null);
  return cleanups;
}

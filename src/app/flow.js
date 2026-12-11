import {
  buildParticipants,
  buildTeams,
  createLobbyState,
  getActiveTeamCount,
  setBotFillTo,
  setQuickGame,
  syncAssignments,
  validateStart,
} from '../lobby/state.js';
import { createHostClock } from '../net/clock.js';
import { VERSION_MISMATCH_MESSAGE, hasVersionMismatch } from '../lobby/version-check.js';
import { VERSION } from '../version.js';

const ONLINE_START_DELAY_MS = 6000;

/**
 * Build the parameters handed to the match scene for quick play.
 * @param {object} lobby - The lobby state.
 * @param {Array<{id: string, name: string}>} humans - The humans present.
 * @param {Array<object>} games - Registry entries.
 * @param {number|string} seed - The match seed.
 * @param {object} [extras={}] - Optional myId, onDone, net and room pass-throughs.
 * @returns {object} Match scene parameters.
 */
export function buildQuickPlayParams(lobby, humans, games, seed, extras = {}) {
  const participants = buildParticipants(lobby, humans, games);
  const params = {
    gameId: lobby.quick.gameId,
    mode: lobby.quick.mode,
    participants,
    teams: buildTeams(participants, lobby.quick.mode, getActiveTeamCount({
      ...lobby,
      view: 'quick',
    })),
    seed,
    settings: { ...lobby.quick.settings },
  };
  if (extras.myId !== undefined) params.myId = extras.myId;
  if (extras.onDone !== undefined) params.onDone = extras.onDone;
  if (extras.net !== undefined) params.net = extras.net;
  if (extras.room !== undefined) params.room = extras.room;
  return params;
}

/**
 * Merge a patch into the room's shared app state, keeping the lobby setup
 * and anything else the host has written there.
 * @param {object} room - The room.
 * @param {object} patch - The fields to set.
 * @returns {object|null} The shared state handle, or null without a room.
 */
function writeSharedApp(room, patch) {
  if (!room || typeof room.sharedState !== 'function') return null;
  const shared = room.sharedState('app');
  const current = shared && typeof shared.get === 'function' ? shared.get() : null;
  if (shared && typeof shared.set === 'function') {
    shared.set({ ...(current && typeof current === 'object' ? current : {}), ...patch });
  }
  return shared;
}

/**
 * Build the parameters for returning to the lobby after a match: the same
 * room (or solo), the local player's name and the lobby state as it was.
 * Room lobbies read their setup back through shared state; the lobby
 * state is also passed here so solo lobbies can restore it later.
 * @param {object} ctx - Start context, with lobby, room, myId and onDone.
 * @param {Array<object>} humans - The humans present.
 * @returns {object} Lobby scene parameters.
 */
function lobbyReturnParams(ctx, humans) {
  const room = ctx.room || null;
  const me = (humans || []).find((human) => human && human.id === ctx.myId);
  return {
    room,
    solo: !room,
    name: (me && me.name) || ctx.name || 'Player 1',
    code: room && room.code ? room.code : null,
    lobby: ctx.lobby,
    net: ctx.net,
    onDone: typeof ctx.onDone === 'function' ? ctx.onDone : undefined,
  };
}

/**
 * Start a quick play match, or show why it cannot start yet.
 * @param {object} [ctx={}] - Lobby, humans, games, seed, goto and showMessage.
 * @returns {Promise<boolean>} True when the match scene was opened.
 */
export async function startQuickPlay(ctx = {}) {
  const showMessage = typeof ctx.showMessage === 'function' ? ctx.showMessage : () => {};
  const fail = (message) => {
    showMessage(message);
    return false;
  };
  if (!ctx.lobby) return fail('Lobby is not ready yet.');
  const humans = ctx.humans || [];
  const games = ctx.games || [];
  const reason = validateStart(ctx.lobby, humans, games);
  if (reason) return fail(reason);
  if (hasVersionMismatch(humans, VERSION)) return fail(VERSION_MISMATCH_MESSAGE);
  const room = ctx.room || null;
  if (room && room.isHost === false) {
    return fail('Only the host can start the match.');
  }
  const entry = games.find((game) => game && game.id === ctx.lobby.quick.gameId);
  if (!entry || typeof entry.load !== 'function') {
    return fail('That game is not available yet.');
  }
  let game;
  try {
    const loaded = await entry.load();
    game = loaded && loaded.default ? loaded.default : loaded;
  } catch (error) {
    console.warn('Could not load the selected game:', error);
    return fail('That game could not be loaded.');
  }
  if (typeof ctx.goto !== 'function') return fail('Match scene not available yet');
  const callerOnDone = typeof ctx.onDone === 'function' ? ctx.onDone : null;
  const returnParams = lobbyReturnParams(ctx, humans);

  if (room) {
    // Online start: the host clock sets a shared start time, everyone in
    // the lobby follows the shared state into the match scene (see the
    // lobby watcher), and the host brings everyone back at the end.
    if (typeof room.sharedState !== 'function') {
      return fail('Online matches are not available right now.');
    }
    const clock = ctx.clock ?? ctx.net?.clock ?? createHostClock({ room });
    const startAt = Number.isFinite(ctx.startAt)
      ? ctx.startAt
      : (Number.isFinite(ctx.net?.startAt)
        ? ctx.net.startAt
        : clock.hostNow() + ONLINE_START_DELAY_MS);
    const net = {
      ...(ctx.net && typeof ctx.net === 'object' ? ctx.net : {}),
      room,
      isHost: true,
      hostId: ctx.net?.hostId ?? room.hostId ?? ctx.myId ?? null,
      clock,
      startAt,
    };
    const params = buildQuickPlayParams(ctx.lobby, humans, games, ctx.seed ?? 0, {
      myId: ctx.myId,
      net,
      room,
    });
    params.game = game;
    writeSharedApp(room, {
      scene: 'match',
      match: {
        gameId: params.gameId,
        mode: params.mode,
        participants: params.participants,
        teams: params.teams,
        seed: params.seed,
        settings: params.settings,
        startAt,
      },
    });
    params.onDone = (result, meta) => {
      writeSharedApp(room, { scene: 'lobby', match: null });
      ctx.goto('lobby', { ...returnParams, hostLeft: Boolean(meta && meta.hostLeft) });
      if (callerOnDone) {
        callerOnDone(result, meta);
      }
    };
    try {
      ctx.goto('match', params);
    } catch (error) {
      writeSharedApp(room, { scene: 'lobby', match: null });
      if (error && typeof error.message === 'string'
        && error.message.includes('Unknown scene')) {
        return fail('Match scene not available yet');
      }
      throw error;
    }
    return true;
  }

  const params = buildQuickPlayParams(ctx.lobby, humans, games, ctx.seed ?? 0, {
    myId: ctx.myId,
    onDone: ctx.onDone,
    net: ctx.net,
    room: ctx.room,
  });
  params.game = game;
  // When the match ends, go back to the lobby with the same room and setup.
  // A caller-supplied onDone still hears the result afterwards.
  params.onDone = (result, meta) => {
    ctx.goto('lobby', returnParams);
    if (callerOnDone) {
      callerOnDone(result, meta);
    }
  };
  try {
    ctx.goto('match', params);
  } catch (error) {
    if (error && typeof error.message === 'string'
      && error.message.includes('Unknown scene')) {
      return fail('Match scene not available yet');
    }
    throw error;
  }
  return true;
}

/**
 * Dev shortcut only: read the game id from a `#solo-start=<game>` hash.
 * This is not part of the normal flow; it exists so screenshots and quick
 * checks can jump straight into a solo match.
 * @param {string} hash - The location hash (with or without '#').
 * @returns {string|null} The requested game id, or null when absent.
 */
export function soloStartGameId(hash) {
  if (typeof hash !== 'string') {
    return null;
  }
  const match = /^#?solo-start=([a-z0-9][a-z0-9-]*)$/.exec(hash.trim());
  return match ? match[1] : null;
}

/**
 * Dev shortcut only: start a solo quick play match straight away (one
 * human plus three bots) for the game named in a `#solo-start=<game>`
 * hash. Not part of the normal flow; used by main.js for screenshots.
 * @param {object} [ctx={}] - Hash, games, goto and optional seed, name,
 *   onDone and showMessage.
 * @returns {Promise<boolean>} True when the match scene was opened.
 */
export async function startSoloDevMatch(ctx = {}) {
  const hash = ctx.hash
    ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const gameId = soloStartGameId(hash);
  if (!gameId) {
    return false;
  }
  const games = ctx.games || [];
  if (!games.some((entry) => entry && entry.id === gameId)) {
    return false;
  }
  let lobby = createLobbyState(games);
  lobby = setQuickGame(lobby, games, gameId);
  lobby = setBotFillTo(lobby, 4);
  lobby = syncAssignments(lobby, ['local-player']);
  return startQuickPlay({
    lobby,
    humans: [{ id: 'local-player', name: ctx.name || 'You' }],
    games,
    seed: ctx.seed ?? 7,
    goto: ctx.goto,
    myId: 'local-player',
    room: null,
    onDone: ctx.onDone,
    showMessage: ctx.showMessage,
  });
}

/**
 * Placeholder for the Olympiad flow, wired up by a later integration task.
 * @param {object} [ctx={}] - Optional showMessage callback.
 * @returns {boolean} Always false for now.
 */
export function startOlympiad(ctx = {}) {
  if (ctx && typeof ctx.showMessage === 'function') {
    ctx.showMessage('Olympiad coming soon');
  }
  return false;
}

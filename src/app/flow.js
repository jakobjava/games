import {
  buildParticipants,
  buildTeams,
  getActiveTeamCount,
  validateStart,
} from '../lobby/state.js';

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
  const params = buildQuickPlayParams(ctx.lobby, humans, games, ctx.seed ?? 0, {
    myId: ctx.myId,
    onDone: ctx.onDone,
    net: ctx.net,
    room: ctx.room,
  });
  params.game = game;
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

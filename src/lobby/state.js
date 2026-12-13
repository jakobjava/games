import { applyTeamSignature, teamSignature } from './assignments.js';
import {
  clampTeamCount,
  defaultSettings,
  findGame,
  getActiveTeamCount,
  visibleGames,
} from './catalog.js';
import { applyLookPatch, isValidLookPatch, normalizeLook } from '../gfx/avatar-look.js';
import { normalizeOlympiadFilters, olympiadFilters } from './olympiad-setup.js';
import { buildParticipants } from './participants.js';
import { isValidTeam } from './teams.js';
import { cloneLobby, cloneValue } from './util.js';

const DIFFICULTIES = ['easy', 'normal', 'hard'];

export { findGame, defaultSettings, getActiveTeamCount, visibleGames };
export {
  getActiveMode,
  minimumPlayers,
  maximumPlayers,
  effectiveFillTo,
  botCountFor,
  botFillSlots,
  botSlotsFor,
  removedBotSlots,
} from './catalog.js';
export { teamIdForIndex, teamIndex, countTeams, smallestTeamId } from './teams.js';
export {
  freeSlots,
  lowestFreeSlot,
  syncAssignments,
  assignPlayer,
  removePlayer,
  rebalanceTeams,
} from './assignments.js';
export { normalizeOlympiadFilters, olympiadFilters };
export { buildParticipants, buildTeams } from './participants.js';
export {
  updateOlympiad,
  addPickedGame,
  removePickedGame,
  movePickedGame,
  shufflePickedGames,
} from './olympiad-setup.js';

/**
 * Create the default lobby state for the first available game.
 * @param {Array<object>} [games=[]] - Registry entries.
 * @returns {object} The initial lobby state.
 */
export function createLobbyState(games = []) {
  const firstGame = visibleGames(games)[0] || null;
  const modes = firstGame && Array.isArray(firstGame.modes) ? firstGame.modes : [];
  return {
    view: 'quick',
    quick: {
      gameId: firstGame ? firstGame.id : null,
      mode: modes.includes('ffa') ? 'ffa' : 'teams',
      teamCount: clampTeamCount(firstGame, 2),
      settings: defaultSettings(firstGame),
    },
    olympiad: {
      type: 'solo',
      gameChoice: 'random',
      rounds: 8,
      pickedGames: [],
      filters: { dimension: 'both', kind: 'both' },
      showdown: true,
      teamCount: 2,
    },
    bots: { fillTo: 4, difficulty: 'normal', removed: [] },
    assignments: {},
    ready: {},
  };
}

/**
 * Restore a saved lobby setup over the defaults, so a partial or outdated
 * saved state cannot break the lobby. Used after a solo match, where there
 * is no shared state to read the setup back from.
 * @param {*} saved - The saved lobby state, if any.
 * @param {Array<object>} [games=[]] - Registry entries for the defaults.
 * @returns {object} A complete lobby state.
 */
export function restoreLobbyState(saved, games = []) {
  const fresh = createLobbyState(games);
  if (!saved || typeof saved !== 'object') {
    return fresh;
  }
  const restored = { ...fresh };
  if (saved.view === 'quick' || saved.view === 'olympiad') {
    restored.view = saved.view;
  }
  const savedQuick = saved.quick && typeof saved.quick === 'object' ? saved.quick : null;
  const savedGame = savedQuick ? findGame(games, savedQuick.gameId) : null;
  if (savedGame) {
    const modes = Array.isArray(savedGame.modes) ? savedGame.modes : [];
    const savedSettings = savedQuick.settings && typeof savedQuick.settings === 'object'
      ? savedQuick.settings
      : {};
    restored.quick = {
      gameId: savedGame.id,
      mode: modes.includes(savedQuick.mode)
        ? savedQuick.mode
        : (modes.includes('ffa') ? 'ffa' : 'teams'),
      teamCount: clampTeamCount(savedGame, savedQuick.teamCount),
      settings: { ...defaultSettings(savedGame), ...savedSettings },
    };
  }
  if (saved.olympiad && typeof saved.olympiad === 'object') {
    restored.olympiad = {
      ...fresh.olympiad,
      ...saved.olympiad,
      pickedGames: Array.isArray(saved.olympiad.pickedGames)
        ? saved.olympiad.pickedGames.slice()
        : fresh.olympiad.pickedGames,
    };
    restored.olympiad.filters = olympiadFilters(restored.olympiad);
  }
  if (saved.bots && typeof saved.bots === 'object') {
    restored.bots = { ...fresh.bots, ...saved.bots };
    restored.bots.removed = Array.isArray(saved.bots.removed)
      ? [...new Set(saved.bots.removed.filter(
        (slot) => Number.isInteger(slot) && slot >= 0 && slot <= 7,
      ))]
      : [];
  }
  if (saved.assignments && typeof saved.assignments === 'object'
    && !Array.isArray(saved.assignments)) {
    restored.assignments = cloneValue(saved.assignments);
    for (const assignment of Object.values(restored.assignments)) {
      if (assignment && typeof assignment === 'object') {
        assignment.look = normalizeLook(assignment.look);
      }
    }
  }
  if (saved.ready && typeof saved.ready === 'object' && !Array.isArray(saved.ready)) {
    restored.ready = cloneValue(saved.ready);
  }
  return restored;
}

/**
 * Check a change request from a non-host (or the host acting for themselves).
 * @param {object} state - The lobby state.
 * @param {object} request - The requested change.
 * @param {string} actorId - The player making the request.
 * @param {boolean} isHost - Whether the actor is the host.
 * @returns {{ok: boolean, reason?: string}} The verdict.
 */
export function validateLobbyRequest(state, request, actorId, isHost) {
  const fail = (reason) => ({ ok: false, reason });
  if (!request || typeof request !== 'object') return fail('That request was not understood.');
  const { playerId } = request;
  if (!playerId || !state.assignments[playerId]) {
    return fail('That player is not in the lobby.');
  }
  if (request.type === 'slot') {
    if (!isHost && actorId !== playerId) return fail('You can only change your own color.');
    if (!Number.isInteger(request.slot) || request.slot < 0 || request.slot > 7) {
      return fail('That color is not available.');
    }
    const holder = Object.entries(state.assignments)
      .find(([id, assignment]) => id !== playerId && assignment.slot === request.slot);
    if (holder) return fail('That color is already taken.');
    return { ok: true };
  }
  if (request.type === 'team') {
    if (!isHost && actorId !== playerId) return fail('The host moves other players.');
    const teamCount = getActiveTeamCount(state);
    if (!teamCount) return fail('Teams are not in play right now.');
    if (!isValidTeam(request.team, teamCount)) return fail('That team is not available.');
    return { ok: true };
  }
  if (request.type === 'ready') {
    if (actorId !== playerId) return fail('You can only change your own ready state.');
    if (typeof request.ready !== 'boolean') return fail('Ready needs to be on or off.');
    return { ok: true };
  }
  if (request.type === 'look') {
    if (actorId !== playerId) return fail('You can only change your own look.');
    if (!isValidLookPatch(request.look)) return fail('That outfit is not available.');
    return { ok: true };
  }
  return fail('That request was not understood.');
}

/**
 * Apply a validated change request, leaving the state unchanged if invalid.
 * @param {object} state - The lobby state.
 * @param {object} request - The requested change.
 * @param {string} actorId - The player making the request.
 * @param {boolean} isHost - Whether the actor is the host.
 * @returns {object} A new state with the change applied.
 */
export function applyLobbyRequest(state, request, actorId, isHost) {
  const next = cloneLobby(state);
  if (!validateLobbyRequest(state, request, actorId, isHost).ok) return next;
  const assignment = next.assignments[request.playerId];
  if (request.type === 'slot') assignment.slot = request.slot;
  if (request.type === 'team') assignment.team = request.team;
  if (request.type === 'ready') next.ready[request.playerId] = request.ready;
  if (request.type === 'look') {
    assignment.look = applyLookPatch(assignment.look, request.look);
  }
  return next;
}

/**
 * Switch between the quick play and Olympiad setup views.
 * @param {object} state - The lobby state.
 * @param {string} view - 'quick' or 'olympiad'.
 * @returns {object} A new state.
 */
export function setView(state, view) {
  const next = cloneLobby(state);
  if (view !== 'quick' && view !== 'olympiad') return next;
  const before = teamSignature(next);
  next.view = view;
  return applyTeamSignature(next, before);
}

/**
 * Point quick play at another game, resetting its mode and settings.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @param {string} gameId - The game to select.
 * @returns {object} A new state.
 */
export function setQuickGame(state, games, gameId) {
  const next = cloneLobby(state);
  const game = findGame(games, gameId);
  if (!game) return next;
  const before = teamSignature(next);
  next.quick.gameId = game.id;
  const modes = Array.isArray(game.modes) ? game.modes : [];
  if (!modes.includes(next.quick.mode)) {
    next.quick.mode = modes.includes('ffa') ? 'ffa' : 'teams';
  }
  next.quick.teamCount = clampTeamCount(game, next.quick.teamCount);
  next.quick.settings = defaultSettings(game);
  return applyTeamSignature(next, before);
}

/**
 * Set the quick play mode when the selected game supports it.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @param {string} mode - 'ffa' or 'teams'.
 * @returns {object} A new state.
 */
export function setQuickMode(state, games, mode) {
  const next = cloneLobby(state);
  if (mode !== 'ffa' && mode !== 'teams') return next;
  const game = findGame(games, next.quick.gameId);
  if (game && Array.isArray(game.modes) && game.modes.length > 0
    && !game.modes.includes(mode)) return next;
  const before = teamSignature(next);
  next.quick.mode = mode;
  return applyTeamSignature(next, before);
}

/**
 * Set how many teams quick play uses.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @param {number} teamCount - The requested team count.
 * @returns {object} A new state.
 */
export function setQuickTeamCount(state, games, teamCount) {
  const next = cloneLobby(state);
  const game = findGame(games, next.quick.gameId);
  const before = teamSignature(next);
  next.quick.teamCount = clampTeamCount(game, teamCount);
  return applyTeamSignature(next, before);
}

/**
 * Set one quick play setting when the game offers that value.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @param {string} key - The setting key.
 * @param {*} value - The chosen value.
 * @returns {object} A new state.
 */
export function setQuickSetting(state, games, key, value) {
  const next = cloneLobby(state);
  const game = findGame(games, next.quick.gameId);
  if (!game || !Array.isArray(game.settings)) return next;
  const setting = game.settings.find((entry) => entry && entry.key === key);
  if (!setting || !Array.isArray(setting.options)) return next;
  if (!setting.options.some((option) => option && option.value === value)) return next;
  next.quick.settings[key] = cloneValue(value);
  return next;
}

/**
 * Set how many participants the bots fill the lobby up to.
 * @param {object} state - The lobby state.
 * @param {number} fillTo - The target participant count, 0 to 8.
 * @returns {object} A new state.
 */
export function setBotFillTo(state, fillTo) {
  const next = cloneLobby(state);
  if (!Number.isFinite(fillTo)) return next;
  next.bots.fillTo = Math.min(8, Math.max(0, Math.trunc(fillTo)));
  // A fresh fill starts from every free slot again.
  next.bots.removed = [];
  return next;
}

/**
 * Remove one bot (by its slot) from the fill, leaving the others alone.
 * @param {object} state - The lobby state.
 * @param {number} slot - The slot of the bot to remove, 0 to 7.
 * @returns {object} A new state.
 */
export function removeBot(state, slot) {
  const next = cloneLobby(state);
  if (!Number.isInteger(slot) || slot < 0 || slot > 7) return next;
  if (!next.bots || typeof next.bots !== 'object') next.bots = { fillTo: 4, difficulty: 'normal' };
  const removed = Array.isArray(next.bots.removed) ? next.bots.removed : [];
  if (!removed.includes(slot)) next.bots.removed = [...removed, slot];
  return next;
}

/**
 * Set the difficulty every bot plays at.
 * @param {object} state - The lobby state.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} A new state.
 */
export function setBotDifficulty(state, difficulty) {
  const next = cloneLobby(state);
  if (!DIFFICULTIES.includes(difficulty)) return next;
  next.bots.difficulty = difficulty;
  return next;
}

/**
 * Check whether the current setup can be started.
 * @param {object} state - The lobby state.
 * @param {Array<{id: string, name: string}>} humans - The humans present.
 * @param {Array<object>} games - Registry entries.
 * @returns {string|null} A short reason, or null when ready to start.
 */
export function validateStart(state, humans, games) {
  const humanList = (humans || []).filter((human) => human && human.id);
  if (humanList.length > 8) return 'A room holds at most 8 players.';
  const participants = buildParticipants(state, humanList, games);
  const total = participants.length;
  if (state.view === 'olympiad') {
    const olympiad = state.olympiad;
    if (olympiad.gameChoice === 'pick') {
      if (olympiad.pickedGames.length === 0) {
        return 'Pick at least one game for the Olympiad.';
      }
      const neededMode = olympiad.type === 'teams' ? 'teams' : 'ffa';
      for (const gameId of olympiad.pickedGames) {
        const game = findGame(games, gameId);
        if (!game || game.hidden) return 'One of the picked games is not available yet.';
        if (Array.isArray(game.modes) && !game.modes.includes(neededMode)) {
          return `${game.title} cannot be used in this Olympiad.`;
        }
        if (game.players && total > game.players.max) {
          return `${game.title} supports at most ${game.players.max} players.`;
        }
      }
    } else {
      const neededMode = olympiad.type === 'teams' ? 'teams' : 'ffa';
      const fitsSetup = visibleGames(games).filter((game) => game
        && Array.isArray(game.modes) && game.modes.includes(neededMode)
        && (!game.players || (total >= game.players.min && total <= game.players.max)));
      const filters = olympiadFilters(olympiad);
      const eligible = fitsSetup.filter((game) => (
        (filters.dimension === 'both'
          || String(game.dimension ?? '').toLowerCase() === filters.dimension)
        && (filters.kind === 'both'
          || String(game.kind ?? '').toLowerCase() === filters.kind)
      ));
      if (eligible.length === 0) {
        if (fitsSetup.length === 0) return 'No games fit this Olympiad setup yet.';
        const dimensionText = filters.dimension === '3d' ? '3D '
          : filters.dimension === '2d' ? '2D ' : '';
        const kindText = filters.kind === 'skill' ? 'skill '
          : filters.kind === 'simple' ? 'simple ' : '';
        return `No ${dimensionText}${kindText}games match these filters. Loosen the filters to start.`;
      }
    }
    if (olympiad.type === 'teams' && total < olympiad.teamCount) {
      return `This Olympiad needs at least ${olympiad.teamCount} players. Add a bot?`;
    }
    return null;
  }
  const game = findGame(games, state.quick.gameId);
  if (!game) return 'Pick a game first.';
  const mode = state.quick.mode;
  if (Array.isArray(game.modes) && !game.modes.includes(mode)) {
    return `${game.title} does not offer ${mode === 'teams' ? 'teams' : 'free-for-all'} mode.`;
  }
  if (game.players && humanList.length > game.players.max) {
    return `${game.title} supports at most ${game.players.max} players.`;
  }
  if (game.players && total < game.players.min) {
    return `${game.title} needs at least ${game.players.min} players. Add a bot?`;
  }
  if (mode === 'teams') {
    if (game.teams && (state.quick.teamCount < game.teams.min
      || state.quick.teamCount > game.teams.max)) {
      return `${game.title} plays with ${game.teams.min} to ${game.teams.max} teams.`;
    }
    if (total < state.quick.teamCount) {
      return `${game.title} needs at least ${state.quick.teamCount} players. Add a bot?`;
    }
  }
  return null;
}

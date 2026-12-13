import { clampInt, cloneValue } from './util.js';

export { visibleGames } from '../../games/registry.js';

/**
 * Find a game entry by id.
 * @param {Array<object>} games - Registry entries.
 * @param {string} gameId - The game id to find.
 * @returns {object|null} The entry, or null.
 */
export function findGame(games, gameId) {
  return (games || []).find((game) => game && game.id === gameId) || null;
}

/**
 * Build the default settings object for a game entry.
 * @param {object|null} game - The registry entry.
 * @returns {object} Settings keyed by setting key.
 */
export function defaultSettings(game) {
  const settings = {};
  if (!game || !Array.isArray(game.settings)) return settings;
  for (const setting of game.settings) {
    if (!setting || typeof setting.key !== 'string') continue;
    if ('default' in setting) {
      settings[setting.key] = cloneValue(setting.default);
    } else if (Array.isArray(setting.options) && setting.options.length > 0) {
      settings[setting.key] = cloneValue(setting.options[0].value);
    }
  }
  return settings;
}

/**
 * Clamp a team count to the range a game allows.
 * @param {object|null} game - The registry entry, if any.
 * @param {number} count - The requested team count.
 * @returns {number} The clamped team count.
 */
export function clampTeamCount(game, count) {
  const min = game && game.teams ? clampInt(game.teams.min, 2, 4, 2) : 2;
  const max = game && game.teams ? clampInt(game.teams.max, 2, 4, 4) : 4;
  return clampInt(count, min, Math.max(min, max), 2);
}

/**
 * Get the play mode implied by the current lobby view.
 * @param {object} state - The lobby state.
 * @returns {string} 'ffa' or 'teams'.
 */
export function getActiveMode(state) {
  if (state.view === 'olympiad') {
    return state.olympiad && state.olympiad.type === 'teams' ? 'teams' : 'ffa';
  }
  return state.quick && state.quick.mode === 'teams' ? 'teams' : 'ffa';
}

/**
 * Get the active team count, or null in free-for-all.
 * @param {object} state - The lobby state.
 * @returns {number|null} The team count or null.
 */
export function getActiveTeamCount(state) {
  if (getActiveMode(state) !== 'teams') return null;
  const count = state.view === 'olympiad' ? state.olympiad.teamCount : state.quick.teamCount;
  return clampInt(count, 2, 4, 2);
}

/**
 * Work out the fewest participants the active setup needs.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @returns {number} The minimum participant count.
 */
export function minimumPlayers(state, games) {
  if (state.view === 'olympiad') {
    if (state.olympiad.gameChoice !== 'pick' || state.olympiad.pickedGames.length === 0) {
      return 1;
    }
    const mins = state.olympiad.pickedGames.map((id) => {
      const game = findGame(games, id);
      return game && game.players ? clampInt(game.players.min, 1, 8, 1) : 1;
    });
    return Math.min(8, Math.max(1, ...mins));
  }
  const game = findGame(games, state.quick.gameId);
  return game && game.players ? clampInt(game.players.min, 1, 8, 1) : 1;
}

/**
 * Work out the most participants the active setup allows.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @returns {number} The maximum participant count.
 */
export function maximumPlayers(state, games) {
  if (state.view === 'olympiad') return 8;
  const game = findGame(games, state.quick.gameId);
  return game && game.players ? clampInt(game.players.max, 1, 8, 8) : 8;
}

/**
 * Work out the participant total after bot fill, honoring the game minimum.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @returns {number} The target participant count.
 */
export function effectiveFillTo(state, games) {
  const wanted = Math.max(
    clampInt(state.bots.fillTo, 0, 8, 0),
    minimumPlayers(state, games),
  );
  return Math.min(8, Math.min(wanted, maximumPlayers(state, games)));
}

/**
 * The slots a fresh fill would give the bots, before individual removals:
 * the first free slots up to the fill target. Bot names and outfits are
 * keyed to a slot's place in this list, so removing one bot never renames
 * or redresses the others.
 * @param {object} state - The lobby state (assignments synced to humans).
 * @param {Array<object>} games - Registry entries.
 * @returns {Array<number>} The bot slots, ascending.
 */
export function botFillSlots(state, games) {
  const assignments = (state && state.assignments) || {};
  const humans = Object.keys(assignments).length;
  const wanted = clampInt(effectiveFillTo(state, games) - humans, 0, 8 - humans, 0);
  const used = new Set(Object.values(assignments).map((entry) => entry && entry.slot));
  const free = [];
  for (let slot = 0; slot < 8; slot += 1) {
    if (!used.has(slot)) free.push(slot);
  }
  return free.slice(0, wanted);
}

/**
 * The slots the host removed individually from the fill.
 * @param {object} state - The lobby state.
 * @returns {Set<number>} The removed bot slots.
 */
export function removedBotSlots(state) {
  return new Set(
    (state && state.bots && Array.isArray(state.bots.removed) ? state.bots.removed : [])
      .filter((slot) => Number.isInteger(slot) && slot >= 0 && slot <= 7),
  );
}

/**
 * The bot slots after individual removals: the fill slots minus the
 * slots the host removed.
 * @param {object} state - The lobby state (assignments synced to humans).
 * @param {Array<object>} games - Registry entries.
 * @returns {Array<number>} The bot slots, ascending.
 */
export function botSlotsFor(state, games) {
  const removed = removedBotSlots(state);
  return botFillSlots(state, games).filter((slot) => !removed.has(slot));
}

/**
 * Count how many bots the fill rules add for a group of humans.
 * @param {object} state - The lobby state.
 * @param {number} humanCount - How many humans are present.
 * @param {Array<object>} games - Registry entries.
 * @returns {number} The number of bots.
 */
export function botCountFor(state, humanCount, games) {
  const humans = clampInt(humanCount, 0, 8, 0);
  const assignments = (state && state.assignments) || {};
  if (Object.keys(assignments).length === humans) {
    return botSlotsFor(state, games).length;
  }
  const wanted = clampInt(effectiveFillTo(state, games) - humans, 0, 8 - humans, 0);
  const removed = state && state.bots && Array.isArray(state.bots.removed)
    ? state.bots.removed.length
    : 0;
  return Math.max(0, wanted - removed);
}

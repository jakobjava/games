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
 * Count how many bots the fill rules add for a group of humans.
 * @param {object} state - The lobby state.
 * @param {number} humanCount - How many humans are present.
 * @param {Array<object>} games - Registry entries.
 * @returns {number} The number of bots.
 */
export function botCountFor(state, humanCount, games) {
  const humans = clampInt(humanCount, 0, 8, 0);
  return clampInt(effectiveFillTo(state, games) - humans, 0, 8 - humans, 0);
}

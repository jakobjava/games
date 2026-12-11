import { applyTeamSignature, teamSignature } from './assignments.js';
import { findGame } from './catalog.js';
import { clampInt, cloneLobby } from './util.js';

const OLYMPIAD_LENGTHS = [5, 8, 12];
const FILTER_DIMENSIONS = ['both', '2d', '3d'];
const FILTER_KINDS = ['both', 'simple', 'skill'];

/**
 * Normalize Olympiad game filters, keeping fallback values for anything
 * missing or invalid.
 * @param {*} filters - A {dimension, kind} object, if any.
 * @param {*} [fallback] - Values to keep when filters has none.
 * @returns {{dimension: string, kind: string}} The normalized filters.
 */
export function normalizeOlympiadFilters(filters, fallback) {
  const base = fallback && typeof fallback === 'object' ? fallback : {};
  const source = filters && typeof filters === 'object' ? filters : {};
  const dimension = String(source.dimension ?? source.filterDimension ?? source.dimensionFilter ?? '').toLowerCase();
  const kind = String(source.kind ?? source.filterKind ?? source.kindFilter ?? '').toLowerCase();
  const baseDimension = String(base.dimension ?? '').toLowerCase();
  const baseKind = String(base.kind ?? '').toLowerCase();
  return {
    dimension: FILTER_DIMENSIONS.includes(dimension)
      ? dimension
      : (FILTER_DIMENSIONS.includes(baseDimension) ? baseDimension : 'both'),
    kind: FILTER_KINDS.includes(kind)
      ? kind
      : (FILTER_KINDS.includes(baseKind) ? baseKind : 'both'),
  };
}

/**
 * Read the game filters from an Olympiad setup object.
 * @param {*} olympiad - The lobby Olympiad setup, if any.
 * @returns {{dimension: string, kind: string}} The normalized filters.
 */
export function olympiadFilters(olympiad) {
  const setup = olympiad && typeof olympiad === 'object' ? olympiad : {};
  return normalizeOlympiadFilters(setup.filters, {
    dimension: setup.dimension,
    kind: setup.kind,
  });
}

/**
 * Update Olympiad setup fields, ignoring invalid values.
 * @param {object} state - The lobby state.
 * @param {object} patch - Fields to change.
 * @returns {object} A new state.
 */
export function updateOlympiad(state, patch = {}) {
  const next = cloneLobby(state);
  const before = teamSignature(next);
  if (patch.type === 'solo' || patch.type === 'teams') next.olympiad.type = patch.type;
  if (['pick', 'random', 'vote'].includes(patch.gameChoice)) {
    next.olympiad.gameChoice = patch.gameChoice;
  }
  if (OLYMPIAD_LENGTHS.includes(patch.rounds)) next.olympiad.rounds = patch.rounds;
  next.olympiad.filters = olympiadFilters(next.olympiad);
  const filterPatch = patch.filters && typeof patch.filters === 'object' ? patch.filters : {};
  const dimension = filterPatch.dimension ?? filterPatch.filterDimension ?? filterPatch.dimensionFilter
    ?? patch.dimension ?? patch.filterDimension ?? patch.dimensionFilter;
  const kind = filterPatch.kind ?? filterPatch.filterKind ?? filterPatch.kindFilter
    ?? patch.kind ?? patch.filterKind ?? patch.kindFilter;
  if (FILTER_DIMENSIONS.includes(String(dimension ?? '').toLowerCase())) {
    next.olympiad.filters.dimension = String(dimension).toLowerCase();
  }
  if (FILTER_KINDS.includes(String(kind ?? '').toLowerCase())) {
    next.olympiad.filters.kind = String(kind).toLowerCase();
  }
  if (typeof patch.showdown === 'boolean') next.olympiad.showdown = patch.showdown;
  if (patch.teamCount !== undefined) {
    next.olympiad.teamCount = clampInt(patch.teamCount, 2, 4, 2);
  }
  if (Array.isArray(patch.pickedGames)) {
    next.olympiad.pickedGames = patch.pickedGames.filter((id) => typeof id === 'string');
  }
  return applyTeamSignature(next, before);
}

/**
 * Append a game to the Olympiad pick list.
 * @param {object} state - The lobby state.
 * @param {Array<object>} games - Registry entries.
 * @param {string} gameId - The game to add.
 * @returns {object} A new state.
 */
export function addPickedGame(state, games, gameId) {
  const next = cloneLobby(state);
  const game = games ? findGame(games, gameId) : null;
  if (games && (!game || game.hidden)) return next;
  if (typeof gameId !== 'string' || !gameId) return next;
  next.olympiad.pickedGames.push(gameId);
  return next;
}

/**
 * Remove a game from the Olympiad pick list by position.
 * @param {object} state - The lobby state.
 * @param {number} index - The position to remove.
 * @returns {object} A new state.
 */
export function removePickedGame(state, index) {
  const next = cloneLobby(state);
  if (!Number.isInteger(index) || index < 0
    || index >= next.olympiad.pickedGames.length) return next;
  next.olympiad.pickedGames.splice(index, 1);
  return next;
}

/**
 * Move a picked game one place up or down.
 * @param {object} state - The lobby state.
 * @param {number} index - The position to move.
 * @param {number} direction - -1 to move up, 1 to move down.
 * @returns {object} A new state.
 */
export function movePickedGame(state, index, direction) {
  const next = cloneLobby(state);
  const picked = next.olympiad.pickedGames;
  const step = direction < 0 ? -1 : 1;
  const target = index + step;
  if (!Number.isInteger(index) || index < 0 || index >= picked.length
    || target < 0 || target >= picked.length) return next;
  const held = picked[index];
  picked[index] = picked[target];
  picked[target] = held;
  return next;
}

/**
 * Shuffle the Olympiad pick list with a seeded shuffle.
 * @param {object} state - The lobby state.
 * @param {object} rng - A seeded generator with a shuffle method.
 * @returns {object} A new state.
 */
export function shufflePickedGames(state, rng) {
  const next = cloneLobby(state);
  if (!rng || typeof rng.shuffle !== 'function') return next;
  if (next.olympiad.pickedGames.length < 2) return next;
  next.olympiad.pickedGames = rng.shuffle(next.olympiad.pickedGames);
  return next;
}

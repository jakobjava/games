import { applyTeamSignature, teamSignature } from './assignments.js';
import { findGame } from './catalog.js';
import { clampInt, cloneLobby } from './util.js';

const OLYMPIAD_LENGTHS = [5, 8, 12];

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
  if (games && !findGame(games, gameId)) return next;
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

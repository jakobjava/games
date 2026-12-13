import { normalizeLook } from '../gfx/avatar-look.js';
import { getActiveMode, getActiveTeamCount } from './catalog.js';
import {
  isValidTeam,
  rebalanceAssignments,
  smallestTeamId,
} from './teams.js';
import { cloneLobby } from './util.js';

/**
 * List the slots nobody is using.
 * @param {object} assignments - Assignments keyed by player id.
 * @returns {Array<number>} Free slot indexes, ascending.
 */
export function freeSlots(assignments) {
  const used = new Set(
    Object.values(assignments || {}).map((assignment) => assignment && assignment.slot),
  );
  const slots = [];
  for (let slot = 0; slot < 8; slot += 1) {
    if (!used.has(slot)) slots.push(slot);
  }
  return slots;
}

/**
 * Get the lowest free slot, if any.
 * @param {object} assignments - Assignments keyed by player id.
 * @returns {number|null} The slot, or null when full.
 */
export function lowestFreeSlot(assignments) {
  const slots = freeSlots(assignments);
  return slots.length > 0 ? slots[0] : null;
}

/**
 * Reassign every player to balanced teams in slot order.
 * @param {object} state - The lobby state.
 * @returns {object} A new state with balanced teams.
 */
export function rebalanceTeams(state) {
  const next = cloneLobby(state);
  next.assignments = rebalanceAssignments(next.assignments, getActiveTeamCount(next));
  return next;
}

/**
 * Describe the active team setup so changes can be detected.
 * @param {object} state - The lobby state.
 * @returns {string} A signature of mode and team count.
 */
export function teamSignature(state) {
  const mode = getActiveMode(state);
  return mode === 'teams' ? `teams:${getActiveTeamCount(state)}` : 'ffa';
}

/**
 * Rebalance teams when a setup change altered the active team shape.
 * @param {object} next - The already-mutated copy to fix up.
 * @param {string} before - The team signature before the change.
 * @returns {object} The state to keep.
 */
export function applyTeamSignature(next, before) {
  return teamSignature(next) === before ? next : rebalanceTeams(next);
}

/**
 * Make assignments cover exactly the given players, keeping existing choices.
 * @param {object} state - The lobby state.
 * @param {Array<string>} playerIds - The humans currently present.
 * @returns {object} A new synced state.
 */
export function syncAssignments(state, playerIds) {
  const next = cloneLobby(state);
  const ids = [...new Set((playerIds || []).filter(Boolean))].slice(0, 8);
  for (const playerId of Object.keys(next.assignments)) {
    if (!ids.includes(playerId)) delete next.assignments[playerId];
  }
  for (const playerId of Object.keys(next.ready)) {
    if (!ids.includes(playerId)) delete next.ready[playerId];
  }
  const mode = getActiveMode(next);
  const teamCount = getActiveTeamCount(next);
  const usedSlots = new Set();
  for (const playerId of ids) {
    let assignment = next.assignments[playerId];
    const slotTaken = assignment && usedSlots.has(assignment.slot);
    if (!assignment || slotTaken || !Number.isInteger(assignment.slot)
      || assignment.slot < 0 || assignment.slot > 7) {
      const slot = lowestFreeSlot(next.assignments);
      assignment = {
        slot: slot === null ? usedSlots.size : slot,
        team: mode === 'teams' ? smallestTeamId(next.assignments, teamCount, playerId) : null,
        look: normalizeLook(assignment && assignment.look),
      };
    }
    if (mode === 'teams') {
      if (!isValidTeam(assignment.team, teamCount)) {
        assignment = {
          ...assignment,
          team: smallestTeamId(next.assignments, teamCount, playerId),
        };
      }
    } else {
      assignment = { ...assignment, team: null };
    }
    assignment = { ...assignment, look: normalizeLook(assignment.look) };
    next.assignments[playerId] = assignment;
    usedSlots.add(assignment.slot);
    if (typeof next.ready[playerId] !== 'boolean') next.ready[playerId] = false;
  }
  return next;
}

/**
 * Assign a new player the lowest free slot and smallest team.
 * @param {object} state - The lobby state.
 * @param {string} playerId - The player to add.
 * @returns {object} A new state including the player.
 */
export function assignPlayer(state, playerId) {
  const next = cloneLobby(state);
  if (!playerId || next.assignments[playerId]) return next;
  const slot = lowestFreeSlot(next.assignments);
  if (slot === null) return next;
  const teamCount = getActiveTeamCount(next);
  next.assignments[playerId] = {
    slot,
    team: teamCount ? smallestTeamId(next.assignments, teamCount) : null,
    look: normalizeLook(null),
  };
  next.ready[playerId] = false;
  return next;
}

/**
 * Remove a player's assignment and ready flag.
 * @param {object} state - The lobby state.
 * @param {string} playerId - The player to remove.
 * @returns {object} A new state without the player.
 */
export function removePlayer(state, playerId) {
  const next = cloneLobby(state);
  delete next.assignments[playerId];
  delete next.ready[playerId];
  return next;
}

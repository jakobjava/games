import { botNames } from '../bots/names.js';
import { normalizeLook, botLookFor } from '../gfx/avatar-look.js';
import { syncAssignments } from './assignments.js';
import { botFillSlots, botSlotsFor, getActiveTeamCount } from './catalog.js';
import {
  countTeams,
  smallestTeamIndex,
  teamIdForIndex,
  teamIndex,
} from './teams.js';
import { clampInt } from './util.js';

/**
 * Build the participant list (humans plus bots) sorted by slot.
 * @param {object} state - The lobby state.
 * @param {Array<{id: string, name: string}>} humans - The humans present.
 * @param {Array<object>} games - Registry entries.
 * @returns {Array<object>} Participants ready for a match.
 */
export function buildParticipants(state, humans, games) {
  const humanList = (humans || []).filter((human) => human && human.id);
  const synced = syncAssignments(state, humanList.map((human) => human.id));
  const participants = humanList.map((human) => ({
    id: human.id,
    name: human.name || 'Player',
    slot: synced.assignments[human.id].slot,
    team: synced.assignments[human.id].team,
    isBot: false,
    difficulty: null,
    look: normalizeLook(synced.assignments[human.id].look),
  }));
  const slots = botSlotsFor(synced, games);
  const count = slots.length;
  if (count > 0) {
    const teamCount = getActiveTeamCount(synced);
    const counts = teamCount ? countTeams(synced.assignments, teamCount) : null;
    // Names key to a slot's place in the full fill (before removals), so
    // removing one bot never renames or redresses the others.
    const fillSlots = botFillSlots(synced, games);
    const names = botNames(fillSlots.length, participants.map((participant) => participant.name));
    slots.forEach((slot) => {
      let team = null;
      if (teamCount && counts) {
        const best = smallestTeamIndex(counts);
        team = teamIdForIndex(best);
        counts[best] += 1;
      }
      const name = names[fillSlots.indexOf(slot)] || names[0] || 'Bot';
      participants.push({
        id: `bot-${slot}`,
        name,
        slot,
        team,
        isBot: true,
        difficulty: synced.bots.difficulty,
        look: botLookFor(slot, name),
      });
    });
  }
  return participants.sort((a, b) => a.slot - b.slot);
}

/**
 * Build team records with members from a participant list.
 * @param {Array<object>} participants - The participants.
 * @param {string} mode - 'ffa' or 'teams'.
 * @param {number} [teamCount] - How many teams, when known.
 * @returns {Array<object>} Team records, empty in free-for-all.
 */
export function buildTeams(participants, mode, teamCount) {
  if (mode !== 'teams') return [];
  let count = clampInt(teamCount, 2, 4, 2);
  if (!Number.isFinite(teamCount)) {
    const highest = (participants || []).reduce((best, participant) => {
      return Math.max(best, teamIndex(participant.team) + 1);
    }, 0);
    count = clampInt(highest, 2, 4, 2);
  }
  const teams = [];
  for (let index = 0; index < count; index += 1) {
    const id = teamIdForIndex(index);
    teams.push({
      id,
      name: `Team ${index + 1}`,
      colorIndex: index,
      members: (participants || [])
        .filter((participant) => participant.team === id)
        .map((participant) => participant.id),
    });
  }
  return teams;
}

/**
 * Format a team index as a team id.
 * @param {number} index - The team index, 0 to 3.
 * @returns {string} The team id.
 */
export function teamIdForIndex(index) {
  return `t${index}`;
}

/**
 * Parse a team id back to its index.
 * @param {string} teamId - The team id.
 * @returns {number} The team index, or -1 when invalid.
 */
export function teamIndex(teamId) {
  const match = typeof teamId === 'string' ? /^t(\d+)$/.exec(teamId) : null;
  return match ? Number.parseInt(match[1], 10) : -1;
}

/**
 * Check whether a team id is valid for a team count.
 * @param {string} teamId - The team id to check.
 * @param {number} teamCount - How many teams are in play.
 * @returns {boolean} True when the team exists.
 */
export function isValidTeam(teamId, teamCount) {
  const index = teamIndex(teamId);
  return index >= 0 && index < teamCount;
}

/**
 * Count assigned players per team.
 * @param {object} assignments - Assignments keyed by player id.
 * @param {number} teamCount - How many teams are in play.
 * @returns {Array<number>} Member counts per team.
 */
export function countTeams(assignments, teamCount) {
  const counts = Array.from({ length: teamCount }, () => 0);
  for (const assignment of Object.values(assignments || {})) {
    const index = teamIndex(assignment && assignment.team);
    if (index >= 0 && index < teamCount) counts[index] += 1;
  }
  return counts;
}

/**
 * Find the index of the smallest team, breaking ties toward the lowest index.
 * @param {Array<number>} counts - Member counts per team.
 * @returns {number} The team index.
 */
export function smallestTeamIndex(counts) {
  let best = 0;
  for (let index = 1; index < counts.length; index += 1) {
    if (counts[index] < counts[best]) best = index;
  }
  return best;
}

/**
 * Pick the smallest team, breaking ties toward the lowest index.
 * @param {object} assignments - Assignments keyed by player id.
 * @param {number} teamCount - How many teams are in play.
 * @param {string} [excludeId] - A player to leave out of the count.
 * @returns {string} The team id.
 */
export function smallestTeamId(assignments, teamCount, excludeId = null) {
  const counts = Array.from({ length: teamCount }, () => 0);
  for (const [playerId, assignment] of Object.entries(assignments || {})) {
    if (playerId === excludeId) continue;
    const index = teamIndex(assignment && assignment.team);
    if (index >= 0 && index < teamCount) counts[index] += 1;
  }
  return teamIdForIndex(smallestTeamIndex(counts));
}

/**
 * Reassign every player to balanced teams in slot order.
 * @param {object} assignments - Assignments keyed by player id.
 * @param {number|null} teamCount - How many teams, or null for free-for-all.
 * @returns {object} A new assignments object with balanced teams.
 */
export function rebalanceAssignments(assignments, teamCount) {
  const entries = Object.entries(assignments || {})
    .sort((a, b) => a[1].slot - b[1].slot || (a[0] < b[0] ? -1 : 1));
  if (!teamCount) {
    return Object.fromEntries(
      entries.map(([playerId, assignment]) => [playerId, { ...assignment, team: null }]),
    );
  }
  const counts = Array.from({ length: teamCount }, () => 0);
  return Object.fromEntries(entries.map(([playerId, assignment]) => {
    const best = smallestTeamIndex(counts);
    counts[best] += 1;
    return [playerId, { ...assignment, team: teamIdForIndex(best) }];
  }));
}

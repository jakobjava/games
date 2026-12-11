// Helpers for the match scene in match.js: copying caller data, building
// the render context and choosing sounds. Kept in their own file so the
// scene itself stays readable.

/**
 * Copy participants and teams so the simulation cannot mutate caller data.
 * @param {Array<object>} participants - The participant list.
 * @returns {Array<object>} The copied participants.
 */
export function copyParticipants(participants) {
  return (participants || []).map((player) => ({ ...player }));
}

/**
 * Copy teams, including their member lists.
 * @param {Array<object>} teams - The team list.
 * @returns {Array<object>} The copied teams.
 */
export function copyTeams(teams) {
  return (teams || []).map((team) => ({
    ...team,
    members: Array.isArray(team.members) ? team.members.slice() : team.members,
  }));
}

/**
 * Build the render context handed to a game's render and onEvent.
 * @param {object} session - The match session.
 * @returns {object} The render context, with the local player's current
 *   tick input (aim in world coordinates), or null when not playing.
 */
export function renderContext(session) {
  return {
    time: session.simulation.time,
    dt: session.lastFrameSeconds,
    myId: session.myId,
    mode: session.mode,
    players: session.participants,
    teams: session.teams,
    input: session.isParticipant ? session.currentInput : null,
  };
}

/**
 * Play a named sound through the session's sound player, if it has one.
 * @param {object} session - The match session.
 * @param {string} name - The sound name.
 * @returns {void}
 */
export function playSound(session, name) {
  const player = session && session.sfx;
  if (player && typeof player.play === 'function') {
    player.play(name);
  }
}

/**
 * Work out the results sound for the local player: win when they are in
 * the top ranking group, lose when they are ranked lower, and null when
 * they are not playing (not a participant, or absent from the ranking).
 * @param {object} session - The match session.
 * @param {object|null} results - The results object.
 * @returns {string|null} The sound name, or null for no sound.
 */
export function resultSound(session, results) {
  if (!session || !session.isParticipant || !results || !Array.isArray(results.ranking)) {
    return null;
  }
  const inRanking = results.ranking.some(
    (group) => Array.isArray(group) && group.includes(session.myId),
  );
  if (!inRanking) {
    return null;
  }
  const topGroup = results.ranking[0];
  return Array.isArray(topGroup) && topGroup.includes(session.myId) ? 'win' : 'lose';
}

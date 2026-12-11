// Version mismatch check for the lobby: everyone must run the same build.

export const VERSION_MISMATCH_MESSAGE = 'Someone is on a different version. Everyone please reload the page.';

/**
 * Check whether anyone in the room runs a different app version.
 * Players without a version string (profiles that have not arrived yet,
 * or very old builds) do not count, which keeps solo play and the first
 * moments after joining free of false alarms.
 * @param {Array<object>} players - The players in the room, with optional `version`.
 * @param {string} version - The local app version.
 * @returns {boolean} True when a player reports a different version.
 */
export function hasVersionMismatch(players, version) {
  if (!Array.isArray(players)) {
    return false;
  }
  return players.some((player) => player
    && typeof player.version === 'string'
    && player.version.length > 0
    && player.version !== version);
}

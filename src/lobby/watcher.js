// Watches the shared app state for a quick play match starting while this
// player sits in the lobby. Participants enter the match scene; everyone
// else stays put with a late-joiner note (handled by the lobby callbacks).

/**
 * Build the match scene parameters for a client entering a shared match.
 * @param {object} matchData - The shared match data.
 * @param {object} game - The loaded game module.
 * @param {object} [options] - Room, myId, name, lobby, net, callerOnDone and gotoLobby.
 * @returns {object} Match scene parameters.
 */
export function buildClientMatchParams(matchData, game, options = {}) {
  const {
    room = null,
    myId = null,
    name = 'Player 1',
    lobby = null,
    net = null,
    callerOnDone = null,
    gotoLobby = () => {},
  } = options;
  const returnParams = {
    room,
    solo: false,
    name,
    code: room ? room.code : null,
    lobby,
    net,
    onDone: typeof callerOnDone === 'function' ? callerOnDone : undefined,
  };
  return {
    game,
    gameId: matchData.gameId,
    mode: matchData.mode,
    participants: (matchData.participants || []).map((player) => ({ ...player })),
    teams: (matchData.teams || []).map((team) => ({
      ...team,
      members: Array.isArray(team.members) ? team.members.slice() : team.members,
    })),
    seed: matchData.seed,
    settings: { ...(matchData.settings || {}) },
    myId,
    net: {
      room,
      isHost: false,
      hostId: room ? room.hostId : null,
      startAt: matchData.startAt,
    },
    onDone: (result, meta) => {
      gotoLobby({
        ...returnParams,
        hostLeft: Boolean(meta && meta.hostLeft),
      });
      if (typeof callerOnDone === 'function') {
        callerOnDone(result, meta);
      }
    },
  };
}

/**
 * Create a watcher over the shared app state.
 * @param {object} options - Watcher options.
 * @param {object} options.shared - The room's shared `app` state (`get`/`onChange`).
 * @param {Array<object>} options.games - Registry entries for loading the game.
 * @param {string} options.myId - The local player's id.
 * @param {Function} [options.getIsHost] - Returns whether this player is the host.
 * @param {Function} [options.onEnterMatch] - Called with (matchData, game) to enter the match.
 * @param {Function} [options.onLateJoin] - Called when a match is running without this player.
 * @param {Function} [options.onBackToLobby] - Called when the shared scene returns to the lobby.
 * @returns {{destroy: Function, check: Function}} The watcher.
 */
export function createSharedSceneWatcher({
  shared,
  games = [],
  myId,
  getIsHost = () => false,
  onEnterMatch = () => {},
  onLateJoin = () => {},
  onBackToLobby = () => {},
} = {}) {
  let destroyed = false;
  let entryStarted = false;
  let lateJoinNotified = false;
  let unsubscribe = null;

  const currentState = () => {
    if (!shared || typeof shared.get !== 'function') return null;
    const state = shared.get();
    return state && typeof state === 'object' ? state : null;
  };

  const isParticipant = (match) => Boolean(match
    && Array.isArray(match.participants)
    && match.participants.some((player) => player && player.id === myId && !player.isBot));

  /**
   * Load the shared match's game and hand it to the lobby to enter.
   * @param {object} match - The shared match data.
   * @returns {Promise<void>}
   */
  async function enterMatch(match) {
    const entry = (games || []).find((game) => game && game.id === match.gameId);
    if (!entry || typeof entry.load !== 'function') {
      entryStarted = false;
      return;
    }
    let game;
    try {
      const loaded = await entry.load();
      game = loaded && loaded.default ? loaded.default : loaded;
    } catch (error) {
      console.warn('Could not load the shared match game:', error);
      entryStarted = false;
      return;
    }
    if (destroyed) return;
    // The match may have ended while the game was loading.
    const latest = currentState();
    if (!latest || latest.scene !== 'match' || !latest.match
      || latest.match.startAt !== match.startAt) {
      entryStarted = false;
      return;
    }
    onEnterMatch(match, game);
  }

  /**
   * Look at the shared scene now and react to it.
   * @param {boolean} [initial=false] - True for the check when the lobby opens.
   * @returns {void}
   */
  function check(initial = false) {
    if (destroyed) return;
    const state = currentState();
    if (!state) return;
    if (state.scene === 'match' && state.match) {
      // The host enters the match itself (see flow.js), never through here.
      if (getIsHost()) return;
      if (!isParticipant(state.match) || initial) {
        if (!lateJoinNotified) {
          lateJoinNotified = true;
          onLateJoin();
        }
        return;
      }
      if (!entryStarted) {
        entryStarted = true;
        lateJoinNotified = false;
        void enterMatch(state.match);
      }
      return;
    }
    if (state.scene === 'lobby') {
      entryStarted = false;
      if (lateJoinNotified) {
        lateJoinNotified = false;
        onBackToLobby();
      }
    }
  }

  if (shared && typeof shared.onChange === 'function') {
    const off = shared.onChange(() => check(false));
    if (typeof off === 'function') unsubscribe = off;
  }

  return {
    check,
    destroy() {
      destroyed = true;
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    },
  };
}

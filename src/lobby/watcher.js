// Watches the shared app state for a match (quick play or an Olympiad
// round) starting while this player sits in the lobby. Participants enter
// the match or follow vote/standings scenes; everyone else stays put
// with a late-joiner note (handled by the lobby callbacks).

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
        left: Boolean(meta && meta.left),
      });
      if (typeof callerOnDone === 'function') {
        callerOnDone(result, meta);
      }
    },
  };
}

/**
 * Build vote or standings scene parameters for a client following the
 * host's Olympiad. The scene finishes on its own timer or when the
 * shared scene moves on; either way `gotoNext` asks the lobby to show
 * whatever the host wrote next. Votes go to the host over the room.
 * @param {string} sceneName - 'vote' or 'standings'.
 * @param {object} payload - The shared Olympiad payload for this scene.
 * @param {object} [options] - Shared state, room, myId and gotoNext.
 * @returns {object} Scene parameters.
 */
export function buildClientSceneParams(sceneName, payload = {}, options = {}) {
  const {
    shared = null,
    room = null,
    myId = null,
    gotoNext = () => {},
    onHostLeft = null,
  } = options;
  const base = {
    sharedState: shared,
    sharedScene: sceneName,
    room,
    onHostLeft,
    onDone: () => gotoNext(),
  };
  if (sceneName === 'vote') {
    return {
      ...base,
      options: payload.options || [],
      participants: payload.participants || [],
      myId,
      round: payload.round,
      rounds: payload.rounds,
      multiplier: payload.multiplier,
      solo: false,
      onVote: (gameId) => {
        if (!room) return;
        const message = { stepId: payload.stepId, gameId };
        if (typeof room.sendToHost === 'function') {
          room.sendToHost('olympiadVote', message);
        } else if (typeof room.send === 'function' && room.hostId) {
          room.send('olympiadVote', message, room.hostId);
        }
      },
    };
  }
  return {
    ...base,
    kind: payload.kind || 'standings',
    stepId: payload.stepId,
    myId,
    state: payload.state || {},
    participants: payload.participants || [],
    teams: payload.teams || [],
    rows: payload.rows,
    round: payload.round,
    rounds: payload.rounds,
    highlights: payload.highlights,
    nextLabel: payload.nextLabel,
    nextMultiplier: payload.nextMultiplier,
    aName: payload.aName,
    bName: payload.bName,
    wins: payload.wins,
    gameTitle: payload.gameTitle,
    finalOrder: payload.finalOrder,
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
 * @param {Function} [options.onEnterScene] - Called with (sceneName, payload, state) for vote/standings.
 * @param {Function} [options.onLateJoin] - Called when a match is running without this player.
 * @param {Function} [options.onBackToLobby] - Called when the shared scene returns to the lobby.
 * @param {boolean} [options.followOlympiad] - Follow Olympiad scenes (false after leaving a match).
 * @returns {{destroy: Function, check: Function}} The watcher.
 */
export function createSharedSceneWatcher({
  shared,
  games = [],
  myId,
  getIsHost = () => false,
  onEnterMatch = () => {},
  onEnterScene = () => {},
  onLateJoin = () => {},
  onBackToLobby = () => {},
  followOlympiad = true,
} = {}) {
  let destroyed = false;
  let entryStarted = false;
  let enteredStepId = null;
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

  const notifyLate = () => {
    if (!lateJoinNotified) {
      lateJoinNotified = true;
      onLateJoin();
    }
  };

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
    if (!latest || latest.scene !== 'match' || !latest.match) {
      entryStarted = false;
      return;
    }
    // The host may have moved the start time (skipping the intro)
    // while the game loaded: enter with the freshest match data.
    onEnterMatch(latest.match, game);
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
      const olympiadMatch = state.match.olympiadStepId !== undefined
        || state.match.olympiad === true;
      if (!isParticipant(state.match) || initial || (olympiadMatch && !followOlympiad)) {
        notifyLate();
        return;
      }
      if (!entryStarted) {
        entryStarted = true;
        lateJoinNotified = false;
        void enterMatch(state.match);
      }
      return;
    }
    if ((state.scene === 'vote' || state.scene === 'standings') && state.olympiad) {
      if (getIsHost()) return;
      const payload = state.olympiad;
      if (initial || !followOlympiad || !isParticipant(payload)) {
        notifyLate();
        return;
      }
      if (enteredStepId !== payload.stepId) {
        enteredStepId = payload.stepId;
        lateJoinNotified = false;
        onEnterScene(state.scene, payload, state);
      }
      return;
    }
    if (state.scene === 'lobby') {
      entryStarted = false;
      enteredStepId = null;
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

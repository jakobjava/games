import { games, hasDevFlag, visibleGames } from '../../games/registry.js';
import { startOlympiad, startQuickPlay } from '../app/flow.js';
import { createRng } from '../engine/rng.js';
import {
  addPickedGame,
  applyLobbyRequest,
  buildParticipants,
  createLobbyState,
  getActiveTeamCount,
  movePickedGame,
  removeBot,
  removePickedGame,
  restoreLobbyState,
  setBotDifficulty,
  setBotFillTo,
  setQuickGame,
  setQuickMode,
  setQuickSetting,
  setQuickTeamCount,
  setView,
  shufflePickedGames,
  syncAssignments,
  teamIdForIndex,
  teamIndex,
  updateOlympiad,
  validateLobbyRequest,
  validateStart,
} from '../lobby/state.js';
import { renderLobby } from '../lobby/view.js';
import { normalizeGameFilter } from '../lobby/game-cards.js';
import {
  buildClientMatchParams, buildClientSceneParams, createSharedSceneWatcher,
} from '../lobby/watcher.js';
import {
  loadStoredLook, looksEqual, normalizeLook, saveStoredLook,
} from '../gfx/avatar-look.js';
import { hasVersionMismatch } from '../lobby/version-check.js';
import { VERSION } from '../version.js';

const SOLO_PLAYER_ID = 'local-player';
const LATE_JOIN_MESSAGE = 'A match is in progress. You join the next one.';
let cleanups = [];

/**
 * Make a fresh numeric seed from browser crypto.
 * @returns {number} An unsigned 32-bit seed.
 */
function randomSeed() {
  const values = new Uint32Array(1);
  window.crypto.getRandomValues(values);
  return values[0];
}

/**
 * Compare two lobby states by their JSON form.
 * @param {object} first - The first state.
 * @param {object} second - The second state.
 * @returns {boolean} True when they differ.
 */
function lobbyChanged(first, second) {
  return JSON.stringify(first) !== JSON.stringify(second);
}

/**
 * Clear the game canvas so a previous match frame does not show through
 * behind the lobby panels.
 * @param {HTMLCanvasElement} canvas - The app canvas, if any.
 * @returns {void}
 */
function clearCanvas(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
  ctx.restore();
}

export default {
  /**
   * Show the lobby for a room or for solo play.
   * @param {object} params - Room, solo flag, player name, code and, for
   *   solo play, an optional saved lobby setup to restore.
   * @param {{canvas: HTMLElement, ui: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params, app) {
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
    clearCanvas(app && app.canvas);
    const room = params.room || null;
    const solo = !room;
    const myId = room ? room.myId : SOLO_PLAYER_ID;
    const shared = room ? room.sharedState('app') : null;
    // Hidden games are listed only with ?dev=1 (or #...&dev=1); the
    // full registry below is kept only for loading a started match.
    const dev = typeof window !== 'undefined'
      ? hasDevFlag(window.location.search, window.location.hash)
      : false;
    const listedGames = visibleGames(games, { dev });
    // Solo restores the setup saved before the match; rooms keep using
    // shared state below, which stays authoritative while a match runs.
    let lobby = solo
      ? restoreLobbyState(params.lobby, listedGames)
      : createLobbyState(listedGames);
    let notice = '';
    let isHost = solo ? true : room.isHost;
    // The game list filter is a personal view choice, kept here rather
    // than in the shared lobby state so every player can browse the
    // list without repainting everyone else's screen.
    let gameFilter = 'all';
    // The player count picked beside the Fill button (personal until the
    // host applies it), and this visit's saved outfit, applied once.
    let botTarget = null;
    const storedLook = loadStoredLook();
    let storedLookApplied = false;

    /**
     * List the humans currently present.
     * @returns {Array<{id: string, name: string}>} The humans.
     */
    function humans() {
      if (!room) return [{ id: myId, name: params.name || 'Player 1', version: VERSION }];
      return room.players.map((player) => ({
        id: player.id,
        name: player.name,
        version: player.version ?? null,
      }));
    }

    /**
     * The lobby as it should be shown, synced to the humans present.
     * @returns {object} The effective lobby state.
     */
    function effectiveLobby() {
      return syncAssignments(lobby, humans().map((human) => human.id));
    }

    /**
     * Read the lobby the host has written to shared state.
     * @returns {object|null} The shared lobby, if any.
     */
    function sharedLobby() {
      if (!shared) return null;
      const appState = shared.get();
      return appState && appState.lobby ? appState.lobby : null;
    }

    /**
     * Store a new lobby state (host and solo only) and repaint.
     * @param {object} next - The new lobby state.
     * @returns {void}
     */
    function commit(next) {
      lobby = next;
      if (room && isHost && shared) {
        const current = shared.get() || {};
        shared.set({ ...current, lobby: next });
      }
      render();
    }

    /**
     * Repaint the lobby from the current state.
     * @returns {void}
     */
    function render() {
      const effective = effectiveLobby();
      const reason = isHost ? validateStart(effective, humans(), listedGames) : null;
      const versionMismatch = room ? hasVersionMismatch(humans(), VERSION) : false;
      renderLobby(app.ui, {
        lobby: effective,
        humans: humans(),
        participants: buildParticipants(effective, humans(), listedGames),
        myId,
        isHost,
        solo,
        dev,
        roomCode: room ? room.code : null,
        hostId: room ? room.hostId : myId,
        games: listedGames,
        gameFilter,
        startReason: versionMismatch ? null : reason,
        versionMismatch,
        notice,
        botTarget: botTarget === null ? effective.bots.fillTo : botTarget,
      }, callbacks);
      // Apply the outfit saved on this machine once per lobby visit, so
      // a returning player starts dressed as they left (the host echoes
      // it into the shared lobby for everyone else).
      if (!storedLookApplied && storedLook) {
        storedLookApplied = true;
        const mine = effective.assignments[myId];
        if (mine && !looksEqual(mine.look, storedLook)) {
          requestChange({ type: 'look', playerId: myId, look: storedLook });
        }
      }
    }

    // Following the host through an online Olympiad: the shared scene
    // decides what comes next after each local scene finishes, and the
    // vote/standings scenes also finish early when the host moves on.
    let followingKey = null;
    let followOffs = [];

    /**
     * A stable key for one shared scene presentation.
     * @param {object} state - The shared app state.
     * @returns {string} The scene key.
     */
    function sharedSceneKey(state) {
      if (!state) return 'none';
      if (state.scene === 'match' && state.match) return `match:${state.match.startAt}`;
      if (state.scene === 'lobby') return 'lobby';
      return `${state.scene}:${state.olympiad ? state.olympiad.stepId : ''}`;
    }

    /**
     * Stop waiting for the next shared scene, if any.
     * @returns {void}
     */
    function stopFollowWaiters() {
      for (const off of followOffs) off();
      followOffs = [];
    }

    /**
     * Lobby parameters for returning from a followed scene.
     * @returns {object} Lobby scene parameters.
     */
    function lobbyReturnForClient() {
      const me = humans().find((human) => human.id === myId);
      return {
        room,
        solo: false,
        name: (me && me.name) || params.name || 'Player 1',
        code: room ? room.code : null,
        lobby: effectiveLobby(),
        net: params.net,
        onDone: params.onDone,
      };
    }

    /**
     * Show whatever scene the host wrote into shared state.
     * @param {object} state - The shared app state.
     * @param {object} [fallback] - Lobby params to use for the lobby scene.
     * @returns {void}
     */
    function gotoSharedScene(state, fallback) {
      stopFollowWaiters();
      if (!state || state.scene === 'lobby') {
        app.goto('lobby', fallback || lobbyReturnForClient());
        return;
      }
      if (state.scene === 'match' && state.match) {
        followingKey = sharedSceneKey(state);
        void enterSharedMatch(state.match);
        return;
      }
      if ((state.scene === 'vote' || state.scene === 'standings') && state.olympiad) {
        followingKey = sharedSceneKey(state);
        app.goto(state.scene, buildClientSceneParams(state.scene, state.olympiad, {
          shared,
          room,
          myId,
          gotoNext: () => advanceFromScene(),
          onHostLeft: () => {
            stopFollowWaiters();
            app.goto('lobby', { ...lobbyReturnForClient(), hostLeft: true });
          },
        }));
        return;
      }
      app.goto('lobby', fallback || lobbyReturnForClient());
    }

    /**
     * Wait until the shared scene moves past the one just finished.
     * @param {object} [fallback] - Lobby params to use when the host ends.
     * @returns {void}
     */
    function waitForNextSharedScene(fallback) {
      if (!shared || typeof shared.onChange !== 'function') return;
      const watchedKey = followingKey;
      const off = shared.onChange(() => {
        const next = shared.get();
        if (next && sharedSceneKey(next) !== watchedKey) {
          stopFollowWaiters();
          gotoSharedScene(next, fallback);
        }
      });
      if (typeof off === 'function') followOffs.push(off);
      if (room && typeof room.onPlayersChange === 'function') {
        const hostAtWait = room.hostId || null;
        const offPlayers = room.onPlayersChange(() => {
          const current = room.hostId || null;
          if (hostAtWait && current && current !== hostAtWait) {
            stopFollowWaiters();
            app.goto('lobby', { ...lobbyReturnForClient(), hostLeft: true });
          }
        });
        if (typeof offPlayers === 'function') followOffs.push(offPlayers);
      }
    }

    /**
     * Move on from a finished vote/standings scene to the host's next.
     * @param {object} [fallback] - Lobby params to use when the host ends.
     * @returns {void}
     */
    function advanceFromScene(fallback) {
      const state = shared ? shared.get() : null;
      if (!state || sharedSceneKey(state) === followingKey) {
        if (shared) {
          waitForNextSharedScene(fallback);
        } else if (state) {
          gotoSharedScene(state, fallback);
        }
        return;
      }
      gotoSharedScene(state, fallback);
    }

    /**
     * After a client match: leaving or host-left goes to the lobby,
     * anything else follows the host's next shared scene.
     * @param {object} next - The lobby return params from the match.
     * @returns {void}
     */
    function advanceAfterMatch(next) {
      if (next && (next.hostLeft || next.left)) {
        app.goto('lobby', next);
        return;
      }
      advanceFromScene(next);
    }

    /**
     * Load and enter a shared match (used between Olympiad scenes).
     * @param {object} matchData - The shared match data.
     * @returns {Promise<void>}
     */
    async function enterSharedMatch(matchData) {
      const entry = games.find((game) => game && game.id === matchData.gameId);
      if (!entry || typeof entry.load !== 'function') {
        followingKey = null;
        return;
      }
      let game;
      try {
        const loaded = await entry.load();
        game = loaded && loaded.default ? loaded.default : loaded;
      } catch (error) {
        console.warn('Could not load the shared match game:', error);
        followingKey = null;
        return;
      }
      const latest = shared ? shared.get() : null;
      if (!latest || latest.scene !== 'match' || !latest.match) {
        followingKey = null;
        return;
      }
      // The host may have moved the start time while the game loaded.
      followingKey = sharedSceneKey(latest);
      app.goto('match', buildClientMatchParams(latest.match, game, {
        room,
        myId,
        name: lobbyReturnForClient().name,
        lobby: effectiveLobby(),
        net: params.net,
        callerOnDone: params.onDone,
        gotoLobby: advanceAfterMatch,
      }));
    }

    /**
     * Apply a setup change when this player is the host.
     * @param {Function} change - Maps a lobby state to a new one.
     * @returns {void}
     */
    function hostSetup(change) {
      if (!isHost) return;
      commit(change(effectiveLobby()));
    }

    /**
     * Ask for a personal change: own slot, own team or own ready state.
     * @param {object} request - The change request.
     * @returns {void}
     */
    function requestChange(request) {
      if (!room || isHost) {
        const effective = effectiveLobby();
        const verdict = validateLobbyRequest(effective, request, myId, true);
        if (!verdict.ok) {
          notice = verdict.reason;
          render();
          return;
        }
        notice = '';
        commit(applyLobbyRequest(effective, request, myId, true));
        return;
      }
      room.sendToHost('lobbyRequest', request);
    }

    const callbacks = {
      /**
       * Switch the setup tab (host only).
       * @param {string} view - The new view.
       * @returns {void}
       */
      onViewChange(view) {
        hostSetup((state) => setView(state, view));
      },
      /**
       * Select a quick play game (host only).
       * @param {string} gameId - The game id.
       * @returns {void}
       */
      onSelectGame(gameId) {
        hostSetup((state) => setQuickGame(state, listedGames, gameId));
      },
      /**
       * Set this player's game list filter (personal, not shared).
       * @param {string} filter - The new filter ('all', 'simple', 'skill' or 'teams').
       * @returns {void}
       */
      onGameFilter(filter) {
        gameFilter = normalizeGameFilter(filter);
        render();
      },
      /**
       * Set the quick play mode (host only).
       * @param {string} mode - The mode.
       * @returns {void}
       */
      onQuickMode(mode) {
        hostSetup((state) => setQuickMode(state, listedGames, mode));
      },
      /**
       * Set the quick play team count (host only).
       * @param {number} count - The team count.
       * @returns {void}
       */
      onQuickTeamCount(count) {
        hostSetup((state) => setQuickTeamCount(state, listedGames, count));
      },
      /**
       * Set one quick play setting (host only).
       * @param {string} key - The setting key.
       * @param {*} value - The chosen value.
       * @returns {void}
       */
      onQuickSetting(key, value) {
        hostSetup((state) => setQuickSetting(state, listedGames, key, value));
      },
      /**
       * Patch Olympiad setup fields (host only).
       * @param {object} patch - The fields to change.
       * @returns {void}
       */
      onOlympiadChange(patch) {
        hostSetup((state) => updateOlympiad(state, patch));
      },
      /**
       * Add a game to the Olympiad pick list (host only).
       * @param {string} gameId - The game to add.
       * @returns {void}
       */
      onAddPicked(gameId) {
        hostSetup((state) => addPickedGame(state, listedGames, gameId));
      },
      /**
       * Remove a picked Olympiad game (host only).
       * @param {number} index - The position to remove.
       * @returns {void}
       */
      onRemovePicked(index) {
        hostSetup((state) => removePickedGame(state, index));
      },
      /**
       * Move a picked Olympiad game (host only).
       * @param {number} index - The position to move.
       * @param {number} direction - -1 up, 1 down.
       * @returns {void}
       */
      onMovePicked(index, direction) {
        hostSetup((state) => movePickedGame(state, index, direction));
      },
      /**
       * Shuffle the Olympiad pick list (host only).
       * @returns {void}
       */
      onShufflePicked() {
        hostSetup((state) => shufflePickedGames(state, createRng(randomSeed())));
      },
      /**
       * Set the bot fill target (host only).
       * @param {number} count - The target participant count.
       * @returns {void}
       */
      onBotFillTo(count) {
        hostSetup((state) => setBotFillTo(state, count));
      },
      /**
       * Pick the player count beside the Fill button (personal, applied
       * only when the host clicks "Fill with bots (N)").
       * @param {number} count - The chosen participant count.
       * @returns {void}
       */
      onBotTarget(count) {
        botTarget = count;
        render();
      },
      /**
       * Remove one bot by slot (host only).
       * @param {number} slot - The bot's slot.
       * @returns {void}
       */
      onRemoveBot(slot) {
        hostSetup((state) => removeBot(state, slot));
      },
      /**
       * Change part of this player's outfit: saved locally at once, then
       * asked for through the usual lobby request path.
       * @param {object} patch - The outfit fields to change.
       * @returns {void}
       */
      onPickLook(patch) {
        const effective = effectiveLobby();
        const mine = effective.assignments[myId];
        if (mine) saveStoredLook(normalizeLook({ ...mine.look, ...patch }));
        requestChange({ type: 'look', playerId: myId, look: patch });
      },
      /**
       * Set the bot difficulty (host only).
       * @param {string} difficulty - The difficulty.
       * @returns {void}
       */
      onBotDifficulty(difficulty) {
        hostSetup((state) => setBotDifficulty(state, difficulty));
      },
      /**
       * Request a new colour slot for this player.
       * @param {number} slot - The requested slot.
       * @returns {void}
       */
      onPickSlot(slot) {
        requestChange({ type: 'slot', playerId: myId, slot });
      },
      /**
       * Toggle this player's ready state.
       * @returns {void}
       */
      onToggleReady() {
        const effective = effectiveLobby();
        requestChange({
          type: 'ready',
          playerId: myId,
          ready: !effective.ready[myId],
        });
      },
      /**
       * Move a player to the next team.
       * @param {string} playerId - The player to move.
       * @returns {void}
       */
      onTeamBadge(playerId) {
        const effective = effectiveLobby();
        const assignment = effective.assignments[playerId];
        const teamCount = getActiveTeamCount(effective);
        if (!assignment || !assignment.team || !teamCount) return;
        const next = teamIdForIndex((teamIndex(assignment.team) + 1) % teamCount);
        requestChange({ type: 'team', playerId, team: next });
      },
      /**
       * Copy the invite link to the clipboard.
       * @returns {void}
       */
      onCopyInvite() {
        if (!room) return;
        const url = `${window.location.origin}${window.location.pathname}#${room.code}`;
        const copied = () => {
          notice = 'Invite link copied.';
          render();
        };
        if (window.navigator && window.navigator.clipboard) {
          window.navigator.clipboard.writeText(url).then(copied, () => {
            notice = `Invite link: ${url}`;
            render();
          });
        } else {
          notice = `Invite link: ${url}`;
          render();
        }
      },
      /**
       * Start quick play or an Olympiad, with the full lobby context.
       * @returns {void}
       */
      onStart() {
        if (!isHost) return;
        const effective = effectiveLobby();
        if (effective.view === 'olympiad') {
          void startOlympiad({
            lobby: effective,
            humans: humans(),
            games: listedGames,
            seed: randomSeed(),
            goto: app.goto,
            myId,
            room,
            net: params.net,
            onDone: params.onDone,
            showMessage: (message) => {
              notice = message;
              render();
            },
          });
          return;
        }
        void startQuickPlay({
          lobby: effective,
          humans: humans(),
          games: listedGames,
          seed: randomSeed(),
          goto: app.goto,
          myId,
          room,
          net: params.net,
          onDone: params.onDone,
          showMessage: (message) => {
            notice = message;
            render();
          },
        });
      },
    };

    if (room && shared) {
      const existing = sharedLobby();
      if (existing) {
        lobby = existing;
      } else if (isHost) {
        lobby = effectiveLobby();
        shared.set({ lobby });
      }
      const stopShared = shared.onChange(() => {
        const incoming = sharedLobby();
        if (incoming && lobbyChanged(incoming, lobby)) {
          lobby = incoming;
          render();
        }
      });
      if (typeof stopShared === 'function') cleanups.push(stopShared);

      const stopRequest = room.on('lobbyRequest', (data, from) => {
        if (!room.isHost) return;
        const request = data && typeof data === 'object' ? data : {};
        const effective = effectiveLobby();
        const verdict = validateLobbyRequest(effective, request, from.id, false);
        if (!verdict.ok) {
          room.send('lobbyNotice', { message: verdict.reason }, from.id);
          return;
        }
        commit(applyLobbyRequest(effective, request, from.id, false));
      });
      cleanups.push(stopRequest);

      const stopNotice = room.on('lobbyNotice', (data) => {
        if (data && typeof data.message === 'string') {
          notice = data.message;
          render();
        }
      });
      cleanups.push(stopNotice);

      const stopPlayers = room.onPlayersChange(() => {
        isHost = room.isHost;
        if (isHost) {
          const next = effectiveLobby();
          const current = sharedLobby();
          if (!current || lobbyChanged(next, current)) {
            commit(next);
            return;
          }
          lobby = next;
        }
        render();
      });
      cleanups.push(stopPlayers);

      const stopErrors = room.onError(() => {
        notice = 'Connection trouble. We are still trying.';
        render();
      });
      if (typeof stopErrors === 'function') cleanups.push(stopErrors);

      // Follow the host into a match (and through Olympiad vote and
      // standings scenes), staying put with a note when not playing.
      const watcher = createSharedSceneWatcher({
        shared,
        games,
        myId,
        getIsHost: () => isHost,
        followOlympiad: !params.left && !params.hostLeft,
        onEnterMatch: (matchData, game) => {
          followingKey = sharedSceneKey({ scene: 'match', match: matchData });
          app.goto('match', buildClientMatchParams(matchData, game, {
            room,
            myId,
            name: lobbyReturnForClient().name,
            lobby: effectiveLobby(),
            net: params.net,
            callerOnDone: params.onDone,
            gotoLobby: advanceAfterMatch,
          }));
        },
        onEnterScene: (sceneName, payload, state) => gotoSharedScene(state),
        onLateJoin: () => {
          notice = LATE_JOIN_MESSAGE;
          render();
        },
        onBackToLobby: () => {
          if (notice === LATE_JOIN_MESSAGE) {
            notice = '';
            render();
          }
        },
      });
      cleanups.push(() => watcher.destroy());
      cleanups.push(() => stopFollowWaiters());
      // A new host coming back from an aborted match closes the stale
      // shared match so everyone else is released to the lobby too.
      if (room.isHost && params.hostLeft) {
        const current = shared.get();
        if (current && current.scene === 'match') {
          shared.set({ ...current, scene: 'lobby', match: null });
        }
      }
      if (!params.hostLeft) {
        watcher.check(true);
      }
    }

    render();
  },

  /**
   * Stop listening to room changes.
   * @returns {void}
   */
  exit() {
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
  },
};

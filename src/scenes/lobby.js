import { games } from '../../games/registry.js';
import { startOlympiad, startQuickPlay } from '../app/flow.js';
import { createRng } from '../engine/rng.js';
import {
  addPickedGame,
  applyLobbyRequest,
  buildParticipants,
  createLobbyState,
  getActiveTeamCount,
  movePickedGame,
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
import { buildClientMatchParams, createSharedSceneWatcher } from '../lobby/watcher.js';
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
    // Solo restores the setup saved before the match; rooms keep using
    // shared state below, which stays authoritative while a match runs.
    let lobby = solo ? restoreLobbyState(params.lobby, games) : createLobbyState(games);
    let notice = '';
    let isHost = solo ? true : room.isHost;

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
      const reason = isHost ? validateStart(effective, humans(), games) : null;
      const versionMismatch = room ? hasVersionMismatch(humans(), VERSION) : false;
      renderLobby(app.ui, {
        lobby: effective,
        humans: humans(),
        participants: buildParticipants(effective, humans(), games),
        myId,
        isHost,
        solo,
        roomCode: room ? room.code : null,
        hostId: room ? room.hostId : myId,
        games,
        startReason: versionMismatch ? null : reason,
        versionMismatch,
        notice,
      }, callbacks);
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
        hostSetup((state) => setQuickGame(state, games, gameId));
      },
      /**
       * Set the quick play mode (host only).
       * @param {string} mode - The mode.
       * @returns {void}
       */
      onQuickMode(mode) {
        hostSetup((state) => setQuickMode(state, games, mode));
      },
      /**
       * Set the quick play team count (host only).
       * @param {number} count - The team count.
       * @returns {void}
       */
      onQuickTeamCount(count) {
        hostSetup((state) => setQuickTeamCount(state, games, count));
      },
      /**
       * Set one quick play setting (host only).
       * @param {string} key - The setting key.
       * @param {*} value - The chosen value.
       * @returns {void}
       */
      onQuickSetting(key, value) {
        hostSetup((state) => setQuickSetting(state, games, key, value));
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
        hostSetup((state) => addPickedGame(state, games, gameId));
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
       * Start quick play, or explain why the Olympiad is not ready yet.
       * @returns {void}
       */
      onStart() {
        if (!isHost) return;
        const effective = effectiveLobby();
        if (effective.view === 'olympiad') {
          startOlympiad({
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
          games,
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

      // Follow the host into a quick play match (and stay put, with a
      // note, when this player is not in it).
      const watcher = createSharedSceneWatcher({
        shared,
        games,
        myId,
        getIsHost: () => isHost,
        onEnterMatch: (matchData, game) => {
          const me = humans().find((human) => human.id === myId);
          app.goto('match', buildClientMatchParams(matchData, game, {
            room,
            myId,
            name: (me && me.name) || params.name || 'Player 1',
            lobby: effectiveLobby(),
            net: params.net,
            callerOnDone: params.onDone,
            gotoLobby: (next) => app.goto('lobby', next),
          }));
        },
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

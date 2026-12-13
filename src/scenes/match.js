import { createRenderer } from '../gfx/renderer.js';
import { loadFonts } from '../gfx/text.js';
import { createInput } from '../engine/input.js';
import { rawToTickInput } from '../engine/input-state.js';
import { createSimulation } from '../engine/sim.js';
import { createLoop } from '../engine/loop.js';
import { createHud } from '../match/hud.js';
import { COUNTDOWN_SECONDS } from '../match/cards.js';
import {
  GENERIC_FINALE_SECONDS, INTRO_MAX_SECONDS, RESULTS_SECONDS,
  scoreScreenCanSkip, shouldSkipResultsCard,
} from '../match/transitions.js';
import { gameHasOwnFinale } from '../gfx/finale.js';
import { createMatchMenu } from './match-menu.js';
import {
  copyParticipants, copyTeams, drawPhaseOverlay, enterFinalePhase, enterResultsPhase,
  interpolatedView, localViewTick, noteViewAfterStep, noteViewBeforeStep, playSound,
  prepareLocalInput, processGameEvents, releasePointerLock, renderContext, updateFinaleSounds,
} from './match-helpers.js';
import {
  attachPointerLockMenu, clear2dFor3d, create3dLayer, destroySession3d,
  is3dGame, isFirstPersonGame, startSession3d,
} from './match-3d.js';
import {
  HOST_LEFT_SECONDS,
  applyLeftPlayers,
  attachNetListeners,
  noteContinue,
  rankLeaversLast,
  receiveResults,
  sendContinueMessage,
  sendMatchMessage,
  allHumansContinued,
  allHumansIntroReady,
  broadcastIntroReady,
  noteIntroReady,
  sendIntroReady,
  setupMatchNet,
  skipOnlineStart,
  startHostLeft,
  syncNetPhase,
} from './match-net.js';
import { sfx } from '../audio/sfx.js';

const INTRO_SECONDS = INTRO_MAX_SECONDS;
// The results (score) card lasts RESULTS_SECONDS (8 s, see
// src/match/transitions.js), or is skipped entirely in an Olympiad,
// where the merged standings screen is the one score screen.
// Length of each numbered countdown step, matching cards.js.
const COUNTDOWN_STEP_SECONDS = 1;

let activeSession = null;

/**
 * Move the session into the countdown phase.
 * @param {object} session - The match session.
 * @returns {void}
 */
function startCountdown(session) {
  if (session.phase !== 'intro') {
    return;
  }
  session.phase = 'countdown';
  session.phaseTime = 0;
  // The opening tick covers the "3"; advancePhase plays the rest.
  session.countdownSoundsPlayed = 1;
  playSound(session, 'tick');
}

/**
 * Move the session into the play phase.
 * @param {object} session - The match session.
 * @returns {void}
 */
function startPlay(session) {
  session.phase = 'play';
  session.phaseTime = 0;
  // Local-judgment games share their song start on the host clock: online
  // it is the shared start time (set when the session was created); offline
  // play begins now, on this machine's clock.
  if (!session.netSetup && session.game && session.game.localJudge === true
    && session.simulation && session.simulation.state
    && typeof performance !== 'undefined') {
    session.simulation.state.songStart = performance.now();
  }
}

/**
 * Toggle the Esc menu panel open or closed.
 * @param {object} session - The match session.
 * @returns {void}
 */
function toggleMenu(session) {
  if (session.destroyed || session.done || !session.menu) {
    return;
  }
  // While a first-person game holds pointer lock, Esc only releases the
  // lock in the browser; the lock-change handler opens the menu instead.
  if (session.firstPerson && session.input && session.input.locked) {
    return;
  }
  session.menu.toggle();
}

/**
 * Finish the match: tear the session down, then report the outcome. The
 * outcome is the results object, or null when the player left early.
 * @param {object} session - The match session.
 * @param {object|null} result - The results to report.
 * @param {object} [meta] - Extra finish info (for example `{ hostLeft: true }`).
 * @returns {void}
 */
function finishSession(session, result, meta) {
  if (session.destroyed || session.done) {
    return;
  }
  session.done = true;
  const onDone = session.onDone;
  teardownSession(session);
  if (typeof onDone === 'function') {
    onDone(result, meta);
  }
}

/**
 * Whether the shared app state says this online match is an Olympiad
 * round (the shared match carries an Olympiad step id), so the results
 * card is skipped in favour of the standings.
 * @param {object} params - The match scene parameters.
 * @param {object|null} netSetup - The net setup for this match, if any.
 * @returns {boolean} True when the shared match is an Olympiad round.
 */
function sharedIsOlympiad(params, netSetup) {
  const room = (netSetup && netSetup.room) || params.room;
  if (!room || typeof room.sharedState !== 'function') {
    return false;
  }
  const shared = room.sharedState('app');
  const state = shared && typeof shared.get === 'function' ? shared.get() : null;
  const match = state && typeof state === 'object' ? state.match : null;
  return Boolean(match && (match.olympiadStepId !== undefined || match.olympiad === true));
}

/**
 * Finish the results card on the host and tell every client to do the
 * same, so nobody is left on a frozen card waiting for a timer. Used
 * when every human continued and when the host's own timer runs out.
 * @param {object} session - The match session (host side).
 * @returns {void}
 */
function finishResultsOnHost(session) {
  sendMatchMessage(session, 'matchDone');
  finishSession(session, session.resultsData);
}

/**
 * Continue pressed (Space or click) on the finale or results card.
 * The score card is readable for at least SCORE_SKIP_AFTER_SECONDS
 * before any skip works (task 057b). Offline the local human then
 * finishes at once. Online the host decides after that minimum: its
 * press ends the card for everyone (broadcast), and so does every
 * human having pressed; a client's press only tells the host, and the
 * client waits for the host's word (or its own timer, kept as the
 * fallback). Space during play is the jump button and never reaches
 * here. The finale (presentation, not the score screen) stays
 * skippable at once, host-only online.
 * @param {object} session - The match session.
 * @returns {void}
 */
function continueFromResults(session) {
  if (!session || session.destroyed || session.done) {
    return;
  }
  if (session.phase === 'finale') {
    if (!session.netSetup) {
      enterResultsPhase(session);
    } else if (session.netSetup.isHost) {
      enterResultsPhase(session);
      sendMatchMessage(session, 'matchSkipFinale');
    }
    return;
  }
  if (session.phase !== 'results') {
    return;
  }
  if (!session.netSetup) {
    if (scoreScreenCanSkip(session.phaseTime)) {
      finishSession(session, session.resultsData);
    }
    return;
  }
  if (session.netSetup.isHost) {
    if (session.isParticipant) noteContinue(session, session.myId);
    if (scoreScreenCanSkip(session.phaseTime)) {
      finishResultsOnHost(session);
    }
    return;
  }
  session.continuePressed = true;
  sendContinueMessage(session);
}

/**
 * Space or click on the intro or countdown card. The intro shows until
 * every human readied up (Space) or the 15 s maximum runs out (the
 * shared start time encodes the maximum online). Offline the single
 * human readies straight into the countdown. Online a press readies
 * that player; the host moves the shared start time only once everyone
 * is ready. During the countdown, offline a press starts play and the
 * host may still skip the countdown for everyone.
 * @param {object} session - The match session.
 * @returns {void}
 */
function skipFromIntro(session) {
  if (session.phase === 'intro') {
    if (!session.netSetup) {
      startCountdown(session);
    } else if (session.netSetup.isHost) {
      noteIntroReady(session, session.myId);
      broadcastIntroReady(session);
      if (allHumansIntroReady(session)) {
        skipOnlineStart(session);
      }
    } else if (session.isParticipant) {
      noteIntroReady(session, session.myId);
      sendIntroReady(session);
    }
  } else if (session.phase === 'countdown') {
    if (!session.netSetup) {
      startPlay(session);
    } else if (session.netSetup.isHost) {
      skipOnlineStart(session);
    }
  }
}

/**
 * Destroy everything a session created: loop, input, renderer, listeners
 * and the menu panel. Safe to call more than once.
 * @param {object} session - The match session.
 * @returns {void}
 */
function teardownSession(session) {
  if (!session || session.destroyed) {
    return;
  }
  session.destroyed = true;
  if (activeSession === session) {
    activeSession = null;
  }
  if (session.loop) {
    session.loop.stop();
  }
  // Client-side game resources (a rhythm game's music and key listeners)
  // stop with the session, whatever phase the player leaves from.
  if (session.game && typeof session.game.destroyClient === 'function') {
    try {
      session.game.destroyClient();
    } catch (error) {
      console.warn('Game destroyClient failed:', error);
    }
  }
  if (Array.isArray(session.netCleanups)) {
    for (const cleanup of session.netCleanups) {
      if (typeof cleanup === 'function') cleanup();
    }
    session.netCleanups = [];
  }
  if (session.netSetup) {
    session.netSetup.destroy();
    session.netSetup = null;
  }
  if (session.offMenu) {
    session.offMenu();
    session.offMenu = null;
  }
  if (session.offLock) {
    session.offLock();
    session.offLock = null;
  }
  // Give the mouse back before the input reader and its lock go away.
  releasePointerLock(session);
  if (session.input) {
    session.input.destroy();
  }
  if (session.onSkipKey && typeof window !== 'undefined') {
    window.removeEventListener('keydown', session.onSkipKey);
  }
  if (session.onSkipClick && session.canvas && typeof session.canvas.removeEventListener === 'function') {
    session.canvas.removeEventListener('mousedown', session.onSkipClick);
  }
  if (session.menu) {
    session.menu.destroy();
    session.menu = null;
  }
  destroySession3d(session);
  if (session.renderer) {
    session.renderer.destroy();
  }
}

/**
 * Advance phase timers by a frame of real time and move between phases.
 * @param {object} session - The match session.
 * @param {number} dt - The frame time in seconds.
 * @returns {void}
 */
function advancePhase(session, dt) {
  if (session.destroyed || session.done) {
    return;
  }
  session.elapsed += dt;

  if (session.netSetup) {
    // Online phases follow the shared start time; only the results and
    // host-left cards run on the local clock.
    if (session.phase === 'host-left') {
      session.phaseTime += dt;
      if (session.phaseTime >= HOST_LEFT_SECONDS) {
        finishSession(session, null, { hostLeft: true });
      }
      return;
    }
    if (session.phase === 'finale') {
      session.phaseTime += dt;
      updateFinaleSounds(session);
      if (session.phaseTime >= session.finaleSeconds) {
        enterResultsPhase(session);
      }
      return;
    }
    if (session.phase === 'results') {
      session.phaseTime += dt;
      // The host ends the card early once everyone has had the minimum
      // reading time and every human pressed continue; its own press
      // (handled in continueFromResults) may end it after that too.
      if (session.netSetup.isHost && scoreScreenCanSkip(session.phaseTime)
        && allHumansContinued(session)) {
        finishResultsOnHost(session);
        return;
      }
      if (session.phaseTime >= session.resultsSeconds) {
        if (session.netSetup.isHost) {
          finishResultsOnHost(session);
        } else {
          finishSession(session, session.resultsData);
        }
      }
      return;
    }
    syncNetPhase(session, {
      playSound: (name) => playSound(session, name),
      onPlay: () => startPlay(session),
    });
    return;
  }

  session.phaseTime += dt;

  if (session.phase === 'countdown') {
    // One tick per number crossed, then go when the Go step starts.
    const due = session.phaseTime >= COUNTDOWN_STEP_SECONDS * 3
      ? 3
      : Math.floor(session.phaseTime / COUNTDOWN_STEP_SECONDS);
    while (session.countdownSoundsPlayed < due) {
      session.countdownSoundsPlayed += 1;
      playSound(session, session.countdownSoundsPlayed >= 3 ? 'go' : 'tick');
    }
  }

  updateFinaleSounds(session);
  if (session.phase === 'intro' && session.phaseTime >= INTRO_SECONDS) {
    startCountdown(session);
  } else if (session.phase === 'countdown' && session.phaseTime >= COUNTDOWN_SECONDS) {
    startPlay(session);
  } else if (session.phase === 'finale' && session.phaseTime >= session.finaleSeconds) {
    enterResultsPhase(session);
  } else if (session.phase === 'results' && session.phaseTime >= session.resultsSeconds) {
    finishSession(session, session.resultsData);
  }
}

export default {
  /**
   * Start a match: intro card, countdown, play with bots, then results.
   * @param {object} params - Game, mode, participants, teams, seed, settings,
   *   myId and onDone for the round (plus optional net, skipIntro and sfx).
   *   With `net` ({ room, isHost, hostId, clock, startAt }) the host runs
   *   the simulation and clients only render snapshots; offline stays local.
   * @param {{canvas: HTMLCanvasElement, ui: HTMLElement, goto: Function}} app - The app context.
   * @returns {void}
   */
  enter(params = {}, app) {
    if (activeSession) {
      teardownSession(activeSession);
    }

    const game = params.game;
    const participants = copyParticipants(params.participants || params.players || []);
    const teams = copyTeams(params.teams || []);
    let mode = params.mode || 'ffa';
    if (game && Array.isArray(game.modes) && !game.modes.includes(mode)
      && game.modes.length > 0) {
      mode = game.modes[0];
    }
    const myId = params.myId
      ?? (participants.find((player) => !player.isBot) || participants[0] || {}).id
      ?? null;

    const renderer = createRenderer(app.canvas);
    if (game && game.camera === 'follow') {
      renderer.camera.setMode('follow');
    }
    const localPlayer = participants.find((player) => player.id === myId);
    const isParticipant = Boolean(localPlayer && !localPlayer.isBot);
    const is3d = is3dGame(game);
    const firstPerson = isFirstPersonGame(game);
    let layer3d = null;
    if (is3d) {
      layer3d = create3dLayer(app.canvas);
      renderer.r3d = layer3d ? layer3d.r3d : null;
    }
    const input = createInput({
      keyTarget: typeof window !== 'undefined' ? window : undefined,
      pointerTarget: app.canvas,
      pointerLock: firstPerson && isParticipant,
      toLogical(clientX, clientY) {
        const logical = renderer.toLogical(clientX, clientY);
        return renderer.camera.toWorld(logical.x, logical.y);
      },
    });
    const simulation = createSimulation(game, {
      players: participants,
      teams,
      mode,
      seed: params.seed,
      settings: params.settings || {},
    });
    // Seed the render input from the first read so frames before the first
    // tick already hand the game a current input (aim in world coordinates,
    // via the camera mapping in createInput above).
    let currentInput = null;
    if (isParticipant && input && typeof input.read === 'function') {
      currentInput = rawToTickInput(input.read(), null).input;
    }
    const sounds = params.sfx && typeof params.sfx.play === 'function' ? params.sfx : sfx;
    const netSetup = setupMatchNet(params.net || null, {
      game,
      simulation,
      participants,
      myId,
      seed: params.seed,
    });

    const skipResults = shouldSkipResultsCard(params) || sharedIsOlympiad(params, netSetup);
    const resultsSeconds = skipResults
      ? 0
      : (Number.isFinite(params.resultsSeconds) && params.resultsSeconds > 0
        ? params.resultsSeconds
        : RESULTS_SECONDS);
    const session = {
      game,
      mode,
      participants,
      teams,
      myId,
      onDone: params.onDone,
      canvas: app.canvas,
      renderer,
      input,
      simulation,
      sfx: sounds,
      isParticipant,
      currentInput,
      hud: createHud(),
      loop: null,
      offMenu: null,
      offLock: null,
      menu: null,
      layer3d,
      is3d,
      firstPerson,
      wasPointerLocked: false,
      setup3dCalled: false,
      phase: params.skipIntro ? 'play' : 'intro',
      phaseTime: 0,
      elapsed: 0,
      lastFrameSeconds: 0,
      lastPresses: null,
      countdownSoundsPlayed: 0,
      resultsSoundPlayed: false,
      resultsData: null,
      skipResults,
      resultsSeconds,
      finaleSeconds: GENERIC_FINALE_SECONDS,
      finaleRevealsPlayed: 0,
      finaleHitPlayed: false,
      continueIds: new Set(),
      continueSent: false,
      continuePressed: false,
      introReadyIds: new Set(),
      done: false,
      destroyed: false,
      onSkipKey: null,
      onSkipClick: null,
      netSetup,
      netStartAt: netSetup ? netSetup.startAt : null,
      netEnteredAt: netSetup ? netSetup.clock.hostNow() : 0,
      netCleanups: [],
      seed: params.seed,
      settings: params.settings || {},
      // Host/offline interpolation: the views from before and after the
      // latest step (see match-helpers.js).
      prevView: null,
      currView: null,
      leftPlayers: new Map(),
      leftOrder: [],
    };
    activeSession = session;
    if (renderer && typeof renderer.setPlayerLooks === 'function') {
      renderer.setPlayerLooks(participants);
    }

    // Local-judgment games: every machine (host stepping, clients only
    // holding the setup view) stamps the shared song start from the
    // shared play start time, so each machine can start its music and
    // judge presses against the same clock.
    if (netSetup && game && game.localJudge === true && simulation.state) {
      simulation.state.songStart = netSetup.startAt;
    }

    if (netSetup) {
      for (const cleanup of attachNetListeners(session, {
        onHostLeft: () => startHostLeft(session),
        onResults: (results) => receiveResults(session, results),
        onAllContinue: () => {
          if (session.phase === 'results' && scoreScreenCanSkip(session.phaseTime)) {
            finishResultsOnHost(session);
          }
        },
        onIntroReady: (playerId) => {
          if (session.phase !== 'intro') return;
          noteIntroReady(session, playerId);
          broadcastIntroReady(session);
          if (allHumansIntroReady(session)) {
            skipOnlineStart(session);
          }
        },
        onIntroReadyList: (readyIds) => {
          if (Array.isArray(readyIds)) {
            session.introReadyIds = new Set(readyIds.map((id) => String(id)));
          }
        },
        onStartAt: (startAt) => {
          if ((session.phase === 'intro' || session.phase === 'countdown')
            && typeof startAt === 'number') {
            session.netStartAt = startAt;
          }
        },
        onMatchDone: () => {
          if (session.phase === 'results' || session.phase === 'finale') {
            finishSession(session, session.resultsData);
          }
        },
        onSkipFinale: () => {
          if (session.phase === 'finale') {
            enterResultsPhase(session);
          }
        },
      })) {
        session.netCleanups.push(cleanup);
      }
    }

    session.menu = createMatchMenu(app, {
      onLeave: () => {
        // Tell the host at once so the avatar can follow the game's
        // onLeave (bot takeover or removal) instead of standing idle.
        if (netSetup && !netSetup.isHost && session.isParticipant) {
          const room = netSetup.room;
          if (room && typeof room.sendToHost === 'function') {
            room.sendToHost('matchLeave', { playerId: myId });
          } else if (room && typeof room.send === 'function' && netSetup.hostId) {
            room.send('matchLeave', { playerId: myId }, netSetup.hostId);
          }
        }
        finishSession(session, null, { left: true });
      },
    });
    session.offMenu = input.onMenu(() => toggleMenu(session));

    attachPointerLockMenu(session);
    startSession3d(session, renderContext(session));

    session.onSkipKey = (event) => {
      // Space skips the intro/countdown, the finale and the results
      // card (never play: there it is the jump button). Held-key
      // repeats are ignored so a held jump cannot skip the next card.
      if (session.destroyed || session.done
        || (session.menu && session.menu.isOpen)
        || !event || event.code !== 'Space' || event.repeat) {
        return;
      }
      if (session.phase === 'intro' || session.phase === 'countdown') {
        skipFromIntro(session);
      } else if (session.phase === 'finale' || session.phase === 'results') {
        continueFromResults(session);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', session.onSkipKey);
    }

    session.onSkipClick = () => {
      if (session.destroyed || session.done
        || (session.menu && session.menu.isOpen)) {
        return;
      }
      if (session.phase === 'intro' || session.phase === 'countdown') {
        skipFromIntro(session);
      } else if (session.phase === 'finale' || session.phase === 'results') {
        continueFromResults(session);
      }
    };
    if (app.canvas && typeof app.canvas.addEventListener === 'function') {
      app.canvas.addEventListener('mousedown', session.onSkipClick);
    }

    const renderFrame = (alpha, frameSeconds) => {
      if (session.destroyed || session.done) {
        return;
      }
      session.lastFrameSeconds = frameSeconds;
      renderer.update(frameSeconds);
      session.hud.update(frameSeconds);
      advancePhase(session, frameSeconds);
      if (session.destroyed || session.done) {
        return;
      }

      // Clients render the host's interpolated snapshots (falling back to
      // the local setup view until the first snapshot arrives); the host
      // and offline play interpolate between the previous and current
      // step views with the loop alpha, so motion is smooth at any
      // refresh rate instead of jumping at the 60 Hz step rate.
      const view = netSetup && !netSetup.isHost
        ? (netSetup.sync.getView() || simulation.view())
        : interpolatedView(session, alpha);
      const context = renderContext(session);

      renderer.begin();
      if (session.is3d) {
        // The 2D canvas is transparent this frame; the game's 3D scene
        // shows through underneath its 2D HUD drawing.
        clear2dFor3d(renderer);
      }
      if (typeof game.render === 'function') {
        game.render(renderer, view, context);
      }
      if (session.is3d && session.layer3d && session.layer3d.r3d) {
        // After the game has posed its scene, draw 3D first; the 2D
        // effects and overlay below still paint on top of it.
        session.layer3d.r3d.render();
      }
      renderer.drawEffects();
      renderer.screenSpace(() => drawPhaseOverlay(session, renderer, view));
      renderer.end();
    };

    session.loop = createLoop({
      step() {
        // Sample the human input every tick so quick taps between frames
        // are never lost, even while intro and countdown run.
        const converted = rawToTickInput(input.read(), session.lastPresses);
        session.lastPresses = converted.presses;
        converted.input.viewTick = localViewTick(session);
        session.currentInput = session.isParticipant ? converted.input : null;
        if (session.destroyed || session.phase !== 'play') {
          return;
        }
        if (netSetup && !netSetup.isHost) {
          // Clients never step the simulation: upload input (client sync
          // throttles the sends and replays unacked inputs for prediction
          // when the game provides predictSelf) and play due effects.
          if (session.isParticipant) {
            const rawInput = input.read();
            prepareLocalInput(session, rawInput, netSetup.sync.getView() || simulation.view());
            netSetup.sync.sendInput(rawInput);
          }
          processGameEvents(session, renderer, netSetup.sync.drainEvents());
          return;
        }
        if (netSetup) {
          // Host: feed the local raw input to host sync and step with the
          // tick inputs it built from every player, bots included by the sim.
          if (session.isParticipant) {
            const rawInput = input.read();
            prepareLocalInput(session, rawInput, simulation.view());
            netSetup.sync.receiveInput(myId, rawInput);
          }
          const netInputs = applyLeftPlayers(session, netSetup.sync.getInputs());
          noteViewBeforeStep(session);
          simulation.step(netInputs);
          noteViewAfterStep(session);
          netSetup.sync.tick();
          processGameEvents(
            session,
            renderer,
            netSetup.capturedEvents.splice(0, netSetup.capturedEvents.length),
          );
        } else {
          const humanInputs = {};
          if (myId) {
            prepareLocalInput(session, converted.input, simulation.view());
            humanInputs[myId] = converted.input;
          }
          noteViewBeforeStep(session);
          simulation.step(humanInputs);
          noteViewAfterStep(session);
          processGameEvents(session, renderer, simulation.drainEvents());
        }
        if (session.phase === 'play' && simulation.isOver()) {
          let results = simulation.results();
          if (netSetup) {
            results = rankLeaversLast(results, session.leftOrder);
          }
          if (gameHasOwnFinale(game, session.currView)) {
            // The game already ran its settle and reveal in its own
            // simulation; only the short results card (or, in an
            // Olympiad, the standings) follows.
            session.resultsData = results;
            if (netSetup) {
              netSetup.sync.sendResults(session.resultsData);
            }
            enterResultsPhase(session);
          } else {
            // No finale of its own yet: flag the results so online
            // clients run the same generic finale, then present it.
            const flagged = { ...results, finale: 'generic' };
            if (netSetup) {
              netSetup.sync.sendResults(flagged);
            }
            enterFinalePhase(session, flagged);
          }
        }
      },
      render: renderFrame,
    });

    // Start once the fonts are ready and draw the opening frames straight
    // away, so the first paint already shows the intro card (or the arena
    // when skipping it) instead of a blank canvas.
    loadFonts().then(() => {
      if (session.destroyed || session.done) {
        return;
      }
      for (let frame = 0; frame < 15; frame += 1) {
        renderFrame(0, 1 / 60);
      }
      if (!session.destroyed && !session.done) {
        session.loop.start();
      }
    }).catch(() => {});
  },

  /**
   * Destroy the active match session, if any.
   * @returns {void}
   */
  exit() {
    if (activeSession) {
      teardownSession(activeSession);
    }
  },
};

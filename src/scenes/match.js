import { createRenderer } from '../gfx/renderer.js';
import { loadFonts } from '../gfx/text.js';
import { createInput } from '../engine/input.js';
import { rawToTickInput } from '../engine/input-state.js';
import { createSimulation } from '../engine/sim.js';
import { createLoop } from '../engine/loop.js';
import { clamp, ease } from '../engine/math.js';
import { createHud } from '../match/hud.js';
import {
  drawIntro, drawCountdown, drawResults, countdownStep, COUNTDOWN_SECONDS,
} from '../match/cards.js';
import { createMatchMenu } from './match-menu.js';
import {
  copyParticipants, copyTeams, playSound, renderContext, resultSound,
} from './match-helpers.js';
import { sfx } from '../audio/sfx.js';

const INTRO_SECONDS = 5;
const RESULTS_SECONDS = 6;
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
  session.menu.toggle();
}

/**
 * Finish the match: tear the session down, then report the outcome. The
 * outcome is the results object, or null when the player left early.
 * @param {object} session - The match session.
 * @param {object|null} result - The results to report.
 * @returns {void}
 */
function finishSession(session, result) {
  if (session.destroyed || session.done) {
    return;
  }
  session.done = true;
  const onDone = session.onDone;
  teardownSession(session);
  if (typeof onDone === 'function') {
    onDone(result);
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
  if (session.offMenu) {
    session.offMenu();
    session.offMenu = null;
  }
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

  if (session.phase === 'intro' && session.phaseTime >= INTRO_SECONDS) {
    startCountdown(session);
  } else if (session.phase === 'countdown' && session.phaseTime >= COUNTDOWN_SECONDS) {
    startPlay(session);
  } else if (session.phase === 'results' && session.phaseTime >= RESULTS_SECONDS) {
    finishSession(session, session.resultsData);
  }
}

export default {
  /**
   * Start a match: intro card, countdown, play with bots, then results.
   * @param {object} params - Game, mode, participants, teams, seed, settings,
   *   myId and onDone for the round (plus optional skipIntro and sfx for testing).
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
    const input = createInput({
      keyTarget: typeof window !== 'undefined' ? window : undefined,
      pointerTarget: app.canvas,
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
    const localPlayer = participants.find((player) => player.id === myId);
    const isParticipant = Boolean(localPlayer && !localPlayer.isBot);
    // Seed the render input from the first read so frames before the first
    // tick already hand the game a current input (aim in world coordinates,
    // via the camera mapping in createInput above).
    let currentInput = null;
    if (isParticipant && input && typeof input.read === 'function') {
      currentInput = rawToTickInput(input.read(), null).input;
    }
    const sounds = params.sfx && typeof params.sfx.play === 'function' ? params.sfx : sfx;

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
      menu: null,
      phase: params.skipIntro ? 'play' : 'intro',
      phaseTime: 0,
      elapsed: 0,
      lastFrameSeconds: 0,
      lastPresses: null,
      countdownSoundsPlayed: 0,
      resultsSoundPlayed: false,
      resultsData: null,
      done: false,
      destroyed: false,
      onSkipKey: null,
      onSkipClick: null,
    };
    activeSession = session;

    session.menu = createMatchMenu(app, {
      onLeave: () => finishSession(session, null),
    });
    session.offMenu = input.onMenu(() => toggleMenu(session));

    session.onSkipKey = (event) => {
      if (session.destroyed || session.done || (session.menu && session.menu.isOpen)
        || !event || event.code !== 'Space') {
        return;
      }
      if (session.phase === 'intro') {
        startCountdown(session);
      } else if (session.phase === 'results') {
        finishSession(session, session.resultsData);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', session.onSkipKey);
    }

    session.onSkipClick = () => {
      if (session.destroyed || session.done || (session.menu && session.menu.isOpen)) {
        return;
      }
      if (session.phase === 'intro') {
        startCountdown(session);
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

      const view = simulation.view();
      const context = renderContext(session);

      renderer.begin();
      if (typeof game.render === 'function') {
        game.render(renderer, view, context);
      }
      renderer.drawEffects();
      renderer.screenSpace(() => {
        if (session.phase === 'intro') {
          drawIntro(renderer, {
            game,
            mode,
            participants,
            teams,
            time: session.elapsed,
            alpha: ease.outCubic(clamp(session.phaseTime / 0.25, 0, 1)),
          });
        } else if (session.phase === 'countdown') {
          const stepInfo = countdownStep(session.phaseTime);
          drawCountdown(renderer, stepInfo.label, stepInfo.progress);
        } else if (session.phase === 'results') {
          drawResults(renderer, {
            results: session.resultsData,
            participants,
            teams,
            mode,
            time: session.elapsed,
            alpha: ease.outCubic(clamp(session.phaseTime / 0.25, 0, 1)),
          });
        } else {
          session.hud.draw(renderer, view, {
            players: participants,
            teams,
            mode,
            myId,
            ownTimer: Boolean(game && game.ownTimer),
            showScoreboard: Boolean(input.scoreboard),
          });
        }
      });
      renderer.end();
    };

    session.loop = createLoop({
      step() {
        // Sample the human input every tick so quick taps between frames
        // are never lost, even while intro and countdown run.
        const converted = rawToTickInput(input.read(), session.lastPresses);
        session.lastPresses = converted.presses;
        session.currentInput = session.isParticipant ? converted.input : null;
        if (session.destroyed || session.phase !== 'play') {
          return;
        }
        const humanInputs = {};
        if (myId) {
          humanInputs[myId] = converted.input;
        }
        simulation.step(humanInputs);
        const events = simulation.drainEvents();
        if (typeof game.onEvent === 'function' && events.length > 0) {
          const eventContext = renderContext(session);
          eventContext.dt = 1 / 60;
          for (const event of events) {
            game.onEvent(renderer, event, eventContext);
          }
        }
        for (const event of events) {
          if (event.type === 'feed' && event.data && typeof event.data.text === 'string') {
            session.hud.push(event.data.text);
          }
        }
        if (session.phase === 'play' && simulation.isOver()) {
          session.resultsData = simulation.results();
          session.phase = 'results';
          session.phaseTime = 0;
          if (!session.resultsSoundPlayed) {
            session.resultsSoundPlayed = true;
            const sound = resultSound(session, session.resultsData);
            if (sound) {
              playSound(session, sound);
            }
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

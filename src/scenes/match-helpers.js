// Helpers for the match scene in match.js: copying caller data, building
// the render context and choosing sounds. Kept in their own file so the
// scene itself stays readable.

import {
  COUNTDOWN_SECONDS, drawCountdown, drawIntro, drawResults, countdownStep,
} from '../match/cards.js';
import { drawGenericFinale, genericFinaleState } from '../gfx/finale.js';
import { INTRO_MAX_SECONDS, progressFraction } from '../match/transitions.js';
import { clamp, ease } from '../engine/math.js';
import { deepClone, interpolateViews } from '../net/interp.js';

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Remember the host/offline view from before a simulation step, for
 * interpolation. Views are deep copies because a game's view may
 * reference the live state, which the step then mutates.
 * @param {object} session - An object with simulation, prevView and currView.
 * @returns {void}
 */
export function noteViewBeforeStep(session) {
  if (!session || !session.simulation) {
    return;
  }
  session.prevView = session.currView || deepClone(session.simulation.view());
}

/**
 * Remember the host/offline view from after a simulation step, for
 * interpolation (see noteViewBeforeStep).
 * @param {object} session - An object with simulation, prevView and currView.
 * @returns {void}
 */
export function noteViewAfterStep(session) {
  if (!session || !session.simulation) {
    return;
  }
  session.currView = deepClone(session.simulation.view());
}

/**
 * The view to render on the host or offline: the previous and current
 * step views interpolated with the loop's alpha over the game's entity
 * arrays, so motion stays smooth at any refresh rate. Before the first
 * captured step this is the live simulation view as it is.
 * @param {object} session - An object with simulation, game, prevView and currView.
 * @param {number} alpha - The loop interpolation fraction, 0 to 1.
 * @returns {object} The view to draw.
 */
export function interpolatedView(session, alpha) {
  if (!session || !session.simulation) {
    return null;
  }
  if (!session.currView) {
    return session.simulation.view();
  }
  return interpolateViews(
    session.prevView,
    session.currView,
    alpha,
    (session.game && session.game.entities) || [],
  );
}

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
 * The clock handed to games: the synced host clock online, the local
 * performance clock offline. Rhythm games (localJudge) need it to judge
 * presses against the shared song start on their own machine.
 * @param {object} session - The match session.
 * @returns {{hostNow: Function}} A milliseconds clock on the host basis.
 */
export function sessionClock(session) {
  if (session && session.netSetup && session.netSetup.clock
    && typeof session.netSetup.clock.hostNow === 'function') {
    return session.netSetup.clock;
  }
  return {
    hostNow: () => (typeof performance !== 'undefined' ? performance.now() : 0),
  };
}

/**
 * Build the render context handed to a game's render and onEvent.
 * @param {object} session - The match session.
 * @returns {object} The render context, with the local player's current
 *   tick input (aim in world coordinates), or null when not playing.
 */
export function renderContext(session) {
  // Online clients never step their local simulation, so its clock sits
  // at zero forever. Handing that to games froze every render-clock
  // animation on clients and, worse, never expired their time-based
  // trails: dash ghosts and ball trails keyed on ctx.time accumulated
  // as permanent smudges behind moving players. The snapshot tick the
  // client is interpolating around is the same clock the host simulated
  // on, so use it for the render time instead.
  let time = session.simulation ? session.simulation.time : 0;
  const net = session.netSetup;
  if (net && !net.isHost && net.sync && typeof net.sync.getViewTick === 'function') {
    const viewTick = net.sync.getViewTick();
    if (typeof viewTick === 'number' && Number.isFinite(viewTick)) {
      time = viewTick * (1 / 60);
    }
  }
  return {
    time,
    dt: session.lastFrameSeconds,
    myId: session.myId,
    mode: session.mode,
    players: session.participants,
    teams: session.teams,
    input: session.isParticipant ? session.currentInput : null,
    clock: sessionClock(session),
    startAt: session.netSetup ? session.netSetup.startAt : null,
    settings: session.settings || {},
  };
}

/**
 * Let a local-judgment game stamp its freshly judged hits (and held lanes)
 * onto the local player's input for this tick, before it is uploaded or
 * stepped. Games without `localJudge` are untouched. The game hook is
 * cosmetic for the frame loop: a throwing hook loses one tick of hits,
 * never the match.
 * @param {object} session - The match session.
 * @param {object} input - The tick or raw input being sent this tick.
 * @param {object} view - The current view (host/offline) or last snapshot.
 * @returns {object} The input, with hits attached when the game adds them.
 */
export function prepareLocalInput(session, input, view) {
  const game = session && session.game;
  if (!game || game.localJudge !== true || typeof game.prepareLocalInput !== 'function' || !input) {
    return input;
  }
  try {
    const prepared = game.prepareLocalInput(input, {
      clock: sessionClock(session),
      myId: session.myId,
      mode: session.mode,
      players: session.participants,
      teams: session.teams,
      settings: session.settings || {},
      view,
      time: session.simulation ? session.simulation.time : 0,
    });
    return prepared || input;
  } catch (error) {
    console.warn('Game prepareLocalInput failed:', error);
    return input;
  }
}

/**
 * The view tick for the local human this tick: the interpolation render
 * tick for an online client, the current simulation tick everywhere else
 * (offline and host-local play look at the live state).
 * @param {object} session - The match session.
 * @returns {number} The local view tick.
 */
export function localViewTick(session) {
  const net = session.netSetup;
  if (net && !net.isHost && net.sync && typeof net.sync.getViewTick === 'function') {
    const viewTick = net.sync.getViewTick();
    if (typeof viewTick === 'number' && Number.isFinite(viewTick)) {
      return viewTick;
    }
  }
  return session.simulation ? session.simulation.tick : 0;
}

/**
 * Release pointer lock when the session holds it (results, teardown), so
 * DOM buttons and the next scene are clickable again. Releasing during
 * the results phase does not open the menu: the lock-change handler only
 * pauses out of live play.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function releasePointerLock(session) {
  if (!session || !session.input || !session.input.locked) {
    return;
  }
  const doc = typeof document !== 'undefined' ? document : null;
  if (doc && typeof doc.exitPointerLock === 'function') {
    doc.exitPointerLock();
  }
}

/**
 * Whether the first-person "Click to play" prompt should be showing: a
 * participant in a first-person game whose pointer is not locked, while
 * the Esc menu is closed and the match is before the results.
 * @param {object} session - The match session.
 * @returns {boolean} True when the prompt belongs on screen.
 */
export function needsClickToPlay(session) {
  if (!session || !session.firstPerson || !session.isParticipant || !session.input) {
    return false;
  }
  if (session.menu && session.menu.isOpen) {
    return false;
  }
  if (!['intro', 'countdown', 'play'].includes(session.phase)) {
    return false;
  }
  return !session.input.locked;
}

/**
 * Draw the first-person "Click to play" prompt near the bottom center:
 * clicking the canvas requests pointer lock in the input reader.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawClickToPlay(r) {
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const panelWidth = 560;
  const panelHeight = 118;
  const panelX = centreX - panelWidth / 2;
  const panelY = rect.y + rect.h - 196;
  r.shape.roundRect(panelX, panelY, panelWidth, panelHeight, 16, {
    fill: r.palette.surface,
    outline: null,
    width: 0,
    alpha: 0.94,
  });
  r.text('Click to play', centreX, panelY + 40, {
    font: 'display',
    size: 44,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.accent,
  });
  r.text('Click the arena to grab the mouse. Esc opens the menu.', centreX, panelY + 86, {
    size: 24,
    align: 'center',
    baseline: 'middle',
    color: r.palette.textMuted,
    maxWidth: panelWidth - 64,
  });
}

/**
 * Play one-shot game events on the local screen: effects through the
 * game's `onEvent`, and feed lines into the HUD.
 * @param {object} session - The match session.
 * @param {object} renderer - The renderer drawing kit.
 * @param {Array<object>} events - Events drained from the simulation or sync.
 * @returns {void}
 */
export function processGameEvents(session, renderer, events) {
  if (!session || !Array.isArray(events) || events.length === 0) {
    return;
  }
  const game = session.game;
  if (game && typeof game.onEvent === 'function') {
    const eventContext = renderContext(session);
    eventContext.dt = 1 / 60;
    for (const event of events) {
      // Event handlers are cosmetic (effects and sound): one throwing must
      // never escape into the loop step and freeze the match.
      try {
        game.onEvent(renderer, event, eventContext);
      } catch (error) {
        console.warn('Game onEvent failed:', error);
      }
    }
  }
  for (const event of events) {
    if (event.type === 'feed' && event.data && typeof event.data.text === 'string'
      && session.hud) {
      session.hud.push(event.data.text);
    }
  }
}

/**
 * Move a session into the framework's generic finale phase: the ending
 * banner, the last-to-first reveal and the winner moment, drawn over
 * the final frame while the drumroll builds. The results are already
 * known (the host measured them), so the finale only presents them.
 * @param {object} session - The match session.
 * @param {object} results - The final results object.
 * @returns {void}
 */
export function enterFinalePhase(session, results) {
  if (!session || session.destroyed || session.done) {
    return;
  }
  session.resultsData = results;
  session.phase = 'finale';
  session.phaseTime = 0;
  session.finaleRevealsPlayed = 0;
  session.finaleHitPlayed = false;
  releasePointerLock(session);
  playSound(session, 'drumroll');
}

/**
 * Move a session into the (short) framework results card, playing the
 * win or lose sound for the local player once. In an Olympiad the card
 * is skipped: the phase still starts (and the sound plays), and the
 * phase timer ends the session on the next frame.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function enterResultsPhase(session) {
  if (!session || session.destroyed || session.done) {
    return;
  }
  session.phase = 'results';
  session.phaseTime = 0;
  releasePointerLock(session);
  if (!session.resultsSoundPlayed) {
    session.resultsSoundPlayed = true;
    const sound = resultSound(session, session.resultsData);
    if (sound) {
      playSound(session, sound);
    }
  }
}

/**
 * Play the generic finale's tick and reveal-hit cues as its reveal
 * crosses them. Call once per frame while the finale phase runs.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function updateFinaleSounds(session) {
  if (!session || session.phase !== 'finale') {
    return;
  }
  const results = session.resultsData || {};
  const teamMode = session.mode === 'teams' && Array.isArray(results.teamRanking)
    && results.teamRanking.length > 0;
  const groups = teamMode ? results.teamRanking : (results.ranking || []);
  const state = genericFinaleState(session.phaseTime, Math.max(1, groups.length));
  const played = session.finaleRevealsPlayed || 0;
  if (state.revealedCount > played) {
    session.finaleRevealsPlayed = state.revealedCount;
    // The winning reveal gets the hit below, not a tick.
    if (!state.winnerVisible) {
      playSound(session, 'tick');
    }
  }
  if (state.winnerVisible && !session.finaleHitPlayed) {
    session.finaleHitPlayed = true;
    playSound(session, 'revealHit');
  }
}

/**
 * Draw the host-left card over the last view a client received.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawHostLeft(r) {
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: r.palette.ink,
    outline: null,
    width: 0,
    alpha: 0.62,
  });
  r.text('The host left. Back to the lobby.', rect.x + rect.w / 2, rect.y + rect.h / 2, {
    size: 56,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.text,
    maxWidth: rect.w - 240,
  });
}

/**
 * Draw the screen-space overlay for the session's current phase: intro
 * card, countdown, results, host-left card, or the play HUD.
 * @param {object} session - The match session.
 * @param {object} renderer - The renderer drawing kit.
 * @param {object} view - The view being rendered behind the overlay.
 * @returns {void}
 */
export function drawPhaseOverlay(session, renderer, view) {
  const { game, mode, participants, teams, myId } = session;
  if (session.phase === 'host-left') {
    drawHostLeft(renderer);
  } else if (session.phase === 'intro') {
    // Fraction of the intro maximum already waited, for the countdown
    // bar: locally the phase clock, online the time until the shared
    // intro deadline (startAt minus the countdown).
    let introLeft = INTRO_MAX_SECONDS - session.phaseTime;
    if (session.netSetup && typeof session.netStartAt === 'number'
      && session.netSetup.clock && typeof session.netSetup.clock.hostNow === 'function') {
      const introEndsAt = session.netStartAt - COUNTDOWN_SECONDS * 1000;
      introLeft = clamp((introEndsAt - session.netSetup.clock.hostNow()) / 1000, 0, INTRO_MAX_SECONDS);
    }
    const introProgress = progressFraction(INTRO_MAX_SECONDS - introLeft, INTRO_MAX_SECONDS);
    const secondsText = `${Math.max(0, Math.ceil(introLeft))}s`;
    const iAmReady = session.introReadyIds instanceof Set
      && session.introReadyIds.has(String(myId));
    let hintText;
    if (!session.netSetup) {
      hintText = `Press Space or click when ready · starts in ${secondsText}`;
    } else if (!session.isParticipant) {
      hintText = `Waiting for the players · starts in ${secondsText}`;
    } else if (iAmReady) {
      hintText = `You are ready · starts in ${secondsText}`;
    } else {
      hintText = `Press Space or click when ready · starts in ${secondsText}`;
    }
    drawIntro(renderer, {
      game,
      mode,
      participants,
      teams,
      time: session.elapsed,
      alpha: ease.outCubic(clamp(session.phaseTime / 0.25, 0, 1)),
      readyIds: session.introReadyIds,
      introProgress,
      hintText,
    });
    // A game may add its own extras on the intro card (for example a
    // rhythm game's audio-offset calibration hint and screen).
    if (game && typeof game.drawIntroExtra === 'function') {
      try {
        game.drawIntroExtra(renderer, {
          time: session.elapsed,
          phaseTime: session.phaseTime,
          myId,
          mode,
          players: participants,
          teams,
          clock: sessionClock(session),
          input: session.isParticipant ? session.currentInput : null,
        });
      } catch (error) {
        console.warn('Game drawIntroExtra failed:', error);
      }
    }
  } else if (session.phase === 'countdown') {
    const stepInfo = countdownStep(session.phaseTime);
    drawCountdown(renderer, stepInfo.label, stepInfo.progress);
  } else if (session.phase === 'finale') {
    drawGenericFinale(renderer, {
      results: session.resultsData,
      participants,
      teams,
      mode,
      elapsed: session.phaseTime,
      time: session.elapsed,
    });
  } else if (session.phase === 'results') {
    drawResults(renderer, {
      results: session.resultsData,
      participants,
      teams,
      mode,
      time: session.elapsed,
      alpha: ease.outCubic(clamp(session.phaseTime / 0.25, 0, 1)),
      progress: progressFraction(session.phaseTime, session.resultsSeconds),
      hintText: session.continuePressed
        ? 'Waiting for the host to continue.'
        : undefined,
    });
  } else {
    session.hud.draw(renderer, view, {
      players: participants,
      teams,
      mode,
      myId,
      ownTimer: Boolean(game && game.ownTimer),
      showScoreboard: Boolean(session.input && session.input.scoreboard),
    });
  }
  if (needsClickToPlay(session)) {
    drawClickToPlay(renderer);
  }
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

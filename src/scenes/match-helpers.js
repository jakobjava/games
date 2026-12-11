// Helpers for the match scene in match.js: copying caller data, building
// the render context and choosing sounds. Kept in their own file so the
// scene itself stays readable.

import { drawCountdown, drawIntro, drawResults, countdownStep } from '../match/cards.js';
import { clamp, ease } from '../engine/math.js';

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
  const panelWidth = 560;
  const panelHeight = 118;
  const panelX = (r.width - panelWidth) / 2;
  const panelY = r.height - 196;
  r.shape.roundRect(panelX, panelY, panelWidth, panelHeight, 16, {
    fill: r.palette.surface,
    outline: null,
    width: 0,
    alpha: 0.94,
  });
  r.text('Click to play', r.width / 2, panelY + 40, {
    font: 'display',
    size: 44,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.accent,
  });
  r.text('Click the arena to grab the mouse. Esc opens the menu.', r.width / 2, panelY + 86, {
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
 * Draw the host-left card over the last view a client received.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawHostLeft(r) {
  r.shape.rect(0, 0, r.width, r.height, {
    fill: r.palette.ink,
    outline: null,
    width: 0,
    alpha: 0.62,
  });
  r.text('The host left. Back to the lobby.', r.width / 2, r.height / 2, {
    size: 56,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.text,
    maxWidth: r.width - 240,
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

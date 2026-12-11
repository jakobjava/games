// Bots-only preview page for any game, used for screenshots and quick
// visual checks. URL parameters:
//   ?game=<id>&bots=8&mode=ffa&seed=1&t=0&me=0
// All participants are bots with mixed difficulties. `t` fast-forwards the
// simulation (without rendering) before the first frame, so a screenshot
// can show a later moment. `me` (a slot number) treats that participant as
// the local player for rendering only, so local-only marks such as the
// shared "you" marker show up. Extra game settings can be passed as
// `course`, `holes` and `map` when the game defines them. For 3D games the
// WebGL layer is created like the match scene does, and `camera=first`
// follows the first bot (or the `me` slot) in first person instead of the
// default spectator view; `camera=overview` lets a 3D game pose a high
// oblique overview camera over its whole course when it exposes
// overviewCamera(r3d, view).

import { botNames } from '../src/bots/names.js';
import { createLoop } from '../src/engine/loop.js';
import { createSimulation } from '../src/engine/sim.js';
import { games } from '../games/registry.js';
import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { create3dLayer, clear2dFor3d } from '../src/scenes/match-3d.js';
import {
  interpolatedView, noteViewAfterStep, noteViewBeforeStep,
} from '../src/scenes/match-helpers.js';

const DIFFICULTIES = ['easy', 'normal', 'hard'];
const STEP_SECONDS = 1 / 60;

/**
 * Read an integer URL parameter with clamping.
 * @param {object} params - The URL search parameters.
 * @param {string} key - The parameter name.
 * @param {number} fallback - The value when missing or invalid.
 * @param {number} min - The smallest allowed value.
 * @param {number} max - The largest allowed value.
 * @returns {number} The clamped integer value.
 */
function intParam(params, key, fallback, min, max) {
  const raw = Number.parseInt(params.get(key), 10);
  const value = Number.isFinite(raw) ? raw : fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Read a non-negative float URL parameter.
 * @param {object} params - The URL search parameters.
 * @param {string} key - The parameter name.
 * @param {number} fallback - The value when missing or invalid.
 * @returns {number} The parsed value.
 */
function floatParam(params, key, fallback) {
  const raw = Number.parseFloat(params.get(key));
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

/**
 * Build the bot participants for the preview.
 * @param {number} count - How many participants.
 * @param {string} mode - The game mode.
 * @returns {{players: Array, teams: Array}} The participants and teams.
 */
function buildParticipants(count, mode) {
  const names = botNames(count);
  const players = [];
  for (let index = 0; index < count; index += 1) {
    players.push({
      id: `p${index + 1}`,
      name: names[index],
      slot: index,
      team: mode === 'teams' ? `t${index % 2}` : null,
      isBot: true,
      difficulty: DIFFICULTIES[index % DIFFICULTIES.length],
    });
  }
  let teams = [];
  if (mode === 'teams') {
    teams = [0, 1].map((index) => ({
      id: `t${index}`,
      name: `Team ${index + 1}`,
      colorIndex: index,
      members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
    }));
  }
  return { players, teams };
}

/**
 * Boot the preview for the game named in the URL.
 * @returns {Promise<void>} Resolves once the loop is running.
 */
async function main() {
  const params = new URLSearchParams(window.location.search);
  const canvas = document.getElementById('game');
  const renderer = createRenderer(canvas);
  // Start the fonts loading right away, before the fast-forward below
  // blocks the main thread, so they are ready for (nearly) the first frame.
  loadFonts();

  const gameId = params.get('game') || 'golf';
  const entry = games.find((candidate) => candidate.id === gameId);
  if (!entry) {
    renderer.begin();
    renderer.text(`Unknown game "${gameId}"`, 960, 540, {
      size: 56, font: 'display', align: 'center', baseline: 'middle',
    });
    renderer.end();
    return;
  }

  const game = (await entry.load()).default;
  const modes = Array.isArray(game.modes) && game.modes.length > 0 ? game.modes : ['ffa'];
  const requestedMode = params.get('mode');
  const mode = modes.includes(requestedMode) ? requestedMode : modes[0];

  const playerMin = game.players && game.players.min ? game.players.min : 1;
  const playerMax = game.players && game.players.max ? game.players.max : 8;
  const botCount = intParam(params, 'bots', playerMax, playerMin, playerMax);
  const seed = intParam(params, 'seed', 1, -1000000000, 1000000000);
  const fastForwardSeconds = floatParam(params, 't', 0);

  const settings = {};
  if (params.has('course')) settings.course = params.get('course');
  if (params.has('map')) settings.map = params.get('map');
  if (params.has('holes')) {
    const holes = Number.parseInt(params.get('holes'), 10);
    if (Number.isFinite(holes)) settings.holes = holes;
  }

  const is3d = game.dimension === '3d';
  const layer3d = is3d ? create3dLayer(canvas) : null;
  if (layer3d) {
    renderer.r3d = layer3d.r3d;
  }

  const { players, teams } = buildParticipants(botCount, mode);
  const simulation = createSimulation(game, { players, teams, mode, seed, settings });
  const cameraMode = params.get('camera');
  // `me` names a slot to treat as the local player for rendering. The
  // participant still plays as a bot; only `myId` changes.
  const meSlot = intParam(params, 'me', -1, -1, botCount - 1);
  let myId = null;
  if (meSlot >= 0 && players[meSlot]) myId = players[meSlot].id;
  else if (cameraMode === 'first' && players.length > 0) myId = players[0].id;
  const renderCtx = {
    time: 0,
    dt: STEP_SECONDS,
    myId,
    mode,
    players,
    teams,
    input: null,
  };

  const ffSteps = Math.round(fastForwardSeconds * 60);
  for (let step = 0; step < ffSteps; step += 1) {
    if (simulation.isOver()) break;
    simulation.step({});
  }
  simulation.drainEvents();
  // Seed the interpolation views (like the match scene) so rendering
  // blends the previous and current step views with the loop alpha.
  const viewSession = { simulation, game, prevView: null, currView: null };
  noteViewAfterStep(viewSession);
  if (is3d && renderer.r3d && typeof game.setup3d === 'function') {
    game.setup3d(renderer.r3d, renderCtx);
  }

  const loop = createLoop({
    stepRate: 60,
    step: () => {
      if (!simulation.isOver()) {
        noteViewBeforeStep(viewSession);
        simulation.step({});
        noteViewAfterStep(viewSession);
      }
      renderCtx.time = simulation.time;
      const events = simulation.drainEvents();
      if (typeof game.onEvent === 'function') {
        for (const event of events) game.onEvent(renderer, event, renderCtx);
      }
    },
    render: (alpha, frameSeconds) => {
      renderCtx.time = simulation.time;
      renderCtx.dt = STEP_SECONDS;
      renderer.begin();
      if (is3d) {
        clear2dFor3d(renderer);
      }
      const view = interpolatedView(viewSession, alpha);
      game.render(renderer, view, renderCtx);
      // camera=overview: let the game pose its high course camera (3D
      // games may expose overviewCamera(r3d, view)) after its own render.
      if (cameraMode === 'overview' && layer3d && layer3d.r3d
        && typeof game.overviewCamera === 'function') {
        game.overviewCamera(layer3d.r3d, view);
      }
      if (layer3d && layer3d.r3d) {
        layer3d.r3d.render();
      }
      renderer.drawEffects();
      renderer.end();
      renderer.update(frameSeconds);
    },
  });

  loop.start();
}

main();

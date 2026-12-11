// Bots-only preview page for screenshots and quick checks.
// URL: ?game=<id>&bots=8&mode=ffa&seed=1&t=0
// t fast-forwards the simulation (without rendering) before the first
// frame, so later moments can be captured directly.

import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { createSimulation } from '../src/engine/sim.js';
import { createLoop } from '../src/engine/loop.js';
import { botNames } from '../src/bots/names.js';
import { games } from '../games/registry.js';

const DIFFICULTIES = ['easy', 'normal', 'hard'];

/**
 * Read a bounded integer parameter from the query string.
 * @param {URLSearchParams} params - The query parameters.
 * @param {string} key - The parameter name.
 * @param {number} fallback - Fallback when missing or invalid.
 * @param {number} min - The smallest allowed value.
 * @param {number} max - The largest allowed value.
 * @returns {number} The clamped integer value.
 */
function intParam(params, key, fallback, min, max) {
  const raw = params.get(key);
  const parsed = raw === null ? NaN : Number.parseInt(raw, 10);
  const value = Number.isFinite(parsed) ? parsed : fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Build the preview participants: all bots with mixed difficulties.
 * @param {number} count - How many bots to create.
 * @param {string} mode - The game mode.
 * @returns {{players: Array<object>, teams: Array<object>}} The participants.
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
  if (mode === 'teams' && count >= 2) {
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
 * Collect default settings declared by the game module.
 * @param {object} game - The game module.
 * @returns {object} The settings object.
 */
function defaultSettings(game) {
  const settings = {};
  for (const setting of game.settings || []) {
    if (setting && setting.key !== undefined && setting.default !== undefined) {
      settings[setting.key] = setting.default;
    }
  }
  return settings;
}

/**
 * Load the requested game and start the preview loop.
 * @returns {Promise<void>} Resolves once the loop is running.
 */
async function start() {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('game') || 'brawl';
  const entry = games.find((candidate) => candidate.id === gameId) || games[0];
  const loaded = await entry.load();
  const game = loaded.default || loaded;

  const mode = params.get('mode') === 'teams' && (game.modes || []).includes('teams') ? 'teams' : 'ffa';
  const bots = intParam(params, 'bots', 8, 1, 8);
  const seed = intParam(params, 'seed', 1, -1000000000, 1000000000);
  const tRaw = params.get('t');
  const tParsed = tRaw === null ? NaN : Number.parseFloat(tRaw);
  const fastForward = Number.isFinite(tParsed) ? Math.min(3600, Math.max(0, tParsed)) : 0;

  const { players, teams } = buildParticipants(bots, mode);
  const simulation = createSimulation(game, {
    players,
    teams,
    mode,
    seed,
    settings: defaultSettings(game),
  });

  const canvas = document.getElementById('game');
  const renderer = createRenderer(canvas);

  /**
   * Build the render context for the game renderer.
   * @param {number} dt - The frame time in seconds.
   * @returns {object} The render context.
   */
  function renderContext(dt) {
    return {
      time: simulation.time,
      dt,
      myId: null,
      mode,
      players,
      teams,
      input: null,
    };
  }

  // Fast-forward without rendering; events from those ticks are discarded.
  const ticks = Math.round(fastForward * 60);
  for (let i = 0; i < ticks; i += 1) {
    if (simulation.isOver()) {
      break;
    }
    simulation.step({});
  }
  simulation.drainEvents();

  const loop = createLoop({
    step: () => {
      if (simulation.isOver()) {
        simulation.drainEvents();
        return;
      }
      simulation.step({});
      const events = simulation.drainEvents();
      if (typeof game.onEvent === 'function') {
        for (const event of events) {
          game.onEvent(renderer, event, renderContext(1 / 60));
        }
      }
    },
    render: (alpha, frameSeconds) => {
      renderer.begin();
      if (typeof game.render === 'function') {
        game.render(renderer, simulation.view(), renderContext(frameSeconds));
      }
      renderer.drawEffects();
      renderer.end();
      renderer.update(frameSeconds);
    },
  });
  loop.start();
}

loadFonts().then(() => {
  start().catch((error) => {
    console.error(error);
  });
});

// Junk Tower: everyone drops odd objects from a crane onto their own
// tower. The tallest resting tower when the cranes stop wins.

import { botTurn } from './bot.js';
import { onTowerEvent } from './render/effects.js';
import { renderTower } from './render/render.js';
import { isRoundOver, setupRound, stepRound } from './rules.js';
import { computeResults, makeView } from './scoring.js';

export default {
  id: 'tower',
  title: 'Junk Tower',
  tagline: 'Drop junk from cranes and build the tallest tower.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 90,
  kind: 'simple',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'jump', label: 'Drop' },
    { input: 'primary', label: 'Drop' },
    { input: 'secondary', label: 'Rotate' },
    { input: 'ability', label: 'Rotate' },
    { input: 'alt', label: 'Rotate' },
  ],
  showdown: true,
  onLeave: 'bot',
  entities: ['lanes'],
  settings: [],

  /**
   * Set up the round: shared object order and one lane per player.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    return setupRound(ctx);
  },

  /**
   * Advance the round by one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    stepRound(state, inputs, ctx);
  },

  /**
   * Produce one tick of input for a bot player.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context.
   * @returns {object} A partial input with rotate or drop presses.
   */
  bot(state, playerId, ctx) {
    return botTurn(state, playerId, ctx);
  },

  /**
   * The round ends three seconds after the cranes stop.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    void ctx;
    return isRoundOver(state);
  },

  /**
   * Rank everyone by resting tower height, then fewest objects used.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return computeResults(state, ctx);
  },

  /**
   * Build the client snapshot with compact per-lane object packs.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return makeView(state);
  },

  /**
   * Draw lanes, cranes, objects and height lines for one frame.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderTower(r, view, ctx);
  },

  /**
   * React to effect events with sounds, particles and shake.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onTowerEvent(r, event, ctx);
  },
};

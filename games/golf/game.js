// Chaos Golf: everyone putts the same hole at the same time, and balls
// bump into each other. Fewest total strokes wins.

import { botTurn } from './bot.js';
import { onGolfEvent } from './render/effects.js';
import { renderGolf } from './render/render.js';
import { computeResults, makeView } from './scoring.js';
import { isRoundOver, setupRound, stepRound } from './rules.js';

export default {
  id: 'golf',
  title: 'Chaos Golf',
  tagline: 'Everyone putts at once, so every ball is in the way.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 150,
  kind: 'simple',
  dimension: '2d',
  camera: 'fixed',
  controls: [
    { input: 'aim', label: 'Aim' },
    { input: 'primary', label: 'Pull back and release' },
    { input: 'secondary', label: 'Cancel' },
  ],
  showdown: false,
  ownTimer: true,
  onLeave: 'remove',
  entities: ['balls', 'movers', 'windmills'],
  settings: [
    {
      key: 'course', label: 'Course', default: 'random',
      options: [
        { value: 'meadow', label: 'Meadow' },
        { value: 'desert', label: 'Desert' },
        { value: 'glacier', label: 'Glacier' },
        { value: 'random', label: 'Random' },
      ],
    },
    {
      key: 'holes', label: 'Holes', default: 3,
      options: [
        { value: 3, label: '3 holes' },
        { value: 6, label: '6 holes' },
        { value: 9, label: '9 holes' },
      ],
    },
  ],

  /**
   * Set up the round: pick the holes and put every ball on the first tee.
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
   * @returns {object} A partial input with aim and button state.
   */
  bot(state, playerId, ctx) {
    return botTurn(state, playerId, ctx);
  },

  /**
   * The round ends after the last hole's scorecard.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    return isRoundOver(state);
  },

  /**
   * Rank everyone by total strokes (lower is better), with bonus points.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return computeResults(state, ctx);
  },

  /**
   * Build the client snapshot with balls, aiming, strokes and scores.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return makeView(state);
  },

  /**
   * Draw the course, balls and HUD for one frame.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderGolf(r, view, ctx);
  },

  /**
   * React to effect events with small particle bursts.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onGolfEvent(r, event, ctx);
  },
};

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
  roundSeconds: 60,
  kind: 'simple',
  dimension: '2d',
  camera: 'fixed',
  // The game runs its own settle-and-measure finale (see rules.js).
  finale: true,
  // Falling junk reads better with fresher snapshots for clients.
  netRate: 30,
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
  settings: [
    {
      key: 'roundLength', label: 'Round length', default: 60,
      options: [
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
      ],
    },
  ],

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
   * Predict the local lane between snapshots: a rotate press turns
   * the held object right away and a drop press empties the claw on
   * the same frame, instead of waiting for the next snapshot. The
   * host stays authoritative; the falling object itself arrives
   * with the next snapshot a few frames later.
   * @param {object} me - The local player's lane from the view.
   * @param {object} input - One tick of local input.
   * @param {number} dt - The tick duration in seconds.
   * @param {object} view - The newest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    void dt;
    if (!me || !input || !me.held) return;
    if (view && view.phase && view.phase !== 'build') return;
    const pressed = input.pressed || {};
    let rotations = 0;
    if (pressed.secondary) rotations += 1;
    if (pressed.alt) rotations += 1;
    if (pressed.ability) rotations += 1;
    if (rotations > 0) {
      const code = me.held.charAt(0);
      const steps = Number.parseInt(me.held.slice(1), 10) || 0;
      me.held = `${code}${(steps + rotations) % 8}`;
    }
    if (pressed.primary || pressed.jump) {
      me.held = null;
    }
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

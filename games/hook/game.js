// Hook Rush: a side-scrolling swing race. Hold to hook the lit ring
// and swing on a fixed rope, pump with up/down at the bottom of the
// arc, release at the front of the swing to fly. First across the
// line wins; everyone else gets 20 seconds, then progress decides.

import { getCourse } from './courses.js';
import { normalizeRacer, stepRacerMovement } from './physics.js';
import { isRaceOver, setupRound, stepRound } from './race.js';
import { makeView } from './view.js';
import { buildResults } from './results.js';
import { botInput } from './bot.js';
import { renderHook } from './render/draw.js';
import { onHookEvent } from './render/effects.js';

const SETTINGS = [
  {
    key: 'course',
    label: 'Course',
    default: 'random',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'jungle', label: 'Jungle Vines' },
      { value: 'clocktower', label: 'Clocktower' },
      { value: 'neon', label: 'Neon Skyline' },
    ],
  },
];

export default {
  id: 'hook',
  title: 'Hook Rush',
  tagline: 'Swing the ropes, fly the gaps, beat everyone to the line.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 150,
  kind: 'skill',
  dimension: '2d',
  camera: 'follow',
  controls: [
    { input: 'primary', label: 'Hook' },
    { input: 'jump', label: 'Hook' },
    { input: 'move', label: 'Pump' },
  ],
  showdown: true,
  ownTimer: true,
  finale: true,
  onLeave: 'bot',
  entities: ['racers'],
  settings: SETTINGS,

  /**
   * Set up the race on the chosen course with a staggered start.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const wanted = ctx.settings && ctx.settings.course ? ctx.settings.course : 'random';
    const course = getCourse(wanted, ctx.rng);
    return setupRound(ctx, course);
  },

  /**
   * Advance the race by one tick.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    stepRound(state, inputs, getCourse(state.courseId), ctx);
  },

  /**
   * Produce a bot input for this game.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context, with per-bot memory and rng.
   * @returns {object} A partial input.
   */
  bot(state, playerId, ctx) {
    return botInput(state, playerId, ctx);
  },

  /**
   * The race is over when the photo-finish finale is done.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    void ctx;
    return isRaceOver(state);
  },

  /**
   * Rank finishers by time, then unfinished racers by progress.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make the compact snapshot with rounded racer fields.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return makeView(state);
  },

  /**
   * Draw the course, racers, ropes and HUD from the follow camera.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderHook(r, view, ctx);
  },

  /**
   * React to hook, release, steal, fall and finish events.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onHookEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local racer: the same movement rules as
   * the host step, without steals, bumps, props or gates.
   * @param {object} me - The local player's racer from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) return;
    normalizeRacer(me);
    const course = view && view.courseId ? getCourse(view.courseId) : null;
    if (!course) return;
    const time = view && typeof view.time === 'number' ? view.time : 0;
    if ((me.wait || 0) > 0 || me.fin) {
      me.anchor = -1;
      return;
    }
    stepRacerMovement(me, input, course, time, dt);
  },
};

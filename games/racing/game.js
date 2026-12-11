// Drift Derby: top-down kart racing with drift boosts, six long
// creative tracks, checkpoints, boost pads, props and a follow camera.

import { botInput } from './bot.js';
import { collideWalls, surfaceAt } from './track-query.js';
import { normalizeKart, stepKart } from './kart.js';
import { getTrack, pickTrackId } from './tracks/index.js';
import { isRaceOver, makeView, setupRound, stepRound } from './rules.js';
import { buildResults } from './results.js';
import { onRaceEvent, renderRace } from './render/render.js';

const SETTINGS = [
  {
    key: 'track',
    label: 'Track',
    default: 'random',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'backyard-rally', label: 'Backyard Rally' },
      { value: 'construction-site', label: 'Construction Site' },
      { value: 'neon-city', label: 'Neon City' },
      { value: 'glacier-pass', label: 'Glacier Pass' },
      { value: 'lava-foundry', label: 'Lava Foundry' },
      { value: 'pinball-park', label: 'Pinball Park' },
    ],
  },
  {
    key: 'laps',
    label: 'Laps',
    default: 3,
    options: [
      { value: 2, label: '2 laps' },
      { value: 3, label: '3 laps' },
      { value: 5, label: '5 laps' },
    ],
  },
];

export default {
  id: 'racing',
  title: 'Drift Derby',
  tagline: 'Drift the corners, grab the boost, beat your friends to the line.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 200,
  kind: 'skill',
  dimension: '2d',
  camera: 'follow',
  controls: [
    { input: 'move', label: 'Drive' },
    { input: 'dash', label: 'Drift' },
    { input: 'jump', label: 'Hop / trick' },
    { input: 'ability', label: 'Use item' },
  ],
  showdown: true,
  ownTimer: true,
  onLeave: 'bot',
  entities: ['karts'],
  settings: SETTINGS,

  /**
   * Set up the race: pick the track, place the grid behind the start line.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    const track = getTrack(pickTrackId(ctx.settings, ctx.rng));
    return setupRound(ctx, track);
  },

  /**
   * Advance the race by one tick: kart physics, walls, bumps, pads,
   * checkpoints, laps and live positions.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    stepRound(state, inputs, getTrack(state.trackId), ctx);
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
   * The race ends when everyone finishes, when the 20 s window after the
   * leader finishes closes, or at the hard limit.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the race is over.
   */
  isOver(state, ctx) {
    return isRaceOver(state, ctx);
  },

  /**
   * Rank finishers by time, then unfinished karts by progress. Teams are
   * scored by the sum of their members' placement points.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return buildResults(state, ctx);
  },

  /**
   * Make the compact snapshot with rounded kart fields and live positions.
   * @param {object} state - The game state.
   * @returns {object} The snapshot for clients.
   */
  view(state) {
    return makeView(state);
  },

  /**
   * Draw the track, karts, effects and HUD from the follow camera.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    renderRace(r, view, ctx);
  },

  /**
   * React to boost, bump, wall, lap and finish events.
   * @param {object} r - The renderer drawing kit.
   * @param {object} event - The event with type and data.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  onEvent(r, event, ctx) {
    onRaceEvent(r, event, ctx);
  },

  /**
   * Predict one tick of the local kart: same physics and wall bounces as
   * the host step, without other karts, pads or checkpoint effects.
   * @param {object} me - The local player's kart from the view.
   * @param {object} input - The pending input for this tick.
   * @param {number} dt - Tick length in seconds.
   * @param {object} view - The latest snapshot.
   * @returns {void}
   */
  predictSelf(me, input, dt, view) {
    if (!me) return;
    normalizeKart(me);
    const track = view && view.trackId ? getTrack(view.trackId) : null;
    if (!track) {
      stepKart(me, input, dt, null);
      return;
    }
    const found = surfaceAt(track, me.x, me.y, me.sampleIndex);
    if (typeof found.nearest.index === 'number') me.sampleIndex = found.nearest.index;
    stepKart(me, input, dt, found.props);
    collideWalls(track, me);
  },
};

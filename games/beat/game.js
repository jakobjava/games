// Beat Battle: notes fall in four lanes; hit them on the beat.
// Judgment is local: every machine judges its own player's presses
// against the shared song clock and sends the judgments as input
// hits; the host validates and scores them in step. Bots are judged
// through the same hits path from the public chart.

import { SONGS } from '../../src/audio/songs.js';
import { botTurn } from './bot.js';
import { computeResults, isRoundOver, makeView, setupRound, stepRound } from './rules.js';
import { renderBeat, drawBeatIntroHint } from './render.js';
import {
  destroyBeatClient, ensureBeatMusic, noteBeatIntro, prepareBeatInput,
} from './client.js';

const SONG_SETTINGS = [
  { value: 'random', label: 'Random song' },
  ...SONGS.map((song) => ({
    value: song.id,
    label: `${song.title} (${song.bpm} BPM)`,
  })),
];

export default {
  id: 'beat',
  title: 'Beat Battle',
  tagline: 'Hit the notes on the beat. Most accurate wins.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 110,
  kind: 'skill',
  dimension: '2d',
  camera: 'fixed',
  localJudge: true,
  // The game runs its own settle-and-reveal finale (see finale.js).
  finale: true,
  // The HUD draws the song progress and time left itself.
  ownTimer: true,
  controls: [
    { input: 'D', label: 'Lane 1' },
    { input: 'F', label: 'Lane 2' },
    { input: 'J', label: 'Lane 3' },
    { input: 'K', label: 'Lane 4' },
    { input: 'C', label: 'Calibrate timing (intro)' },
  ],
  showdown: true,
  onLeave: 'bot',
  entities: ['players'],
  settings: [
    {
      key: 'song', label: 'Song', default: 'random',
      options: SONG_SETTINGS,
    },
    {
      key: 'difficulty', label: 'Chart', default: 'normal',
      options: [
        { value: 'easy', label: 'Easy chart' },
        { value: 'normal', label: 'Normal chart' },
        { value: 'hard', label: 'Hard chart' },
      ],
    },
  ],

  /**
   * Set up the round: pick the song and difficulty, deal the chart seed.
   * @param {object} ctx - The simulation context.
   * @returns {object} The initial state.
   */
  setup(ctx) {
    return setupRound(ctx);
  },

  /**
   * Advance by one tick, validating every player's judged hits.
   * @param {object} state - The game state.
   * @param {object} inputs - Sanitized inputs by player id.
   * @param {object} ctx - The simulation context.
   * @returns {void}
   */
  step(state, inputs, ctx) {
    stepRound(state, inputs, ctx);
  },

  /**
   * Produce one tick of bot input from the public chart.
   * @param {object} state - The game state.
   * @param {string} playerId - The bot's player id.
   * @param {object} ctx - The simulation context.
   * @returns {object} A partial input with hits and held lanes.
   */
  bot(state, playerId, ctx) {
    return botTurn(state, playerId, ctx);
  },

  /**
   * The round ends when the song and its last notes are done.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {boolean} True when the round is over.
   */
  isOver(state, ctx) {
    void ctx;
    return isRoundOver(state);
  },

  /**
   * Rank everyone by score, then perfects.
   * @param {object} state - The game state.
   * @param {object} ctx - The simulation context.
   * @returns {object} The results.
   */
  results(state, ctx) {
    return computeResults(state, ctx);
  },

  /**
   * Build the client snapshot (song facts and compact score lines).
   * @param {object} state - The game state.
   * @returns {object} The snapshot.
   */
  view(state) {
    return makeView(state);
  },

  /**
   * Judge the local player's presses this tick and stamp the hits
   * onto their input (called by the match scene for localJudge games).
   * @param {object} input - The tick or raw input being sent.
   * @param {object} ctx - Clock, view and player context.
   * @returns {object} The input with hits and held lanes attached.
   */
  prepareLocalInput(input, ctx) {
    return prepareBeatInput(input, ctx);
  },

  /**
   * Draw the calibration hint (or the calibration screen itself) on
   * the framework's intro card.
   * @param {object} r - The renderer drawing kit.
   * @param {object} ctx - The intro context.
   * @returns {void}
   */
  drawIntroExtra(r, ctx) {
    noteBeatIntro(ctx);
    drawBeatIntroHint(r);
  },

  /**
   * Stop the music and key listeners when the match session ends.
   * @returns {void}
   */
  destroyClient() {
    destroyBeatClient();
  },

  /**
   * Draw the highway, notes and score list for one frame; also keeps
   * the song playing against the shared start time.
   * @param {object} r - The renderer drawing kit.
   * @param {object} view - The interpolated snapshot.
   * @param {object} ctx - The render context.
   * @returns {void}
   */
  render(r, view, ctx) {
    ensureBeatMusic(view, ctx);
    renderBeat(r, view, ctx);
  },
};

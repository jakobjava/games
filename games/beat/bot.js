// Beat Battle bots: they play from the public chart alone, like a
// human who can see the notes coming. Each note gets a timing error
// from a difficulty-shaped distribution (a hashed stand-in for a
// Gaussian), plus quick reactions to dense passages: on easy a note
// arriving right after the previous one often gets dropped entirely,
// which is how a beginner loses a fast stream. Bots return ordinary
// hits, so the host judges them in step exactly like a person.

import { getChart } from './chart.js';

const BOT_PROFILES = {
  easy: { sigmaMs: 82, dropChance: 0.07, denseDropChance: 0.24, reactionSec: 0.3 },
  normal: { sigmaMs: 44, dropChance: 0.03, denseDropChance: 0.1, reactionSec: 0.17 },
  hard: { sigmaMs: 19, dropChance: 0.006, denseDropChance: 0.025, reactionSec: 0.08 },
};

/**
 * A small deterministic hash of text into uniform numbers.
 * @param {string} text - The text to hash.
 * @param {number} salt - Extra salt folded into the hash.
 * @returns {number} A number in [0, 1).
 */
function hashUnit(text, salt) {
  let hash = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash ^= hash >>> 13;
  return ((hash >>> 0) % 100000) / 100000;
}

/**
 * The bot's timing error for one note: a near-Gaussian offset in ms
 * from three hashed uniforms, centred on zero.
 * @param {string} playerId - The bot's id.
 * @param {number} index - Note index.
 * @param {number} sigmaMs - Spread for the difficulty.
 * @returns {number} Offset in milliseconds.
 */
function timingErrorMs(playerId, index, sigmaMs) {
  const key = `${playerId}:${index}`;
  const unit = (hashUnit(key, 1) + hashUnit(key, 2) + hashUnit(key, 3) - 1.5) / 1.5;
  return unit * sigmaMs * 1.4;
}

/**
 * Whether the bot drops (misses on purpose) one note: a base chance,
 * raised in dense passages and inside the bot's reaction window
 * after the previous note.
 * @param {string} playerId - The bot's id.
 * @param {number} index - Note index.
 * @param {object} chart - The chart.
 * @param {object} profile - The difficulty profile.
 * @returns {boolean} True when the note is dropped.
 */
function dropsNote(playerId, index, chart, profile) {
  const note = chart.notes[index];
  const previous = chart.notes[index - 1];
  let chance = profile.dropChance;
  if (previous && note.t - previous.t < profile.reactionSec) {
    chance += profile.denseDropChance;
  }
  return hashUnit(`${playerId}:${index}`, 97) < chance;
}

/**
 * Produce one tick of bot input: hits for notes whose scheduled
 * moment has arrived, held lanes while a hold is in progress, and
 * the tail hit when a hold ends.
 * @param {object} state - The game state.
 * @param {string} playerId - The bot's player id.
 * @param {object} ctx - The simulation context (with bot memory).
 * @returns {object} A partial input with hits and lanes.
 */
export function botTurn(state, playerId, ctx) {
  const player = (ctx.players || []).find((entry) => entry.id === playerId);
  const profile = BOT_PROFILES[player && player.difficulty] || BOT_PROFILES.normal;
  const chart = getChart(state.songId, state.difficulty, state.chartSeed);
  const memory = ctx.memory || (ctx.memory = {});
  if (!Array.isArray(memory.pendingTails)) memory.pendingTails = [];
  if (typeof memory.nextIndex !== 'number') memory.nextIndex = 0;
  const now = ctx.time;
  const hits = [];
  const lanes = [false, false, false, false];

  // Heads whose moment (note time plus this bot's error) has arrived.
  while (memory.nextIndex < chart.notes.length) {
    const index = memory.nextIndex;
    const note = chart.notes[index];
    const offsetMs = Math.round(timingErrorMs(playerId, index, profile.sigmaMs));
    const moment = note.t + offsetMs / 1000;
    if (moment > now) break;
    memory.nextIndex += 1;
    if (dropsNote(playerId, index, chart, profile) || Math.abs(offsetMs) > 110) {
      continue; // a human-looking miss: judged by expiry in step
    }
    hits.push([index, offsetMs]);
    if (note.dur > 0) {
      memory.pendingTails.push({ index, lane: note.lane, end: note.end });
      lanes[note.lane] = true;
    }
  }
  // Tails: hold the lane until the end, then report a clean tail hit.
  const stillHolding = [];
  for (const tail of memory.pendingTails) {
    lanes[tail.lane] = true;
    if (now >= tail.end) {
      hits.push([tail.index, 0]);
    } else {
      stillHolding.push(tail);
    }
  }
  memory.pendingTails = stillHolding;

  return { hits, lanes };
}

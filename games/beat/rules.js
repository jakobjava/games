// Beat Battle simulation: setup, stepping (host validation of local
// judgments plus bot judgments arriving through the same hits path),
// expiry of missed notes, results and the client snapshot. Pure
// simulation code: no DOM, no wall clock, plain-data state. The chart
// itself is never stored in the state; it is rebuilt deterministically
// from the song id, difficulty and chart seed on every machine.

import { SONGS, getSong } from '../../src/audio/songs.js';
import { DIFFICULTIES, getChart, gradeForOffset } from './chart.js';
import { GRADE_POINTS, HOLD_POINTS, WINDOW_MS, comboMultiplier } from './judge.js';

const GRADE_INDEX = { perfect: 1, great: 2, good: 3, miss: 4 };
// The song plays out a fraction past its nominal end so the last
// notes and hold tails can expire honestly, then the finale begins.
const PLAY_END_GRACE_SEC = 0.25;
/** Settle after the song: the final chord rings while scores freeze. */
export const FINALE_SETTLE_SEC = 1.4;
/** When the last-to-first reveal begins, in seconds (the settle). */
export const FINALE_REVEAL_SEC = FINALE_SETTLE_SEC;
/** When the winner's moment lands in the finale, in seconds. */
export const FINALE_WINNER_SEC = 5.4;
/** Total finale length in seconds (settle plus reveal, within budget). */
export const FINALE_SECONDS = 7;

/**
 * Resolve the lobby settings into a song and difficulty.
 * @param {object} ctx - The simulation context.
 * @returns {{songId: string, difficulty: string, chartSeed: number}} The picks.
 */
function resolvePicks(ctx) {
  const settings = ctx.settings || {};
  const songIds = SONGS.map((song) => song.id);
  const songId = songIds.includes(settings.song)
    ? settings.song
    : ctx.rng.pick(songIds);
  const difficulty = DIFFICULTIES.includes(settings.difficulty)
    ? settings.difficulty
    : 'normal';
  const chartSeed = ctx.rng.int(0, 999999999);
  return { songId, difficulty, chartSeed };
}

/**
 * A fresh per-player score record.
 * @param {number} noteCount - Chart note count.
 * @returns {object} The record.
 */
function freshPlayer(noteCount) {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    great: 0,
    good: 0,
    miss: 0,
    tailHit: 0,
    tailMiss: 0,
    headGrade: new Array(noteCount).fill(0),
    tailGrade: new Array(noteCount).fill(0),
    headPtr: 0,
    tailPtr: 0,
    lastGrade: '',
    lastAt: -10,
    lanes: [false, false, false, false],
  };
}

/**
 * Set up the round: pick the song and chart, start everyone at zero.
 * @param {object} ctx - The simulation context.
 * @returns {object} The initial state.
 */
export function setupRound(ctx) {
  const { songId, difficulty, chartSeed } = resolvePicks(ctx);
  const song = getSong(songId);
  const chart = getChart(songId, difficulty, chartSeed);
  const players = {};
  for (const player of ctx.players) {
    players[player.id] = freshPlayer(chart.notes.length);
  }
  return {
    songId,
    difficulty,
    chartSeed,
    duration: chart.durationSec,
    // Host-clock ms when the song starts on every machine. The match
    // scene stamps the shared start here (see match.js); 0 until then.
    songStart: 0,
    time: 0,
    phase: 'play',
    finaleTime: 0,
    finaleStart: 0,
    finalOrder: [],
    playerIds: ctx.players.map((player) => player.id),
    players,
  };
}

/**
 * Apply a validated head judgment to a player record.
 * @param {object} record - The player record.
 * @param {string} grade - perfect, great, good or miss.
 * @param {number} atSec - Song time of the judgment.
 * @returns {void}
 */
function applyHead(record, grade, atSec) {
  record.lastGrade = grade;
  record.lastAt = atSec;
  if (grade === 'miss') {
    record.miss += 1;
    record.combo = 0;
    return;
  }
  record[grade] += 1;
  record.combo += 1;
  record.maxCombo = Math.max(record.maxCombo, record.combo);
  record.score += GRADE_POINTS[grade] * comboMultiplier(record.combo);
}

/**
 * Apply a validated tail judgment (a completed or failed hold).
 * @param {object} record - The player record.
 * @param {boolean} held - True when the hold was completed.
 * @param {number} atSec - Song time of the judgment.
 * @returns {void}
 */
function applyTail(record, held, atSec) {
  if (!held) {
    record.tailMiss += 1;
    record.combo = 0;
    record.lastGrade = 'miss';
    record.lastAt = atSec;
    return;
  }
  record.tailHit += 1;
  record.combo += 1;
  record.maxCombo = Math.max(record.maxCombo, record.combo);
  record.score += HOLD_POINTS * comboMultiplier(record.combo);
}

/**
 * Validate and score one player's hits for this tick. A hit counts
 * only when the note exists, has not been judged yet, and its offset
 * is inside the good window; anything else is ignored, so a forged
 * or duplicated judgment can never score twice.
 * @param {object} record - The player record.
 * @param {object} chart - The chart.
 * @param {Array} hits - `[noteIndex, offsetMs]` pairs from the input.
 * @param {number} atSec - Current song time.
 * @returns {void}
 */
function applyHits(record, chart, hits, atSec) {
  if (!Array.isArray(hits)) return;
  for (const entry of hits.slice(0, 24)) {
    if (!Array.isArray(entry)) continue;
    const index = entry[0];
    const offsetMs = entry[1];
    if (!Number.isInteger(index) || index < 0 || index >= chart.notes.length) continue;
    if (typeof offsetMs !== 'number' || !Number.isFinite(offsetMs)) continue;
    if (Math.abs(offsetMs) > WINDOW_MS) continue;
    const note = chart.notes[index];
    if (record.headGrade[index] === 0) {
      const grade = gradeForOffset(offsetMs);
      record.headGrade[index] = GRADE_INDEX[grade];
      applyHead(record, grade, atSec);
    } else if (note.dur > 0 && record.tailGrade[index] === 0
      && record.headGrade[index] !== GRADE_INDEX.miss) {
      record.tailGrade[index] = 1;
      applyTail(record, true, atSec);
    }
    // Anything else is a duplicate: judged already, worth nothing.
  }
}

/**
 * Expire notes whose windows have closed: heads become misses, and
 * unfinished holds become tail misses (a hold whose head missed has
 * nothing to finish).
 * @param {object} record - The player record.
 * @param {object} chart - The chart.
 * @param {Array<number>} longIndices - Indexes of hold notes.
 * @param {number} atSec - Current song time.
 * @returns {void}
 */
function expireNotes(record, chart, longIndices, atSec) {
  while (record.headPtr < chart.notes.length
    && atSec > chart.notes[record.headPtr].t + WINDOW_MS / 1000) {
    const index = record.headPtr;
    if (record.headGrade[index] === 0) {
      record.headGrade[index] = GRADE_INDEX.miss;
      applyHead(record, 'miss', atSec);
    }
    record.headPtr += 1;
  }
  while (record.tailPtr < longIndices.length) {
    const index = longIndices[record.tailPtr];
    const note = chart.notes[index];
    if (record.tailGrade[index] !== 0 || atSec <= note.end + WINDOW_MS / 1000) break;
    if (record.headGrade[index] === GRADE_INDEX.miss) {
      record.tailGrade[index] = 2;
      record.tailPtr += 1;
      continue;
    }
    if (record.headGrade[index] !== 0) {
      record.tailGrade[index] = 2;
      applyTail(record, false, atSec);
    }
    record.tailPtr += 1;
  }
}

/**
 * Read held lanes from an input, tolerating partial inputs.
 * @param {object} input - The tick input.
 * @returns {Array<boolean>} Four booleans.
 */
function lanesOf(input) {
  const lanes = input && input.lanes;
  return [0, 1, 2, 3].map((index) => Boolean(Array.isArray(lanes) && lanes[index] === true));
}

/**
 * Player ids best first: score, then perfects, then greats. The
 * order is stable in participant order so every machine agrees.
 * @param {object} state - The game state.
 * @returns {Array<string>} Ordered player ids.
 */
export function rankingOrder(state) {
  return [...state.playerIds].sort((a, b) => {
    const ra = state.players[a];
    const rb = state.players[b];
    return (rb.score - ra.score) || (rb.perfect - ra.perfect) || (rb.great - ra.great);
  });
}

/**
 * Advance the round by one tick: apply every player's judgments
 * (humans judged locally, bots judged from the chart through the
 * same path) and expire what nobody hit. When the song is done the
 * round enters its finale: inputs are ignored from then on, the
 * records are frozen, and only the finale clock advances.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepRound(state, inputs, ctx) {
  state.time = ctx.time;
  if (state.phase === 'finale') {
    state.finaleTime += ctx.dt;
    return;
  }
  const chart = getChart(state.songId, state.difficulty, state.chartSeed);
  const longIndices = [];
  let chartEnd = state.duration;
  chart.notes.forEach((note, index) => {
    if (note.dur > 0) longIndices.push(index);
    chartEnd = Math.max(chartEnd, note.end);
  });
  for (const player of ctx.players) {
    const record = state.players[player.id];
    if (!record) continue;
    const input = (inputs && inputs[player.id]) || {};
    record.lanes = lanesOf(input);
    applyHits(record, chart, input.hits, ctx.time);
    expireNotes(record, chart, longIndices, ctx.time);
  }
  // Play ends once every note and hold tail has expired: the nominal
  // duration plus grace, and at least past the last hold's end.
  if (ctx.time >= Math.max(state.duration + PLAY_END_GRACE_SEC, chartEnd + 0.35)) {
    state.phase = 'finale';
    state.finaleTime = 0;
    state.finaleStart = ctx.time;
    state.finalOrder = rankingOrder(state);
  }
}

/**
 * Whether the finale (settle plus reveal) has finished.
 * @param {object} state - The game state.
 * @returns {boolean} True when the round is over.
 */
export function isRoundOver(state) {
  return state.phase === 'finale' && state.finaleTime >= FINALE_SECONDS;
}

/**
 * Weighted accuracy of one record: perfect 1, great 0.7, good 0.4,
 * over every chart note.
 * @param {object} record - The player record.
 * @param {number} noteCount - Chart note count.
 * @returns {number} Accuracy 0 to 1.
 */
export function accuracyOf(record, noteCount) {
  if (!noteCount) return 0;
  const weighted = record.perfect + record.great * 0.7 + record.good * 0.4;
  return weighted / noteCount;
}

/**
 * Rank everyone by score, then perfects. Teams rank by average
 * accuracy. Bonus: +5 for a full combo, +1 per ten perfects, cap 20.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results.
 */
export function computeResults(state, ctx) {
  const chart = getChart(state.songId, state.difficulty, state.chartSeed);
  const nameOf = new Map(ctx.players.map((player) => [player.id, player.name]));
  const sorted = rankingOrder(state);
  const ranking = [];
  for (const id of sorted) {
    const record = state.players[id];
    const last = ranking[ranking.length - 1];
    if (last) {
      const head = state.players[last[0]];
      if (head.score === record.score && head.perfect === record.perfect
        && head.great === record.great) {
        last.push(id);
        continue;
      }
    }
    ranking.push([id]);
  }

  const bonus = {};
  for (const id of state.playerIds) {
    const record = state.players[id];
    let value = Math.floor(record.perfect / 10);
    if (record.miss === 0 && record.tailMiss === 0) value += 5;
    bonus[id] = Math.max(0, Math.min(20, value));
  }

  const highlights = [];
  let bestComboId = null;
  let bestCombo = 0;
  let mostPerfectId = null;
  let mostPerfect = -1;
  for (const id of state.playerIds) {
    const record = state.players[id];
    if (record.maxCombo > bestCombo) {
      bestCombo = record.maxCombo;
      bestComboId = id;
    }
    if (record.perfect > mostPerfect) {
      mostPerfect = record.perfect;
      mostPerfectId = id;
    }
  }
  if (bestComboId && bestCombo >= 10) {
    highlights.push(`${nameOf.get(bestComboId)} strung together a ${bestCombo}-note combo.`);
  }
  if (mostPerfectId && mostPerfect > 0) {
    highlights.push(`${nameOf.get(mostPerfectId)} landed ${mostPerfect} perfect hits.`);
  }
  const flawless = state.playerIds.find((id) => state.players[id].miss === 0
    && state.players[id].tailMiss === 0 && state.players[id].perfect > 0);
  if (flawless && flawless !== mostPerfectId) {
    highlights.push(`${nameOf.get(flawless)} finished without a single miss.`);
  }

  const output = { ranking, bonus, highlights: highlights.slice(0, 3) };
  if (ctx.mode === 'teams' && Array.isArray(ctx.teams) && ctx.teams.length > 0) {
    const teamRows = ctx.teams.map((team) => {
      const members = team.members.filter((id) => state.players[id]);
      const accuracy = members.length
        ? members.reduce((sum, id) => sum + accuracyOf(state.players[id], chart.notes.length), 0) / members.length
        : 0;
      const perfects = members.reduce((sum, id) => sum + state.players[id].perfect, 0);
      return { id: team.id, accuracy, perfects };
    });
    teamRows.sort((a, b) => (b.accuracy - a.accuracy) || (b.perfects - a.perfects));
    const teamRanking = [];
    for (const row of teamRows) {
      const last = teamRanking[teamRanking.length - 1];
      const prev = teamRows.find((entry) => last && entry.id === last[0]);
      if (last && prev && Math.abs(prev.accuracy - row.accuracy) < 1e-9
        && prev.perfects === row.perfects) {
        last.push(row.id);
      } else {
        teamRanking.push([row.id]);
      }
    }
    output.teamRanking = teamRanking;
  }
  return output;
}

/**
 * Build the client snapshot: song facts plus compact per-player
 * score lines. The chart stays client-side (rebuilt from the seed).
 * @param {object} state - The game state.
 * @returns {object} The snapshot.
 */
export function makeView(state) {
  const players = state.playerIds.map((id) => {
    const record = state.players[id];
    return {
      id,
      score: record.score,
      combo: record.combo,
      maxCombo: record.maxCombo,
      perfect: record.perfect,
      great: record.great,
      good: record.good,
      miss: record.miss,
      tailHit: record.tailHit,
      lastGrade: record.lastGrade,
      lastAt: Math.round(record.lastAt * 100) / 100,
      lanes: record.lanes.slice(),
    };
  });
  const scores = {};
  for (const entry of players) scores[entry.id] = entry.score;
  return {
    phase: state.phase || 'play',
    finaleTime: Math.round((state.finaleTime || 0) * 100) / 100,
    finaleStart: Math.round((state.finaleStart || 0) * 100) / 100,
    finalOrder: state.phase === 'finale' ? (state.finalOrder || []).slice() : [],
    songId: state.songId,
    difficulty: state.difficulty,
    chartSeed: state.chartSeed,
    songStart: state.songStart || 0,
    duration: Math.round(state.duration * 10) / 10,
    time: Math.round(state.time * 10) / 10,
    timeLeft: Math.max(0, Math.round((state.duration - state.time) * 10) / 10),
    players,
    scores,
  };
}

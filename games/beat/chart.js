// Chart generation for Beat Battle: deterministic note charts built
// from a song's expanded timeline. Every machine builds the same
// chart from the same seed, so the simulation never has to send or
// store it. Notes come from melody notes and drum hits; longer
// melody notes become hold notes the player must keep held.
//
// Density by difficulty (the playable promise):
// - easy: quarter-note backbone only (melody on beats plus kick and
//   snare anchors), wide spacing, short holds.
// - normal: eighth notes, melody plus drums, medium spacing.
// - hard: sixteenths and offbeats, hats join in, tightest spacing,
//   occasional two-note chords, longer holds.
// No lane repeats faster than the difficulty spacing, and the first
// bar of the song is a count-in with no notes.

import { createRng } from '../../src/engine/rng.js';
import { getSong, getSongTimeline, gridTimeForStep, songStepSeconds } from '../../src/audio/songs.js';

export const DIFFICULTIES = ['easy', 'normal', 'hard'];

/**
 * Timing windows in milliseconds (see the design): perfect, great, good.
 * @returns {{perfect: number, great: number, good: number}} The windows.
 */
export function timingWindows() {
  return { perfect: 35, great: 70, good: 110 };
}

const DIFFICULTY_RULES = {
  easy: {
    leadSteps: 4, minGapSec: 0.26, drums: ['kick', 'snare'], chords: false,
    hats: false, arp: false, doubles: false, holdMinBeats: 0.9, holdMaxBeats: 2,
    holdMinSec: 0.8, promoteHolds: 0.1,
  },
  normal: {
    leadSteps: 2, minGapSec: 0.15, drums: ['kick', 'snare', 'clap'], chords: true,
    hats: true, arp: false, doubles: false, holdMinBeats: 0.75, holdMaxBeats: 3,
    holdMinSec: 0.7, promoteHolds: 0.16,
  },
  hard: {
    leadSteps: 1, minGapSec: 0.12, drums: ['kick', 'snare', 'clap'], chords: true,
    hats: true, arp: true, doubles: true, holdMinBeats: 0.75, holdMaxBeats: 4,
    holdMinSec: 0.6, promoteHolds: 0.2,
  },
};

/**
 * The rules for a difficulty name, falling back to normal.
 * @param {string} difficulty - Difficulty name.
 * @returns {object} The density rules.
 */
export function difficultyRules(difficulty) {
  return DIFFICULTY_RULES[difficulty] || DIFFICULTY_RULES.normal;
}

const chartCache = new Map();

/**
 * A stable lane for a source pitch: low sources sit left, high right.
 * @param {number} midi - Source pitch.
 * @param {number} low - Lowest pitch in the song's lead line.
 * @param {number} high - Highest pitch in the song's lead line.
 * @returns {number} Lane 0 to 3.
 */
function laneForPitch(midi, low, high) {
  const span = Math.max(1, high - low);
  const lane = Math.floor(((midi - low) / span) * 4);
  return Math.min(3, Math.max(0, lane));
}

/**
 * Choose a lane for a candidate note, nudging away from the previous
 * lane so runs feel like walking across the highway, not hopping.
 * @param {object} candidate - The candidate event.
 * @param {object} songInfo - Pitch range info.
 * @param {number} previousLane - Lane of the last kept note, or -1.
 * @param {Function} rng - Seeded rng for nudges.
 * @returns {number} Lane 0 to 3.
 */
function laneForEvent(candidate, songInfo, previousLane, rng) {
  let lane;
  if (candidate.type === 'lead' || candidate.type === 'arp') {
    lane = laneForPitch(candidate.midi, songInfo.leadLow, songInfo.leadHigh);
  } else if (candidate.type === 'kick' || candidate.type === 'bass') {
    lane = rng.chance(0.5) ? 1 : 2;
  } else if (candidate.type === 'snare' || candidate.type === 'clap') {
    lane = rng.chance(0.5) ? 0 : 3;
  } else if (candidate.type === 'hat' || candidate.type === 'openHat') {
    lane = rng.int(0, 3);
  } else {
    lane = rng.int(0, 3);
  }
  if (lane === previousLane && rng.chance(0.65)) {
    lane = Math.min(3, Math.max(0, lane + (rng.chance(0.5) ? 1 : -1)));
  }
  return lane;
}

/**
 * Build the note chart for a song, difficulty and chart seed.
 * @param {string} songId - Catalog song id.
 * @param {string} difficulty - easy, normal or hard.
 * @param {number|string} seed - Chart seed (shared by every machine).
 * @returns {{songId: string, difficulty: string, durationSec: number,
 *   notes: Array<object>}} The chart; notes carry t, lane, dur (0 for a
 *   tap, longer for a hold), end and src.
 */
export function buildChart(songId, difficulty, seed) {
  const diff = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
  const rules = difficultyRules(diff);
  const song = getSong(songId) || getSong('chip-bounce');
  const timeline = getSongTimeline(song.id);
  const beatSec = 60 / song.bpm;
  const rng = createRng(`beat-chart:${song.id}:${diff}:${seed}`);
  const leadNotes = timeline.events.filter((event) => event.type === 'lead');
  const leadPitches = leadNotes.map((event) => event.midi);
  const songInfo = {
    leadLow: leadPitches.length ? Math.min(...leadPitches) : 60,
    leadHigh: leadPitches.length ? Math.max(...leadPitches) : 72,
  };

  const candidates = [];
  for (const event of timeline.events) {
    if (event.t < beatSec * 4) continue; // first bar is the count-in
    if (event.t > timeline.durationSec - beatSec * 2) continue; // outro breath
    const isLead = event.type === 'lead';
    const isDrum = rules.drums.includes(event.type);
    // Hats join in on normal as offbeat eighth pulses and on hard as
    // full eighth-note streams; arps stay on eighth positions so the
    // hard chart is fast without becoming a wall of sixteenths.
    const isHat = rules.hats && (event.type === 'hat' || event.type === 'openHat')
      && (diff === 'hard' ? event.step % 2 === 0 : event.step % 8 === 6);
    const isArp = rules.arp && event.type === 'arp' && event.step % 2 === 0;
    const isChord = rules.chords && event.type === 'chord'
      && (diff === 'hard' ? event.step % 8 === 0 : event.step % 16 === 8);
    if (!isLead && !isDrum && !isHat && !isArp && !isChord) continue;
    if (isLead && event.step % rules.leadSteps !== 0) continue;
    if ((event.energy || 0) < 0.4 && !isLead) continue;
    candidates.push(event);
  }
  // At any one moment the melody wins the lane (it carries the tune);
  // drums and sparkle fill the gaps around it.
  const priority = { lead: 0, snare: 1, clap: 1, kick: 2, chord: 3, bass: 4, arp: 5, hat: 6, openHat: 6 };
  candidates.sort((a, b) => (a.t - b.t) || ((priority[a.type] ?? 9) - (priority[b.type] ?? 9)));

  const notes = [];
  const lastLaneAt = [-10, -10, -10, -10];
  let previousLane = -1;
  let previousTime = -10;
  for (const event of candidates) {
    const sameTime = notes.length > 0 && Math.abs(notes[notes.length - 1].t - event.t) < 0.001;
    // One note at a time on easy and normal; hard may add a second
    // note from a different source at the same moment.
    if (sameTime) {
      const atMoment = notes.filter((note) => Math.abs(note.t - event.t) < 0.001).length;
      if (atMoment >= (rules.doubles ? 2 : 1)) continue;
      // A second note at the same moment is a deliberate accent on
      // hard, not something that happens at every beat.
      if (atMoment === 1 && !rng.chance(0.15)) continue;
    }
    if (event.t - previousTime < rules.minGapSec && !sameTime) continue;
    let lane = laneForEvent(event, songInfo, previousLane, rng);
    if (sameTime) {
      const taken = new Set(notes.filter((note) => Math.abs(note.t - event.t) < 0.001).map((note) => note.lane));
      if (taken.has(lane)) {
        const alternatives = [0, 1, 2, 3].filter((entry) => !taken.has(entry));
        if (alternatives.length === 0) continue;
        lane = alternatives[rng.int(0, alternatives.length - 1)];
      }
    }
    if (event.t - lastLaneAt[lane] < rules.minGapSec) {
      // The lane is still busy: try its neighbours before dropping.
      let moved = false;
      for (const shift of [1, -1, 2, -2]) {
        const alt = lane + shift;
        if (alt < 0 || alt > 3) continue;
        if (event.t - lastLaneAt[alt] >= rules.minGapSec) {
          lane = alt;
          moved = true;
          break;
        }
      }
      if (!moved) continue;
    }
    // The note time comes from the song's beat grid for this step, the
    // same grid the music timeline is played on, never from a privately
    // rounded copy: note and sound can only differ by that rounding.
    const noteT = gridTimeForStep(song, event.step);
    let dur = 0;
    let noteEnd = noteT;
    if (event.type === 'lead' || event.type === 'chord') {
      const wanted = event.type === 'chord' ? beatSec * 2 : event.dur || 0;
      // A hold is a genuinely long note, not just a quarter-note melody
      // tone: at least a second and a half beats, and a floor in seconds.
      const threshold = Math.max(beatSec * 1.5, rules.holdMinSec || 0.7);
      if (wanted >= threshold) {
        const capped = Math.min(wanted, beatSec * rules.holdMaxBeats);
        const durSteps = Math.round(capped / songStepSeconds(song));
        noteEnd = gridTimeForStep(song, event.step + durSteps);
        dur = Math.round((noteEnd - noteT) * 1000) / 1000;
      }
    }
    const note = {
      t: noteT,
      lane,
      dur,
      end: noteEnd,
      src: event.type,
    };
    notes.push(note);
    lastLaneAt[lane] = event.t;
    previousLane = lane;
    previousTime = event.t;
  }
  notes.sort((a, b) => a.t - b.t);
  // Promote some taps into holds (a held beat or two), but only where
  // the same lane stays free until the hold ends, so a hold never
  // swallows the next note in its lane. Short funk and lo-fi phrases
  // get their holds this way; sustained melody notes already qualify.
  for (let index = 0; index < notes.length; index += 1) {
    const note = notes[index];
    if (note.dur > 0) continue;
    if (note.src !== 'lead' && note.src !== 'chord' && note.src !== 'bass') continue;
    if (!rng.chance(rules.promoteHolds)) continue;
    const wanted = Math.min(beatSec * 2, beatSec * rules.holdMaxBeats);
    const nextSameLane = notes.slice(index + 1).find((entry) => entry.lane === note.lane);
    if (nextSameLane && nextSameLane.t < note.t + wanted + 0.18) continue;
    if (note.t + wanted > timeline.durationSec - beatSec) continue;
    // The hold tail lands on the same beat grid as its head.
    const headStep = Math.round(note.t / songStepSeconds(song));
    const durSteps = Math.round(wanted / songStepSeconds(song));
    note.end = gridTimeForStep(song, headStep + durSteps);
    note.dur = Math.round((note.end - note.t) * 1000) / 1000;
  }
  return {
    songId: song.id,
    difficulty: diff,
    durationSec: timeline.durationSec,
    notes,
  };
}

/**
 * The chart for a song, difficulty and seed, cached per combination.
 * Charts are never mutated by callers, so sharing the object is safe.
 * @param {string} songId - Catalog song id.
 * @param {string} difficulty - easy, normal or hard.
 * @param {number|string} seed - Chart seed.
 * @returns {object} The chart.
 */
export function getChart(songId, difficulty, seed) {
  const diff = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
  const key = `${songId}|${diff}|${seed}`;
  if (!chartCache.has(key)) {
    if (chartCache.size >= 16) chartCache.clear();
    chartCache.set(key, buildChart(songId, diff, seed));
  }
  return chartCache.get(key);
}

/**
 * The grade name for an absolute timing offset in milliseconds.
 * @param {number} offsetMs - Signed offset from the note time.
 * @returns {string} perfect, great, good or miss.
 */
export function gradeForOffset(offsetMs) {
  const abs = Math.abs(offsetMs);
  if (abs <= 35) return 'perfect';
  if (abs <= 70) return 'great';
  if (abs <= 110) return 'good';
  return 'miss';
}

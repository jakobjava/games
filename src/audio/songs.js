// The Beat Battle songbook: four original songs written as chord
// progressions, drum and bass patterns and hand-made lead hooks.
// `expandSong` turns a song into one sorted timeline of timed events
// (drums, bass, chords, arpeggios and lead notes). The music player in
// music.js plays that timeline, and the beat chart generator reads the
// same timeline, so what you hear is exactly what you are asked to hit.
//
// Melody lines are written per bar as eight eighth-note tokens: a note
// name such as `E5`, `-` to hold the previous note, or `.` for a rest.
// Drum, bass, chord and arp patterns are 16-step strings (one bar of
// sixteenths); a digit in a bass or arp pattern names a chord tone
// (1 = root, 3 = third, 5 = fifth, 7 = seventh, 8 = octave root).

import { SONGS } from './songbook.js';

export { SONGS };

const NOTE_PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY_INTERVALS = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
};
const TONE_INTERVALS = { 1: 0, 2: 2, 4: 5, 5: 7, 6: 9, 8: 12, 9: 14 };
const EVENT_ORDER = {
  kick: 0, snare: 1, clap: 2, hat: 3, openHat: 4,
  bass: 5, chord: 6, arp: 7, lead: 8,
};

/**
 * Seconds per beat (quarter note) at a song's tempo: the one grid every
 * note time is measured against, in playback and in the chart alike.
 * @param {object} song - A song definition from SONGS.
 * @returns {number} Seconds per beat.
 */
export function songBeatSeconds(song) {
  return 60 / song.bpm;
}

/**
 * Seconds per sixteenth-note step at a song's tempo.
 * @param {object} song - A song definition from SONGS.
 * @returns {number} Seconds per step.
 */
export function songStepSeconds(song) {
  return songBeatSeconds(song) / 4;
}

/**
 * The time (seconds from the song start) of one sixteenth-note step on
 * the song's beat grid, swing included: odd steps are pushed late by
 * the song's swing amount. This single function times both the music
 * timeline and every chart note, so a note can never drift off the
 * beat the player hears.
 * @param {object} song - A song definition from SONGS.
 * @param {number} step - Global sixteenth-note index from the song start.
 * @returns {number} Grid time in seconds, rounded to milliseconds.
 */
export function gridTimeForStep(song, step) {
  const stepSeconds = songStepSeconds(song);
  const swing = song.swing || 0;
  return Math.round((step * stepSeconds + (step % 2 === 1 ? swing * stepSeconds : 0)) * 1000) / 1000;
}

/**
 * Convert a note name (`C4`, `F#5`, `Bb3`) to a MIDI number.
 * @param {string} name - The note name.
 * @returns {number|null} The MIDI number, or null when unparsable.
 */
export function noteNameToMidi(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(String(name || ''));
  if (!match) return null;
  let pitch = NOTE_PITCH[match[1]];
  if (match[2] === '#') pitch += 1;
  if (match[2] === 'b') pitch -= 1;
  return 12 * (Number(match[3]) + 1) + pitch;
}

/**
 * The nearest MIDI number with a pitch class to a target register.
 * @param {number} pitchClass - Pitch class 0 (C) to 11 (B).
 * @param {number} target - The register to aim for.
 * @returns {number} The MIDI number.
 */
function midiNear(pitchClass, target) {
  const below = target - ((target - pitchClass) % 12 + 12) % 12;
  return target - below > 6 ? below + 12 : below;
}

/**
 * Parse a chord symbol into its root pitch class and sounding tones.
 * @param {string} symbol - For example `C`, `Am`, `Dm9` or `Bbmaj7`.
 * @param {number} [voiceTarget=62] - Register the chord tones sit near.
 * @returns {{rootPc: number, tones: Array<number>, third: number, seventh: number}} The chord.
 */
export function parseChord(symbol, voiceTarget = 62) {
  const match = /^([A-G])(#|b)?(.*)$/.exec(String(symbol || 'C'));
  const rootPc = (((NOTE_PITCH[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0)) % 12) + 12) % 12;
  const quality = match[3] || '';
  const intervals = QUALITY_INTERVALS[quality] || QUALITY_INTERVALS[''];
  const rootMidi = midiNear(rootPc, voiceTarget);
  return {
    rootPc,
    tones: intervals.map((interval) => rootMidi + interval),
    third: intervals[1] || 4,
    seventh: intervals.length > 3 ? intervals[3] : 10,
  };
}

/**
 * Interval in semitones for a bass or arp pattern digit over a chord.
 * @param {string} digit - One pattern character.
 * @param {object} chord - A parsed chord from parseChord.
 * @returns {number|null} Semitones above the chord root, or null.
 */
function toneInterval(digit, chord) {
  if (digit === '3') return chord.third;
  if (digit === '7') return chord.seventh;
  if (Object.prototype.hasOwnProperty.call(TONE_INTERVALS, digit)) return TONE_INTERVALS[digit];
  return null;
}

/**
 * Pad or trim a pattern string to one bar of 16 steps.
 * @param {string} pattern - The pattern text.
 * @returns {string} Exactly 16 characters.
 */
function steps16(pattern) {
  return String(pattern || '').slice(0, 16).padEnd(16, '.');
}

/**
 * Expand one melody line (an array of eighth-note bar strings) into
 * timed lead events for the given starting bar.
 * @param {Array<string>} bars - Bar strings of note tokens.
 * @param {number} startBar - Global bar index of the first bar.
 * @param {object} song - The song being expanded (tempo and swing).
 * @returns {Array<object>} Lead events with t, midi and dur in seconds.
 */
function expandMelody(bars, startBar, song) {
  const stepSeconds = songStepSeconds(song);
  const events = [];
  bars.forEach((barText, barOffset) => {
    const tokens = String(barText).split(/\s+/).filter(Boolean);
    let held = null;
    tokens.forEach((token, index) => {
      const step = (startBar + barOffset) * 16 + index * 2;
      if (token === '-') {
        if (held) held.dur += stepSeconds * 2;
        return;
      }
      if (token === '.') {
        held = null;
        return;
      }
      const midi = noteNameToMidi(token);
      if (midi === null) {
        held = null;
        return;
      }
      held = {
        t: gridTimeForStep(song, step),
        type: 'lead',
        midi,
        dur: stepSeconds * 2,
        step,
        bar: startBar + barOffset,
      };
      events.push(held);
    });
  });
  return events;
}

/**
 * Expand a full song into its sorted event timeline. The same expansion
 * feeds playback and chart generation, so every machine agrees.
 * @param {object} song - A song definition from SONGS.
 * @returns {{durationSec: number, totalBars: number, events: Array<object>}} The timeline.
 */
export function expandSong(song) {
  const stepSeconds = songStepSeconds(song);
  const events = [];
  let bar = 0;
  for (const section of song.sections) {
    const progression = section.progression || song.progression;
    const drums = song.drums[section.drums] || {};
    const bassPattern = steps16(song.bassPatterns[section.bass]);
    const chordPattern = steps16(song.chordPatterns[section.chords]);
    const arpPattern = section.arp ? steps16(song.arpPatterns[section.arp]) : '';
    const when = (step) => gridTimeForStep(song, step);
    for (let sectionBar = 0; sectionBar < section.bars; sectionBar += 1) {
      const chord = parseChord(progression[sectionBar % progression.length], song.voiceTarget || 62);
      const bassRoot = midiNear(chord.rootPc, song.bassTarget || 41);
      const barStep = bar * 16;
      for (let stepInBar = 0; stepInBar < 16; stepInBar += 1) {
        const step = barStep + stepInBar;
        const at = when(step);
        for (const kind of ['kick', 'snare', 'clap', 'hat', 'openHat']) {
          if (drums[kind] && steps16(drums[kind])[stepInBar] === 'x') {
            events.push({ t: at, type: kind, dur: stepSeconds, step, bar, energy: section.energy });
          }
        }
        const bassDigit = bassPattern[stepInBar];
        if (bassDigit !== '.') {
          const interval = toneInterval(bassDigit, chord);
          if (interval !== null) {
            let ahead = stepInBar + 1;
            while (ahead < 16 && bassPattern[ahead] === '.') ahead += 1;
            const gate = ahead - stepInBar;
            events.push({
              t: at, type: 'bass', midi: bassRoot + interval,
              dur: Math.min(gate, song.bassGateSteps || 2) * stepSeconds,
              step, bar, energy: section.energy,
            });
          }
        }
        if (chordPattern[stepInBar] === 'x') {
          let ahead = stepInBar + 1;
          while (ahead < 16 && chordPattern[ahead] === '.') ahead += 1;
          events.push({
            t: at, type: 'chord', notes: chord.tones.slice(),
            dur: Math.min(ahead - stepInBar, 8) * stepSeconds,
            step, bar, energy: section.energy,
          });
        }
        const arpDigit = arpPattern[stepInBar];
        if (arpDigit && arpDigit !== '.') {
          const interval = toneInterval(arpDigit, chord);
          if (interval !== null) {
            events.push({
              t: at, type: 'arp', midi: chord.tones[0] + 12 + interval,
              dur: stepSeconds, step, bar, energy: section.energy,
            });
          }
        }
      }
      bar += 1;
    }
    // Lead lines: a section names one line, or several lines that take
    // turns every few bars (the phrase and its variation).
    const lineNames = section.leads || (section.lead ? [section.lead] : []);
    let lineBar = bar - section.bars;
    let lineIndex = 0;
    while (lineNames.length > 0 && lineBar < bar) {
      const line = song.melodies[lineNames[lineIndex % lineNames.length]] || [];
      const take = Math.min(line.length, bar - lineBar);
      if (take > 0) {
        for (const event of expandMelody(line.slice(0, take), lineBar, song)) {
          events.push({ ...event, energy: section.energy });
        }
      }
      lineBar += Math.max(1, take);
      lineIndex += 1;
    }
  }
  events.sort((a, b) => (a.t - b.t) || ((EVENT_ORDER[a.type] ?? 9) - (EVENT_ORDER[b.type] ?? 9)));
  return { durationSec: Math.round(bar * 16 * stepSeconds * 10) / 10, totalBars: bar, events };
}

const expandedCache = new Map();

/**
 * The expanded timeline of a catalog song, computed once per song id.
 * @param {string} songId - Catalog id.
 * @returns {{durationSec: number, totalBars: number, events: Array<object>}|null} The timeline.
 */
export function getSongTimeline(songId) {
  const song = SONGS.find((entry) => entry.id === songId) || null;
  if (!song) return null;
  if (!expandedCache.has(song.id)) expandedCache.set(song.id, expandSong(song));
  return expandedCache.get(song.id);
}

/**
 * Look up a catalog song by id.
 * @param {string} songId - Catalog id.
 * @returns {object|null} The song definition, or null.
 */
export function getSong(songId) {
  return SONGS.find((entry) => entry.id === songId) || null;
}

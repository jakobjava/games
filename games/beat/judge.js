// Local judgment for Beat Battle (see the game contract, "Local
// judgment"): each machine judges its own player's key presses
// against the shared chart and the shared song clock, corrected by
// the player's saved audio offset, and sends the judgments to the
// host as input hits. This module is the pure client-side judge: it
// knows nothing about the DOM or audio; the client glue feeds it
// press and release times on the synced clock. It also holds the
// scoring table the host applies when it validates those hits.

import { gradeForOffset } from './chart.js';

export const WINDOW_MS = 110;

/** Points for a head hit by grade, before the combo multiplier. */
export const GRADE_POINTS = { perfect: 300, great: 200, good: 100, miss: 0 };
/** Points for completing a hold note's tail, before the multiplier. */
export const HOLD_POINTS = 150;

/**
 * The combo multiplier for a combo length: x1, then +1 every ten
 * notes in a row, capped at x4.
 * @param {number} combo - Current combo length.
 * @returns {number} The multiplier, 1 to 4.
 */
export function comboMultiplier(combo) {
  return Math.min(4, 1 + Math.floor(Math.max(0, combo) / 10));
}

/**
 * Create the local judge for one player and one chart.
 * @param {object} chart - A chart from buildChart.
 * @param {object} [opts] - offsetMs: the saved audio offset corrected
 *   for (positive when taps land after the beat they aimed at).
 * @returns {object} The judge with press, release, poll, drainHits,
 *   drainFeedback, heldLanes and reset methods.
 */
export function createLocalJudge(chart, opts = {}) {
  const offsetSec = (typeof opts.offsetMs === 'number' && Number.isFinite(opts.offsetMs)
    ? opts.offsetMs : 0) / 1000;
  const notes = (chart && chart.notes) || [];
  const headDone = new Array(notes.length).fill(false);
  const tailDone = new Array(notes.length).fill(false);
  const held = [false, false, false, false];
  const pendingTails = new Map();
  let hits = [];
  let feedback = [];
  let expireIndex = 0;

  function corrected(songTimeSec) {
    return songTimeSec - offsetSec;
  }

  function pushFeedback(entry) {
    feedback.push(entry);
  }

  /**
   * Judge a lane press at a song-clock time (seconds, before offset
   * correction). Finds the nearest unjudged note in that lane inside
   * the good window; an empty tap judges nothing.
   * @param {number} lane - Lane 0 to 3.
   * @param {number} songTimeSec - Press time on the song clock.
   * @returns {object} {hit, index, grade, lane} for the press.
   */
  function press(lane, songTimeSec) {
    if (lane < 0 || lane > 3 || !Number.isFinite(songTimeSec)) {
      return { hit: false, index: -1, grade: 'miss', lane };
    }
    held[lane] = true;
    const at = corrected(songTimeSec);
    let bestIndex = -1;
    let bestAbs = Infinity;
    for (let index = 0; index < notes.length; index += 1) {
      const note = notes[index];
      if (note.lane !== lane || headDone[index]) continue;
      const diff = Math.abs(at - note.t);
      if (diff < bestAbs && diff <= WINDOW_MS / 1000) {
        bestAbs = diff;
        bestIndex = index;
      }
    }
    if (bestIndex === -1) return { hit: false, index: -1, grade: 'miss', lane };
    const note = notes[bestIndex];
    headDone[bestIndex] = true;
    const offsetMs = Math.round((at - note.t) * 1000);
    const grade = gradeForOffset(offsetMs);
    hits.push([bestIndex, offsetMs]);
    if (note.dur > 0) {
      pendingTails.set(bestIndex, { lane, end: note.end });
    }
    pushFeedback({ grade, index: bestIndex, lane, kind: 'head', at: note.t });
    return { hit: true, index: bestIndex, grade, lane };
  }

  /**
   * Judge a lane release: letting go of a hold more than a window
   * before its end fails the tail at once (the host will expire it
   * too, but the player gets instant feedback here).
   * @param {number} lane - Lane 0 to 3.
   * @param {number} songTimeSec - Release time on the song clock.
   * @returns {void}
   */
  function release(lane, songTimeSec) {
    if (lane < 0 || lane > 3) return;
    held[lane] = false;
    const at = corrected(Number.isFinite(songTimeSec) ? songTimeSec : 0);
    for (const [index, tail] of [...pendingTails.entries()]) {
      if (tail.lane !== lane) continue;
      if (at < tail.end - WINDOW_MS / 1000) {
        tailDone[index] = true;
        pendingTails.delete(index);
        pushFeedback({ grade: 'miss', index, lane, kind: 'tail', at: tail.end });
      }
    }
  }

  /**
   * Advance time-based judgment: complete held tails whose end window
   * has opened, fail tails left behind, and expire missed heads.
   * Call every tick or frame while playing.
   * @param {number} songTimeSec - Current time on the song clock.
   * @returns {void}
   */
  function poll(songTimeSec) {
    if (!Number.isFinite(songTimeSec)) return;
    const at = corrected(songTimeSec);
    for (const [index, tail] of [...pendingTails.entries()]) {
      if (held[tail.lane] && at >= tail.end - WINDOW_MS / 1000) {
        tailDone[index] = true;
        pendingTails.delete(index);
        const offsetMs = Math.max(-WINDOW_MS, Math.min(WINDOW_MS, Math.round((at - tail.end) * 1000)));
        hits.push([index, offsetMs]);
        pushFeedback({ grade: 'hold', index, lane: tail.lane, kind: 'tail', at: tail.end });
      } else if (at > tail.end + WINDOW_MS / 1000) {
        tailDone[index] = true;
        pendingTails.delete(index);
        pushFeedback({ grade: 'miss', index, lane: tail.lane, kind: 'tail', at: tail.end });
      }
    }
    while (expireIndex < notes.length && at > notes[expireIndex].t + WINDOW_MS / 1000) {
      const note = notes[expireIndex];
      if (!headDone[expireIndex]) {
        headDone[expireIndex] = true;
        if (note.dur > 0) {
          tailDone[expireIndex] = true;
          pendingTails.delete(expireIndex);
        }
        pushFeedback({ grade: 'miss', index: expireIndex, lane: note.lane, kind: 'head', at: note.t });
      }
      expireIndex += 1;
    }
  }

  return {
    press,
    release,
    poll,
    /**
     * Take the judgments queued since the last drain, as
     * `[noteIndex, offsetMs]` pairs ready to send to the host.
     * @returns {Array<Array<number>>} New hits (empty when none).
     */
    drainHits() {
      const out = hits;
      hits = [];
      return out;
    },
    /**
     * Take the feedback entries queued since the last drain
     * (grade words for the local screen).
     * @returns {Array<object>} New feedback entries.
     */
    drainFeedback() {
      const out = feedback;
      feedback = [];
      return out;
    },
    /**
     * The lanes currently held, as four booleans.
     * @returns {Array<boolean>} Held flags per lane.
     */
    heldLanes() {
      return held.slice();
    },
    /**
     * Whether a note index has been judged (head) locally.
     * @param {number} index - Note index.
     * @returns {boolean} True when judged.
     */
    isHeadDone(index) {
      return headDone[index] === true;
    },
  };
}

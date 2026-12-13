// Client-side glue for Beat Battle: the lane key listeners, the
// local judge instance, music start against the shared song clock,
// and the calibration session. This is the only beat module that
// touches browser globals, and it does so lazily on the first render
// or tick input (never at import time, so the game loads in Node).
// The pure judging math lives in judge.js.

import { music } from '../../src/audio/music.js';
import { getChart } from './chart.js';
import { createLocalJudge } from './judge.js';
import { createCalibration, loadOffsetMs } from './calibration.js';

const LANE_KEYS = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3 };

/**
 * Mutable client-side state shared with the renderer.
 * @returns {object} The shared beat client state.
 */
export const beatClient = {
  judge: null,
  judgeKey: '',
  musicKey: '',
  musicView: null,
  audioBlocked: false,
  finaleKey: '',
  finaleCueKey: '',
  finaleCueIndex: -1,
  lastFxAt: 0,
  fxSeen: {},
  fxKey: '',
  clockFn: null,
  savedOffsetMs: loadOffsetMs(),
  lastFeedback: null,
  introPending: false,
  attached: false,
  eventQueue: [],
  calibration: null,
};

beatClient.calibration = createCalibration({
  onDone(offsetMs) {
    beatClient.savedOffsetMs = offsetMs;
    // The clicks own the music session while they run; freeing the
    // music key lets the song (re)start against its shared start time.
    music.stop();
    beatClient.musicKey = '';
    beatClient.audioBlocked = false;
    beatClient.judgeKey = '';
  },
});

function nowFromClock() {
  return beatClient.clockFn ? beatClient.clockFn() : 0;
}

function rememberClock(ctx) {
  if (ctx && ctx.clock && typeof ctx.clock.hostNow === 'function') {
    beatClient.clockFn = () => ctx.clock.hostNow();
  }
}

/**
 * Start (or restart) the calibration click track and session.
 * @returns {void}
 */
function startCalibration() {
  const now = nowFromClock();
  const times = music.playClicks({
    startAtHostMs: now + 700,
    hostNowMs: now,
    intervalMs: 600,
    count: 14,
  });
  beatClient.calibration.start(times);
  beatClient.musicKey = '';
}

/**
 * Cancel an active calibration and its clicks.
 * @returns {void}
 */
function cancelCalibration() {
  beatClient.calibration.cancel();
  music.stop();
  beatClient.musicKey = '';
  beatClient.audioBlocked = false;
}

/**
 * Resume the audio context from a user gesture (any key press or click).
 * Browsers keep a fresh AudioContext suspended until a gesture resumes
 * it, so without this the song can be scheduled in silence. When the
 * song was blocked, it restarts aligned to the shared song start at the
 * current song position, instead of playing late against the chart.
 * @returns {boolean} True when audio could be unlocked.
 */
export function unlockBeatAudio() {
  let ok = false;
  try {
    ok = typeof music.unlock === 'function' ? music.unlock() : false;
  } catch {
    ok = false;
  }
  if (!ok) {
    if (beatClient.musicKey) {
      beatClient.audioBlocked = true;
    }
    return false;
  }
  const wasBlocked = beatClient.audioBlocked;
  if (music.audioBlocked === false) {
    beatClient.audioBlocked = false;
  }
  if (wasBlocked && beatClient.musicView && beatClient.musicView.songStart) {
    beatClient.audioBlocked = false;
    beatClient.musicKey = '';
    ensureBeatMusic(beatClient.musicView, null, nowFromClock());
  }
  return true;
}

/**
 * Attach the lane and calibration key listeners, once.
 * @returns {void}
 */
export function ensureBeatListeners() {
  if (beatClient.attached) return;
  if (typeof globalThis.addEventListener !== 'function') return;
  beatClient.attached = true;
  const onKeyDown = (event) => {
    if (!event) return;
    // Any first key press is the player's chance to satisfy the browser
    // autoplay rule: unlock audio before judging the press itself.
    unlockBeatAudio();
    if (event.repeat) return;
    if (event.code === 'KeyC') {
      if (beatClient.calibration.isActive()) {
        cancelCalibration();
      } else if (beatClient.introPending) {
        startCalibration();
      }
      return;
    }
    const lane = LANE_KEYS[event.code];
    if (lane === undefined) return;
    const at = nowFromClock();
    if (beatClient.calibration.isActive()) {
      beatClient.calibration.tap(at);
      return;
    }
    beatClient.eventQueue.push({ type: 'down', lane, at });
  };
  const onKeyUp = (event) => {
    if (!event) return;
    const lane = LANE_KEYS[event.code];
    if (lane === undefined) return;
    if (beatClient.calibration.isActive()) return;
    beatClient.eventQueue.push({ type: 'up', lane, at: nowFromClock() });
  };
  const onPointerDown = () => {
    unlockBeatAudio();
  };
  beatClient.onKeyDown = onKeyDown;
  beatClient.onKeyUp = onKeyUp;
  beatClient.onPointerDown = onPointerDown;
  globalThis.addEventListener('keydown', onKeyDown);
  globalThis.addEventListener('keyup', onKeyUp);
  globalThis.addEventListener('pointerdown', onPointerDown);
}

/**
 * Stop the music, the clicks and the key listeners; reset the judge
 * so the next match starts clean. Called by the match scene teardown.
 * @returns {void}
 */
export function destroyBeatClient() {
  if (beatClient.attached && typeof globalThis.removeEventListener === 'function') {
    globalThis.removeEventListener('keydown', beatClient.onKeyDown);
    globalThis.removeEventListener('keyup', beatClient.onKeyUp);
    globalThis.removeEventListener('pointerdown', beatClient.onPointerDown);
  }
  beatClient.attached = false;
  beatClient.onKeyDown = null;
  beatClient.onKeyUp = null;
  beatClient.onPointerDown = null;
  cancelCalibration();
  music.stop();
  beatClient.judge = null;
  beatClient.judgeKey = '';
  beatClient.musicKey = '';
  beatClient.musicView = null;
  beatClient.audioBlocked = false;
  beatClient.finaleKey = '';
  beatClient.finaleCueKey = '';
  beatClient.finaleCueIndex = -1;
  beatClient.fxSeen = {};
  beatClient.fxKey = '';
  beatClient.lastFxAt = 0;
  beatClient.eventQueue = [];
  beatClient.lastFeedback = null;
  beatClient.introPending = false;
}

/**
 * Make sure the local judge matches the view's song, chart and the
 * saved offset, recreating it when any of them change.
 * @param {object} view - The current view.
 * @returns {object|null} The judge, or null without a song.
 */
function syncJudge(view) {
  if (!view || !view.songId) return null;
  const key = `${view.songId}|${view.difficulty}|${view.chartSeed}|${view.songStart || 0}|${beatClient.savedOffsetMs}`;
  if (key !== beatClient.judgeKey || !beatClient.judge) {
    const chart = getChart(view.songId, view.difficulty, view.chartSeed);
    beatClient.judge = createLocalJudge(chart, { offsetMs: beatClient.savedOffsetMs });
    beatClient.judgeKey = key;
    beatClient.lastFeedback = null;
    beatClient.eventQueue = [];
  }
  return beatClient.judge;
}

/**
 * Drain judge feedback into the shared last-feedback slot the
 * renderer draws (the newest word wins).
 * @param {object} judge - The local judge.
 * @returns {void}
 */
function drainFeedback(judge) {
  const entries = judge.drainFeedback();
  if (entries.length > 0) {
    beatClient.lastFeedback = { ...entries[entries.length - 1], shownAtHostMs: nowFromClock() };
  }
}

/**
 * Ensure the song is playing against the shared start time. Called
 * every render frame; starts the music once per match (and restarts
 * it after a calibration has borrowed the music session).
 * @param {object} view - The current view.
 * @param {object} [ctx] - The render context (with the shared clock).
 * @param {number} [hostNowOverride] - Host-clock ms to start against
 *   instead of the remembered clock (the unlock restart path).
 * @returns {void}
 */
export function ensureBeatMusic(view, ctx, hostNowOverride) {
  if (ctx) rememberClock(ctx);
  ensureBeatListeners();
  if (beatClient.calibration.isActive()) return;
  if (!view || !view.songId || !view.songStart) return;
  // Remembered for the unlock restart: the same shared song start and
  // song, restarted from the current position when audio unblocks.
  beatClient.musicView = view;
  syncJudge(view);
  // The finale begins: ring the song's final chord once (per song
  // start), replacing the song tail that is still scheduling out.
  if (view.phase === 'finale') {
    const finaleKey = `${view.songStart}|${view.songId}`;
    if (beatClient.finaleKey !== finaleKey
      && music.playFinaleChord(view.songId)) {
      beatClient.finaleKey = finaleKey;
      beatClient.audioBlocked = music.audioBlocked === true;
    }
    return;
  }
  const key = `${view.songStart}|${view.songId}`;
  if (beatClient.musicKey === key) {
    // Keep the blocked flag honest as the context resumes on its own.
    if (typeof music.audioBlocked === 'boolean') {
      beatClient.audioBlocked = music.audioBlocked;
    }
    return;
  }
  // A client clock with no ping sample yet reports a meaningless host
  // time; starting the song against it would bake in a wrong offset.
  // Wait for the first sample (the host clock always has one).
  const clock = ctx && ctx.clock;
  if (clock && clock.rtt === null) return;
  const started = music.playSong(view.songId, {
    startAtHostMs: view.songStart,
    hostNowMs: typeof hostNowOverride === 'number' ? hostNowOverride : nowFromClock(),
  });
  if (started) {
    beatClient.musicKey = key;
    beatClient.audioBlocked = music.audioBlocked === true;
  }
}

/**
 * Stamp this tick's local judgments onto the local player's input:
 * process queued lane presses and releases through the judge, poll
 * holds, then attach the fresh hits and held lanes. Called by the
 * match scene once per tick while playing.
 * @param {object} input - The tick or raw input being sent.
 * @param {object} ctx - The judge context (clock, view, myId).
 * @returns {object} The input, with hits and lanes attached.
 */
export function prepareBeatInput(input, ctx) {
  rememberClock(ctx);
  ensureBeatListeners();
  beatClient.introPending = false;
  const view = ctx && ctx.view;
  const judge = syncJudge(view);
  if (!judge || !view.songStart) return input;
  const songStart = view.songStart;
  const queued = beatClient.eventQueue.splice(0, beatClient.eventQueue.length);
  for (const event of queued) {
    const songTime = (event.at - songStart) / 1000;
    if (event.type === 'down') {
      judge.press(event.lane, songTime);
      drainFeedback(judge);
    } else {
      judge.release(event.lane, songTime);
      drainFeedback(judge);
    }
  }
  judge.poll((nowFromClock() - songStart) / 1000);
  drainFeedback(judge);
  const hits = judge.drainHits();
  if (hits.length > 0) input.hits = hits;
  input.lanes = judge.heldLanes();
  return input;
}

/**
 * Mark that the intro card is showing (so the C key can open the
 * calibration) and remember the context clock.
 * @param {object} ctx - The intro context.
 * @returns {void}
 */
export function noteBeatIntro(ctx) {
  rememberClock(ctx);
  ensureBeatListeners();
  beatClient.introPending = true;
}

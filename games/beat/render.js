// The Beat Battle stage render: the beat-synced backdrop and
// dancing side stages (stage.js), the big highway (highway.js), the
// top HUD (hud.js), hit bursts and judgment words, and the local
// dancer front and centre. The own finale (final chord, count-up
// reveal, winner solo) lives in finale.js. Note positions always
// come from the shared song clock minus the saved audio offset, so
// every machine draws the same highway at the same moment.

import { alpha, palette } from '../../src/gfx/palette.js';
import { getChart } from './chart.js';
import { getSong } from '../../src/audio/songs.js';
import { comboMultiplier } from './judge.js';
import { sfx } from '../../src/audio/sfx.js';
import { drawBackdrop, drawDancer, stageSpot, localDancerSpot, RISER_TOP_Y } from './stage.js';
import { LANE_COLORS, HIGHWAY_X, HIT_Y, laneCenter, drawHighway } from './highway.js';
import { drawHud } from './hud.js';
import { drawBeatFinale } from './finale.js';
import { beatClient } from './client.js';

const GRADED_SOUNDS = {
  perfect: 'headshotConfirm',
  great: 'hitConfirm',
  good: 'hitConfirm',
  hold: 'pickup',
};

const GRADE_STYLE = {
  perfect: { label: 'Perfect', color: palette.accent },
  great: { label: 'Great', color: palette.success },
  good: { label: 'Good', color: palette.water },
  hold: { label: 'Hold!', color: palette.success },
  miss: { label: 'Miss', color: palette.danger },
};

/**
 * The song-clock time to draw at: the shared clock minus the song
 * start and the saved audio offset, falling back to the snapshot time.
 * @param {object} view - The current view.
 * @param {object} ctx - The render context (with the shared clock).
 * @returns {number} Elapsed song seconds, never negative.
 */
export function songElapsedForView(view, ctx) {
  const offsetSec = (beatClient.savedOffsetMs || 0) / 1000;
  if (view && view.songStart && ctx && ctx.clock
    && typeof ctx.clock.hostNow === 'function') {
    return Math.max(0, (ctx.clock.hostNow() - view.songStart) / 1000 - offsetSec);
  }
  return Math.max(0, (view && view.time) || 0);
}

/**
 * The visible logical rectangle (`r.view`), falling back to 1920x1080.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x)) return r.view;
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Spend fresh judgments as effects: a burst and a soft sound for the
 * local player's own hits, smaller bursts over other dancers when
 * their snapshot grade changes. Each judgment spends exactly once.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The current view.
 * @param {object} spotsById - Dancer spot per player id.
 * @param {Map} playersById - Frame players by id (for slot colors).
 * @param {number} elapsed - Song-clock seconds.
 * @returns {void}
 */
function consumeEffects(r, view, spotsById, playersById, elapsed) {
  const fxKey = `${view.songStart || 0}|${view.songId}`;
  if (beatClient.fxKey !== fxKey) {
    beatClient.fxKey = fxKey;
    beatClient.fxSeen = {};
    beatClient.lastFxAt = 0;
  }
  const feedback = beatClient.lastFeedback;
  if (feedback && feedback.shownAtHostMs && feedback.shownAtHostMs !== beatClient.lastFxAt
    && typeof feedback.lane === 'number') {
    beatClient.lastFxAt = feedback.shownAtHostMs;
    const x = laneCenter(feedback.lane);
    const counts = { perfect: 16, great: 11, good: 7, hold: 12, miss: 5 };
    if (r.particles && typeof r.particles.burst === 'function') {
      r.particles.burst(x, HIT_Y, {
        count: counts[feedback.grade] || 6,
        colors: feedback.grade === 'miss'
          ? [palette.stone, palette.textMuted]
          : [LANE_COLORS[feedback.lane], palette.accent, palette.text],
        shape: feedback.grade === 'perfect' ? 'star' : 'circle',
        speed: feedback.grade === 'miss' ? [60, 160] : [130, 380],
        size: [4, 10],
        life: [0.3, 0.65],
        gravity: 500,
      });
    }
    const soundName = GRADED_SOUNDS[feedback.grade];
    if (soundName) sfx.play(soundName);
    if (feedback.grade === 'perfect' && r.camera && typeof r.camera.shake === 'function') {
      r.camera.shake(2);
    }
  }
  for (const entry of view.players || []) {
    const seenKey = `${entry.lastGrade}|${entry.lastAt}`;
    const previous = beatClient.fxSeen[entry.id];
    beatClient.fxSeen[entry.id] = seenKey;
    if (!previous || previous === seenKey || !entry.lastGrade) continue;
    if (elapsed - entry.lastAt > 1) continue;
    const spot = spotsById[entry.id];
    if (!spot || !r.particles || typeof r.particles.burst !== 'function') continue;
    const slot = (playersById.get(entry.id) || {}).slot ?? 0;
    const playerColor = palette[`p${slot}`] || palette.accent;
    const counts = { perfect: 9, great: 7, good: 4, hold: 7, miss: 3 };
    r.particles.burst(spot.x, spot.y - 120, {
      count: counts[entry.lastGrade] || 4,
      colors: [playerColor, palette.text],
      shape: entry.lastGrade === 'perfect' ? 'star' : 'circle',
      speed: [90, 260],
      size: [4, 8],
      life: [0.3, 0.55],
      gravity: 420,
    });
  }
}

/**
 * Draw the play scene: backdrop, dancing stage, highway, local
 * dancer, HUD and the local judgment word with its combo line.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderBeat(r, view, ctx) {
  if (!r || !r.shape || !view) return;
  const elapsed = songElapsedForView(view, ctx);
  if (view.phase === 'finale') {
    drawBeatFinale(r, view, ctx, elapsed);
    return;
  }
  const rect = visibleRect(r);
  const song = getSong(view.songId);
  const bpm = song ? song.bpm : 120;
  const pulse = drawBackdrop(r, rect, elapsed, bpm);

  const entriesById = new Map((view.players || []).map((entry) => [entry.id, entry]));
  const playersById = new Map((ctx.players || []).map((player) => [player.id, player]));
  const spotsById = {};
  let otherIndex = 0;
  for (const player of ctx.players || []) {
    if (player.id === ctx.myId) continue;
    const spot = stageSpot(otherIndex);
    otherIndex += 1;
    spotsById[player.id] = spot;
    drawDancer(r, player, entriesById.get(player.id), {
      x: spot.x, y: spot.y, elapsed, bpm, mode: ctx.mode || 'ffa',
      facing: spot.side > 0 ? 0 : Math.PI,
      showGradeWord: spot.y <= RISER_TOP_Y,
    });
  }

  let chart = null;
  try {
    chart = getChart(view.songId, view.difficulty, view.chartSeed);
  } catch {
    chart = null;
  }
  const myEntry = entriesById.get(ctx.myId) || null;
  const heldLanes = beatClient.judge
    ? beatClient.judge.heldLanes()
    : (myEntry && myEntry.lanes) || [false, false, false, false];
  drawHighway(r, view, chart, elapsed, pulse, heldLanes, bpm);

  // The local dancer takes a free front-riser spot beside the
  // highway (never on it: nothing may cover the highway or its key
  // labels), facing the stage centre.
  const myPlayer = playersById.get(ctx.myId);
  if (myPlayer) {
    const localSpot = localDancerSpot(otherIndex);
    drawDancer(r, myPlayer, myEntry, {
      x: localSpot.x, y: localSpot.y, elapsed, bpm, mode: ctx.mode || 'ffa',
      mine: true, facing: localSpot.x < HIGHWAY_X ? 0 : Math.PI, scale: 1.5,
      showGradeWord: false,
    });
    // The local spot is also where this player's bursts land.
    spotsById[ctx.myId] = localSpot;
  }

  consumeEffects(r, view, spotsById, playersById, elapsed);
  drawHud(r, view, ctx, elapsed, song);
  drawSoundHint(r);

  // Combo line and the local judgment word over the hit line.
  if (myEntry && myEntry.combo >= 10) {
    r.text(`${myEntry.combo} combo · x${comboMultiplier(myEntry.combo)}`, HIGHWAY_X, HIT_Y - 118, {
      font: 'display', size: 34, weight: 700, align: 'center', baseline: 'middle',
      color: palette.accent, outline: { color: palette.ink, width: 8 },
    });
  }
  const feedback = beatClient.lastFeedback;
  if (feedback && ctx.clock && typeof ctx.clock.hostNow === 'function') {
    const age = (ctx.clock.hostNow() - (feedback.shownAtHostMs || 0)) / 1000;
    const style = GRADE_STYLE[feedback.grade];
    if (style && age >= 0 && age < 0.7) {
      const pop = 1 + 0.3 * Math.exp(-age * 5);
      r.text(style.label, HIGHWAY_X, HIT_Y - 185, {
        font: 'display', size: Math.round(64 * pop), weight: 700, align: 'center', baseline: 'middle',
        color: style.color, alpha: 1 - age / 0.7,
        outline: { color: palette.ink, width: 10 },
      });
    }
  }
}

/**
 * The small hint shown while the browser still has the audio context
 * suspended: one key press resumes it and restarts the song aligned.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawSoundHint(r) {
  if (!r || !r.text || !beatClient.audioBlocked) return;
  const rect = visibleRect(r);
  const label = 'Press any key for sound';
  const width = 520;
  const x = rect.x + rect.w / 2 - width / 2;
  const y = rect.y + rect.h - 52;
  r.shape.roundRect(x, y - 26, width, 52, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  r.text(label, rect.x + rect.w / 2, y, {
    size: 28, weight: 800, align: 'center', baseline: 'middle',
    color: palette.accent,
  });
}

/**
 * Draw the calibration screen (full-screen over the intro card) from
 * the calibration snapshot.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawCalibrationScreen(r) {
  if (!r || !r.shape || !r.text) return;
  const rect = visibleRect(r);
  const snap = beatClient.calibration.snapshot();
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.82,
  });
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  r.shape.roundRect(cx - 560, cy - 280, 1120, 560, 24, {
    fill: palette.surface, outline: null, width: 0,
  });
  r.text('Calibrate timing', cx, cy - 200, {
    font: 'display', size: 72, weight: 700, align: 'center', baseline: 'middle',
    color: palette.text,
  });
  r.text('Tap D, F, J or K along with the clicks.', cx, cy - 110, {
    size: 32, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
  r.text('The offset it finds is saved in this browser.', cx, cy - 62, {
    size: 28, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
  // Progress pips.
  for (let i = 0; i < snap.needed; i += 1) {
    r.shape.circle(cx - (snap.needed - 1) * 34 + i * 68, cy + 40, 24, {
      fill: i < snap.taps ? palette.accent : palette.surface2,
      outline: palette.ink, width: 4,
    });
  }
  if (snap.estimateMs !== null) {
    r.text(`So far: ${snap.estimateMs} ms`, cx, cy + 120, {
      size: 30, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
    });
  }
  r.text('Press C to cancel', cx, cy + 210, {
    size: 26, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
}

/**
 * The intro-card extra: the calibration hint line, or the full
 * calibration screen while it runs.
 * @param {object} r - The renderer drawing kit.
 * @returns {void}
 */
export function drawBeatIntroHint(r) {
  if (!r || !r.text) return;
  if (beatClient.calibration.isActive()) {
    drawCalibrationScreen(r);
    return;
  }
  const rect = visibleRect(r);
  if (beatClient.audioBlocked) {
    r.text('Press any key for sound', rect.x + rect.w / 2, rect.y + rect.h - 108, {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
    });
  }
  r.text(`Press C to calibrate timing · offset ${beatClient.savedOffsetMs} ms`,
    rect.x + rect.w / 2, rect.y + rect.h - 64, {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
    });
}

// Placeholder render for Beat Battle (part A): a working highway so
// the game is fully playable end to end. The big stage look, dancing
// avatars and juicy effects arrive in part B; this keeps the notes,
// the hit line, judgment words and the score list readable now.
// Part B replaces the drawing, not the timing: note positions always
// come from the shared song clock minus the saved audio offset.

import { palette, tint } from '../../src/gfx/palette.js';
import { getChart } from './chart.js';
import { getSong } from '../../src/audio/songs.js';
import { beatClient } from './client.js';

const LANE_COLORS = [palette.p0, palette.p1, palette.p2, palette.p3];
const LANE_KEYS = ['D', 'F', 'J', 'K'];
const HIGHWAY_X = 960;
const LANE_WIDTH = 150;
const HIT_Y = 900;
const APPROACH_SEC = 1.7;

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

function laneCenter(lane) {
  return HIGHWAY_X + (lane - 1.5) * LANE_WIDTH;
}

/**
 * Draw a chunky diamond gem for one note head.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Gem radius.
 * @param {string} fill - Gem color.
 * @param {number} alpha - Alpha 0 to 1.
 * @returns {void}
 */
function drawGem(r, x, y, radius, fill, alpha) {
  r.shape.polygon([
    { x, y: y - radius },
    { x: x + radius * 0.85, y },
    { x, y: y + radius },
    { x: x - radius * 0.85, y },
  ], { fill, outline: palette.ink, width: 5, alpha });
  r.shape.polygon([
    { x, y: y - radius * 0.45 },
    { x: x + radius * 0.38, y },
    { x, y: y + radius * 0.45 },
    { x: x - radius * 0.38, y },
  ], { fill: palette.text, outline: null, width: 0, alpha: alpha * 0.8 });
}

/**
 * Draw the lane receptor shape (a different shape per lane, so lanes
 * read by shape and not only by color).
 * @param {object} r - The renderer drawing kit.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @returns {void}
 */
function drawReceptor(r, lane, x, y) {
  const opts = { fill: LANE_COLORS[lane], outline: palette.ink, width: 4, alpha: 0.9 };
  if (lane === 0) {
    r.shape.circle(x, y, 30, opts);
  } else if (lane === 1) {
    r.shape.polygon([ { x, y: y - 34 }, { x: x + 32, y: y + 26 }, { x: x - 32, y: y + 26 } ], opts);
  } else if (lane === 2) {
    r.shape.roundRect(x - 30, y - 30, 60, 60, 10, opts);
  } else {
    r.shape.polygon([
      { x, y: y - 36 }, { x: x + 30, y }, { x, y: y + 36 }, { x: x - 30, y },
    ], opts);
  }
}

/**
 * Draw the placeholder stage: highway, notes, judgment word and the
 * player score list.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderBeat(r, view, ctx) {
  if (!r || !r.shape || !view) return;
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: palette.night, outline: null, width: 0 });
  r.shape.rect(0, 980, 1920, 100, { fill: palette.surface, outline: null, width: 0 });

  const elapsed = songElapsedForView(view, ctx);
  const duration = view.duration || 100;
  const pxPerSec = (HIT_Y + 140) / APPROACH_SEC;
  let chart = null;
  try {
    chart = getChart(view.songId, view.difficulty, view.chartSeed);
  } catch {
    chart = null;
  }

  // Highway lanes.
  for (let lane = 0; lane < 4; lane += 1) {
    const x = laneCenter(lane) - LANE_WIDTH / 2;
    r.shape.rect(x, rect.y, LANE_WIDTH, rect.h, {
      fill: LANE_COLORS[lane], outline: null, width: 0, alpha: lane % 2 === 0 ? 0.1 : 0.16,
    });
    r.shape.line([
      { x: x + LANE_WIDTH, y: rect.y },
      { x: x + LANE_WIDTH, y: rect.h },
    ], { outline: palette.ink, width: 3, alpha: 0.7 });
  }

  // Notes.
  const myEntry = (view.players || []).find((entry) => entry.id === ctx.myId) || null;
  const heldLanes = beatClient.judge
    ? beatClient.judge.heldLanes()
    : (myEntry && myEntry.lanes) || [false, false, false, false];
  if (chart) {
    for (const note of chart.notes) {
      if (note.t < elapsed - 0.3) continue;
      if (note.t > elapsed + APPROACH_SEC) break;
      const x = laneCenter(note.lane);
      const y = HIT_Y - (note.t - elapsed) * pxPerSec;
      const activeHold = note.dur > 0 && elapsed >= note.t && elapsed <= note.end && heldLanes[note.lane];
      if (note.dur > 0) {
        const tailY = HIT_Y - (note.end - elapsed) * pxPerSec;
        r.shape.roundRect(x - 26, Math.min(tailY, y), 52, Math.max(10, Math.abs(y - tailY)), 12, {
          fill: activeHold ? tint(LANE_COLORS[note.lane], 0.35) : LANE_COLORS[note.lane],
          outline: palette.ink, width: 4, alpha: 0.9,
        });
      }
      drawGem(r, x, y, 30, LANE_COLORS[note.lane], 1);
    }
  }

  // Hit line, receptors and key labels.
  r.shape.rect(laneCenter(0) - LANE_WIDTH * 2, HIT_Y - 3, LANE_WIDTH * 4, 6, {
    fill: palette.accent, outline: null, width: 0, alpha: 0.85,
  });
  for (let lane = 0; lane < 4; lane += 1) {
    if (heldLanes[lane]) {
      r.shape.rect(laneCenter(lane) - LANE_WIDTH / 2, HIT_Y - 40, LANE_WIDTH, 120, {
        fill: LANE_COLORS[lane], outline: null, width: 0, alpha: 0.3,
      });
    }
    drawReceptor(r, lane, laneCenter(lane), HIT_Y);
    r.text(LANE_KEYS[lane], laneCenter(lane), HIT_Y + 78, {
      size: 36, weight: 800, align: 'center', baseline: 'middle',
      color: heldLanes[lane] ? palette.accent : palette.textMuted,
    });
  }

  // Local judgment word, judged on this machine.
  const feedback = beatClient.lastFeedback;
  if (feedback && ctx.clock && typeof ctx.clock.hostNow === 'function') {
    const age = (ctx.clock.hostNow() - (feedback.shownAtHostMs || 0)) / 1000;
    const style = GRADE_STYLE[feedback.grade];
    if (style && age >= 0 && age < 0.7) {
      r.text(style.label, HIGHWAY_X, HIT_Y - 170, {
        font: 'display', size: 64, weight: 700, align: 'center', baseline: 'middle',
        color: style.color, alpha: 1 - age / 0.7,
        outline: { color: palette.ink, width: 10 },
      });
    }
  } else if (myEntry && myEntry.lastGrade && elapsed - (myEntry.lastAt || -10) < 0.5) {
    const style = GRADE_STYLE[myEntry.lastGrade];
    if (style) {
      r.text(style.label, HIGHWAY_X, HIT_Y - 170, {
        font: 'display', size: 56, weight: 700, align: 'center', baseline: 'middle',
        color: style.color, outline: { color: palette.ink, width: 10 },
      });
    }
  }

  // Song progress and title.
  const song = getSong(view.songId);
  r.text(song ? `${song.title} · ${view.difficulty}` : 'Beat Battle', HIGHWAY_X, rect.y + 118, {
    size: 28, weight: 800, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
  const barWidth = 900;
  r.shape.roundRect(HIGHWAY_X - barWidth / 2, rect.y + 146, barWidth, 12, 6, {
    fill: palette.surface2, outline: null, width: 0,
  });
  const progress = Math.max(0, Math.min(1, elapsed / duration));
  if (progress > 0) {
    r.shape.roundRect(HIGHWAY_X - barWidth / 2, rect.y + 146, barWidth * progress, 12, 6, {
      fill: palette.accent, outline: null, width: 0,
    });
  }

  // Player list on the left: avatar, name, score and combo.
  const byId = new Map((ctx.players || []).map((player) => [player.id, player]));
  r.text('Scores', 96, rect.y + 120, {
    size: 30, weight: 800, align: 'left', baseline: 'middle', color: palette.textMuted,
  });
  (view.players || []).forEach((entry, index) => {
    const player = byId.get(entry.id);
    const y = rect.y + 210 + index * 98;
    if (player && r.avatar) {
      r.avatar(140, y + 44, {
        player, mode: ctx.mode || 'ffa',
        expression: entry.combo >= 20 ? 'happy' : entry.lastGrade === 'miss' ? 'hurt' : 'normal',
        scale: 0.62, time: elapsed,
      });
    }
    const mine = entry.id === ctx.myId;
    r.text(mine ? `${player ? player.name : entry.id} (you)` : (player ? player.name : entry.id),
      196, y + 20, {
        size: 26, weight: 800, align: 'left', baseline: 'middle',
        color: mine ? palette.accent : palette.text, maxWidth: 300,
      });
    r.text(`${entry.score}`, 196, y + 52, {
      size: 26, weight: 700, align: 'left', baseline: 'middle', color: palette.text,
    });
    if (entry.combo >= 2) {
      r.text(`${entry.combo} combo`, 196, y + 82, {
        size: 22, weight: 700, align: 'left', baseline: 'middle', color: palette.accent,
      });
    }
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
  r.text(`Press C to calibrate timing · offset ${beatClient.savedOffsetMs} ms`,
    rect.x + rect.w / 2, rect.y + rect.h - 64, {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
    });
}

// The Beat Battle highway: lane slab, scrolling beat lines, chunky
// lane-shaped gem notes, striped hold bodies, receptors and keycaps.
// Lane shapes (circle, triangle, square, diamond) match the lane
// colours so lanes read by shape as well as colour.

import { palette, tint, mix } from '../../src/gfx/palette.js';
import { beatClient } from './client.js';

export const LANE_COLORS = [palette.p0, palette.p1, palette.p2, palette.p3];
export const LANE_KEYS = ['D', 'F', 'J', 'K'];
export const HIGHWAY_X = 960;
export const LANE_WIDTH = 168;
export const HIT_Y = 812;
export const APPROACH_SEC = 1.7;

export function laneCenter(lane) {
  return HIGHWAY_X + (lane - 1.5) * LANE_WIDTH;
}


/**
 * Points of a lane's gem shape (circle lane 0, triangle 1, square 2,
 * diamond 3) so lanes read by shape as well as color.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Overall radius.
 * @returns {Array<{x: number, y: number}>} Polygon points (empty for circle).
 */
function laneShapePoints(lane, x, y, radius) {
  if (lane === 1) {
    return [
      { x, y: y - radius },
      { x: x + radius * 0.92, y: y + radius * 0.78 },
      { x: x - radius * 0.92, y: y + radius * 0.78 },
    ];
  }
  if (lane === 2) {
    const s = radius * 0.82;
    return [
      { x: x - s, y: y - s }, { x: x + s, y: y - s },
      { x: x + s, y: y + s }, { x: x - s, y: y + s },
    ];
  }
  if (lane === 3) {
    return [
      { x, y: y - radius }, { x: x + radius * 0.85, y },
      { x, y: y + radius }, { x: x - radius * 0.85, y },
    ];
  }
  return [];
}

/**
 * Draw one chunky lane-shaped gem with a bright facet and sheen.
 * @param {object} r - The renderer drawing kit.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Overall radius.
 * @param {string} fill - Gem color.
 * @param {number} alpha - Alpha 0 to 1.
 * @returns {void}
 */
function drawLaneGem(r, lane, x, y, radius, fill, alpha) {
  const outline = { fill, outline: palette.ink, width: 5, alpha };
  if (lane === 0) {
    r.shape.circle(x, y, radius * 0.88, outline);
  } else if (lane === 2) {
    const s = radius * 0.82;
    r.shape.roundRect(x - s, y - s, s * 2, s * 2, radius * 0.22, outline);
  } else {
    r.shape.polygon(laneShapePoints(lane, x, y, radius), outline);
  }
  // Facet highlight: a smaller, lighter copy of the shape.
  const facet = tint(fill, 0.45);
  const facetOpts = { fill: facet, outline: null, width: 0, alpha: alpha * 0.85 };
  if (lane === 0) {
    r.shape.circle(x, y - radius * 0.22, radius * 0.42, facetOpts);
  } else if (lane === 2) {
    const s = radius * 0.4;
    r.shape.roundRect(x - s, y - s - radius * 0.18, s * 2, s * 2, radius * 0.14, facetOpts);
  } else {
    r.shape.polygon(
      laneShapePoints(lane, x, y - radius * 0.18, radius * 0.45),
      facetOpts,
    );
  }
  r.shape.circle(x - radius * 0.34, y - radius * 0.42, Math.max(3, radius * 0.16), {
    fill: palette.text, outline: null, width: 0, alpha: alpha * 0.9,
  });
}

/**
 * Draw a lane shape at small size (receptor or hold tail cap).
 * @param {object} r - The renderer drawing kit.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Overall radius.
 * @param {string} fill - Fill color.
 * @param {number} alpha - Alpha 0 to 1.
 * @returns {void}
 */
function drawLaneShape(r, lane, x, y, radius, fill, alpha) {
  const opts = { fill, outline: palette.ink, width: 4, alpha };
  if (lane === 0) {
    r.shape.circle(x, y, radius * 0.88, opts);
  } else if (lane === 2) {
    const s = radius * 0.82;
    r.shape.roundRect(x - s, y - s, s * 2, s * 2, radius * 0.22, opts);
  } else {
    r.shape.polygon(laneShapePoints(lane, x, y, radius), opts);
  }
}

/**
 * Draw the highway slab, lanes, scrolling beat lines, notes, hold
 * bodies, receptors and key labels.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The current view.
 * @param {object} chart - The chart (may be null).
 * @param {number} elapsed - Song-clock seconds.
 * @param {number} pulse - Current beat pulse 0 to 1.
 * @param {Array<boolean>} heldLanes - Local held lanes.
 * @param {number} bpm - Song tempo.
 * @returns {void}
 */
export function drawHighway(r, view, chart, elapsed, pulse, heldLanes, bpm) {
  const slabX = laneCenter(0) - LANE_WIDTH / 2 - 18;
  const slabW = LANE_WIDTH * 4 + 36;
  r.shape.roundRect(slabX, 96, slabW, HIT_Y - 96 + 130, 22, {
    fill: palette.surface, outline: null, width: 0, alpha: 0.97,
  });
  r.shape.roundRect(slabX, 96, slabW, 10, 5, {
    fill: palette.accent, outline: null, width: 0, alpha: 0.5 + 0.3 * pulse,
  });
  const pxPerSec = (HIT_Y - 108) / APPROACH_SEC;
  // Lane tints and separators.
  for (let lane = 0; lane < 4; lane += 1) {
    const x = laneCenter(lane) - LANE_WIDTH / 2;
    r.shape.rect(x, 106, LANE_WIDTH, HIT_Y - 106 + 96, {
      fill: LANE_COLORS[lane], outline: null, width: 0, alpha: lane % 2 === 0 ? 0.1 : 0.17,
    });
    if (lane > 0) {
      r.shape.line([
        { x, y: 106 },
        { x, y: HIT_Y + 96 },
      ], { outline: palette.ink, width: 4, alpha: 0.75 });
    }
  }
  r.shape.line([
    { x: slabX + 6, y: 106 },
    { x: slabX + 6, y: HIT_Y + 96 },
  ], { outline: palette.accent, width: 5, alpha: 0.85 });
  r.shape.line([
    { x: slabX + slabW - 6, y: 106 },
    { x: slabX + slabW - 6, y: HIT_Y + 96 },
  ], { outline: palette.accent, width: 5, alpha: 0.85 });

  // Scrolling beat lines (stronger every bar) to aim taps by.
  const beatSec = 60 / Math.max(30, bpm || 120);
  let beatIndex = Math.max(0, Math.ceil(elapsed / beatSec));
  for (;;) {
    const y = HIT_Y - (beatIndex * beatSec - elapsed) * pxPerSec;
    if (y < 104) break;
    const barLine = beatIndex % 4 === 0;
    r.shape.line([
      { x: slabX + 10, y },
      { x: slabX + slabW - 10, y },
    ], { outline: palette.ink, width: barLine ? 4 : 2, alpha: barLine ? 0.32 : 0.16 });
    beatIndex += 1;
    if (beatIndex > Math.ceil(elapsed / beatSec) + 40) break;
  }

  // Notes.
  const judge = beatClient.judge;
  if (chart) {
    chart.notes.forEach((note, index) => {
      const headDone = judge ? judge.isHeadDone(index) : false;
      const missed = elapsed > note.t + 0.22 && !headDone;
      if (note.t < elapsed - 0.3) return;
      if (note.t > elapsed + APPROACH_SEC) return;
      const x = laneCenter(note.lane);
      const y = HIT_Y - (note.t - elapsed) * pxPerSec;
      const pastBy = elapsed - note.t;
      const fade = pastBy > 0 ? Math.max(0, 1 - pastBy / 0.22) : 1;
      const baseColor = LANE_COLORS[note.lane];
      const fill = missed && pastBy > 0.11
        ? mix(baseColor, palette.stone, Math.min(1, (pastBy - 0.11) / 0.11))
        : baseColor;
      const activeHold = note.dur > 0 && elapsed >= note.t && elapsed <= note.end
        && heldLanes[note.lane];
      if (note.dur > 0) {
        const tailY = HIT_Y - (note.end - elapsed) * pxPerSec;
        const top = Math.max(tailY, 106);
        const bottom = headDone ? HIT_Y : y;
        if (bottom > top) {
          r.shape.roundRect(x - 28, top, 56, bottom - top, 14, {
            fill: activeHold ? tint(baseColor, 0.3) : fill,
            outline: palette.ink, width: 4, alpha: 0.92 * (headDone ? 1 : fade),
          });
          for (let stripeY = top + 22; stripeY < bottom - 16; stripeY += 54) {
            r.shape.roundRect(x - 15, stripeY, 30, 9, 4, {
              fill: palette.text, outline: null, width: 0, alpha: 0.3,
            });
          }
        }
        if (!headDone && tailY >= 104) {
          drawLaneShape(r, note.lane, x, tailY, 21, fill, 0.9 * fade);
        }
      }
      if (!headDone) {
        const age = Math.max(0, APPROACH_SEC - (note.t - elapsed));
        const grow = 0.62 + 0.38 * Math.min(1, age / 0.3);
        drawLaneGem(r, note.lane, x, y, 36 * grow, fill, fade);
      }
    });
  }

  // Hit line and receptors.
  r.shape.rect(slabX + 8, HIT_Y - 3, slabW - 16, 7, {
    fill: palette.accent, outline: null, width: 0, alpha: 0.65 + 0.3 * pulse,
  });
  for (let lane = 0; lane < 4; lane += 1) {
    const x = laneCenter(lane);
    if (heldLanes[lane]) {
      r.shape.circle(x, HIT_Y, 50 + 6 * pulse, {
        fill: null, outline: LANE_COLORS[lane], width: 5, alpha: 0.75,
      });
      r.shape.rect(x - LANE_WIDTH / 2 + 4, HIT_Y - 46, LANE_WIDTH - 8, 110, {
        fill: LANE_COLORS[lane], outline: null, width: 0, alpha: 0.22,
      });
    }
    drawLaneShape(r, lane, x, HIT_Y, heldLanes[lane] ? 42 : 38,
      heldLanes[lane] ? tint(LANE_COLORS[lane], 0.3) : LANE_COLORS[lane], 1);
    const keyX = x;
    r.shape.roundRect(keyX - 34, HIT_Y + 52, 68, 48, 12, {
      fill: heldLanes[lane] ? palette.accent : palette.surface2,
      outline: palette.ink, width: 3, alpha: 1,
    });
    r.text(LANE_KEYS[lane], keyX, HIT_Y + 78, {
      size: 30, weight: 800, align: 'center', baseline: 'middle',
      color: heldLanes[lane] ? palette.ink : palette.text,
    });
  }
}


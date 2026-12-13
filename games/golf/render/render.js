// Chaos Golf renderer: blits the cached static course, draws the animated
// elements and balls, then the screen-space HUD on top.

import { getHole } from '../holes/index.js';
import { prepareHole } from '../geometry.js';
import { courseCanvas, paintCourse, themeForHole } from './course.js';
import { drawDynamicElements } from './elements.js';
import { drawBalls } from './balls.js';
import { drawHud } from './hud.js';

const WIDTH = 1920;
const HEIGHT = 1080;

// Smoothed animation clock. Clients receive the simulation time inside
// snapshots at 20 Hz (and their render context time stays at zero, since
// clients never step the simulation), so decorative pulses are advanced
// locally between snapshots: free-running by the frame dt, never ahead
// of the latest snapshot time by more than a frame, and snapped back to
// the snapshot time whenever it jumps (new round, long pause).
let smoothedTime = null;

/**
 * The shared animation time for this frame: the snapshot time when the
 * view carries one, else the render context time (the host/preview path),
 * smoothed between snapshot arrivals as described above.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {number} The animation time in seconds.
 */
function visualTime(view, ctx) {
  const target = view && Number.isFinite(view.time)
    ? view.time
    : (ctx && Number.isFinite(ctx.time) ? ctx.time : 0);
  if (smoothedTime === null || target < smoothedTime - 0.25
    || target > smoothedTime + 2) {
    smoothedTime = target;
    return smoothedTime;
  }
  const dt = ctx && Number.isFinite(ctx.dt) && ctx.dt > 0
    ? Math.min(ctx.dt, 0.05)
    : 0;
  if (dt === 0) {
    smoothedTime = target;
    return smoothedTime;
  }
  smoothedTime = Math.min(smoothedTime + dt, target);
  return smoothedTime;
}

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: WIDTH, h: HEIGHT };
}

/**
 * Draw the Chaos Golf scene for one frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderGolf(r, view, ctx) {
  const paletteRef = r.palette;
  const rect = visibleRect(r);
  if (!view || !view.holeId) {
    r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: paletteRef.night, outline: null, width: 0 });
    return;
  }
  const hole = getHole(view.holeId);
  if (!hole) {
    r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: paletteRef.night, outline: null, width: 0 });
    return;
  }
  // The cached course covers only the safe area; paint the theme backdrop
  // over the whole view first so wider or taller windows show the same
  // calm ground instead of a seam.
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: themeForHole(hole).backdrop, outline: null, width: 0,
  });
  const prep = prepareHole(hole);
  const now = visualTime(view, ctx);

  const wideTee = Boolean(view.wideTee)
    || (Array.isArray(view.balls) && view.balls.length >= 5);
  const canvas = courseCanvas(r, hole, prep, wideTee);
  if (canvas) {
    r.ctx.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
  } else {
    paintCourse(r.ctx, hole, prep, wideTee);
  }

  drawDynamicElements(r, hole, prep, now, view);
  drawBalls(r, view, ctx, hole, now);
  drawHud(r, view, ctx, hole, now);
}

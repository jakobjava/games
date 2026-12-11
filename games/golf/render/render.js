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
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;

  const wideTee = Boolean(view.wideTee)
    || (Array.isArray(view.balls) && view.balls.length >= 5);
  const canvas = courseCanvas(r, hole, prep, wideTee);
  if (canvas) {
    r.ctx.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
  } else {
    paintCourse(r.ctx, hole, prep, wideTee);
  }

  drawDynamicElements(r, hole, prep, now);
  drawBalls(r, view, ctx, hole, now);
  drawHud(r, view, ctx, hole, now);
}

// Chaos Golf renderer: blits the cached static course, draws the animated
// elements and balls, then the screen-space HUD on top.

import { getHole } from '../holes/index.js';
import { prepareHole } from '../geometry.js';
import { courseCanvas, paintCourse } from './course.js';
import { drawDynamicElements } from './elements.js';
import { drawBalls } from './balls.js';
import { drawHud } from './hud.js';

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Draw the Chaos Golf scene for one frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderGolf(r, view, ctx) {
  const paletteRef = r.palette;
  r.shape.rect(0, 0, WIDTH, HEIGHT, { fill: paletteRef.night, outline: null, width: 0 });
  if (!view || !view.holeId) return;
  const hole = getHole(view.holeId);
  if (!hole) return;
  const prep = prepareHole(hole);
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;

  const canvas = courseCanvas(r, hole, prep);
  if (canvas) {
    r.ctx.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
  } else {
    paintCourse(r.ctx, hole, prep);
  }

  drawDynamicElements(r, hole, prep, now);
  drawBalls(r, view, ctx, hole, now);
  drawHud(r, view, ctx, hole, now);
}

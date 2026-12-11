// Scene assembly: arena and mines on the floor, tanks and shells above
// them, then the HUD and announcements in screen space so panels stay
// steady while the world shakes.

import { drawProps } from '../../../src/gfx/props/index.js';
import { drawArena, propsForView } from './arena.js';
import { drawMines, drawShells } from './projectiles.js';
import { drawTanks } from './tanks.js';
import { drawAnnouncements, drawHud } from './hud.js';
import { noteView } from './state.js';

/**
 * Draw one tanks frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderTanks(r, view, ctx) {
  if (!r || !view) {
    return;
  }
  const time = ctx && typeof ctx.time === 'number' && Number.isFinite(ctx.time) ? ctx.time : 0;
  noteView(view, time);
  drawArena(r, view, time);
  drawProps(r, propsForView(view), { time });
  drawMines(r, view, time);
  drawTanks(r, view, ctx || {}, time);
  drawShells(r, view, time);

  const drawScreen = () => {
    drawHud(r, view, ctx || {});
    drawAnnouncements(r, view, ctx || {});
  };
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(drawScreen);
  } else {
    drawScreen();
  }
}

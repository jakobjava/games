// Thruster Rush scene assembly: the simulation camera owns the left
// edge exactly, so the world is translated by view.camX by hand (the
// framework camera is pinned to identity, which keeps camera shake
// working without a second smoothing lag). Backdrop, course and ships
// draw in world space; HUD, danger glow and the finale overlay draw
// in screen space.

import { drawBackdrop } from './render/backdrop.js';
import { drawCourse } from './render/course.js';
import { drawShips } from './render/ships.js';
import { drawDangerEdge, drawHud } from './render/hud.js';
import { drawFinaleOverlay } from './render/finale.js';
import { advanceClock, fx, noteCamera, resetRenderState } from './render/state.js';

export { onThrusterEvent } from './render/effects.js';
export { drawThrusterIntroHint } from './render/hud.js';

/**
 * Draw one Thruster Rush frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderThruster(r, view, ctx) {
  if (!r || !view || !r.shape || !r.text) {
    return;
  }
  if (r.camera && typeof r.camera.setMode === 'function') {
    r.camera.setMode('fixed');
  }
  resetRenderState(view);
  const dt = ctx && typeof ctx.dt === 'number' && ctx.dt > 0 ? ctx.dt : 1 / 60;
  advanceClock(dt);
  const camX = typeof view.camX === 'number' ? view.camX : 0;
  noteCamera(camX, dt);
  const time = fx.clock;
  const inFinale = view.phase === 'finale' || view.phase === 'done';
  if (!inFinale) {
    fx.prevFinaleT = -1;
  }

  drawBackdrop(r, camX, time);

  r.ctx.save();
  r.ctx.translate(-camX, 0);
  drawCourse(r, view, time);
  const mine = drawShips(r, view, ctx || {}, dt);
  r.ctx.restore();

  const drawScreen = () => {
    if (!inFinale) {
      drawDangerEdge(r, mine, time);
      drawHud(r, view, ctx || {}, mine, time);
    } else {
      drawFinaleOverlay(r, view, ctx || {});
    }
  };
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(drawScreen);
  } else {
    drawScreen();
  }
}

// Scene assembly: arena and mines on the floor, tanks and shells above
// them, then the HUD and announcements in screen space so panels stay
// steady while the world shakes. The fixed camera zooms to fit the
// round's arena size (compact, authored or roomier) inside the visible
// rectangle with the HUD bands clear; at the authored size the camera
// is left exactly as it was, 1:1.

import { drawProps } from '../../../src/gfx/props/index.js';
import { arenaBounds } from '../arenas.js';
import { drawArena, propsForView } from './arena.js';
import { drawMines, drawShells } from './projectiles.js';
import { drawTanks } from './tanks.js';
import { drawAnnouncements, drawHud } from './hud.js';
import { noteView } from './state.js';

// Screen margins the fitted arena keeps clear of the HUD bands:
// left/right edges, the top round pill, and the bottom status bar.
const FIT_EDGE = 20;
const FIT_TOP = 140;
const FIT_BOTTOM = 75;
/**
 * Fit the round's arena in the visible rectangle with the shared
 * camera's fitRect: the zoom is pinned to the value that leaves the
 * HUD margins clear, and the fit rectangle is offset so the arena's
 * top edge lands below the round pill. The authored size keeps the
 * identity camera (zoom 1, default bounds) exactly as before.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
function fitCamera(r, view) {
  const camera = r && r.camera;
  if (!camera || typeof camera.fitRect !== 'function') {
    return;
  }
  const arena = view && Array.isArray(view.arena) ? view.arena : null;
  const scale = arena && typeof arena[3] === 'number' && arena[3] > 0 ? arena[3] : 1;
  if (scale === 1) {
    if (typeof camera.setBounds === 'function' && typeof camera.setZoom === 'function') {
      camera.setBounds(1920, 1080);
      camera.setZoom(1);
    }
    return;
  }
  const bounds = arenaBounds(scale);
  const rect = r.view && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)
    ? r.view
    : { w: 1920, h: 1080 };
  const availW = rect.w - FIT_EDGE * 2;
  const availH = rect.h - FIT_TOP - FIT_BOTTOM;
  const zoom = Math.min(availW / bounds.w, availH / bounds.h);
  if (!(zoom > 0)) {
    return;
  }
  const fitW = rect.w / zoom;
  const fitH = rect.h / zoom;
  const fitCentreX = bounds.x + bounds.w / 2;
  const fitCentreY = bounds.y + (rect.h / 2 - FIT_TOP) / zoom;
  camera.fitRect({
    x: fitCentreX - fitW / 2,
    y: fitCentreY - fitH / 2,
    w: fitW,
    h: fitH,
  }, rect, { minZoom: zoom, maxZoom: zoom });
}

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
  fitCamera(r, view);
  drawArena(r, view, time);
  drawProps(r, propsForView(view), { time });
  drawMines(r, view, time);
  drawTanks(r, view, ctx || {}, time);
  drawShells(r, view, time, ctx || {});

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

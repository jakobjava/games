// Hot Fuse scene assembly: arena and players in world space (camera
// shake applies), then the HUD in screen space so panels stay steady.

import { arenaOf } from '../arena.js';
import { drawArena } from './arena.js';
import { drawPlayers } from './players.js';
import { drawHud } from './hud.js';
import { beginFrame } from './state.js';

// The avatar is about 84 px tall at scale 1 (86 px at the game's 1.02
// scale); never zoom out far enough to take it below 64 px on screen.
const MIN_ZOOM = 64 / 86;

/**
 * Fit the arena inside the visible rectangle with the shared camera.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
function fitCamera(r, view) {
  if (!r.camera || typeof r.camera.fitRect !== 'function') {
    return;
  }
  const rect = arenaOf(view && view.arena);
  const visible = r.view && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)
    ? r.view
    : undefined;
  r.camera.fitRect(
    {
      x: rect.x - 24, y: rect.y - 24, w: rect.width + 48, h: rect.height + 48,
    },
    visible,
    { minZoom: MIN_ZOOM, maxZoom: 1 },
  );
}

/**
 * Read the render clock from the context.
 * @param {object} ctx - The render context.
 * @returns {number} The render time in seconds.
 */
function renderTime(ctx) {
  if (ctx && typeof ctx.time === 'number' && Number.isFinite(ctx.time)) {
    return ctx.time;
  }
  return 0;
}

/**
 * Draw one Hot Fuse frame: arena, players with bombs, then the HUD.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderFuse(r, view, ctx) {
  if (!r || !view) {
    return;
  }
  const time = renderTime(ctx);
  beginFrame(time);
  fitCamera(r, view);
  drawArena(r, view.layout, view.arena);
  drawPlayers(r, view, ctx || {}, time);
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(() => drawHud(r, view, ctx || {}));
  } else {
    drawHud(r, view, ctx || {});
  }
}

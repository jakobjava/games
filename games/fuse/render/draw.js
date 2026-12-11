// Hot Fuse scene assembly: arena and players in world space (camera
// shake applies), then the HUD in screen space so panels stay steady.

import { drawArena } from './arena.js';
import { drawPlayers } from './players.js';
import { drawHud } from './hud.js';
import { beginFrame } from './state.js';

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
  drawArena(r, view.layout);
  drawPlayers(r, view, ctx || {}, time);
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(() => drawHud(r, view, ctx || {}));
  } else {
    drawHud(r, view, ctx || {});
  }
}

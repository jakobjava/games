// Brawl Ring scene assembly: island and players in world space (camera
// shake applies), then the HUD in screen space so panels stay steady.

import { ROUND_LIMIT } from '../island.js';
import { drawIsland } from './island.js';
import { drawPlayers } from './players.js';
import { drawHud } from './hud.js';
import { beginFrame } from './state.js';

/**
 * Read the render clock from the context, falling back to the timer.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {number} The render time in seconds.
 */
function renderTime(view, ctx) {
  if (ctx && typeof ctx.time === 'number' && Number.isFinite(ctx.time)) {
    return ctx.time;
  }
  if (view && typeof view.timeLeft === 'number') {
    return Math.max(0, ROUND_LIMIT - view.timeLeft);
  }
  return 0;
}

/**
 * Draw one brawl frame: backdrop and island, players, then the HUD.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderBrawl(r, view, ctx) {
  if (!r || !view) {
    return;
  }
  const time = renderTime(view, ctx);
  beginFrame(time);
  drawIsland(r, view, time);
  drawPlayers(r, view, ctx || {}, time);
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(() => drawHud(r, view, ctx || {}));
  } else {
    drawHud(r, view, ctx || {});
  }
}

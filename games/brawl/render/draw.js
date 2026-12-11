// Brawl Ring scene assembly: island and players in world space (camera
// shake applies), then the HUD in screen space so panels stay steady.

import { ROUND_LIMIT, islandBounds, tileCountForRing } from '../island.js';
import { drawIsland } from './island.js';
import { drawPlayers } from './players.js';
import { drawHud } from './hud.js';
import { beginFrame } from './state.js';

// The avatar is about 84 px tall at scale 1 (86 px at the game's 1.02
// scale); never zoom out far enough to take it below 64 px on screen.
const MIN_ZOOM = 64 / 86;

/**
 * Fit the island inside the visible rectangle with the shared camera.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
function fitCamera(r, view) {
  if (!r.camera || typeof r.camera.fitRect !== 'function') {
    return;
  }
  let ring = 5;
  if (view && typeof view.ringRadius === 'number' && view.ringRadius >= 1) {
    ring = Math.round(view.ringRadius);
  } else if (view && typeof view.tiles === 'string') {
    for (let candidate = 1; candidate <= 8; candidate += 1) {
      if (tileCountForRing(candidate) === view.tiles.length) {
        ring = candidate;
        break;
      }
    }
  }
  const bounds = islandBounds(ring);
  const rect = {
    x: bounds.x - 24,
    y: bounds.y - 24,
    w: bounds.width + 48,
    h: bounds.height + 48,
  };
  const visible = r.view && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)
    ? r.view
    : undefined;
  r.camera.fitRect(rect, visible, { minZoom: MIN_ZOOM, maxZoom: 1 });
}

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
  fitCamera(r, view);
  drawIsland(r, view, time);
  drawPlayers(r, view, ctx || {}, time);
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(() => drawHud(r, view, ctx || {}));
  } else {
    drawHud(r, view, ctx || {});
  }
}

// Drift Derby frame: follow camera with look-ahead, the cached static
// track, animated pads, skid marks, karts, then the HUD and minimap.

import { getTrack } from '../tracks/index.js';
import { drawKarts, focusKart } from './karts.js';
import { drawSkids, resetKartMemory, updateSkids } from './skids.js';
import { drawHud, resetHudMemory } from './hud.js';
import { drawMinimap } from './minimap.js';
import { advanceEffectClock, clearBanner } from './effects.js';
import { drawTrackTiles } from './track-cache.js';
import { cameraViewRect, getTrackExtras, themeForTrack } from './track.js';
import { drawTrackDynamics } from './pads.js';

export { onRaceEvent } from './effects.js';

const LOOK_AHEAD_SECONDS = 0.32;
const LOOK_AHEAD_MAX = 200;
let activeTrackId = null;

/**
 * Draw one Drift Derby frame from the follow camera.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderRace(r, view, ctx) {
  if (!r || !view) return;
  const now = advanceEffectClock(ctx && ctx.dt);
  if (view.trackId !== activeTrackId) {
    activeTrackId = view.trackId || null;
    resetKartMemory();
    resetHudMemory();
    clearBanner();
  }
  const track = getTrack(view.trackId);
  const extras = getTrackExtras(track);
  const focus = focusKart(view, ctx);

  if (r.camera) {
    if (typeof r.camera.setMode === 'function') r.camera.setMode('follow');
    if (typeof r.camera.setBounds === 'function') {
      r.camera.setBounds(track.bounds.width, track.bounds.height);
    }
    if (focus && typeof r.camera.follow === 'function') {
      let targetX = focus.x;
      let targetY = focus.y;
      const vx = typeof focus.vx === 'number' ? focus.vx : 0;
      const vy = typeof focus.vy === 'number' ? focus.vy : 0;
      const speed = Math.hypot(vx, vy);
      if (speed > 40) {
        const lead = Math.min(LOOK_AHEAD_MAX, speed * LOOK_AHEAD_SECONDS);
        targetX += (vx / speed) * lead;
        targetY += (vy / speed) * lead;
      }
      r.camera.follow(targetX, targetY);
    }
  }

  const viewRect = cameraViewRect(r, track, 280);
  // Tiles cover only the track bounds; paint the theme ground over the
  // whole visible world first so a wider or taller window (which shows
  // past the bounds at the edges) still looks like the scene.
  if (r.shape && typeof r.shape.rect === 'function') {
    r.shape.rect(viewRect.x, viewRect.y, viewRect.w, viewRect.h, {
      fill: themeForTrack(track).outside, outline: null, width: 0,
    });
  }
  drawTrackTiles(r, track, extras, viewRect);
  drawTrackDynamics(r, extras, viewRect, now);
  updateSkids(view, now);
  drawSkids(r, now);
  drawKarts(r, view, ctx, now);
  drawHud(r, view, ctx, track, now);
  drawMinimap(r, view, ctx, track, extras, now);
}

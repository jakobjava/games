// Drift Derby frame: follow camera with look-ahead, the cached static
// track, animated pads, skid marks, karts, then the HUD and minimap.

import { getTrack } from '../tracks/index.js';
import { drawKarts, drawUnderBridgeSilhouette, focusKart } from './karts.js';
import { drawSkids, resetKartMemory, updateSkids } from './skids.js';
import { drawHud, resetHudMemory } from './hud.js';
import { drawMinimap } from './minimap.js';
import {
  advanceEffectClock, clearBanner, noteLocalKart, noteLocalProgress, noteViewRect,
  resetSoundMemory,
} from './effects.js';
import { drawTrackTiles } from './track-cache.js';
import { cameraViewRect, getTrackExtras, themeForTrack } from './track.js';
import { drawItemBoxes, drawOilsAndShells, drawTrackDynamics } from './pads.js';
import { drawElevated } from './track-paint.js';
import { drawRaceProps, trackPropsForView } from './props-draw.js';
import { updateEngineHum } from './engine-sound.js';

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
    resetSoundMemory();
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
  noteViewRect(viewRect);
  // Tiles cover only the track bounds; paint the theme ground over the
  // whole visible world first so a wider or taller window (which shows
  // past the bounds at the edges) still looks like the scene.
  if (r.shape && typeof r.shape.rect === 'function') {
    r.shape.rect(viewRect.x, viewRect.y, viewRect.w, viewRect.h, {
      fill: themeForTrack(track).outside, outline: null, width: 0,
    });
  }
  drawTrackTiles(r, track, extras, viewRect);
  // Layered crossings: ground props, pads, skids and karts first, then
  // the raised deck over them (hiding whatever passes beneath), then
  // the raised props, pads and karts on top of it. Solid ground props
  // (wrecking balls, spinners, bumpers) draw after the ground karts
  // so a kart behind one is properly hidden.
  const raceProps = trackPropsForView(track, view.props);
  drawRaceProps(r, raceProps, viewRect, now, 0, false);
  drawTrackDynamics(r, extras, viewRect, now, 0);
  drawItemBoxes(r, track, view, viewRect, now, 0);
  drawOilsAndShells(r, view, viewRect, now);
  updateSkids(view, now);
  drawSkids(r, now, 0);
  drawKarts(r, view, ctx, now, 0);
  drawRaceProps(r, raceProps, viewRect, now, 0, true);
  if (r.ctx && typeof r.ctx.save === 'function') {
    drawElevated(r.ctx, extras, themeForTrack(track), viewRect);
  }
  drawRaceProps(r, raceProps, viewRect, now, 1, false);
  drawSkids(r, now, 1);
  drawTrackDynamics(r, extras, viewRect, now, 1);
  drawItemBoxes(r, track, view, viewRect, now, 1);
  drawKarts(r, view, ctx, now, 1);
  drawRaceProps(r, raceProps, viewRect, now, 1, true);
  drawUnderBridgeSilhouette(r, view, ctx, extras, now);

  const mine = ctx && ctx.myId
    ? (view.karts || []).find((kart) => kart.id === ctx.myId) || null
    : null;
  noteLocalKart(mine ? mine.x : null, mine ? mine.y : 0);
  noteLocalProgress(mine, now);
  const mineSpeed = mine && !mine.fin
    ? Math.hypot(typeof mine.vx === 'number' ? mine.vx : 0,
      typeof mine.vy === 'number' ? mine.vy : 0)
    : 0;
  updateEngineHum(mineSpeed);

  drawHud(r, view, ctx, track, now);
  drawMinimap(r, view, ctx, track, extras, now);
}

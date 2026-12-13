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
import { chaseDt, chaseRotation, stepChaseAngle } from './chase.js';

export { onRaceEvent } from './effects.js';

const LOOK_AHEAD_SECONDS = 0.32;
const LOOK_AHEAD_MAX = 200;
let activeTrackId = null;
// Smoothed chase heading (see chase.js) plus where the focus kart was
// last frame, so teleports and track changes snap instead of swinging.
let chaseAngle = null;
let chaseKartId = null;
let chaseKartX = 0;
let chaseKartY = 0;

/**
 * Whether the canvas can take the extra chase rotation.
 * @param {object} r - The renderer drawing kit.
 * @returns {boolean} True when save/translate/rotate exist.
 */
function canRotateWorld(r) {
  return Boolean(r && r.ctx && typeof r.ctx.save === 'function'
    && typeof r.ctx.translate === 'function' && typeof r.ctx.rotate === 'function');
}

/**
 * Apply the chase rotation around a world pivot. The pivot must be the
 * world point the framework camera maps to the screen centre (its
 * centre), because canvas transforms post-multiply: translating by the
 * pivot rotates around that world point, not around screen (960, 540).
 * The caller pairs a saved rotation around the world drawing with a
 * second, unsaved application before returning, so the framework's
 * particle pass draws in the same rotated world; the renderer's own
 * save in begin() absorbs the extra transform.
 * @param {object} r - The renderer drawing kit.
 * @param {number} angle - The smoothed chase heading.
 * @param {number} pivotX - The world x to rotate around (camera centre).
 * @param {number} pivotY - The world y to rotate around (camera centre).
 * @returns {void}
 */
function applyChaseRotation(r, angle, pivotX, pivotY) {
  r.ctx.translate(pivotX, pivotY);
  r.ctx.rotate(chaseRotation(angle));
  r.ctx.translate(-pivotX, -pivotY);
}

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
    chaseAngle = null;
    chaseKartId = null;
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

  // Chase heading: ease toward the focus kart's nose direction (frozen
  // while it spins), snapping on the first frame, a kart change, or a
  // teleport-length jump so the view never swings across the map.
  const kartAngle = focus && typeof focus.a === 'number'
    ? focus.a
    : (focus && typeof focus.angle === 'number' ? focus.angle : null);
  if (focus && kartAngle !== null && Number.isFinite(focus.x)
    && Number.isFinite(focus.y)) {
    const jumped = chaseKartId !== focus.id
      || Math.hypot(focus.x - chaseKartX, focus.y - chaseKartY) > 1200;
    chaseAngle = jumped
      ? stepChaseAngle(null, kartAngle, 0)
      : stepChaseAngle(chaseAngle, kartAngle, chaseDt(ctx && ctx.dt), (focus.sp || 0) > 0);
    chaseKartId = focus.id;
    chaseKartX = focus.x;
    chaseKartY = focus.y;
  }

  let viewRect = cameraViewRect(r, track, 280);
  const rotating = canRotateWorld(r) && chaseAngle !== null && Boolean(focus);
  if (rotating) {
    // The rotated viewport is a turned rectangle: cull and paint against
    // its axis-aligned bounding box (the circumscribed square) instead.
    const centreX = viewRect.x + viewRect.w / 2;
    const centreY = viewRect.y + viewRect.h / 2;
    const half = Math.hypot(viewRect.w, viewRect.h) / 2;
    viewRect = { x: centreX - half, y: centreY - half, w: half * 2, h: half * 2 };
  }
  noteViewRect(viewRect);

  // Rotate the world so the focus kart points up-screen with the camera
  // behind it (the follow target above leads the kart, so it sits just
  // below centre). Restored for the screen-space HUD and minimap, then
  // re-applied before returning so particle effects draw in this world.
  const chasePivotX = r.camera && Number.isFinite(r.camera.centreX)
    ? r.camera.centreX
    : (focus ? focus.x : 0);
  const chasePivotY = r.camera && Number.isFinite(r.camera.centreY)
    ? r.camera.centreY
    : (focus ? focus.y : 0);
  if (rotating) {
    r.ctx.save();
    applyChaseRotation(r, chaseAngle, chasePivotX, chasePivotY);
  }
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
  if (rotating) r.ctx.restore();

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
  if (rotating) applyChaseRotation(r, chaseAngle, chasePivotX, chasePivotY);
}

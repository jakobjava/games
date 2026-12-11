// Camera framing for Bean Football: the pitch (with its nets and a
// margin for the boards) is fitted into the visible rectangle while
// that keeps avatars readable; on the large pitch, where fitting
// would shrink them further, the camera follows gently instead.

import { CENTER_X, CENTER_Y, pitchGeomOf } from './pitch.js';

// The football avatar is drawn at scale 1.06, about 89 px tall in world
// pixels. The camera never zooms out below the zoom that keeps at least
// 80 px of avatar on screen at 1920x1080.
const MIN_AVATAR_HEIGHT_PX = 80;
const MIN_ZOOM = MIN_AVATAR_HEIGHT_PX / 89;

/**
 * Point the shared camera at this pitch size. While fitting the pitch
 * keeps avatars at least MIN_AVATAR_HEIGHT_PX tall, the camera fits it
 * whole into the visible rectangle; past that (the large pitch) it
 * follows the midpoint of the ball and the local player at the minimum
 * zoom, clamped to the pitch bounds so the view pans gently.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {object} The pitch geometry in use.
 */
export function pointCameraAtPitch(r, view, ctx) {
  const geom = pitchGeomOf(view && view.pitchGeom);
  const camera = r && r.camera;
  if (!camera || typeof camera.fitRect !== 'function') {
    return geom;
  }
  const rect = {
    x: geom.left - geom.goalDepth - 16,
    y: geom.top - 64,
    w: geom.width + (geom.goalDepth + 16) * 2,
    h: geom.height + 128,
  };
  const visible = r.view && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)
    ? r.view
    : { w: 1920, h: 1080 };
  const fitZoom = Math.min(visible.w / rect.w, visible.h / rect.h);
  if (fitZoom >= MIN_ZOOM) {
    camera.fitRect(rect, visible, { minZoom: MIN_ZOOM, maxZoom: 1.3 });
    return geom;
  }
  if (typeof camera.setMode === 'function') {
    camera.setMode('follow');
  }
  if (typeof camera.setBoundsRect === 'function') {
    camera.setBoundsRect(rect);
  }
  if (typeof camera.setZoom === 'function') {
    camera.setZoom(MIN_ZOOM);
  }
  const ball = Array.isArray(view.ball) ? view.ball[0] : view.ball;
  const me = ((view && view.players) || []).find((player) => player.id === (ctx && ctx.myId));
  let targetX = CENTER_X;
  let targetY = CENTER_Y;
  if (ball && me) {
    targetX = (ball.x + me.x) / 2;
    targetY = (ball.y + me.y) / 2;
  } else if (ball) {
    targetX = ball.x;
    targetY = ball.y;
  } else if (me) {
    targetX = me.x;
    targetY = me.y;
  }
  if (typeof camera.follow === 'function') {
    camera.follow(targetX, targetY);
  }
  return geom;
}

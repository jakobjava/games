// Hook Rush frame assembly: follow camera (blending to the finish
// line during the photo-finish finale), themed backdrop and finish
// ribbon, island platforms, props, anchor rings and ropes, racers,
// then the HUD or the finale overlay in screen space.

import { clamp } from '../../../src/engine/math.js';
import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { applyPropsView, createProps, propsView } from '../../../src/props/index.js';
import { drawProps } from '../../../src/gfx/props/index.js';
import { anchorPosition, getCourse } from '../courses.js';
import { drawBackdrop, drawFinishRibbon, skyColor } from './backdrop.js';
import { drawRacers } from './racers.js';
import { drawHud } from './hud.js';
import { drawFinaleOverlay } from './finale.js';
import { noteRenderView } from './state.js';

const LOOK_AHEAD_SECONDS = 0.3;
const LOOK_AHEAD_MAX = 220;

let cachedCourseId = null;
let cachedFullProps = null;

/**
 * The focus racer for camera and HUD: the local racer, else the leader.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {?object} The focus racer, or null.
 */
function focusRacer(view, ctx) {
  const racers = (view && view.racers) || [];
  if (racers.length === 0) return null;
  if (ctx && ctx.myId) {
    const mine = racers.find((racer) => racer.id === ctx.myId);
    if (mine) return mine;
  }
  let leader = racers[0];
  for (const racer of racers) {
    if ((racer.pos || 99) < (leader.pos || 99)) leader = racer;
  }
  return leader;
}

/**
 * The visible world rectangle from the camera, or a safe fallback.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The rectangle.
 */
function visibleWorld(r) {
  const cam = r && r.camera;
  if (cam && typeof cam.x === 'number' && typeof cam.viewWidth === 'number') {
    return { x: cam.x, y: cam.y, w: cam.viewWidth, h: cam.viewHeight || 1080 };
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * The static prop layout for a course, merged with this snapshot's
 * dynamic rows (spinner angles), culled to the visible area.
 * @param {object} course - The course definition.
 * @param {object} view - The interpolated snapshot.
 * @param {object} rect - The visible world rectangle.
 * @returns {Array<object>} Draw-ready props.
 */
function propsForView(course, view, rect) {
  if (cachedCourseId !== course.id || !cachedFullProps) {
    cachedCourseId = course.id;
    cachedFullProps = propsView(createProps(course.propDefs, { dimension: '2d' }), { full: true });
  }
  const merged = applyPropsView(cachedFullProps, view.props || []);
  return merged.filter((prop) => (
    prop.x >= rect.x - 340 && prop.x <= rect.x + rect.w + 340
    && prop.y >= rect.y - 340 && prop.y <= rect.y + rect.h + 340
  ));
}

/**
 * Whether a world point is inside the visible area (with margin).
 * @param {object} rect - The visible rectangle.
 * @param {number} x - The item x.
 * @param {number} y - The item y.
 * @param {number} pad - Extra margin in pixels.
 * @returns {boolean} True when the item should be drawn.
 */
function onScreen(rect, x, y, pad) {
  return x >= rect.x - pad && x <= rect.x + rect.w + pad
    && y >= rect.y - pad && y <= rect.y + rect.h + pad;
}

/**
 * Participant info for a racer id.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {object} The participant info (slot 0 fallback).
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * Draw island platforms in view: themed tops, floating undersides,
 * checkpoint flags and the finish platform's checker front.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawPlatforms(r, course, rect, now) {
  for (const platform of course.platforms) {
    const cx = platform.x + platform.w / 2;
    if (!onScreen(rect, cx, platform.y, platform.w / 2 + 90)) continue;
    const isFinish = platform.kind === 'finish';
    const top = isFinish ? palette.accent
      : course.theme === 'jungle' ? palette.grass
        : course.theme === 'neon' ? shade(palette.stone, 0.18) : tint(palette.stone, 0.08);
    // Floating underside cone.
    r.shape.polygon([
      { x: platform.x + 14, y: platform.y + platform.h - 4 },
      { x: platform.x + platform.w - 14, y: platform.y + platform.h - 4 },
      { x: cx, y: platform.y + platform.h + 38 },
    ], { fill: shade(top, 0.42), outline: null, width: 0 });
    r.shape.roundRect(platform.x, platform.y, platform.w, platform.h, 12, {
      fill: shade(top, 0.22), outline: palette.ink, width: 4,
    });
    r.shape.roundRect(platform.x + 3, platform.y + 3, platform.w - 6, 15, 7, {
      fill: top, outline: null, width: 0,
    });
    if (course.theme === 'neon' && !isFinish) {
      r.shape.line([
        { x: platform.x + 8, y: platform.y + 4 },
        { x: platform.x + platform.w - 8, y: platform.y + 4 },
      ], { outline: alpha(palette.p6, 0.85), width: 3 });
    }
    if (isFinish) {
      for (let x = platform.x + 6, col = 0; x < platform.x + platform.w - 16; x += 24, col += 1) {
        r.shape.rect(x, platform.y + platform.h - 15, 22, 13, {
          fill: col % 2 === 0 ? palette.accent : palette.ink, outline: null, width: 0, alpha: 0.9,
        });
      }
    }
    if (platform.kind === 'checkpoint' || platform.kind === 'start') {
      const poleX = platform.x + platform.w - 24;
      const wave = Math.sin(now * 4 + platform.x * 0.01) * 4;
      r.shape.line([
        { x: poleX, y: platform.y + 2 },
        { x: poleX, y: platform.y - 82 },
      ], { outline: palette.ink, width: 4 });
      r.shape.polygon([
        { x: poleX, y: platform.y - 82 },
        { x: poleX + 34, y: platform.y - 68 + wave },
        { x: poleX, y: platform.y - 54 },
      ], { fill: palette.accent, outline: palette.ink, width: 3 });
    }
  }
}

/**
 * Draw anchor rings (lit when targeted, tinted by their occupant,
 * with a path hint for moving rings) and the swinging racers' ropes.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} rect - The visible world rectangle.
 * @param {object} focus - The focus racer, or null.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawAnchors(r, course, view, ctx, rect, focus, now) {
  const time = typeof view.time === 'number' ? view.time : 0;
  const sky = skyColor(course.theme);
  const mode = (ctx && ctx.mode) || 'ffa';
  const lit = new Set();
  const occupant = new Map();
  for (const racer of view.racers || []) {
    if (typeof racer.tgt === 'number' && racer.tgt >= 0) lit.add(racer.tgt);
    const anchorIndex = Math.round(typeof racer.a === 'number' ? racer.a : -1);
    if (anchorIndex >= 0) {
      lit.add(anchorIndex);
      occupant.set(anchorIndex, racer);
    }
  }
  const focusTarget = focus && typeof focus.tgt === 'number' ? focus.tgt : -1;

  for (let index = 0; index < course.anchors.length; index += 1) {
    const anchor = course.anchors[index];
    const pos = anchorPosition(anchor, time);
    if (!onScreen(rect, pos.x, pos.y, 180)) continue;
    const radius = anchor.line === 'top' ? 30 : 26;

    // Moving rings show their travel path and extremes.
    if (anchor.motion) {
      const dx = anchor.motion.dx || 0;
      const dy = anchor.motion.dy || 0;
      r.shape.line([
        { x: anchor.x - dx, y: anchor.y - dy },
        { x: anchor.x + dx, y: anchor.y + dy },
      ], { outline: alpha(palette.text, 0.35), width: 3 });
      for (const sign of [-1, 1]) {
        r.shape.circle(anchor.x + sign * dx, anchor.y + sign * dy, radius * 0.72, {
          fill: null, outline: alpha(palette.textMuted, 0.5), width: 2,
        });
      }
    }

    // Support line up out of the ring.
    const supportTop = Math.max(rect.y - 30, pos.y - radius - 150);
    r.shape.line([
      { x: pos.x, y: pos.y - radius + 4 },
      { x: pos.x, y: supportTop },
    ], { outline: palette.ink, width: 4, alpha: 0.45 });

    const isFocus = index === focusTarget;
    const holder = occupant.get(index);
    if (isFocus) {
      const pulse = 1 + Math.sin(now * 6) * 0.05;
      r.shape.circle(pos.x, pos.y, (radius + 13) * pulse, {
        fill: alpha(palette.accent, 0.2), outline: null, width: 0,
      });
    }
    let outline = palette.ink;
    let outlineWidth = 5;
    if (holder) {
      outline = colorFor(infoOf(ctx, holder.id), mode);
      outlineWidth = 7;
    } else if (isFocus || lit.has(index)) {
      outline = palette.accent;
      outlineWidth = isFocus ? 7 : 5;
    }
    r.shape.circle(pos.x, pos.y, radius, {
      fill: shade(palette.surface2, 0.08), outline, width: outlineWidth,
    });
    r.shape.circle(pos.x, pos.y, radius * 0.52, {
      fill: sky, outline: palette.ink, width: 3,
    });
    if (isFocus || lit.has(index)) {
      r.shape.circle(pos.x, pos.y, radius * 0.3, {
        fill: palette.accent, outline: palette.ink, width: 3,
      });
    }
  }

  // Ropes: one clean ink line from ring to the racer's hook hand.
  for (const racer of view.racers || []) {
    if ((racer.wait || 0) > 0) continue;
    const anchorIndex = Math.round(typeof racer.a === 'number' ? racer.a : -1);
    if (anchorIndex < 0 || !course.anchors[anchorIndex]) continue;
    const pos = anchorPosition(course.anchors[anchorIndex], time);
    const ropeX = pos.x - racer.x;
    const ropeY = pos.y - racer.y;
    const ropeLen = Math.hypot(ropeX, ropeY) || 1;
    const handX = racer.x + (ropeX / ropeLen) * 34;
    const handY = racer.y - 14 + (ropeY / ropeLen) * 34;
    r.shape.line([
      { x: pos.x, y: pos.y },
      { x: handX, y: handY },
    ], { outline: palette.ink, width: 5, alpha: 0.95 });
  }
}

/**
 * The camera target: follow the focus racer with velocity lead, but
 * blend to the finish line during the photo-finish finale.
 * @param {object} view - The interpolated snapshot.
 * @param {object} course - The course definition.
 * @param {object} focus - The focus racer, or null.
 * @returns {?{x: number, y: number}} The target point, or null.
 */
function cameraTarget(view, course, focus) {
  if (!focus) return null;
  let targetX = focus.x;
  let targetY = focus.y;
  const vx = focus.vx || 0;
  const vy = focus.vy || 0;
  const speed = Math.hypot(vx, vy);
  if (speed > 40) {
    const lead = Math.min(LOOK_AHEAD_MAX, speed * LOOK_AHEAD_SECONDS);
    targetX += (vx / speed) * lead;
    targetY += (vy / speed) * lead;
  }
  // Bias the view up so the ring being swung from (and the lit next
  // ring) stays in frame instead of leaving at the top edge.
  if (Math.round(typeof focus.a === 'number' ? focus.a : -1) >= 0) {
    targetY -= 175;
  } else if (typeof focus.tgt === 'number' && focus.tgt >= 0) {
    targetY -= 85;
  }
  if (view.phase === 'settle' || view.phase === 'reveal') {
    const t = typeof view.finaleTime === 'number' ? view.finaleTime : 0;
    const raw = clamp((t - 0.1) / 0.8, 0, 1);
    const blend = raw * raw * (3 - 2 * raw);
    targetX = targetX * (1 - blend) + (course.finishX - 300) * blend;
    targetY = targetY * (1 - blend) + 620 * blend;
  }
  return { x: targetX, y: targetY };
}

/**
 * Draw one Hook Rush frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderHook(r, view, ctx) {
  if (!r || !view) return;
  const course = getCourse(view.courseId);
  const now = ctx && typeof ctx.time === 'number' ? ctx.time
    : typeof view.time === 'number' ? view.time : 0;
  const focus = focusRacer(view, ctx);
  noteRenderView(course.id, view);

  if (r.camera) {
    if (typeof r.camera.setMode === 'function') r.camera.setMode('follow');
    if (typeof r.camera.setBounds === 'function') {
      r.camera.setBounds(course.bounds.width, course.bounds.height);
    }
    const target = cameraTarget(view, course, focus);
    if (target && typeof r.camera.follow === 'function') {
      r.camera.follow(target.x, target.y);
    }
  }

  const rect = visibleWorld(r);
  drawBackdrop(r, course, rect, now);
  drawPlatforms(r, course, rect, now);
  drawProps(r, propsForView(course, view, rect), { time: now });
  drawFinishRibbon(r, course, rect, now);
  drawAnchors(r, course, view, ctx || {}, rect, focus, now);
  drawRacers(r, view, ctx || {}, course, now);
  if (view.phase === 'settle' || view.phase === 'reveal') {
    if (typeof r.screenSpace === 'function') {
      r.screenSpace(() => drawFinaleOverlay(r, view, ctx || {}, course, rect));
    } else {
      drawFinaleOverlay(r, view, ctx || {}, course, rect);
    }
  } else {
    drawHud(r, view, ctx || {}, course, focus);
  }
}

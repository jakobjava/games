// Hook Rush placeholder renderer (part A): the course line, rings and
// ropes, racers on the shared avatar, a follow camera with velocity
// look-ahead, and a progress bar HUD. Part B replaces the look; the
// camera and HUD contracts here stay.

import { clamp } from '../../../src/engine/math.js';
import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { applyPropsView, createProps, propsView } from '../../../src/props/index.js';
import { drawProps } from '../../../src/gfx/props/index.js';
import { anchorPosition, getCourse } from '../courses.js';
import { RACER_RADIUS } from '../physics.js';
import { ordinal } from '../results.js';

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
 * dynamic rows (spinner angles and pad flashes).
 * @param {object} course - The course definition.
 * @param {object} view - The interpolated snapshot.
 * @returns {Array<object>} Draw-ready props.
 */
function propsForView(course, view) {
  if (cachedCourseId !== course.id || !cachedFullProps) {
    cachedCourseId = course.id;
    cachedFullProps = propsView(createProps(course.propDefs, { dimension: '2d' }), { full: true });
  }
  return applyPropsView(cachedFullProps, view.props || []);
}

/**
 * Whether a world rectangle overlaps the visible area (with margin).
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
 * Draw the sky band, the void floor and the finish ribbon.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @returns {void}
 */
function drawBackdrop(r, course, rect) {
  const sky = course.theme === 'jungle'
    ? tint(palette.water, 0.35)
    : course.theme === 'neon' ? palette.night : tint(palette.surface2, 0.15);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: sky, outline: null, width: 0 });
  const floorY = course.killY + 40;
  if (floorY > rect.y && floorY < rect.y + rect.h + 200) {
    const water = course.theme === 'jungle' ? palette.water : shade(palette.surface, 0.25);
    r.shape.rect(rect.x, floorY, rect.w, rect.y + rect.h - floorY + 40, {
      fill: water, outline: null, width: 0,
    });
  }
  if (onScreen(rect, course.finishX, rect.y + rect.h / 2, 200)) {
    r.shape.line([
      { x: course.finishX, y: 40 },
      { x: course.finishX, y: course.killY },
    ], { outline: palette.accent, width: 12 });
    r.shape.line([
      { x: course.finishX, y: 40 },
      { x: course.finishX, y: course.killY },
    ], { outline: palette.ink, width: 4 });
  }
}

/**
 * Draw island platforms in view.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} rect - The visible world rectangle.
 * @returns {void}
 */
function drawPlatforms(r, course, rect) {
  for (const platform of course.platforms) {
    const cx = platform.x + platform.w / 2;
    if (!onScreen(rect, cx, platform.y, platform.w / 2 + 80)) continue;
    const top = platform.kind === 'finish'
      ? palette.accent
      : course.theme === 'jungle' ? palette.grass : palette.stone;
    r.shape.roundRect(platform.x, platform.y, platform.w, platform.h, 12, {
      fill: top, outline: palette.ink, width: 4,
    });
    r.shape.roundRect(platform.x, platform.y + platform.h - 10, platform.w, 12, 6, {
      fill: shade(top, 0.25), outline: null, width: 0,
    });
  }
}

/**
 * Draw anchor rings: plain rings, accent-lit when targeted, with the
 * ropes of swinging racers drawn toward them.
 * @param {object} r - The renderer drawing kit.
 * @param {object} course - The course definition.
 * @param {object} view - The interpolated snapshot.
 * @param {object} rect - The visible world rectangle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawAnchors(r, course, view, rect, now) {
  const time = typeof view.time === 'number' ? view.time : 0;
  const lit = new Set();
  for (const racer of view.racers || []) {
    if (typeof racer.tgt === 'number' && racer.tgt >= 0) lit.add(racer.tgt);
    if (typeof racer.a === 'number' && racer.a >= 0) lit.add(Math.round(racer.a));
  }
  for (let index = 0; index < course.anchors.length; index += 1) {
    const pos = anchorPosition(course.anchors[index], time);
    if (!onScreen(rect, pos.x, pos.y, 140)) continue;
    const isLit = lit.has(index);
    const pulse = isLit ? 1 + Math.sin(now * 6) * 0.06 : 1;
    const radius = (course.anchors[index].line === 'top' ? 30 : 26) * pulse;
    r.shape.circle(pos.x, pos.y, radius, {
      fill: alpha(palette.surface2, 0.9),
      outline: isLit ? palette.accent : palette.ink,
      width: isLit ? 7 : 5,
    });
    r.shape.circle(pos.x, pos.y, radius * 0.42, {
      fill: isLit ? palette.accent : palette.textMuted,
      outline: palette.ink, width: 3,
    });
  }
  for (const racer of view.racers || []) {
    if ((racer.wait || 0) > 0) continue;
    const anchorIndex = Math.round(typeof racer.a === 'number' ? racer.a : -1);
    if (anchorIndex < 0 || !course.anchors[anchorIndex]) continue;
    const pos = anchorPosition(course.anchors[anchorIndex], time);
    r.shape.line([
      { x: pos.x, y: pos.y },
      { x: racer.x, y: racer.y },
    ], { outline: palette.ink, width: 5 });
  }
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
 * Draw every racer with the shared avatar and the you marker.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawRacers(r, view, ctx, now) {
  const racers = (view.racers || []).slice().sort((a, b) => {
    const aMine = ctx && a.id === ctx.myId ? 1 : 0;
    const bMine = ctx && b.id === ctx.myId ? 1 : 0;
    return aMine - bMine;
  });
  let markerTop = null;
  for (const racer of racers) {
    if ((racer.wait || 0) > 0) continue;
    const info = infoOf(ctx, racer.id);
    const feetY = racer.y + RACER_RADIUS;
    r.shadow(racer.x, feetY + 8, 36, { alpha: 0.22 });
    const isMine = Boolean(ctx && racer.id === ctx.myId);
    if (isMine && r.youMarker && typeof r.youMarker.ground === 'function') {
      r.youMarker.ground(racer.x, feetY + 6, { scale: 1, time: now });
    }
    const speed = Math.hypot(racer.vx || 0, racer.vy || 0);
    const swinging = Math.round(typeof racer.a === 'number' ? racer.a : -1) >= 0;
    r.avatar(racer.x, feetY, {
      player: { slot: info.slot, team: info.team },
      mode: (ctx && ctx.mode) || 'ffa',
      facing: typeof racer.facing === 'number' ? racer.facing : 0,
      expression: racer.fin ? 'happy' : swinging ? 'determined' : 'normal',
      scale: 1,
      squash: speed > 720 ? -0.16 : 0,
      tilt: swinging ? clamp((racer.facing || 0) * 0.08, -0.3, 0.3) : 0,
      time: now,
    });
    // A small hook hand toward the rope while swinging.
    if (swinging) {
      const handX = racer.x + Math.cos(racer.facing || 0) * 30;
      const handY = racer.y - 8 + Math.sin(racer.facing || 0) * 30;
      r.shape.circle(handX, handY, 9, {
        fill: colorFor(info, (ctx && ctx.mode) || 'ffa'),
        outline: palette.ink, width: 3,
      });
    }
    if (isMine) markerTop = { x: racer.x, y: feetY };
  }
  if (markerTop && r.youMarker && typeof r.youMarker.top === 'function') {
    const drawTop = () => r.youMarker.top(markerTop.x, markerTop.y + 10, { scale: 0.85, time: now });
    if (typeof r.afterEffects === 'function') r.afterEffects(drawTop);
    else drawTop();
  }
}

/**
 * Format seconds left as m:ss.
 * @param {number} seconds - Seconds left.
 * @returns {string} The clock text.
 */
function formatClock(seconds) {
  const whole = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Draw the screen-space HUD: progress bar with every racer, the clock,
 * the local place and a respawn or finale note.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition.
 * @param {object} focus - The focus racer, or null.
 * @returns {void}
 */
function drawHud(r, view, ctx, course, focus) {
  const draw = () => {
    const rect = r.view && Number.isFinite(r.view.x)
      ? r.view : { x: 0, y: 0, w: 1920, h: 1080 };
    const barW = clamp(rect.w * 0.42, 520, 900);
    const barX = rect.x + rect.w / 2 - barW / 2;
    const barY = rect.y + 30;
    r.shape.roundRect(barX - 12, barY - 10, barW + 24, 64, 16, {
      fill: alpha(palette.surface, 0.88), outline: null, width: 0,
    });
    r.shape.roundRect(barX, barY + 18, barW, 16, 8, {
      fill: palette.void, outline: null, width: 0,
    });
    const fracOf = (x) => clamp((x || 0) / course.finishX, 0, 1);
    r.shape.roundRect(barX, barY + 18, Math.max(0, barW * fracOf(focus && focus.prog)), 16, 8, {
      fill: palette.accent, outline: null, width: 0,
    });
    for (const gateX of course.gates) {
      const gx = barX + barW * fracOf(gateX);
      r.shape.line([
        { x: gx, y: barY + 14 },
        { x: gx, y: barY + 38 },
      ], { outline: palette.textMuted, width: 3, alpha: 0.8 });
    }
    for (const racer of view.racers || []) {
      const info = infoOf(ctx, racer.id);
      const mx = barX + barW * fracOf(racer.prog);
      const my = barY + 26;
      const isMine = ctx && racer.id === ctx.myId;
      r.shape.circle(mx, my, isMine ? 13 : 10, {
        fill: colorFor(info, (ctx && ctx.mode) || 'ffa'),
        outline: isMine ? palette.accent : palette.ink,
        width: isMine ? 5 : 3,
      });
    }
    r.text(formatClock(view.timeLeft), rect.x + rect.w / 2, barY + 58, {
      size: 26, weight: 800, align: 'center', baseline: 'middle', color: palette.text,
    });
    if (focus) {
      const placeText = `${ordinal(focus.pos || 1)} of ${(view.racers || []).length}`;
      r.text(placeText, rect.x + 96, rect.y + 64, {
        size: 34, font: 'display', weight: 700, align: 'left', baseline: 'middle',
        color: palette.text,
        outline: { color: palette.ink, width: 5 },
      });
    }
    if (focus && (focus.wait || 0) > 0) {
      r.text('Back at your checkpoint in a moment', rect.x + rect.w / 2, rect.y + rect.h - 110, {
        size: 30, weight: 800, align: 'center', baseline: 'middle',
        color: palette.text,
        outline: { color: palette.ink, width: 6 },
      });
    }
    if (view.phase === 'settle' || view.phase === 'reveal') {
      r.text('Photo finish', rect.x + rect.w / 2, rect.y + 190, {
        size: 84, font: 'display', weight: 700, align: 'center', baseline: 'middle',
        color: palette.accent,
        outline: { color: palette.ink, width: 12 },
      });
    }
  };
  if (typeof r.screenSpace === 'function') r.screenSpace(draw);
  else draw();
}

/**
 * Draw one Hook Rush frame from the follow camera.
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

  if (r.camera) {
    if (typeof r.camera.setMode === 'function') r.camera.setMode('follow');
    if (typeof r.camera.setBounds === 'function') {
      r.camera.setBounds(course.bounds.width, course.bounds.height);
    }
    if (focus && typeof r.camera.follow === 'function') {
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
      r.camera.follow(targetX, targetY);
    }
  }

  const rect = visibleWorld(r);
  drawBackdrop(r, course, rect);
  drawPlatforms(r, course, rect);
  drawProps(r, propsForView(course, view), { time: now });
  drawAnchors(r, course, view, rect, now);
  drawRacers(r, view, ctx || {}, now);
  drawHud(r, view, ctx || {}, course, focus);
}

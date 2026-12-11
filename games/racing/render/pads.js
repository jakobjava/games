// Animated boost and jump pads for Drift Derby, redrawn every frame
// (the static track itself is cached in track-cache.js).

import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { boostLevelColor } from './track.js';

const PAD_CHEVRON_SPACING = 58;

/**
 * Whether a point falls inside an expanded rectangle.
 * @param {object} rect - The rectangle with x, y, w and h.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} margin - The extra margin around the rectangle.
 * @returns {boolean} True when the point is inside.
 */
function inView(rect, x, y, margin) {
  return x >= rect.x - margin && x <= rect.x + rect.w + margin
    && y >= rect.y - margin && y <= rect.y + rect.h + margin;
}

/**
 * Draw one animated boost pad: a level-colored disc with chevrons that
 * scroll along the driving direction.
 * @param {object} r - The renderer drawing kit.
 * @param {object} pad - The pad with its driving angle.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawBoostPad(r, pad, now) {
  const ctx = r.ctx;
  const color = boostLevelColor(pad.level);
  const pulse = 0.5 + 0.5 * Math.sin(now * 3 + pad.x * 0.01);
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  ctx.beginPath();
  ctx.arc(0, 0, pad.r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(-pad.r, -pad.r, pad.r * 2, pad.r * 2);
  ctx.beginPath();
  ctx.arc(0, 0, pad.r - 12, 0, Math.PI * 2);
  ctx.strokeStyle = tint(color, 0.45);
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.text;
  const offset = (now * 95) % PAD_CHEVRON_SPACING;
  for (let cx = -pad.r - PAD_CHEVRON_SPACING + offset; cx < pad.r + PAD_CHEVRON_SPACING; cx += PAD_CHEVRON_SPACING) {
    ctx.beginPath();
    ctx.moveTo(cx - 22, -36);
    ctx.lineTo(cx + 8, 0);
    ctx.lineTo(cx - 22, 36);
    ctx.lineTo(cx - 6, 36);
    ctx.lineTo(cx + 24, 0);
    ctx.lineTo(cx - 6, -36);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  r.shape.circle(pad.x, pad.y, pad.r, { fill: null, outline: palette.ink, width: 5 });
  r.shape.circle(pad.x, pad.y, pad.r + 6 + pulse * 4, {
    fill: null, outline: tint(color, 0.3), width: 4, alpha: 0.25 + pulse * 0.2,
  });
}

/**
 * Draw one jump pad: a wooden ramp plate with accent chevrons pointing
 * along the driving direction.
 * @param {object} r - The renderer drawing kit.
 * @param {object} jump - The jump pad with its driving angle.
 * @returns {void}
 */
function drawJumpPad(r, jump) {
  const ctx = r.ctx;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(jump.x + 6, jump.y + 14, 72, 58, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(jump.x, jump.y);
  ctx.rotate(jump.angle);
  r.shape.roundRect(-64, -54, 128, 108, 20, { fill: palette.wood, outline: palette.ink, width: 5 });
  r.shape.roundRect(-50, -40, 100, 80, 14, { fill: shade(palette.wood, 0.14), outline: null, width: 0 });
  r.shape.line([{ x: -56, y: -46 }, { x: 56, y: -46 }], { outline: palette.ink, width: 5, alpha: 0.3 });
  r.shape.line([{ x: -56, y: 46 }, { x: 56, y: 46 }], { outline: palette.ink, width: 5, alpha: 0.3 });
  const chevron = (cx, scaleValue, alphaValue) => {
    r.shape.polygon([
      { x: cx - 34 * scaleValue, y: -34 * scaleValue },
      { x: cx + 10 * scaleValue, y: 0 },
      { x: cx - 34 * scaleValue, y: 34 * scaleValue },
      { x: cx - 16 * scaleValue, y: 34 * scaleValue },
      { x: cx + 24 * scaleValue, y: 0 },
      { x: cx - 16 * scaleValue, y: -34 * scaleValue },
    ], { fill: palette.accent, outline: palette.ink, width: 3.5, alpha: alphaValue });
  };
  chevron(-12, 1, 1);
  chevron(38, 0.62, 0.85);
  ctx.restore();
}

/**
 * Draw the animated pads that are inside the camera view.
 * @param {object} r - The renderer drawing kit.
 * @param {object} extras - The track extras.
 * @param {object} viewRect - The world rectangle being viewed.
 * @param {number} now - The render time in seconds.
 * @param {number} [level] - Driving level to draw; omitted draws all.
 * @returns {void}
 */
export function drawTrackDynamics(r, extras, viewRect, now, level) {
  if (!r || !extras) return;
  const onLevel = (item) => level === undefined || level === null
    || (item.trackLevel || 0) === level;
  for (const pad of extras.pads) {
    if (onLevel(pad) && inView(viewRect, pad.x, pad.y, pad.r + 40)) drawBoostPad(r, pad, now);
  }
  for (const jump of extras.jumps) {
    if (onLevel(jump) && inView(viewRect, jump.x, jump.y, jump.r + 60)) drawJumpPad(r, jump);
  }
}

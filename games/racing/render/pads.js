// Animated boost and jump pads for Drift Derby, redrawn every frame
// (the static track itself is cached in track-cache.js).

import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { boostLevelColor } from './track.js';

const PAD_CHEVRON_SPACING = 58;

// Item identities: one-letter view codes expand to display names and
// colors here, the single place kart badges and the HUD read both.
export const ITEM_LABELS = {
  b: 'Boost', s: 'Shell', o: 'Oil slick', h: 'Shield', m: 'Magnet',
};
export const ITEM_COLORS = {
  b: palette.accent,
  s: palette.success,
  o: palette.stone,
  h: palette.p6,
  m: palette.danger,
};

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
  for (const shortcut of extras.shortcuts || []) {
    if (!shortcut.gatePoint) continue;
    const gate = shortcut.gatePoint;
    if (!inView(viewRect, gate.x, gate.y, shortcut.w + 90)) continue;
    drawBoostGate(r, shortcut, gate, now);
  }
}

/**
 * One boost-gate bar across a gated shortcut: danger stripes with
 * accent chevrons, readable as "boosted karts only" at a glance.
 * @param {object} r - The renderer drawing kit.
 * @param {object} shortcut - The runtime shortcut.
 * @param {object} gate - The gate point with tangent.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawBoostGate(r, shortcut, gate, now) {
  const ctx = r.ctx;
  const half = shortcut.w + shortcut.runoff * 0.4;
  ctx.save();
  ctx.translate(gate.x, gate.y);
  ctx.rotate(Math.atan2(gate.ty, gate.tx));
  const pulse = 0.85 + 0.15 * Math.sin(now * 4 + gate.x * 0.01);
  ctx.globalAlpha = pulse;
  ctx.beginPath();
  ctx.rect(-half, -17, half * 2, 34);
  ctx.fillStyle = palette.props.danger;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = 0.5 * pulse;
  for (let x = -half - 20; x < half + 20; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, -20);
    ctx.lineTo(x + 20, -20);
    ctx.lineTo(x + 2, 20);
    ctx.lineTo(x - 18, 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(gate.x, gate.y);
  ctx.rotate(Math.atan2(gate.ty, gate.tx));
  r.shape.roundRect(-half, -17, half * 2, 34, 8, {
    fill: null, outline: palette.ink, width: 4, alpha: pulse,
  });
  for (const cx of [-24, 2, 28]) {
    r.shape.polygon([
      { x: cx - 13, y: -11 },
      { x: cx + 3, y: 0 },
      { x: cx - 13, y: 11 },
      { x: cx - 6, y: 11 },
      { x: cx + 10, y: 0 },
      { x: cx - 6, y: -11 },
    ], { fill: palette.accent, outline: palette.ink, width: 2.5 });
  }
  ctx.restore();
}

/**
 * Item boxes on one driving level: bobbing reward cubes that fade
 * while their respawn timer runs.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track (static box layout).
 * @param {object} view - The snapshot (box ready flags).
 * @param {object} viewRect - The world rectangle being viewed.
 * @param {number} now - The render time in seconds.
 * @param {number} level - Driving level to draw.
 * @returns {void}
 */
export function drawItemBoxes(r, track, view, viewRect, now, level) {
  if (!r || !track || !Array.isArray(track.itemBoxes)) return;
  const ready = (view && view.boxes) || [];
  track.itemBoxes.forEach((box, index) => {
    if ((box.trackLevel || 0) !== level) return;
    if (!inView(viewRect, box.x, box.y, 90)) return;
    const isReady = ready[index] !== 0;
    const bob = Math.sin(now * 3 + box.x * 0.013 + box.y * 0.007) * 5;
    const alpha = isReady ? 1 : 0.3;
    r.shadow(box.x, box.y + 20, 36, { alpha: isReady ? 0.24 : 0.1 });
    const ctx = r.ctx;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(now * 1.6 + index) * 0.16);
    r.shape.roundRect(-29, -29, 58, 58, 13, {
      fill: palette.props.reward, outline: palette.ink, width: 4, alpha,
    });
    r.shape.roundRect(-19, -19, 38, 38, 9, {
      fill: isReady ? tint(palette.props.reward, 0.25) : null,
      outline: palette.ink, width: 3, alpha: isReady ? 0.9 : 0.35,
    });
    ctx.restore();
    r.text('?', box.x, box.y + bob + 2, {
      size: 36, font: 'display', weight: 700, align: 'center', baseline: 'middle',
      color: palette.text, alpha,
    });
  });
}

/**
 * Dropped oil slicks and travelling shells from the snapshot.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot with compact oil and shell rows.
 * @param {object} viewRect - The world rectangle being viewed.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawOilsAndShells(r, view, viewRect, now) {
  if (!r || !view) return;
  const ctx = r.ctx;
  for (const oil of view.oils || []) {
    const [x, y] = oil;
    if (!inView(viewRect, x, y, 90)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, 54, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-14, -8, 22, 10, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = tint(palette.stone, 0.3);
    ctx.globalAlpha = 0.7;
    ctx.fill();
    ctx.restore();
  }
  for (const shell of view.shells || []) {
    const [x, y] = shell;
    if (!inView(viewRect, x, y, 80)) continue;
    r.shadow(x, y + 12, 30, { alpha: 0.22 });
    r.shape.circle(x, y, 27, {
      fill: palette.success, outline: palette.ink, width: 4,
    });
    r.shape.circle(x, y, 17, {
      fill: tint(palette.success, 0.35), outline: palette.ink, width: 3,
    });
    const spin = now * 7 + x * 0.05;
    r.shape.line([
      { x: x - Math.cos(spin) * 17, y: y - Math.sin(spin) * 17 },
      { x: x + Math.cos(spin) * 17, y: y + Math.sin(spin) * 17 },
    ], { outline: palette.text, width: 4 });
    r.shape.circle(x, y, 6, { fill: palette.ink, outline: null, width: 0 });
  }
}

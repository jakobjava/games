// Floor surfaces: ice, mud and water are tinted floor patches with no ink
// outline (floors never carry outlines). Spikes and pits are danger floors.
import { palette, shade, tint, alpha } from '../palette.js';
import {
  circlePath, fillStroke, hazardStripes, idHash, inLocal, roundedRectPath,
} from './helpers.js';

/**
 * The shape path of a floor prop in local space (circle or rounded rect).
 * @param {object} r - The renderer kit.
 * @param {object} prop - The prop.
 * @param {number} [inflate=0] - Grow the shape by this many px.
 * @returns {void}
 */
function floorPath(r, prop, inflate = 0) {
  const ctx = r.ctx;
  if (prop.shape === 'circle') {
    circlePath(ctx, 0, 0, (prop.r || 0) + inflate);
  } else {
    roundedRectPath(ctx, -prop.w / 2 - inflate, -prop.h / 2 - inflate, prop.w + inflate * 2, prop.h + inflate * 2, 18);
  }
}

/**
 * Draw an ice patch: pale floor, scratch streaks and sparkles.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The ice prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawIce(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  inLocal(r, prop, () => {
    floorPath(r, prop);
    fillStroke(ctx, palette.ice, shade(palette.ice, 0.3), 4);
    ctx.save();
    floorPath(r, prop);
    ctx.clip();
    ctx.strokeStyle = alpha(palette.text, 0.65);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const seed = idHash(prop.id);
    for (let i = 0; i < 5; i++) {
      const y = -prop.h * 0.3 + i * prop.h * 0.15 + Math.sin(seed * 20 + i) * 8;
      const drift = ((time * 14 + i * 61) % (prop.w + 80)) - prop.w / 2 - 40;
      ctx.beginPath();
      ctx.moveTo(drift, y);
      ctx.lineTo(drift + 44, y - 6);
      ctx.stroke();
    }
    // One still sparkle so ice reads even between glints.
    const sx = Math.sin(seed * 40) * prop.w * 0.3;
    const sy = Math.cos(seed * 31) * prop.h * 0.25;
    ctx.strokeStyle = alpha(palette.text, 0.9);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(sx - 9, sy);
    ctx.lineTo(sx + 9, sy);
    ctx.moveTo(sx, sy - 9);
    ctx.lineTo(sx, sy + 9);
    ctx.stroke();
    ctx.restore();
  });
}

/**
 * Draw a mud patch: warm dark floor with blotches.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The mud prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawMud(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  inLocal(r, prop, () => {
    floorPath(r, prop);
    fillStroke(ctx, shade(palette.wood, 0.38), shade(palette.wood, 0.55), 4);
    ctx.save();
    floorPath(r, prop);
    ctx.clip();
    const seed = idHash(prop.id);
    for (let i = 0; i < 6; i++) {
      const bx = Math.sin(seed * 13 + i * 2.4) * prop.w * 0.38;
      const by = Math.cos(seed * 17 + i * 1.9) * prop.h * 0.36;
      circlePath(ctx, bx, by, 16 + (i % 3) * 9);
      ctx.fillStyle = alpha(shade(palette.wood, 0.55), 0.5);
      ctx.fill();
    }
    ctx.restore();
  });
}

/**
 * Draw a water patch: blue floor with drifting ripples.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The water prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawWater(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  inLocal(r, prop, () => {
    floorPath(r, prop);
    fillStroke(ctx, palette.water, shade(palette.water, 0.32), 5);
    ctx.save();
    floorPath(r, prop);
    ctx.clip();
    const seed = idHash(prop.id);
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 4; i++) {
      const bx = Math.sin(seed * 11 + i * 2.1) * prop.w * 0.34;
      const by = Math.cos(seed * 19 + i * 2.8) * prop.h * 0.32;
      const phase = ((time * 0.35 + i * 0.27 + seed) % 1);
      const rad = 8 + phase * 26;
      ctx.beginPath();
      ctx.ellipse(bx, by, rad * 1.5, rad * 0.7, 0, 0, Math.PI * 2);
      ctx.strokeStyle = alpha(tint(palette.water, 0.5), 0.75 * (1 - phase));
      ctx.stroke();
    }
    ctx.strokeStyle = alpha(tint(palette.water, 0.55), 0.7);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const y = -prop.h * 0.22 + i * prop.h * 0.22;
      const drift = ((time * 30 + i * 90) % (prop.w + 60)) - prop.w / 2 - 30;
      ctx.beginPath();
      ctx.moveTo(drift, y);
      ctx.lineTo(drift + 34, y);
      ctx.stroke();
    }
    ctx.restore();
  });
}

/**
 * Draw a spike strip: dark danger base with a grid of metal spikes.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The spikes prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawSpikes(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 12);
    fillStroke(ctx, shade(palette.props.danger, 0.5), palette.ink, 4);
    const cols = Math.max(2, Math.floor(prop.w / 52));
    const rows = Math.max(1, Math.floor(prop.h / 52));
    for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
      for (let colIndex = 0; colIndex < cols; colIndex++) {
        const cx = -prop.w / 2 + ((colIndex + 0.5) * prop.w) / cols;
        const cy = -prop.h / 2 + ((rowIndex + 0.5) * prop.h) / rows;
        const size = Math.min(prop.w / cols, prop.h / Math.max(1, rows)) * 0.34;
        ctx.beginPath();
        ctx.moveTo(cx - size, cy + size * 0.7);
        ctx.lineTo(cx, cy - size);
        ctx.lineTo(cx + size, cy + size * 0.7);
        ctx.closePath();
        fillStroke(ctx, tint(palette.stone, 0.25), palette.ink, 3);
        ctx.beginPath();
        ctx.arc(cx, cy - size, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = palette.props.danger;
        ctx.fill();
      }
    }
  });
}

/**
 * Draw a pit: a dark hole with a stone rim and danger dashes.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The pit prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawPit(r, prop, opts = {}) {
  void opts;
  const ctx = r.ctx;
  const isCircle = prop.shape === 'circle';
  const w = isCircle ? (prop.r || 0) * 2 : prop.w;
  const h = isCircle ? (prop.r || 0) * 2 : prop.h;
  inLocal(r, prop, () => {
    floorPath(r, prop);
    fillStroke(ctx, palette.void, null, 0);
    // Inner shadow crescent at the top inside edge.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.08, w * 0.42, h * 0.34, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = alpha(palette.ink, 0.8);
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.restore();
    floorPath(r, prop, -5);
    ctx.strokeStyle = shade(palette.stone, 0.25);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.save();
    floorPath(r, prop, 3);
    ctx.clip();
    hazardStripes(ctx, -w / 2 - 2, -h / 2 - 2, w + 4, 12, palette.props.danger, 22, 0.95);
    hazardStripes(ctx, -w / 2 - 2, h / 2 - 10, w + 4, 12, palette.props.danger, 22, 0.95);
    ctx.restore();
  });
}

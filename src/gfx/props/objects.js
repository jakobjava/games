// Breakable and explosive objects: the wooden crate (planks, cross brace,
// cracks as hp falls), the glass panel (pale, shiny, fragile) and the
// explosive barrel (danger stripes, blinking fuse when lit).
import { palette, shade, tint, alpha } from '../palette.js';
import {
  circlePath, crackLines, fillStroke, idHash, inLocal, propShadow, roundedRectPath,
} from './helpers.js';

/**
 * Draw a crate. Hidden (broken, awaiting respawn) draws nothing.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The crate prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawCrate(r, prop, opts = {}) {
  void opts;
  if (prop.hidden) {
    return;
  }
  const ctx = r.ctx;
  const flash = prop.flash || 0;
  propShadow(r, prop, Math.max(prop.w, prop.h) * 0.42, prop.h * 0.3);
  inLocal(r, prop, () => {
    ctx.save();
    ctx.scale(1 + flash * 0.1, 1 - flash * 0.14);
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 8);
    fillStroke(ctx, palette.wood, palette.ink, 5);
    ctx.save();
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 8);
    ctx.clip();
    // Plank seams.
    ctx.strokeStyle = shade(palette.wood, 0.32);
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const fy of [-1 / 6, 1 / 6]) {
      ctx.moveTo(-prop.w / 2, prop.h * fy);
      ctx.lineTo(prop.w / 2, prop.h * fy);
    }
    ctx.stroke();
    // Cross brace.
    ctx.strokeStyle = shade(palette.wood, 0.22);
    ctx.lineWidth = 13;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-prop.w / 2, -prop.h / 2);
    ctx.lineTo(prop.w / 2, prop.h / 2);
    ctx.moveTo(prop.w / 2, -prop.h / 2);
    ctx.lineTo(-prop.w / 2, prop.h / 2);
    ctx.stroke();
    ctx.strokeStyle = tint(palette.wood, 0.12);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-prop.w / 2, -prop.h / 2 + 5);
    ctx.lineTo(prop.w / 2, prop.h / 2 - 5);
    ctx.moveTo(prop.w / 2, -prop.h / 2 + 5);
    ctx.lineTo(-prop.w / 2, prop.h / 2 - 5);
    ctx.stroke();
    const missing = Math.max(0, (prop.maxHp || 1) - (prop.hp ?? prop.maxHp ?? 1));
    if (missing > 0) {
      crackLines(ctx, prop.w, prop.h, Math.min(3, missing), idHash(prop.id));
    }
    ctx.restore();
    // Frame.
    roundedRectPath(ctx, -prop.w / 2 + 7, -prop.h / 2 + 7, prop.w - 14, prop.h - 14, 5);
    ctx.strokeStyle = shade(palette.wood, 0.4);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = palette.ink;
    for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      circlePath(ctx, nx * (prop.w / 2 - 11), ny * (prop.h / 2 - 11), 3);
      ctx.fill();
    }
    ctx.restore();
  });
}

/**
 * Draw a glass panel: translucent sheet with shine streaks that cracks
 * before it shatters. Hidden draws nothing.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The glass prop.
 * @param {object} [opts] - {time} animation time (unused, kept uniform).
 * @returns {void}
 */
export function drawGlass(r, prop, opts = {}) {
  void opts;
  if (prop.hidden) {
    return;
  }
  const ctx = r.ctx;
  propShadow(r, prop, prop.w * 0.36, 10);
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 8);
    fillStroke(ctx, alpha(palette.ice, 0.4), palette.ink, 4);
    ctx.save();
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, 8);
    ctx.clip();
    ctx.strokeStyle = alpha(palette.text, 0.65);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-prop.w * 0.28, prop.h / 2 - 4);
    ctx.lineTo(-prop.w * 0.02, -prop.h / 2 + 4);
    ctx.moveTo(-prop.w * 0.05, prop.h / 2 - 4);
    ctx.lineTo(prop.w * 0.14, -prop.h / 2 + 4);
    ctx.stroke();
    roundedRectPath(ctx, -prop.w / 2 + 8, -prop.h / 2 + 5, prop.w - 16, prop.h - 10, 5);
    ctx.strokeStyle = alpha(shade(palette.ice, 0.3), 0.8);
    ctx.lineWidth = 3;
    ctx.stroke();
    if (prop.hp !== undefined && prop.maxHp && prop.hp < prop.maxHp) {
      crackLines(ctx, prop.w, prop.h, 2, idHash(prop.id) + 0.4);
    }
    ctx.restore();
    // End posts.
    for (const side of [-1, 1]) {
      roundedRectPath(ctx, side * prop.w / 2 - 9, -prop.h / 2 - 6, 18, prop.h + 12, 6);
      fillStroke(ctx, shade(palette.ice, 0.25), palette.ink, 4);
    }
  });
}

/**
 * Draw an explosive barrel: danger-red drum with dark stripes and a lid.
 * When the fuse is lit it wobbles, sparks blink (never faster than the
 * style guide allows) and a warning ring pulses outward. Hidden draws
 * nothing.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The barrel prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawBarrel(r, prop, opts = {}) {
  if (prop.hidden) {
    return;
  }
  const ctx = r.ctx;
  const time = opts.time || 0;
  const radius = prop.r || 44;
  const fusing = Boolean(prop.fusing);
  propShadow(r, prop, radius * 1.1, radius * 0.45);
  inLocal(r, prop, () => {
    const wobble = fusing ? Math.sin(time * 28) * 2.2 : 0;
    ctx.save();
    ctx.translate(wobble, 0);
    if (fusing) {
      // Warning ring expanding from the barrel.
      const phase = (time * 1.4) % 1;
      circlePath(ctx, 0, 0, radius * (1.25 + phase * 0.9));
      ctx.strokeStyle = alpha(palette.props.danger, 0.55 * (1 - phase));
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    circlePath(ctx, 0, 0, radius);
    fillStroke(ctx, palette.props.danger, palette.ink, 5);
    ctx.save();
    circlePath(ctx, 0, 0, radius);
    ctx.clip();
    ctx.fillStyle = shade(palette.props.danger, 0.32);
    ctx.fillRect(-radius, -radius * 0.42, radius * 2, radius * 0.3);
    ctx.fillRect(-radius, radius * 0.14, radius * 2, radius * 0.3);
    ctx.restore();
    circlePath(ctx, 0, 0, radius * 0.64);
    fillStroke(ctx, shade(palette.props.danger, 0.16), palette.ink, 4);
    circlePath(ctx, 0, 0, radius * 0.3);
    fillStroke(ctx, tint(palette.props.danger, 0.22), palette.ink, 3);
    // Fuse: a little cord ending in a nub, or a sparking fuse when lit.
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(radius * 0.18, -radius * 0.2);
    ctx.quadraticCurveTo(radius * 0.5, -radius * 0.55, radius * 0.62, -radius * 0.72);
    ctx.stroke();
    if (fusing) {
      const fx = radius * 0.62;
      const fy = -radius * 0.72;
      const hot = Math.sin(time * 14) > 0;
      ctx.strokeStyle = hot ? palette.accent : palette.text;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + time * 3;
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(angle) * 13, fy + Math.sin(angle) * 13);
      }
      ctx.stroke();
      circlePath(ctx, fx, fy, hot ? 6 : 4);
      ctx.fillStyle = hot ? palette.accent : palette.text;
      ctx.fill();
    } else {
      circlePath(ctx, radius * 0.62, -radius * 0.72, 4.5);
      ctx.fillStyle = palette.ink;
      ctx.fill();
    }
    ctx.restore();
  });
}

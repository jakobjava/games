// Bounce props: the bumper (round, elastic, squashy) and the mirror wall
// (a polished reflective segment, 2D only).
import { palette, shade, tint, alpha } from '../palette.js';
import { circlePath, fillStroke, inLocal, propShadow, roundedRectPath } from './helpers.js';

const BLUE = palette.props.bounce;

/**
 * Draw a bumper: blue ball with a pale band, rivets that slowly orbit, and
 * a squash pulse on hit.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The bumper prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawBumper(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const flash = prop.flash || 0;
  propShadow(r, prop, (prop.r || 50) * 1.05, (prop.r || 50) * 0.35);
  inLocal(r, prop, () => {
    ctx.save();
    const squashY = 1 - flash * 0.14;
    const squashX = 1 + flash * 0.1;
    ctx.scale(squashX, squashY);
    circlePath(ctx, 0, 0, prop.r);
    fillStroke(ctx, BLUE, palette.ink, 5);
    circlePath(ctx, 0, 0, prop.r * 0.74);
    fillStroke(ctx, tint(BLUE, 0.22), null, 0);
    circlePath(ctx, 0, 0, prop.r * 0.46);
    fillStroke(ctx, shade(BLUE, 0.18), palette.ink, 4);
    // Rivets slowly orbiting the band.
    ctx.fillStyle = palette.text;
    for (let i = 0; i < 4; i++) {
      const angle = time * 0.7 + (i * Math.PI) / 2 + (prop.angle || 0);
      const rx = Math.cos(angle) * prop.r * 0.6;
      const ry = Math.sin(angle) * prop.r * 0.6;
      circlePath(ctx, rx, ry, prop.r * 0.09);
      ctx.fill();
    }
    circlePath(ctx, 0, 0, prop.r * 0.16);
    fillStroke(ctx, palette.text, palette.ink, 3);
    // Top-left shine.
    ctx.beginPath();
    ctx.ellipse(-prop.r * 0.34, -prop.r * 0.42, prop.r * 0.2, prop.r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = alpha(palette.text, 0.55);
    ctx.fill();
    ctx.restore();
  });
}

/**
 * Draw a mirror wall: polished blue-steel segment with shine ticks, end
 * posts and a travelling glint. Reflections are perfect in the sim.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The mirror prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawMirror(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  propShadow(r, prop, prop.w * 0.34, 8);
  inLocal(r, prop, () => {
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, Math.min(10, prop.h / 2));
    fillStroke(ctx, tint(BLUE, 0.5), palette.ink, 4);
    ctx.save();
    roundedRectPath(ctx, -prop.w / 2, -prop.h / 2, prop.w, prop.h, Math.min(10, prop.h / 2));
    ctx.clip();
    ctx.strokeStyle = alpha(palette.text, 0.75);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = -prop.w / 2 + 14; x < prop.w / 2 - 10; x += 34) {
      ctx.moveTo(x, prop.h / 2 - 3);
      ctx.lineTo(x + prop.h * 0.8, -prop.h / 2 + 3);
    }
    ctx.stroke();
    // Travelling glint.
    const glintX = -prop.w / 2 + (((time * 90) % (prop.w + 80)) - 40);
    ctx.strokeStyle = alpha(palette.text, 0.9);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(glintX, -prop.h / 2 - 4);
    ctx.lineTo(glintX + prop.h * 0.7, prop.h / 2 + 4);
    ctx.stroke();
    ctx.restore();
    // End posts.
    for (const side of [-1, 1]) {
      circlePath(ctx, side * prop.w / 2, 0, Math.max(11, prop.h * 0.85));
      fillStroke(ctx, BLUE, palette.ink, 4);
      circlePath(ctx, side * prop.w / 2, 0, 3.5);
      ctx.fillStyle = palette.text;
      ctx.fill();
    }
  });
}

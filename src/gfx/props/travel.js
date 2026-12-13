// Travel props: the teleporter ring, a violet swirl that pulses and turns.
import { palette, shade, tint, alpha } from '../palette.js';
import { circlePath, fillStroke, inLocal, propShadow } from './helpers.js';

const VIOLET = palette.props.travel;

/**
 * Draw a teleporter: violet ring with a rotating swirl and a pulsing core.
 * Pairs share a link in the sim; the exit keeps the traveller's speed.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The teleporter prop.
 * @param {object} [opts] - {time} animation time.
 * @returns {void}
 */
export function drawTeleporter(r, prop, opts = {}) {
  const ctx = r.ctx;
  const time = opts.time || 0;
  const flash = prop.flash || 0;
  const radius = prop.r || 50;
  const coolFrac = Math.max(0, Math.min(1, typeof prop.coolFrac === 'number' ? prop.coolFrac : 1));
  propShadow(r, prop, radius * 1.05, radius * 0.4);
  inLocal(r, prop, () => {
    const pulse = 1 + Math.sin(time * 2.4) * 0.04 + flash * 0.16;
    ctx.save();
    ctx.scale(pulse, pulse);
    circlePath(ctx, 0, 0, radius);
    fillStroke(ctx, VIOLET, palette.ink, 5);
    circlePath(ctx, 0, 0, radius * 0.8);
    fillStroke(ctx, shade(VIOLET, 0.28), null, 0);
    // Swirl arms.
    ctx.save();
    circlePath(ctx, 0, 0, radius * 0.8);
    ctx.clip();
    ctx.strokeStyle = tint(VIOLET, 0.45);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const start = time * 1.6 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.52, start, start + 1.7);
      ctx.stroke();
    }
    ctx.restore();
    // Pulsing core.
    const coreAlpha = 0.65 + Math.sin(time * 3.2) * 0.2 + flash * 0.3;
    circlePath(ctx, 0, 0, radius * 0.3);
    ctx.fillStyle = alpha(tint(VIOLET, 0.6), Math.min(1, coreAlpha));
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Four marker studs on the ring, aligned with the prop angle.
    ctx.fillStyle = palette.text;
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      circlePath(ctx, Math.cos(angle) * radius * 0.9, Math.sin(angle) * radius * 0.9, 4.5);
      ctx.fill();
    }
    ctx.restore();
    // While the pad recharges it dims and a ring fills back up, so a
    // player can see at a glance that stepping in again does nothing yet.
    if (coolFrac < 1) {
      circlePath(ctx, 0, 0, radius * 0.8);
      ctx.fillStyle = alpha(shade(VIOLET, 0.45), (1 - coolFrac) * 0.55);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.14, -Math.PI / 2, -Math.PI / 2 + coolFrac * Math.PI * 2);
      ctx.strokeStyle = tint(VIOLET, 0.5);
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  });
}

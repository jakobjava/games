// The bomb itself: a big round cartoon bomb with a neck cap and a sparking
// fuse, held above the carrier's head. It pulses and shakes faster as the
// visible danger tier rises, and glows warm in the last seconds. Pulse
// rates stay at or under 3 cycles per second, per the style guide.

import { alpha, mix, palette, shade } from '../../../src/gfx/palette.js';
import { clamp } from '../../../src/engine/math.js';

export const BOMB_RADIUS = 30;

const PULSE_RATES = [0.9, 1.3, 1.8, 2.4, 3.0];
const PULSE_AMPLITUDES = [0.03, 0.05, 0.07, 0.1, 0.13];

/**
 * Draw the sparking fuse curving from the bomb cap to a flickering tip.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The bomb center x.
 * @param {number} y - The bomb center y.
 * @param {number} radius - The bomb radius this frame.
 * @param {number} danger - The danger tier, 0 to 4.
 * @param {number} time - The render time in seconds.
 * @param {number} phase - A per-bomb animation phase offset.
 * @returns {void}
 */
function drawFuse(r, x, y, radius, danger, time, phase) {
  const ctx = r.ctx;
  const startX = x + radius * 0.1;
  const startY = y - radius * 1.14;
  const controlX = x + radius * 1.25;
  const controlY = y - radius * 1.55;
  const tipX = x + radius * 0.85;
  const tipY = y - radius * 1.9;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
  ctx.strokeStyle = palette.sand;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
  ctx.strokeStyle = alpha(palette.accent, 0.85);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  const flicker = 0.8 + 0.3 * Math.sin(time * 27 + phase * 3.1)
    + 0.12 * Math.sin(time * 43 + phase * 7.7);
  const sparkColor = danger >= 3 ? palette.danger : palette.accent;
  const length = (16 + danger * 3) * flicker;
  const spin = time * 2.2 + phase;
  for (let index = 0; index < 4; index += 1) {
    const angle = spin + (index * Math.PI) / 2 + 0.4 * Math.sin(time * 9 + index * 1.7 + phase);
    r.shape.line([
      {
        x: tipX + Math.cos(angle) * 3,
        y: tipY + Math.sin(angle) * 3,
      },
      {
        x: tipX + Math.cos(angle) * length,
        y: tipY + Math.sin(angle) * length,
      },
    ], { outline: sparkColor, width: 4 });
  }
  r.shape.circle(tipX, tipY, Math.max(3, 6 * flicker), {
    fill: palette.text, outline: null, width: 0,
  });
}

/**
 * Draw the bomb above its carrier. The center point is where the bomb
 * sits; danger pulses its scale and shake, never a hard flash.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The bomb center x.
 * @param {number} y - The bomb center y.
 * @param {number} danger - The danger tier, 0 to 4.
 * @param {number} time - The render time in seconds.
 * @param {number} phase - A per-bomb animation phase offset.
 * @param {number} scale - Avatar scale the bomb is sized for.
 * @returns {void}
 */
export function drawBomb(r, x, y, danger, time, phase, scale) {
  const tier = clamp(Math.round(typeof danger === 'number' ? danger : 0), 0, 4);
  const rate = PULSE_RATES[tier];
  const amplitude = PULSE_AMPLITUDES[tier];
  const pulse = 1 + amplitude * Math.sin(time * Math.PI * 2 * rate + phase);
  const shakeX = Math.sin(time * 37 + phase * 5) * tier * 0.7;
  const shakeY = Math.cos(time * 43 + phase * 3) * tier * 0.55;
  const centerX = x + shakeX;
  const centerY = y + shakeY;
  const radius = BOMB_RADIUS * pulse * (typeof scale === 'number' && scale > 0 ? scale : 1);

  if (tier >= 1) {
    const glowColor = tier >= 3 ? palette.danger : palette.accent;
    const glowPulse = 1 + 0.06 * Math.sin(time * Math.PI * 2 * rate + phase);
    r.shape.circle(centerX, centerY, radius * 1.65 * glowPulse, {
      fill: alpha(glowColor, 0.07 + tier * 0.028), outline: null, width: 0,
    });
    r.shape.circle(centerX, centerY, radius * 1.3 * glowPulse, {
      fill: alpha(glowColor, 0.08 + tier * 0.03), outline: null, width: 0,
    });
  }

  const bodyBase = shade(palette.surface2, 0.5);
  const bodyColor = tier >= 2
    ? mix(bodyBase, palette.danger, tier * 0.045)
    : bodyBase;
  r.shape.circle(centerX, centerY, radius, {
    fill: bodyColor, outline: palette.ink, width: 5,
  });

  // Neck cap straddling the top of the body, with the fuse rising from it.
  r.shape.roundRect(centerX - radius * 0.24, centerY - radius * 1.2, radius * 0.48, radius * 0.46, 6, {
    fill: palette.stone, outline: palette.ink, width: 3,
  });

  const ctx = r.ctx;
  ctx.save();
  ctx.fillStyle = alpha(palette.text, 0.9);
  ctx.beginPath();
  ctx.ellipse(
    centerX - radius * 0.34, centerY - radius * 0.36,
    radius * 0.38, radius * 0.22, -0.6, 0, Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  drawFuse(r, centerX, centerY, radius, tier, time, phase);
}

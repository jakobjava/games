// Shells with short fading trails and mines as blinking discs. Armed
// mines pulse a danger light and ring at a calm rate; unarmed mines stay
// dull until they arm with a small pop.

import { alpha, palette, shade } from '../../../src/gfx/palette.js';
import { clamp, ease } from '../../../src/engine/math.js';
import { SHELL_RADIUS } from '../shells.js';
import { mineVisual, trailFor } from './state.js';

const MINE_VISUAL_RADIUS = 16;
const MINE_RING_RADIUS = 22;

/**
 * Pop-in scale for a newly seen or newly armed mine.
 * @param {number} age - Seconds since the change was first seen.
 * @returns {number} The scale from 0.55 to 1.
 */
function popScale(age) {
  if (age < 0) {
    return 1;
  }
  const progress = clamp(age / 0.22, 0, 1);
  return 0.55 + 0.45 * ease.outBack(progress);
}

/**
 * Draw every mine on the floor, unarmed ones dull and armed ones blinking.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawMines(r, view, time) {
  for (const mine of (view && view.mines) || []) {
    const visual = mineVisual(mine.id, Boolean(mine.armed), time);
    const scale = Math.min(popScale(visual.age), popScale(visual.armedAge));
    const pulse = 0.5 + 0.5 * Math.sin(time * 5 + (mine.id % 7) * 1.3);

    if (typeof r.shadow === 'function') {
      r.shadow(mine.x, mine.y + 5, 15 * scale, { alpha: 0.2 });
    }
    if (mine.armed) {
      r.shape.circle(mine.x, mine.y, (MINE_RING_RADIUS + pulse * 3) * scale, {
        fill: null,
        outline: alpha(palette.danger, 0.25 + 0.4 * pulse),
        width: 3,
      });
    }

    r.ctx.save();
    r.ctx.translate(mine.x, mine.y);
    r.ctx.scale(scale, scale);
    r.shape.circle(0, 0, MINE_VISUAL_RADIUS, {
      fill: shade(palette.stone, 0.22),
      outline: palette.ink,
      width: 3,
    });
    r.shape.circle(0, 0, 10.5, {
      fill: mine.armed ? shade(palette.danger, 0.12) : palette.surface2,
      outline: palette.ink,
      width: 2,
    });
    for (let bolt = 0; bolt < 6; bolt += 1) {
      const angle = (bolt / 6) * Math.PI * 2 + (mine.id % 3) * 0.4;
      r.shape.circle(Math.cos(angle) * 12.5, Math.sin(angle) * 12.5, 1.9, {
        fill: palette.textMuted,
        outline: null,
        width: 0,
      });
    }
    if (mine.armed) {
      r.shape.circle(0, 0, 4.6, {
        fill: alpha(palette.danger, 0.45 + 0.55 * pulse),
        outline: palette.ink,
        width: 2,
      });
      r.shape.circle(-1.5, -1.5, 1.6, {
        fill: palette.text,
        outline: null,
        width: 0,
        alpha: 0.4 + 0.6 * pulse,
      });
    } else {
      r.shape.circle(0, 0, 3.2, {
        fill: alpha(palette.ink, 0.75),
        outline: null,
        width: 0,
      });
    }
    r.ctx.restore();
  }
}

/**
 * Draw every shell with a short tapered trail behind its heading.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawShells(r, view, time) {
  for (const shell of (view && view.shells) || []) {
    const isMissile = Boolean(shell.missile);
    const body = isMissile ? palette.danger : palette.accent;
    const radius = isMissile ? SHELL_RADIUS + 3 : SHELL_RADIUS;
    const trail = trailFor(shell, time);
    const points = trail.points.concat([{ x: shell.x, y: shell.y }]);
    const ctx = r.ctx;
    if (points.length > 1 && ctx) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let index = 1; index < points.length; index += 1) {
        const fraction = index / (points.length - 1);
        ctx.beginPath();
        ctx.moveTo(points[index - 1].x, points[index - 1].y);
        ctx.lineTo(points[index].x, points[index].y);
        ctx.strokeStyle = alpha(body, 0.14 + 0.44 * fraction);
        ctx.lineWidth = 2.5 + 4.5 * fraction;
        ctx.stroke();
      }
      ctx.restore();
    }

    const heading = Math.atan2(trail.dy, trail.dx);
    ctx.save();
    ctx.translate(shell.x, shell.y);
    ctx.rotate(heading);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius + 7, radius, 0, 0, Math.PI * 2);
    ctx.fillStyle = alpha(body, 0.35);
    ctx.fill();
    if (isMissile) {
      // Fins and a bright nose make the missile read apart from shells.
      ctx.beginPath();
      ctx.moveTo(-radius - 2, -radius * 0.9);
      ctx.lineTo(-radius - 9, -radius * 1.6);
      ctx.lineTo(-radius + 3, -radius * 0.4);
      ctx.closePath();
      ctx.fillStyle = palette.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-radius - 2, radius * 0.9);
      ctx.lineTo(-radius - 9, radius * 1.6);
      ctx.lineTo(-radius + 3, radius * 0.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    r.shape.circle(shell.x, shell.y, radius, {
      fill: body,
      outline: palette.ink,
      width: 3,
    });
    r.shape.circle(
      shell.x + trail.dx * 2.5 - trail.dy * 2,
      shell.y + trail.dy * 2.5 + trail.dx * 2,
      2.6,
      { fill: palette.text, outline: null, width: 0 },
    );
  }
}

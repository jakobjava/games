// Shells with short fading trails and mines as blinking discs. Armed
// mines pulse a danger light and ring at a calm rate; unarmed mines stay
// dull until they arm with a small pop.

import { alpha, colorFor, palette, shade } from '../../../src/gfx/palette.js';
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
 * The color a shell is drawn in: its shooter's tank color (the same
 * colorFor the tanks use, team color included), so in the chaos you can
 * tell at a glance whose shell is coming back at you. The ink outline
 * stays on every shell, so it reads on any floor color. Missiles keep
 * the danger body, their fins tell them apart anyway.
 * @param {object} shell - The view shell {ownerId}.
 * @param {object} ctx - The render context, with players and mode.
 * @returns {string} The shell body color.
 */
function shellColor(shell, ctx) {
  if (shell && shell.missile) {
    return palette.danger;
  }
  const info = shell && ctx && Array.isArray(ctx.players)
    ? ctx.players.find((player) => player.id === shell.ownerId)
    : null;
  return info ? colorFor(info, ctx.mode) : palette.accent;
}

/**
 * Draw every shell in its shooter's color, with a short tapered trail
 * behind its heading and the ink outline kept for readability.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @param {object} [ctx] - The render context, with players and mode.
 * @returns {void}
 */
export function drawShells(r, view, time, ctx = {}) {
  for (const shell of (view && view.shells) || []) {
    const isMissile = Boolean(shell.missile);
    const body = shellColor(shell, ctx);
    const radius = isMissile ? SHELL_RADIUS + 3 : SHELL_RADIUS;
    const trail = trailFor(shell, time);
    const points = trail.points.concat([{ x: shell.x, y: shell.y }]);
    const canvas = r.ctx;
    if (points.length > 1 && canvas) {
      canvas.save();
      canvas.lineCap = 'round';
      for (let index = 1; index < points.length; index += 1) {
        const fraction = index / (points.length - 1);
        canvas.beginPath();
        canvas.moveTo(points[index - 1].x, points[index - 1].y);
        canvas.lineTo(points[index].x, points[index].y);
        canvas.strokeStyle = alpha(body, 0.14 + 0.44 * fraction);
        canvas.lineWidth = 2.5 + 4.5 * fraction;
        canvas.stroke();
      }
      canvas.restore();
    }

    const heading = Math.atan2(trail.dy, trail.dx);
    canvas.save();
    canvas.translate(shell.x, shell.y);
    canvas.rotate(heading);
    canvas.beginPath();
    canvas.ellipse(0, 0, radius + 7, radius, 0, 0, Math.PI * 2);
    canvas.fillStyle = alpha(body, 0.35);
    canvas.fill();
    if (isMissile) {
      // Fins and a bright nose make the missile read apart from shells.
      canvas.beginPath();
      canvas.moveTo(-radius - 2, -radius * 0.9);
      canvas.lineTo(-radius - 9, -radius * 1.6);
      canvas.lineTo(-radius + 3, -radius * 0.4);
      canvas.closePath();
      canvas.fillStyle = palette.ink;
      canvas.fill();
      canvas.beginPath();
      canvas.moveTo(-radius - 2, radius * 0.9);
      canvas.lineTo(-radius - 9, radius * 1.6);
      canvas.lineTo(-radius + 3, radius * 0.4);
      canvas.closePath();
      canvas.fill();
    }
    canvas.restore();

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

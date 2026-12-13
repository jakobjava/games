// Animated hole elements for Chaos Golf: water ripples, ice glints,
// drifting slope arrows, conveyor chevrons, bumpers, teleporters,
// windmills, sliding blocks and the cup flag. Moving obstacles are
// placed from the snapshot (see scoring.js); the decorative pulses are
// a pure function of the shared snapshot time, so host and clients
// animate in step.

import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { moverCenterAt, windmillSegmentsAt } from '../geometry.js';
import { themeForHole } from './course.js';
import { animationData } from './animpoints.js';
import * as paint from './paint.js';

/**
 * Draw a chevron pointing along a direction.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} dx - The direction x.
 * @param {number} dy - The direction y.
 * @param {number} size - The chevron size.
 * @param {string} color - The stroke color.
 * @param {number} width - The stroke width.
 * @param {number} alpha - The opacity from 0 to 1.
 * @returns {void}
 */
function chevron(ctx, x, y, dx, dy, size, color, width, alpha) {
  const tipX = x + dx * size;
  const tipY = y + dy * size;
  const backX = tipX - dx * size * 1.15;
  const backY = tipY - dy * size * 1.15;
  const wingX = -dy * size * 0.72;
  const wingY = dx * size * 0.72;
  paint.segment(ctx, backX + wingX, backY + wingY, tipX, tipY, width, color, alpha);
  paint.segment(ctx, tipX, tipY, backX - wingX, backY - wingY, width, color, alpha);
}

/**
 * Draw animated ripples over the water shapes.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} ripples - The ripple points.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawRipples(ctx, ripples, now) {
  for (const ripple of ripples) {
    const wave = Math.sin(now * 1.6 + ripple.phase);
    const rx = ripple.size * 20 * (0.75 + 0.3 * (wave * 0.5 + 0.5));
    const driftX = Math.sin(now * 0.7 + ripple.phase) * 7;
    const alphaValue = 0.5 + 0.25 * (wave * 0.5 + 0.5);
    ctx.save();
    ctx.strokeStyle = tint(palette.water, 0.55);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = alphaValue;
    ctx.beginPath();
    ctx.ellipse(ripple.x + driftX, ripple.y, rx, rx * 0.42, 0, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.globalAlpha = alphaValue * 0.55;
    ctx.beginPath();
    ctx.ellipse(ripple.x + driftX, ripple.y + 9, rx * 0.62, rx * 0.26, 0, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw pulsing sparkle glints over the ice shapes.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} glints - The glint points.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawGlints(ctx, glints, now) {
  for (const glint of glints) {
    const pulse = Math.sin(now * 2.1 + glint.phase * 3);
    if (pulse < 0.3) continue;
    const strength = (pulse - 0.3) / 0.7;
    const size = (8 + 7 * strength) * glint.size;
    const alpha = strength * 0.55;
    paint.segment(ctx, glint.x - size, glint.y, glint.x + size, glint.y, 3, palette.text, alpha);
    paint.segment(ctx, glint.x, glint.y - size, glint.x, glint.y + size, 3, palette.text, alpha);
    paint.circle(ctx, glint.x, glint.y, 2.5, palette.text, null, 0, alpha);
  }
}

/**
 * Draw arrows drifting downhill over slope zones.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} arrows - The arrow points.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawSlopeArrows(ctx, arrows, now) {
  for (const arrow of arrows) {
    const drift = (((now * 44 + arrow.phase) % 76) + 76) % 76 - 38;
    const x = arrow.x + arrow.dx * drift;
    const y = arrow.y + arrow.dy * drift;
    const fade = 1 - Math.abs(drift) / 38;
    chevron(ctx, x, y, arrow.dx, arrow.dy, 19, palette.ink, 6, 0.4 + 0.32 * fade);
  }
}

/**
 * Draw chevrons streaming along conveyor belts.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} chevrons - The chevron points.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawConveyorChevrons(ctx, chevrons, now) {
  for (const item of chevrons) {
    const drift = (((now * 100 + item.phase) % 82) + 82) % 82 - 41;
    const x = item.x + item.dx * drift;
    const y = item.y + item.dy * drift;
    chevron(ctx, x, y, item.dx, item.dy, 17, palette.accent, 8, 0.85);
  }
}

/**
 * Draw a pinball bumper with a gentle pulse.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} bumper - The bumper with x, y and r.
 * @param {number} now - The render time in seconds.
 * @param {number} index - The bumper index, for pulse phase.
 * @returns {void}
 */
function drawBumper(ctx, bumper, now, index) {
  const pulse = 1 + 0.035 * Math.sin(now * 4 + index * 1.7);
  const r = bumper.r * pulse;
  paint.ellipse(ctx, bumper.x + 5, bumper.y + 8, r + 4, (r + 4) * 0.55, palette.ink, 0.22);
  paint.circle(ctx, bumper.x, bumper.y, r, palette.accent, palette.ink, 5);
  paint.circle(ctx, bumper.x, bumper.y, r * 0.58, tint(palette.accent, 0.35), palette.ink, 4);
  paint.circle(ctx, bumper.x, bumper.y, r * 0.24, palette.danger, palette.ink, 3);
  paint.ellipse(ctx, bumper.x - r * 0.38, bumper.y - r * 0.42, r * 0.2, r * 0.12, palette.text, 0.9, -0.6);
}

/**
 * Draw a teleporter portal: pulsing purple ring, swirl and exit nub.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} portal - The portal with x, y, r and exit angle.
 * @param {number} now - The render time in seconds.
 * @param {number} index - The portal index, for pulse phase.
 * @returns {void}
 */
function drawTeleporter(ctx, portal, now, index) {
  const pulse = 1 + 0.07 * Math.sin(now * 3 + index * 1.3);
  const r = portal.r * pulse;
  paint.ellipse(ctx, portal.x + 4, portal.y + 8, r, r * 0.5, palette.ink, 0.2);
  paint.circle(ctx, portal.x, portal.y, r, tint(palette.p5, 0.25), null, 0, 0.22);
  ctx.save();
  ctx.beginPath();
  ctx.arc(portal.x, portal.y, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(portal.x, portal.y, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = palette.p5;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = tint(palette.p5, 0.45);
  for (let arm = 0; arm < 3; arm += 1) {
    const start = now * 1.8 + index + arm * (Math.PI * 2 / 3);
    ctx.beginPath();
    ctx.arc(portal.x, portal.y, r * 0.5, start, start + 1.7);
    ctx.stroke();
  }
  ctx.restore();
  paint.circle(ctx, portal.x, portal.y, r * 0.2, tint(palette.p5, 0.55), palette.ink, 3);
  const nubX = portal.x + Math.cos(portal.angle) * r;
  const nubY = portal.y + Math.sin(portal.angle) * r;
  paint.circle(ctx, nubX, nubY, 7, palette.accent, palette.ink, 3);
}

/**
 * Draw one tapered windmill blade.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} seg - The arm segment from hub to tip.
 * @param {string} fill - The blade fill color.
 * @param {number} dx - The shadow x offset.
 * @param {number} dy - The shadow y offset.
 * @param {string} color - The fill or stroke color.
 * @param {number} alpha - The opacity from 0 to 1.
 * @returns {void}
 */
function drawBlade(ctx, seg, fill, dx, dy, color, alpha) {
  const dirX = seg.b.x - seg.a.x;
  const dirY = seg.b.y - seg.a.y;
  const length = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / length;
  const uy = dirY / length;
  const px = -uy;
  const py = ux;
  const midX = seg.a.x + ux * length * 0.8 + dx;
  const midY = seg.a.y + uy * length * 0.8 + dy;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(seg.a.x + px * 15 + dx, seg.a.y + py * 15 + dy);
  ctx.lineTo(midX + px * 8, midY + py * 8);
  ctx.lineTo(seg.b.x + dx, seg.b.y + dy);
  ctx.lineTo(midX - px * 8, midY - py * 8);
  ctx.lineTo(seg.a.x - px * 15 + dx, seg.a.y - py * 15 + dy);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw a windmill: shadowed blades, accent tips and a hub.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} windmill - The windmill element.
 * @param {object} theme - The course theme.
 * @param {number} now - The render time in seconds.
 * @param {number} [angleOverride] - Base arm angle from the snapshot.
 * @returns {void}
 */
function drawWindmill(ctx, windmill, theme, now, angleOverride) {
  const segments = windmillSegmentsAt(windmill, now, angleOverride);
  for (const seg of segments) drawBlade(ctx, seg, true, 7, 11, palette.ink, 0.16);
  for (const seg of segments) {
    drawBlade(ctx, seg, true, 0, 0, theme.wall, 1);
    drawBlade(ctx, seg, false, 0, 0, palette.ink, 1);
  }
  for (const seg of segments) {
    const tipX = seg.a.x + (seg.b.x - seg.a.x) * 0.88;
    const tipY = seg.a.y + (seg.b.y - seg.a.y) * 0.88;
    paint.circle(ctx, tipX, tipY, 9, palette.accent, palette.ink, 4);
  }
  paint.circle(ctx, windmill.x, windmill.y, 18, palette.accent, palette.ink, 5);
  paint.circle(ctx, windmill.x, windmill.y, 6.5, palette.ink, null, 0);
}

/**
 * Draw a sliding block with a dark base edge, rivets and passing stripes.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} mover - The mover element.
 * @param {object} theme - The course theme.
 * @param {number} now - The render time in seconds.
 * @param {?object} [centerOverride] - Centre from the snapshot, when present.
 * @returns {void}
 */
function drawMover(ctx, mover, theme, now, centerOverride) {
  const center = centerOverride && Number.isFinite(centerOverride.x)
    && Number.isFinite(centerOverride.y)
    ? centerOverride
    : moverCenterAt(mover, now);
  const w = mover.w || 44;
  const h = mover.h || 44;
  const x = center.x - w / 2;
  const y = center.y - h / 2;
  paint.roundRect(ctx, x + 6, y + 10, w, h, 10, palette.ink, null, 0, 0.2);
  paint.roundRect(ctx, x, y + 6, w, h, 10, shade(palette.stone, 0.35), null, 0);
  paint.roundRect(ctx, x, y, w, h, 10, tint(palette.stone, 0.08), palette.ink, 5);
  ctx.save();
  paint.roundRectPath(ctx, x, y, w, h, 10);
  ctx.clip();
  paint.roundRect(ctx, x + 5, y + 4, w - 10, 12, 6, theme.wallLight, null, 0, 0.85);
  ctx.fillStyle = palette.accent;
  ctx.globalAlpha = 0.9;
  if (h >= w) {
    ctx.fillRect(x, y + h * 0.38, w, 9);
    ctx.fillRect(x, y + h * 0.62, w, 9);
  } else {
    ctx.fillRect(x + w * 0.38, y, 9, h);
    ctx.fillRect(x + w * 0.62, y, 9, h);
  }
  ctx.restore();
  const rivet = shade(palette.stone, 0.35);
  paint.circle(ctx, x + 12, y + 12, 4, rivet, null, 0, 0.8);
  paint.circle(ctx, x + w - 12, y + 12, 4, rivet, null, 0, 0.8);
  paint.circle(ctx, x + 12, y + h - 12, 4, rivet, null, 0, 0.8);
  paint.circle(ctx, x + w - 12, y + h - 12, 4, rivet, null, 0, 0.8);
}

/**
 * Draw the accent cup flag, waving gently.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawFlag(ctx, hole, now) {
  const { x, y } = hole.cup;
  const topY = y - 84;
  paint.segment(ctx, x + 3, y - 4, x + 3, topY, 7, palette.ink, 0.25);
  paint.segment(ctx, x, y - 2, x, topY, 6, palette.ink);
  const wave = Math.sin(now * 6) * 4;
  const droop = Math.sin(now * 6 + 1.2) * 3;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.lineTo(x + 56 + wave, topY + 15 + droop);
  ctx.lineTo(x, topY + 31);
  ctx.closePath();
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
  paint.circle(ctx, x, topY - 2, 6.5, palette.danger, palette.ink, 3);
}

/**
 * Snapshot rows for the moving obstacles, keyed by their snapshot id.
 * @param {object} view - The interpolated snapshot.
 * @returns {{movers: Map, windmills: Map}} Rows by id (`m0`, `w0`, ...).
 */
function snapshotRows(view) {
  const byId = (rows) => {
    const map = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row && row.id !== undefined) map.set(row.id, row);
    }
    return map;
  };
  return {
    movers: byId(view && view.movers),
    windmills: byId(view && view.windmills),
  };
}

/**
 * Draw every animated element of a hole. Moving obstacles (windmills,
 * sliding blocks) are placed from the snapshot rows when the view has
 * them, so clients see the host's motion instead of recomputing it from
 * a local clock; the purely decorative pulses use the shared time.
 * @param {object} r - The renderer drawing kit.
 * @param {object} hole - The hole definition.
 * @param {object} prep - The prepared hole geometry.
 * @param {number} now - The shared snapshot time in seconds.
 * @param {object} [view] - The interpolated snapshot.
 * @returns {void}
 */
export function drawDynamicElements(r, hole, prep, now, view) {
  const ctx = r.ctx;
  const theme = themeForHole(hole);
  const data = animationData(hole, prep);
  const rows = snapshotRows(view);
  drawSlopeArrows(ctx, data.slopeArrows, now);
  drawConveyorChevrons(ctx, data.conveyorChevrons, now);
  drawGlints(ctx, data.glints, now);
  drawRipples(ctx, data.ripples, now);
  prep.bumpers.forEach((bumper, index) => drawBumper(ctx, bumper, now, index));
  prep.teleporters.forEach((portal, index) => drawTeleporter(ctx, portal, now, index));
  prep.windmills.forEach((windmill, index) => {
    const row = rows.windmills.get(`w${index}`);
    drawWindmill(ctx, windmill, theme, now, row ? row.angle : undefined);
  });
  prep.movers.forEach((mover, index) => {
    drawMover(ctx, mover, theme, now, rows.movers.get(`m${index}`));
  });
  drawFlag(ctx, hole, now);
}

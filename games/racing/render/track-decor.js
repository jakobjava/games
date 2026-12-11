// Sparse off-track decoration and road texture for Drift Derby tiles:
// tufts, pebbles, flowers, dune arcs, snow sparkles, occasional bushes
// and the speckles or shine streaks clipped to the road surface.

import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { distanceToPolyline, nearestOnTrack } from '../track.js';
import { ellipseShape, fillCircle, segmentLine } from './paint.js';

/**
 * Whether a point sits within the tile rectangle grown by a margin.
 * @param {object} tile - The tile rectangle.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} margin - The margin in world units.
 * @returns {boolean} True when the point is near the tile.
 */
export function nearTile(tile, x, y, margin) {
  return x >= tile.x - margin && x <= tile.x + tile.w + margin
    && y >= tile.y - margin && y <= tile.y + tile.h + margin;
}

/**
 * A few grass blades fanning up from a point.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The base x.
 * @param {number} y - The base y.
 * @param {object} rng - The seeded decoration rng.
 * @param {string} dark - The darker blade color.
 * @param {string} light - The lighter blade color.
 * @returns {void}
 */
function drawTuft(ctx, x, y, rng, dark, light) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  for (let blade = -1; blade <= 1; blade += 1) {
    ctx.strokeStyle = blade === 0 ? light : dark;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(x + blade * 4, y);
    ctx.lineTo(x + blade * 8 + rng.range(-3, 3), y - rng.range(13, 22));
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * One sparse bush or mound well away from the road, by theme.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawBush(ctx, track, x, y, rng) {
  ellipseShape(ctx, x + 7, y + 12, 34, 14, palette.ink, 0.16);
  if (track.offSurface === 'sand') {
    const fill = shade(palette.sand, 0.34);
    fillCircle(ctx, x, y, 20, fill, palette.ink, 3);
    fillCircle(ctx, x - 18, y + 8, 14, fill, null, 0);
    fillCircle(ctx, x + 18, y + 8, 14, fill, null, 0);
    ctx.save();
    ctx.strokeStyle = palette.wood;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let index = 0; index < 3; index += 1) {
      const lean = rng.range(-10, 10);
      segmentLine(ctx, { x, y: y - 4 }, { x: x + lean, y: y - rng.range(16, 26) }, 4, palette.wood, 0.85);
    }
    ctx.restore();
    return;
  }
  if (track.offSurface === 'snow') {
    ellipseShape(ctx, x, y, 34, 17, palette.text, 0.95);
    ellipseShape(ctx, x - 20, y + 7, 20, 10, shade(palette.ice, 0.12), 0.7);
    ellipseShape(ctx, x + 18, y + 6, 18, 9, palette.text, 0.9);
    return;
  }
  const fill = shade(palette.grass, 0.3);
  fillCircle(ctx, x, y - 8, 24, fill, palette.ink, 3.5);
  fillCircle(ctx, x - 20, y + 7, 18, fill, null, 0);
  fillCircle(ctx, x + 20, y + 7, 18, fill, null, 0);
  fillCircle(ctx, x - 8, y - 16, 6, tint(palette.grass, 0.25), null, 0, 0.8);
  fillCircle(ctx, x + 10, y - 4, 5, tint(palette.grass, 0.25), null, 0, 0.8);
}

/**
 * Sparse off-track decoration for one tile: tufts, pebbles, flowers,
 * dune arcs and snow sparkles, kept clear of the road and corridors.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
export function drawDecor(ctx, track, theme, tile, rng) {
  const attempts = 62;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const x = rng.range(tile.x, tile.x + tile.w);
    const y = rng.range(tile.y, tile.y + tile.h);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) < near.w + 88) continue;
    let blocked = false;
    for (const shortcut of track.shortcuts) {
      const found = distanceToPolyline(shortcut.points, x, y);
      if (found.dist < shortcut.w + shortcut.runoff + 44) blocked = true;
    }
    for (const zone of track.zones) {
      if (Math.hypot(x - zone.x, y - zone.y) < zone.r + 26) blocked = true;
    }
    if (blocked) continue;
    const roll = rng.next();
    if (track.offSurface === 'sand') {
      if (roll < 0.45) {
        ellipseShape(ctx, x, y, rng.range(5, 11), rng.range(3, 6), shade(palette.sand, 0.24), 0.75, rng.range(0, Math.PI));
      } else if (roll < 0.72) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, rng.range(16, 34), Math.PI * 1.08, Math.PI * 1.86);
        ctx.strokeStyle = theme.groundDark;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      } else if (roll < 0.9) {
        drawTuft(ctx, x, y, rng, shade(palette.wood, 0.15), shade(palette.sand, 0.32));
      } else {
        ellipseShape(ctx, x, y, rng.range(7, 12), rng.range(5, 8), shade(palette.stone, 0.15), 0.8);
      }
    } else if (track.offSurface === 'snow') {
      if (roll < 0.5) {
        ellipseShape(ctx, x, y, rng.range(18, 42), rng.range(8, 16), shade(palette.ice, 0.1), 0.45, rng.range(-0.4, 0.4));
      } else if (roll < 0.8) {
        const size = rng.range(6, 11);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.lineTo(x + size * 0.5, y);
        ctx.lineTo(x, y + size);
        ctx.lineTo(x - size * 0.5, y);
        ctx.closePath();
        ctx.fillStyle = palette.text;
        ctx.globalAlpha = rng.range(0.5, 0.9);
        ctx.fill();
        ctx.restore();
      } else {
        ellipseShape(ctx, x, y, rng.range(6, 12), rng.range(4, 7), tint(palette.ice, 0.15), 0.8);
      }
    } else if (roll < 0.62) {
      drawTuft(ctx, x, y, rng, theme.groundDark, theme.groundLight);
    } else if (roll < 0.8) {
      ellipseShape(ctx, x, y, rng.range(5, 10), rng.range(3, 6), shade(palette.stone, 0.1), 0.7);
    } else if (roll < 0.93) {
      fillCircle(ctx, x, y, 3.2, palette.text, null, 0, 0.9);
      fillCircle(ctx, x, y, 2, palette.accent, null, 0, 0.9);
    } else {
      ellipseShape(ctx, x, y, rng.range(14, 26), rng.range(8, 14), theme.groundLight, 0.5);
    }
  }
  // A bush or mound now and then, only well clear of the road edge.
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const x = rng.range(tile.x + 40, tile.x + tile.w - 40);
    const y = rng.range(tile.y + 40, tile.y + tile.h - 40);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) < near.w + 175) continue;
    drawBush(ctx, track, x, y, rng);
    break;
  }
}

/**
 * Speckles and shine streaks clipped to the road surface.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
export function drawRoadTexture(ctx, track, theme, tile, rng) {
  const attempts = track.roadSurface === 'ice' ? 30 : 52;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const x = rng.range(tile.x, tile.x + tile.w);
    const y = rng.range(tile.y, tile.y + tile.h);
    const near = nearestOnTrack(track, x, y);
    if (Math.abs(near.lateral) > near.w - 14) continue;
    if (track.roadSurface === 'ice') {
      ellipseShape(ctx, x, y, rng.range(30, 72), rng.range(4, 9), palette.text, rng.range(0.12, 0.26), Math.atan2(near.ty, near.tx));
    } else {
      const fill = attempt % 2 === 0 ? theme.roadDark : theme.roadLight;
      ellipseShape(ctx, x, y, rng.range(4, 10), rng.range(2, 5), fill, 0.22, Math.atan2(near.ty, near.tx));
    }
  }
}


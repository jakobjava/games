// Static track painting for Drift Derby: ground and sparse off-track
// decoration, the road ribbon with curbs, chunky walls, shortcut
// corridors with cones, gate markers and the checkered start line.
// paintTrackTile paints one world rectangle; the tiled cache in
// track-cache.js calls it per tile.

import { createRng } from '../../../src/engine/rng.js';
import { mix, palette, shade, tint } from '../../../src/gfx/palette.js';
import {
  ellipseShape, fillCircle, fillPoints, segmentLine, strokePoints, tracePath,
} from './paint.js';
import { surfaceColor, themeForTrack } from './track.js';
import { drawDecor, drawRoadTexture, nearTile } from './track-decor.js';

const CURB_STROKE = 36;

/**
 * The dashed centre line of the road.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} theme - The track theme.
 * @returns {void}
 */
function drawCenterDashes(ctx, track, theme) {
  const samples = track.samples;
  ctx.save();
  ctx.beginPath();
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (Math.floor(sample.dist / 150) % 2 !== 0) continue;
    const next = samples[(index + 1) % samples.length];
    ctx.moveTo(sample.x, sample.y);
    ctx.lineTo(next.x, next.y);
  }
  ctx.strokeStyle = theme.center;
  ctx.globalAlpha = theme.centerAlpha;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Alternating curb quads just outside each road edge.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} extras - The track extras.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @returns {void}
 */
/**
 * Curb block index (0 or 1 colour) for a centerline sample, by arc
 * length along the loop. The block length divides the loop an even
 * number of times (see buildTrack), so the alternating pattern is
 * continuous over the whole track, including the wrap at the start
 * line and every section join.
 * @param {object} track - The runtime track.
 * @param {object} sample - A centerline sample.
 * @returns {number} 0 for curbA, 1 for curbB.
 */
export function curbBlockIndex(track, sample) {
  const length = track.length || 1;
  const firstDist = track.samples[0] ? track.samples[0].dist : 0;
  const arc = (((sample.dist - firstDist) % length) + length) % length;
  const blockLen = track.curbBlockLen || 58;
  return Math.floor(arc / blockLen) % 2;
}

function drawCurbs(ctx, track, extras, theme, tile) {
  // Alternating curb blocks drawn as overlapping segment strokes
  // centred on the curb band: unlike filled quads they cannot fold
  // away to nothing on the inside of a tight bend, and their colour
  // follows arc length (see curbBlockIndex) so blocks never jump.
  const samples = track.samples;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (!nearTile(tile, sample.x, sample.y, 140)) continue;
    const nextIndex = (index + 1) % samples.length;
    const next = samples[nextIndex];
    ctx.strokeStyle = curbBlockIndex(track, sample) === 0 ? theme.curbA : theme.curbB;
    ctx.lineWidth = CURB_STROKE;
    for (const side of [-1, 1]) {
      const off = (sample.w + CURB_STROKE / 2);
      const offNext = (next.w + CURB_STROKE / 2);
      ctx.beginPath();
      ctx.moveTo(sample.x + sample.nx * side * off, sample.y + sample.ny * side * off);
      ctx.lineTo(next.x + next.nx * side * offNext, next.y + next.ny * side * offNext);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Chunky barrier walls along both corridor edges: shadow, ink edge,
 * wall color, a top highlight and bolt posts.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @param {object} theme - The track theme.
 * @param {object} tile - The tile rectangle.
 * @returns {void}
 */
function drawWalls(ctx, extras, theme, tile) {
  ctx.save();
  ctx.translate(7, 11);
  strokePoints(ctx, extras.wallLeft, 34, palette.ink, { close: true, alpha: 0.16 });
  strokePoints(ctx, extras.wallRight, 34, palette.ink, { close: true, alpha: 0.16 });
  ctx.restore();
  for (const line of [extras.wallLeft, extras.wallRight]) {
    strokePoints(ctx, line, 30, palette.ink, { close: true });
    strokePoints(ctx, line, 22, theme.wall, { close: true });
    strokePoints(ctx, line, 9, theme.wallLight, { close: true, alpha: 0.85 });
  }
  for (let index = 0; index < extras.wallLeft.length; index += 3) {
    for (const line of [extras.wallLeft, extras.wallRight]) {
      const point = line[index];
      if (!nearTile(tile, point.x, point.y, 40)) continue;
      fillCircle(ctx, point.x, point.y, 8, theme.wallDark, palette.ink, 3);
    }
  }
}

/**
 * One traffic cone marking a shortcut edge.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} cone - The cone position with outward normal and tangent.
 * @returns {void}
 */
function drawCone(ctx, cone) {
  ellipseShape(ctx, cone.x + 3, cone.y + 6, 16, 8, palette.ink, 0.2);
  const tip = { x: cone.x + cone.nx * 17, y: cone.y + cone.ny * 17 };
  const baseLeft = { x: cone.x - cone.nx * 12 + cone.tx * 14, y: cone.y - cone.ny * 12 + cone.ty * 14 };
  const baseRight = { x: cone.x - cone.nx * 12 - cone.tx * 14, y: cone.y - cone.ny * 12 - cone.ty * 14 };
  const bandLeft = { x: baseLeft.x + (tip.x - baseLeft.x) * 0.45, y: baseLeft.y + (tip.y - baseLeft.y) * 0.45 };
  const bandRight = { x: baseRight.x + (tip.x - baseRight.x) * 0.45, y: baseRight.y + (tip.y - baseRight.y) * 0.45 };
  fillPoints(ctx, [tip, baseLeft, baseRight], palette.danger);
  strokePoints(ctx, [tip, baseLeft, baseRight], 3.5, palette.ink, { close: true });
  segmentLine(ctx, bandLeft, bandRight, 5, palette.text, 0.95);
}

/**
 * Shortcut surfaces, drawn over the road at their mouths, plus their
 * dashed edges and cones over the main walls.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @returns {void}
 */
function drawShortcuts(ctx, extras) {
  for (const shortcut of extras.shortcuts) {
    const fill = surfaceColor(shortcut.surface);
    fillPoints(ctx, shortcut.runoffPoly, shade(fill, 0.14), 0.95);
    fillPoints(ctx, shortcut.mainPoly, fill);
    strokePoints(ctx, shortcut.trackLeft, 7, shade(fill, 0.28), { alpha: 0.3 });
    strokePoints(ctx, shortcut.trackRight, 7, shade(fill, 0.28), { alpha: 0.3 });
  }
}

function drawShortcutEdges(ctx, extras) {
  for (const shortcut of extras.shortcuts) {
    const dash = { dash: [24, 18], alpha: 0.85 };
    strokePoints(ctx, shortcut.edgeLeft, 6, palette.danger, dash);
    strokePoints(ctx, shortcut.edgeRight, 6, palette.danger, dash);
    for (const cone of shortcut.cones) drawCone(ctx, cone);
  }
}

/**
 * Accent dots on the walls at every checkpoint gate.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @returns {void}
 */
function drawGateMarkers(ctx, extras) {
  for (const gate of extras.gates) {
    fillCircle(ctx, gate.left.x, gate.left.y, 9, palette.accent, palette.ink, 3);
    fillCircle(ctx, gate.right.x, gate.right.y, 9, palette.accent, palette.ink, 3);
  }
}

/**
 * The checkered start line across the road at the first gate.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @returns {void}
 */
function drawStartLine(ctx, extras) {
  const start = extras.start;
  const columns = 16;
  const square = (start.half * 2) / columns;
  const depth = 48;
  const pointAt = (alongNormal, alongTangent) => ({
    x: start.x + start.nx * alongNormal + start.tx * alongTangent,
    y: start.y + start.ny * alongNormal + start.ty * alongTangent,
  });
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const u0 = -start.half + column * square;
      const v0 = -depth / 2 + row * (depth / 2);
      const quad = [
        pointAt(u0, v0),
        pointAt(u0 + square, v0),
        pointAt(u0 + square, v0 + depth / 2),
        pointAt(u0, v0 + depth / 2),
      ];
      fillPoints(ctx, quad, (row + column) % 2 === 0 ? palette.ink : palette.text);
      strokePoints(ctx, quad, 1.5, palette.ink, { close: true, alpha: 0.35 });
    }
  }
  const corners = [
    pointAt(-start.half, -depth / 2),
    pointAt(start.half, -depth / 2),
    pointAt(start.half, depth / 2),
    pointAt(-start.half, depth / 2),
  ];
  strokePoints(ctx, corners, 4, palette.ink, { close: true, alpha: 0.8 });
}

/**
 * Stroke a deck layer as overlapping thick segments: each pair of
 * neighbouring points gets its own round-capped line whose width
 * follows the road width there. Segment strokes (unlike one ribbon
 * polygon) cannot fold into a diagonal sliver on a bend and never
 * leave a hard cap seam where the deck meets the flat road.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array<object>} points - Deck centerline points.
 * @param {object} mode - {extra, taper, offsetX, offsetY, lat}: width
 *   beyond the road half width, end taper amount, a screen offset for
 *   the drop shadow, and a lateral offset for side lines.
 * @param {string} color - The layer color.
 * @param {number} alphaValue - Opacity from 0 to 1.
 * @returns {void}
 */
function deckStroke(ctx, points, mode, color, alphaValue) {
  const last = points.length - 1;
  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pointAt = (point, index) => {
    const endness = Math.min(index, last - index, 5) / 5;
    const half = (point.w || 160) + (mode.extra || 0) * endness;
    const lat = (mode.lat || 0) * endness + (mode.latFixed || 0);
    return {
      x: point.x + point.nx * (lat || 0) + (mode.offsetX || 0),
      y: point.y + point.ny * (lat || 0) + (mode.offsetY || 0),
    };
  };
  const mapped = points.map(pointAt);
  const widthAt = (index) => {
    const endness = Math.min(index, last - index, 5) / 5;
    const half = ((points[index].w || 160) + (mode.extra || 0) * endness);
    const fixed = mode.halfWidth ? mode.halfWidth * endness : 0;
    return Math.max(2, (half + fixed - Math.abs(mode.lat || 0)) * 2);
  };
  for (let index = 0; index < last; index += 1) {
    ctx.lineWidth = mode.lineWidth
      ? mode.lineWidth * Math.min(1, Math.min(index, last - index) / 2 + 0.35)
      : widthAt(index);
    // Fade the layer out at both ends (colour toward `fadeTo` and/or
    // alpha down) so the deck melts into the flat road instead of
    // ending in a transverse seam line.
    if (mode.fadeSteps) {
      const endness = Math.min(1, (Math.min(index, last - 1 - index) + 1) / mode.fadeSteps);
      ctx.globalAlpha = alphaValue * (0.06 + 0.94 * endness);
      ctx.strokeStyle = mode.fadeTo ? mix(mode.fadeTo, color, endness) : color;
    }
    ctx.beginPath();
    ctx.moveTo(mapped[index].x, mapped[index].y);
    ctx.lineTo(mapped[index + 1].x, mapped[index + 1].y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Raised segments drawn as a layered deck over whatever passes
 * beneath: a soft drop shadow darkening the road below, darker
 * support pillars, parapet side walls with railings, and a lighter
 * deck than the flat road. This is what sells bridges and flyovers
 * over the flat ribbon. It is painted every frame between the ground
 * and raised karts (never into the static tiles), so a kart under a
 * bridge is hidden by it.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @param {object} theme - The track theme.
 * @param {object} tile - The view rectangle to cull against.
 * @returns {void}
 */
export function drawElevated(ctx, extras, theme, tile) {
  for (const segment of extras.elevatedSegments || []) {
    if (!nearTile(tile, segment.midX, segment.midY, 800)) continue;
    const points = segment.points;
    const last = points.length - 1;
    const deck = tint(theme.road, 0.16);
    // Soft drop shadow on the road below: two wide, faint, offset
    // passes, plus a darker underpass strip right under the deck.
    deckStroke(ctx, points, { extra: 46, offsetX: 20, offsetY: 30, fadeSteps: 7 }, palette.ink, 0.14);
    deckStroke(ctx, points, { extra: 34, offsetX: 12, offsetY: 20, fadeSteps: 7 }, palette.ink, 0.2);
    deckStroke(ctx, points, { extra: 6, fadeSteps: 7 }, shade(theme.road, 0.42), 0.55);
    // Darker support pillars standing on the ground road.
    for (let index = 3; index < last - 2; index += 4) {
      const point = points[index];
      for (const side of [-1, 1]) {
        const px = point.x + point.nx * side * (point.w || 160) * 0.55;
        const py = point.y + point.ny * side * (point.w || 160) * 0.55;
        fillCircle(ctx, px + 4, py + 7, 27, palette.ink, null, 0, 0.35);
        fillCircle(ctx, px, py, 27, shade(theme.wall, 0.38), palette.ink, 4);
        fillCircle(ctx, px, py, 11, shade(theme.wall, 0.2), null, 0);
      }
    }
    // Parapet side walls: dark outer face, wall band, lighter top.
    // Every layer fades to the flat road colour at the ends, where its
    // width has already tapered back to the road width.
    deckStroke(ctx, points, { extra: 34, fadeSteps: 6, fadeTo: theme.road }, theme.wallDark, 1);
    deckStroke(ctx, points, { extra: 20, fadeSteps: 6, fadeTo: theme.road }, theme.wall, 1);
    deckStroke(ctx, points, { extra: 8, fadeSteps: 6, fadeTo: theme.road }, tint(theme.wall, 0.08), 1);
    // The deck itself, lighter than the flat road so it reads raised.
    deckStroke(ctx, points, { extra: 0, fadeSteps: 7, fadeTo: theme.road }, deck, 1);
    deckStroke(ctx, points, { extra: -26, fadeSteps: 7, fadeTo: theme.road }, tint(deck, 0.14), 0.55);
    // Side faces and railings along both parapets.
    for (const side of [-1, 1]) {
      const rail = points.map((point, index) => {
        const endness = Math.min(index, last - index, 5) / 5;
        const at = (point.w || 160) + 24 * endness;
        return {
          x: point.x + point.nx * side * at,
          y: point.y + point.ny * side * at,
        };
      });
      const railMid = rail.slice(2, last - 1);
      strokePoints(ctx, railMid, 20, shade(theme.wall, 0.22), { alpha: 0.85 });
      strokePoints(ctx, railMid, 7, palette.ink);
      strokePoints(ctx, railMid, 3.5, theme.wallLight, { alpha: 0.9 });
      // Railing posts ticking down from the rail into the parapet.
      ctx.save();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (let index = 2; index < rail.length - 1; index += 2) {
        const point = points[index];
        const outer = rail[index];
        const innerAt = (point.w || 160) + 6;
        ctx.beginPath();
        ctx.moveTo(outer.x, outer.y);
        ctx.lineTo(point.x + point.nx * side * innerAt, point.y + point.ny * side * innerAt);
        ctx.stroke();
      }
      ctx.restore();
      // Edge line just inside the deck.
      const edgeLine = points.slice(2, last - 1).map((point) => ({
        x: point.x + point.nx * side * ((point.w || 160) - 10),
        y: point.y + point.ny * side * ((point.w || 160) - 10),
      }));
      strokePoints(ctx, edgeLine, 7, theme.edgeLine, { alpha: theme.edgeAlpha + 0.2 });
    }
    // Dashed centre line on the deck.
    strokePoints(
      ctx,
      points.slice(2, last - 1).map((point) => ({ x: point.x, y: point.y })),
      9,
      theme.center,
      { alpha: theme.centerAlpha, dash: [42, 34] },
    );
  }
}

/**
 * Paint one tile rectangle of static track in world coordinates. The
 * caller sets the transform; this clips to the tile.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} track - The runtime track.
 * @param {object} extras - The track extras.
 * @param {object} tile - The tile rectangle with x, y, w and h.
 * @returns {void}
 */
export function paintTrackTile(ctx, track, extras, tile) {
  const theme = themeForTrack(track);
  const rng = createRng(`${track.id}-tile-${tile.x}-${tile.y}`);
  ctx.save();
  ctx.beginPath();
  ctx.rect(tile.x, tile.y, tile.w, tile.h);
  ctx.clip();
  ctx.fillStyle = theme.outside;
  ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
  for (const patch of extras.patchesOutside) {
    if (!nearTile(tile, patch.x, patch.y, patch.rx + 12)) continue;
    const fill = patch.light ? theme.outsideLight : theme.outsideDark;
    ellipseShape(ctx, patch.x, patch.y, patch.rx, patch.ry, fill, 0.18, patch.rot);
  }
  fillPoints(ctx, extras.wallPoly, theme.ground);
  ctx.save();
  tracePath(ctx, extras.wallPoly, true);
  ctx.clip();
  for (const patch of extras.patchesInside) {
    if (!nearTile(tile, patch.x, patch.y, patch.rx + 12)) continue;
    const fill = patch.light ? theme.groundLight : theme.groundDark;
    ellipseShape(ctx, patch.x, patch.y, patch.rx, patch.ry, fill, 0.18, patch.rot);
  }
  drawDecor(ctx, track, theme, tile, rng);
  ctx.restore();

  // The same seeded decor outside the walls: themed landmarks and
  // small items beyond the outer wall were clipped away by the
  // inside clip above, leaving the outer ground plain. The even-odd
  // clip (tile rect minus the wall polygon) paints exactly the
  // outside region; items are generated per world cell, so the two
  // passes complement rather than double-draw.
  ctx.save();
  ctx.beginPath();
  ctx.rect(tile.x, tile.y, tile.w, tile.h);
  const wallPoints = extras.wallPoly;
  if (wallPoints.length > 0) {
    ctx.moveTo(wallPoints[0].x, wallPoints[0].y);
    for (let index = 1; index < wallPoints.length; index += 1) {
      ctx.lineTo(wallPoints[index].x, wallPoints[index].y);
    }
    ctx.closePath();
  }
  ctx.clip('evenodd');
  drawDecor(ctx, track, theme, tile, rng);
  ctx.restore();

  fillPoints(ctx, extras.roadPoly, theme.road);

  ctx.save();
  tracePath(ctx, extras.wallPoly, true);
  ctx.clip();
  for (const zone of track.zones) {
    if (!nearTile(tile, zone.x, zone.y, zone.r + 20)) continue;
    const fill = surfaceColor(zone.surface);
    fillCircle(ctx, zone.x, zone.y, zone.r, fill, null, 0, 0.78);
    fillCircle(ctx, zone.x, zone.y, zone.r - 4, null, shade(fill, 0.2), 5, 0.5);
    const zoneRng = createRng(`${track.id}-zone-${zone.x}-${zone.y}`);
    for (let index = 0; index < 20; index += 1) {
      const angle = zoneRng.range(0, Math.PI * 2);
      const dist = zone.r * 0.85 * Math.sqrt(zoneRng.next());
      ellipseShape(
        ctx, zone.x + Math.cos(angle) * dist, zone.y + Math.sin(angle) * dist,
        zoneRng.range(4, 9), zoneRng.range(3, 6), shade(fill, 0.22), 0.35,
      );
    }
  }
  ctx.restore();

  ctx.save();
  tracePath(ctx, extras.roadPoly, true);
  ctx.clip();
  drawRoadTexture(ctx, track, theme, tile, rng);
  ctx.restore();

  drawCenterDashes(ctx, track, theme);
  strokePoints(ctx, extras.edgeLeft, 6, theme.edgeLine, { close: true, alpha: theme.edgeAlpha });
  strokePoints(ctx, extras.edgeRight, 6, theme.edgeLine, { close: true, alpha: theme.edgeAlpha });
  drawCurbs(ctx, track, extras, theme, tile);
  drawWalls(ctx, extras, theme, tile);
  drawShortcuts(ctx, extras);
  drawShortcutEdges(ctx, extras);
  drawGateMarkers(ctx, extras);
  drawStartLine(ctx, extras);
  ctx.restore();
}

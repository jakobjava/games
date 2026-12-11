// Static track painting for Drift Derby: ground and sparse off-track
// decoration, the road ribbon with curbs, chunky walls, shortcut
// corridors with cones, gate markers and the checkered start line.
// paintTrackTile paints one world rectangle; the tiled cache in
// track-cache.js calls it per tile.

import { createRng } from '../../../src/engine/rng.js';
import { palette, shade } from '../../../src/gfx/palette.js';
import {
  ellipseShape, fillCircle, fillPoints, segmentLine, strokePoints, tracePath,
} from './paint.js';
import { surfaceColor, themeForTrack } from './track.js';
import { drawDecor, drawRoadTexture, nearTile } from './track-decor.js';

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
function drawCurbs(ctx, track, extras, theme, tile) {
  const samples = track.samples;
  const sides = [
    [extras.roadLeft, extras.curbOuterLeft],
    [extras.roadRight, extras.curbOuterRight],
  ];
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const midX = sample.x;
    const midY = sample.y;
    if (!nearTile(tile, midX, midY, 120)) continue;
    const nextIndex = (index + 1) % samples.length;
    const fill = Math.floor(sample.dist / 58) % 2 === 0 ? theme.curbA : theme.curbB;
    for (const [inner, outer] of sides) {
      const quad = [inner[index], inner[nextIndex], outer[nextIndex], outer[index]];
      fillPoints(ctx, quad, fill);
      strokePoints(ctx, quad, 2.5, palette.ink, { close: true, alpha: 0.22 });
    }
  }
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
 * Raised segments drawn as layered road over whatever passes beneath:
 * a soft shadow, parapet band, road surface and edge lines. This is
 * what sells bridges, flyovers and crests over the flat ribbon. It is
 * painted every frame between the ground and raised karts (never into
 * the static tiles), so a kart under a bridge is hidden by it.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} extras - The track extras.
 * @param {object} theme - The track theme.
 * @param {object} tile - The view rectangle to cull against.
 * @returns {void}
 */
export function drawElevated(ctx, extras, theme, tile) {
  for (const segment of extras.elevatedSegments || []) {
    if (!nearTile(tile, segment.midX, segment.midY, 700)) continue;
    const points = segment.points;
    const last = points.length - 1;
    // Ribbon polygon whose extra parapet width tapers to zero at the
    // ends, so the raised stretch merges into the flat road like a
    // ramp instead of ending in a hard cap mid-leg.
    const ribbon = (pts, extra) => {
      const side = (sign) => pts.map((point, index) => {
        const endness = Math.min(index, last - index, 3) / 3;
        const half = point.w + extra * endness;
        return { x: point.x + point.nx * sign * half, y: point.y + point.ny * sign * half };
      });
      return [...side(1), ...side(-1).reverse()];
    };
    const shadowPoints = points.map((point) => ({
      ...point, x: point.x + 14, y: point.y + 22,
    }));
    fillPoints(ctx, ribbon(shadowPoints, 34), palette.ink, 0.28);
    fillPoints(ctx, ribbon(points, 30), theme.wallDark);
    fillPoints(ctx, ribbon(points, 16), theme.wall);
    fillPoints(ctx, ribbon(points, 0), theme.road);
    const mid = points.slice(2, last - 1);
    const edge = (side) => mid.map((point) => ({
      x: point.x + point.nx * side * (point.w - 8),
      y: point.y + point.ny * side * (point.w - 8),
    }));
    strokePoints(ctx, edge(1), 7, theme.edgeLine, { alpha: theme.edgeAlpha + 0.2 });
    strokePoints(ctx, edge(-1), 7, theme.edgeLine, { alpha: theme.edgeAlpha + 0.2 });
    strokePoints(ctx, mid.map((point) => ({ x: point.x, y: point.y })), 9, theme.center, {
      alpha: theme.centerAlpha,
    });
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

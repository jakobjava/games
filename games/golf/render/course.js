// Static course painting for Chaos Golf: backdrop outside the course, the
// striped fairway, zone surfaces, chunky walls, the tee mat and the cup.
// Everything here is still drawing, so it is cached per hole on an offscreen
// canvas by courseCanvas() and blitted each frame.

import { clamp } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import { palette, shade, tint, mix } from '../../../src/gfx/palette.js';
import { pointInShape, teeDirection } from '../geometry.js';
import * as paint from './paint.js';
import { drawBackdrop } from './backdrop.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const STRIPE_WIDTH = 150;
const courseCache = new Map();

/**
 * The colour theme for a hole's course.
 * @param {object} hole - The hole definition.
 * @returns {object} The theme colours.
 */
export function themeForHole(hole) {
  const course = hole && hole.course ? hole.course : 'meadow';
  if (course === 'desert') {
    return {
      course,
      fairway: palette.sand,
      fairwayLight: tint(palette.sand, 0.07),
      fairwayDark: shade(palette.sand, 0.07),
      backdrop: shade(palette.sand, 0.5),
      backdropDark: shade(palette.sand, 0.62),
      backdropLight: shade(palette.sand, 0.4),
      wall: palette.stone,
      wallDark: shade(palette.stone, 0.3),
      wallLight: tint(palette.stone, 0.25),
      sandFill: shade(palette.sand, 0.24),
      sandSpeck: shade(palette.sand, 0.45),
      sandEdge: shade(palette.sand, 0.34),
      iceFill: tint(palette.ice, 0.15),
    };
  }
  if (course === 'glacier') {
    return {
      course,
      fairway: shade(palette.ice, 0.1),
      fairwayLight: tint(shade(palette.ice, 0.1), 0.28),
      fairwayDark: shade(palette.ice, 0.16),
      backdrop: mix(palette.stone, palette.night, 0.45),
      backdropDark: mix(palette.stone, palette.night, 0.62),
      backdropLight: tint(palette.ice, 0.05),
      wall: tint(palette.ice, 0.55),
      wallDark: shade(palette.stone, 0.22),
      wallLight: palette.text,
      sandFill: shade(palette.sand, 0.24),
      sandSpeck: shade(palette.sand, 0.45),
      sandEdge: shade(palette.sand, 0.34),
      iceFill: tint(palette.ice, 0.32),
    };
  }
  return {
    course: 'meadow',
    fairway: palette.grass,
    fairwayLight: tint(palette.grass, 0.1),
    fairwayDark: shade(palette.grass, 0.07),
    backdrop: shade(palette.grass, 0.45),
    backdropDark: shade(palette.grass, 0.58),
    backdropLight: shade(palette.grass, 0.34),
    wall: palette.wood,
    wallDark: shade(palette.wood, 0.3),
    wallLight: tint(palette.wood, 0.22),
    sandFill: palette.sand,
    sandSpeck: shade(palette.sand, 0.28),
    sandEdge: shade(palette.sand, 0.18),
    iceFill: tint(palette.ice, 0.15),
  };
}

/**
 * Fill a shape and scatter speckles inside it.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} shape - The shape to fill.
 * @param {string} fill - The fill color.
 * @param {string} speck - The speckle color.
 * @param {object} rng - The seeded rng.
 * @param {number} count - How many speckles to try to place.
 * @returns {void}
 */
function speckledShape(ctx, shape, fill, speck, rng, count) {
  paint.fillShape(ctx, shape, fill);
  const bounds = paint.shapeBounds(shape);
  ctx.save();
  paint.shapePath(ctx, shape);
  ctx.clip();
  for (let index = 0; index < count; index += 1) {
    const x = rng.range(bounds.minX + 6, bounds.maxX - 6);
    const y = rng.range(bounds.minY + 6, bounds.maxY - 6);
    if (!pointInShape({ x, y }, shape)) continue;
    paint.ellipse(ctx, x, y, rng.range(3, 7), rng.range(2, 4), speck, 0.4);
  }
  ctx.restore();
}

/**
 * Draw the fairway with mowing stripes inside the course outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @param {object} theme - The course theme.
 * @returns {void}
 */
function drawFairway(ctx, hole, theme) {
  if (!hole.outline || hole.outline.length < 3) return;
  ctx.save();
  paint.tracePoints(ctx, hole.outline, true);
  ctx.clip();
  ctx.fillStyle = theme.fairway;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  let band = 0;
  for (let x = 0; x < WIDTH; x += STRIPE_WIDTH, band += 1) {
    ctx.fillStyle = band % 2 === 0 ? theme.fairwayLight : theme.fairwayDark;
    ctx.globalAlpha = 0.38;
    ctx.fillRect(x, 0, STRIPE_WIDTH, HEIGHT);
  }
  ctx.globalAlpha = 1;
  if (theme.course === 'glacier') {
    const rng = createRng(`shine-${hole.id}`);
    for (let index = 0; index < 9; index += 1) {
      const x = rng.range(150, WIDTH - 150);
      const y = rng.range(200, HEIGHT - 150);
      paint.ellipse(ctx, x, y, rng.range(90, 170), rng.range(14, 26), palette.text, 0.07, -0.3);
    }
  }
  ctx.restore();
}

/**
 * Draw one zone surface (sand, ice, water, slope wash or conveyor belt).
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} shape - The zone shape.
 * @param {string} kind - The zone kind.
 * @param {object} theme - The course theme.
 * @param {object} rng - The seeded rng.
 * @returns {void}
 */
function drawZone(ctx, shape, kind, theme, rng) {
  if (!shape) return;
  if (kind === 'sand') {
    const sandBounds = paint.shapeBounds(shape);
    const sandArea = Math.max(0, sandBounds.maxX - sandBounds.minX)
      * Math.max(0, sandBounds.maxY - sandBounds.minY);
    speckledShape(ctx, shape, theme.sandFill, theme.sandSpeck, rng, Math.round(clamp(sandArea / 9000, 24, 140)));
    paint.strokeShape(ctx, shape, theme.sandEdge, 4, 0.55);
  } else if (kind === 'ice') {
    paint.fillShape(ctx, shape, theme.iceFill);
    const bounds = paint.shapeBounds(shape);
    ctx.save();
    paint.shapePath(ctx, shape);
    ctx.clip();
    for (let index = 0; index < 4; index += 1) {
      const x = rng.range(bounds.minX + 30, Math.max(bounds.minX + 31, bounds.maxX - 30));
      const y = rng.range(bounds.minY + 20, Math.max(bounds.minY + 21, bounds.maxY - 20));
      paint.ellipse(ctx, x, y, rng.range(50, 110), rng.range(9, 16), palette.text, 0.28, -0.25);
    }
    ctx.restore();
  } else if (kind === 'water') {
    paint.fillShape(ctx, shape, shade(palette.water, 0.1));
    const bounds = paint.shapeBounds(shape);
    const spanX = bounds.maxX - bounds.minX;
    const spanY = bounds.maxY - bounds.minY;
    ctx.save();
    paint.shapePath(ctx, shape);
    ctx.clip();
    // A darker deep patch and thin shine streaks, kept subtle so the
    // surface reads as water rather than a glossy balloon.
    paint.ellipse(
      ctx, bounds.minX + spanX * 0.5, bounds.minY + spanY * 0.62,
      Math.max(20, spanX * 0.34), Math.max(8, spanY * 0.2),
      shade(palette.water, 0.22), 0.3,
    );
    paint.ellipse(
      ctx, bounds.minX + spanX * 0.38, bounds.minY + spanY * 0.3,
      Math.max(24, spanX * 0.24), Math.max(4, spanY * 0.045),
      tint(palette.water, 0.4), 0.2, -0.08,
    );
    paint.ellipse(
      ctx, bounds.minX + spanX * 0.62, bounds.minY + spanY * 0.52,
      Math.max(16, spanX * 0.14), Math.max(3, spanY * 0.035),
      tint(palette.water, 0.35), 0.14, -0.08,
    );
    ctx.restore();
    paint.strokeShape(ctx, shape, shade(palette.water, 0.3), 6, 0.9);
    paint.strokeShape(ctx, shape, tint(palette.water, 0.3), 2, 0.7);
  } else if (kind === 'slope') {
    paint.fillShape(ctx, shape, palette.accent, 0.16);
  } else if (kind === 'conveyor') {
    paint.fillShape(ctx, shape, shade(palette.stone, 0.32));
    paint.strokeShape(ctx, shape, palette.ink, 4, 0.85);
    if (shape.kind === 'rect') {
      const rail = tint(palette.stone, 0.35);
      if (shape.w >= shape.h) {
        paint.segment(ctx, shape.x + 16, shape.y + 11, shape.x + shape.w - 16, shape.y + 11, 6, rail, 0.9);
        paint.segment(ctx, shape.x + 16, shape.y + shape.h - 11, shape.x + shape.w - 16, shape.y + shape.h - 11, 6, rail, 0.9);
      } else {
        paint.segment(ctx, shape.x + 11, shape.y + 16, shape.x + 11, shape.y + shape.h - 16, 6, rail, 0.9);
        paint.segment(ctx, shape.x + shape.w - 11, shape.y + 16, shape.x + shape.w - 11, shape.y + shape.h - 16, 6, rail, 0.9);
      }
    }
  }
}

/**
 * Draw the moving-block tracks as dashed guide lines.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} movers - The mover elements.
 * @returns {void}
 */
function drawMoverTracks(ctx, movers) {
  ctx.save();
  ctx.setLineDash([16, 13]);
  for (const mover of movers) {
    ctx.beginPath();
    ctx.moveTo(mover.from.x, mover.from.y);
    ctx.lineTo(mover.to.x, mover.to.y);
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw one wall segment in a single layer at an offset.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} seg - The segment with a and b points.
 * @param {number} width - The stroke width.
 * @param {string} color - The stroke color.
 * @param {number} dx - The x offset.
 * @param {number} dy - The y offset.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
function wallLayer(ctx, seg, width, color, dx, dy, alpha = 1) {
  paint.segment(ctx, seg.a.x + dx, seg.a.y + dy, seg.b.x + dx, seg.b.y + dy, width, color, alpha);
}

/**
 * Draw every static wall: shadow, ink silhouette, a darker side edge for
 * depth, the wall colour and a top highlight.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array} segments - The wall segments.
 * @param {object} theme - The course theme.
 * @returns {void}
 */
function drawWalls(ctx, segments, theme) {
  for (const seg of segments) wallLayer(ctx, seg, 33, palette.ink, 6, 10, 0.18);
  for (const seg of segments) wallLayer(ctx, seg, 33, palette.ink, 0, 0);
  for (const seg of segments) wallLayer(ctx, seg, 26, theme.wallDark, 4, 6);
  for (const seg of segments) wallLayer(ctx, seg, 26, theme.wall, 0, 0);
  for (const seg of segments) wallLayer(ctx, seg, 9, theme.wallLight, -3, -6, 0.85);
  for (const seg of segments) {
    if (seg.kind !== 'wall') continue;
    paint.circle(ctx, seg.a.x, seg.a.y, 4.5, theme.wallDark, null, 0, 0.55);
  }
}

/**
 * Draw the tee mat the balls start on: a long pill along the tee row,
 * sized for the full eight-ball spread, with a mark at every tee slot.
 * With five or more players the tee is the wider two-column mat the
 * balls actually stand on (see teePositions in geometry.js).
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @param {boolean} [wideTee] - Whether the wide two-column tee is in use.
 * @returns {void}
 */
function drawTee(ctx, hole, wideTee) {
  const { x, y } = hole.tee;
  const dir = teeDirection(hole);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dir.y, dir.x));
  if (wideTee) {
    paint.ellipse(ctx, 5, 12, 232, 112, palette.ink, 0.22);
    paint.roundRect(ctx, -224, -100, 448, 200, 60, palette.surface2, palette.ink, 4);
    paint.roundRectPath(ctx, -212, -88, 424, 176, 48);
    ctx.strokeStyle = palette.text;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const columnY of [-48, 48]) {
      for (const rowX of [-144, -48, 48, 144]) {
        paint.circle(ctx, rowX, columnY, 4, palette.ink, null, 0, 0.35);
      }
    }
    paint.circle(ctx, 0, 0, 7, palette.accent, palette.ink, 3);
    ctx.restore();
    return;
  }
  paint.ellipse(ctx, 5, 10, 392, 58, palette.ink, 0.22);
  paint.roundRect(ctx, -380, -52, 760, 104, 52, palette.surface2, palette.ink, 4);
  paint.roundRectPath(ctx, -368, -40, 736, 80, 40);
  ctx.strokeStyle = palette.text;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (let index = 0; index < 8; index += 1) {
    paint.circle(ctx, (index - 3.5) * 96, 0, 4, palette.ink, null, 0, 0.35);
  }
  paint.circle(ctx, 0, 0, 7, palette.accent, palette.ink, 3);
  ctx.restore();
}

/**
 * Draw the cup with a clear pale rim so the opening reads from every
 * side (the flag follows every frame).
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @returns {void}
 */
function drawCupBase(ctx, hole) {
  const { x, y } = hole.cup;
  // Soft drop shadow, then a wide pale rim ring so the hole reads at a
  // glance from any distance, then the dark opening itself (radius ~
  // CUP_RADIUS, where the sink rule applies) with a crescent of inner
  // shadow along its lower edge to give it depth.
  paint.ellipse(ctx, x + 5, y + 9, 36, 22, palette.ink, 0.3);
  paint.circle(ctx, x, y, 30, palette.text, palette.ink, 5);
  paint.circle(ctx, x, y, 24, tint(palette.text, 0.1), null, 0);
  paint.circle(ctx, x, y, 20, palette.void, palette.ink, 4);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 14.5, Math.PI * 0.3, Math.PI * 0.9);
  ctx.strokeStyle = tint(palette.textMuted, 0.25);
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 16, Math.PI * 1.15, Math.PI * 1.75);
  ctx.strokeStyle = palette.ink;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/**
 * Paint the whole static course in logical coordinates.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @param {object} prep - The prepared hole geometry.
 * @param {boolean} [wideTee] - Whether the wide two-column tee is in use.
 * @returns {void}
 */
export function paintCourse(ctx, hole, prep, wideTee) {
  const theme = themeForHole(hole);
  const rng = createRng(`course-${hole.id}`);
  drawBackdrop(ctx, hole, theme);

  if (hole.outline && hole.outline.length >= 3) {
    ctx.save();
    paint.tracePoints(ctx, hole.outline.map((p) => ({ x: p.x + 14, y: p.y + 18 })), true);
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.28;
    ctx.fill();
    ctx.restore();
  }

  drawFairway(ctx, hole, theme);

  for (const zone of prep.slopes) drawZone(ctx, zone.shape, 'slope', theme, rng);
  for (const shape of prep.sands) drawZone(ctx, shape, 'sand', theme, rng);
  for (const shape of prep.ices) drawZone(ctx, shape, 'ice', theme, rng);
  for (const shape of prep.waters) drawZone(ctx, shape, 'water', theme, rng);
  for (const zone of prep.conveyors) drawZone(ctx, zone.shape, 'conveyor', theme, rng);

  drawMoverTracks(ctx, prep.movers);
  drawWalls(ctx, prep.segments, theme);
  drawTee(ctx, hole, wideTee);
  drawCupBase(ctx, hole);
}

/**
 * Make a blank canvas sized for the cache, in this document when possible.
 * @param {object} hostCanvas - The visible canvas element.
 * @param {number} width - The pixel width.
 * @param {number} height - The pixel height.
 * @returns {?object} The new canvas, or null when none can be made.
 */
function makeCanvas(hostCanvas, width, height) {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(width, height);
    }
  } catch {
    // Fall through to a same-document canvas below.
  }
  const hostDocument = hostCanvas && hostCanvas.ownerDocument;
  if (hostDocument && typeof hostDocument.createElement === 'function') {
    const canvas = hostDocument.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

/**
 * Get (building on first use) the cached static course image for a hole.
 * @param {object} r - The renderer drawing kit.
 * @param {object} hole - The hole definition.
 * @param {object} prep - The prepared hole geometry.
 * @param {boolean} [wideTee] - Whether the wide two-column tee is in use.
 * @returns {?object} The cached canvas, or null when caching is unavailable.
 */
export function courseCanvas(r, hole, prep, wideTee) {
  const hostCanvas = r && r.ctx ? r.ctx.canvas : null;
  const hostWidth = hostCanvas && hostCanvas.width ? hostCanvas.width : WIDTH;
  const scale = Math.round(clamp(hostWidth / WIDTH, 1, 1.5) * 4) / 4;
  const key = `${hole.id}@${scale}@${wideTee ? 'wide' : 'standard'}`;
  const cached = courseCache.get(key);
  if (cached) return cached;

  const pixelWidth = Math.round(WIDTH * scale);
  const pixelHeight = Math.round(HEIGHT * scale);
  const canvas = makeCanvas(hostCanvas, pixelWidth, pixelHeight);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  paintCourse(ctx, hole, prep, wideTee);

  courseCache.set(key, canvas);
  while (courseCache.size > 2) {
    courseCache.delete(courseCache.keys().next().value);
  }
  return canvas;
}

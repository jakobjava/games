// The arena floor, walls and shrink zone. The floor is a calm checker
// under the action with a few quiet pebble dots; full walls are warm
// wooden toy blocks, low walls are short stone slabs (tanks blocked,
// shells fly over), diagonals are rotated toy blocks and pillars are
// round stone blocks. The layout is rebuilt locally from the view's
// compact arena key, exactly as the simulation built it.

import { alpha, palette, shade, tint } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';
import { applyPropsView, createProps, propsView } from '../../../src/props/index.js';
import { arenaBounds, buildArena } from '../arenas.js';

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

const FLOOR_A = palette.surface;
const FLOOR_B = shade(palette.surface, 0.05);
const PANEL_FILL = shade(palette.surface, 0.3);
const WALL_FILLS = [
  palette.wood,
  tint(palette.wood, 0.08),
  shade(palette.wood, 0.1),
];
const SHADOW_FILL = alpha(palette.ink, 0.3);
const DOT_FILL = alpha(palette.ink, 0.16);
const DOT_LIGHT = alpha(palette.text, 0.05);
const LOW_FILL = tint(palette.stone, 0.12);
const PILLAR_FILL = palette.stone;

let cachedKey = null;
let cachedLayout = null;
let cachedFullProps = null;

/**
 * Layout key for a view, matching the snapshot arena triple.
 * @param {object} view - The interpolated snapshot.
 * @returns {string} The cache key.
 */
function arenaKey(view) {
  const arena = view && Array.isArray(view.arena) ? view.arena : null;
  return arena ? arena.join(':') : 'crossroads:0:0';
}

/**
 * The arena layout for a view, rebuilt and cached per arena key.
 * @param {object} view - The interpolated snapshot.
 * @returns {object} The layout.
 */
function layoutFor(view) {
  const key = arenaKey(view);
  if (key !== cachedKey || !cachedLayout) {
    const arena = view && Array.isArray(view.arena) ? view.arena : null;
    cachedLayout = buildArena(
      arena ? arena[0] : 'crossroads',
      arena ? arena[1] : 0,
      arena ? Boolean(arena[2]) : false,
      arena && typeof arena[3] === 'number' ? arena[3] : 1,
    );
    cachedFullProps = propsView(
      createProps(cachedLayout.propDefs, { dimension: '2d' }),
      { full: true },
    );
    cachedKey = key;
  }
  return cachedLayout;
}

/**
 * Draw-ready props for a view: the static full layout rebuilt from the
 * arena key, merged with the compact dynamic rows from the snapshot.
 * @param {object} view - The interpolated snapshot.
 * @returns {Array<object>} Props for drawProps.
 */
export function propsForView(view) {
  layoutFor(view);
  return applyPropsView(cachedFullProps, (view && view.props) || []);
}

/**
 * Quiet floor dots on a loose tile grid, built once per arena size with
 * a seeded rng so a frame only draws them and never invents decoration
 * mid-round.
 * @param {{x: number, y: number, w: number, h: number}} bounds - Playfield.
 * @returns {Array<{x: number, y: number, r: number, light: boolean}>} The dots.
 */
function buildFloorDots(bounds) {
  const rng = createRng('tanks-floor-decor');
  const dots = [];
  const tileW = 148;
  const tileH = 112;
  for (let y = bounds.y; y < bounds.y + bounds.h; y += tileH) {
    for (let x = bounds.x; x < bounds.x + bounds.w; x += tileW) {
      const count = rng.int(0, 2);
      for (let index = 0; index < count; index += 1) {
        dots.push({
          x: x + rng.range(16, tileW - 16),
          y: y + rng.range(14, tileH - 14),
          r: rng.range(2.5, 5),
          light: rng.next() < 0.3,
        });
      }
    }
  }
  return dots;
}

const floorDotsCache = new Map();

/**
 * Cached floor dots for a playfield size.
 * @param {{x: number, y: number, w: number, h: number}} bounds - Playfield.
 * @returns {Array<{x: number, y: number, r: number, light: boolean}>} The dots.
 */
function floorDotsFor(bounds) {
  const key = `${bounds.x}:${bounds.y}:${bounds.w}:${bounds.h}`;
  let dots = floorDotsCache.get(key);
  if (!dots) {
    dots = buildFloorDots(bounds);
    floorDotsCache.set(key, dots);
  }
  return dots;
}

/**
 * Draw one full-height toy wall block.
 * @param {object} r - The renderer drawing kit.
 * @param {object} rect - Wall rectangle {x, y, w, h}.
 * @param {string} fill - Block fill color.
 * @returns {void}
 */
function drawWallBlock(r, rect, fill) {
  r.shape.roundRect(rect.x + 5, rect.y + 7, rect.w, rect.h, 7, {
    fill: SHADOW_FILL, outline: null, width: 0,
  });
  r.shape.roundRect(rect.x, rect.y, rect.w, rect.h, 8, {
    fill, outline: palette.ink, width: 3,
  });
  // A lighter inset top face makes each segment read as a toy block
  // rather than a pipe, and end rivets sell the construction.
  r.shape.roundRect(rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, 5, {
    fill: tint(fill, 0.22), outline: null, width: 0, alpha: 0.8,
  });
  const rivetFill = alpha(palette.ink, 0.45);
  if (rect.w > rect.h) {
    for (const rivetX of [rect.x + 10, rect.x + rect.w - 10]) {
      r.shape.circle(rivetX, rect.y + rect.h / 2, 2.4, {
        fill: rivetFill, outline: null, width: 0,
      });
    }
  } else {
    for (const rivetY of [rect.y + 10, rect.y + rect.h - 10]) {
      r.shape.circle(rect.x + rect.w / 2, rivetY, 2.4, {
        fill: rivetFill, outline: null, width: 0,
      });
    }
  }
}

/**
 * Draw one low wall slab: short, pale stone with hatch ticks, so it reads
 * as something a shell flies over but a tank must drive around.
 * @param {object} r - The renderer drawing kit.
 * @param {object} rect - Wall rectangle {x, y, w, h}.
 * @returns {void}
 */
function drawLowWall(r, rect) {
  r.shape.roundRect(rect.x + 3, rect.y + 4, rect.w, rect.h, 6, {
    fill: SHADOW_FILL, outline: null, width: 0,
  });
  r.shape.roundRect(rect.x, rect.y, rect.w, rect.h, 7, {
    fill: LOW_FILL, outline: palette.ink, width: 3,
  });
  r.shape.roundRect(rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, 5, {
    fill: tint(LOW_FILL, 0.25), outline: null, width: 0, alpha: 0.85,
  });
  const tickFill = alpha(palette.ink, 0.5);
  r.ctx.save();
  r.ctx.beginPath();
  r.ctx.rect(rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4);
  r.ctx.clip();
  if (rect.w >= rect.h) {
    for (let x = rect.x + 18; x < rect.x + rect.w - 8; x += 30) {
      r.shape.line([
        { x, y: rect.y + 3 },
        { x: x + 10, y: rect.y + rect.h - 3 },
      ], { outline: tickFill, width: 4 });
    }
  } else {
    for (let y = rect.y + 18; y < rect.y + rect.h - 8; y += 30) {
      r.shape.line([
        { x: rect.x + 3, y },
        { x: rect.x + rect.w - 3, y: y + 10 },
      ], { outline: tickFill, width: 4 });
    }
  }
  r.ctx.restore();
}

/**
 * Draw one diagonal wall block in its rotated frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} diag - Diagonal {cx, cy, w, h, angle, low}.
 * @param {string} fill - Block fill color.
 * @returns {void}
 */
function drawDiagonal(r, diag, fill) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(diag.cx, diag.cy);
  ctx.rotate(diag.angle || 0);
  if (diag.low) {
    drawLowWall(r, { x: -diag.w / 2, y: -diag.h / 2, w: diag.w, h: diag.h });
  } else {
    drawWallBlock(r, { x: -diag.w / 2, y: -diag.h / 2, w: diag.w, h: diag.h }, fill);
  }
  ctx.restore();
}

/**
 * Draw one round pillar block.
 * @param {object} r - The renderer drawing kit.
 * @param {object} circle - Pillar {x, y, r} (centre form).
 * @returns {void}
 */
function drawPillar(r, circle) {
  r.shape.circle(circle.x + 4, circle.y + 6, circle.r, {
    fill: SHADOW_FILL, outline: null, width: 0,
  });
  r.shape.circle(circle.x, circle.y, circle.r, {
    fill: PILLAR_FILL, outline: palette.ink, width: 4,
  });
  r.shape.circle(circle.x, circle.y, circle.r * 0.68, {
    fill: tint(PILLAR_FILL, 0.22), outline: null, width: 0, alpha: 0.85,
  });
  r.shape.circle(circle.x, circle.y, 4, {
    fill: alpha(palette.ink, 0.5), outline: null, width: 0,
  });
}

/**
 * Draw the sudden-death zone: danger tint outside the safe rectangle and
 * a clear border where the safe ground ends.
 * @param {object} r - The renderer drawing kit.
 * @param {Array<number>} zone - Safe rect [x, y, w, h].
 * @param {number} time - The render time in seconds.
 * @param {{x: number, y: number, w: number, h: number}} bounds - Playfield.
 * @returns {void}
 */
function drawZone(r, zone, time, bounds) {
  const [zx, zy, zw, zh] = zone;
  const pulse = 0.1 + 0.045 * Math.sin(time * 3.2);
  const tintOpts = { fill: alpha(palette.danger, pulse), outline: null, width: 0 };
  const x0 = bounds.x;
  const y0 = bounds.y;
  const x1 = bounds.x + bounds.w;
  const y1 = bounds.y + bounds.h;
  if (zy > y0) r.shape.rect(x0, y0, bounds.w, zy - y0, tintOpts);
  if (zy + zh < y1) r.shape.rect(x0, zy + zh, bounds.w, y1 - (zy + zh), tintOpts);
  if (zx > x0) r.shape.rect(x0, zy, zx - x0, zh, tintOpts);
  if (zx + zw < x1) r.shape.rect(zx + zw, zy, x1 - (zx + zw), zh, tintOpts);
  r.shape.roundRect(zx, zy, zw, zh, 10, {
    fill: null, outline: palette.danger, width: 5,
  });
}

/**
 * Draw the floor panel, checker cells, floor dots, walls and shrink zone.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} [time] - The render time in seconds.
 * @returns {void}
 */
export function drawArena(r, view, time = 0) {
  if (!r || !r.shape) {
    return;
  }
  const layout = layoutFor(view);
  const bounds = layout.bounds || arenaBounds(layout.scale || 1);
  // The night backdrop covers the whole view; the floor panel stays
  // centred in the safe area between the HUD bands.
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.night, outline: null, width: 0,
  });
  const panelPad = 18;
  r.shape.roundRect(
    bounds.x - panelPad,
    bounds.y - panelPad,
    bounds.w + panelPad * 2,
    bounds.h + panelPad * 2,
    26,
    { fill: PANEL_FILL, outline: null, width: 0 },
  );

  const tileW = 148;
  const tileH = 112;
  let tileRow = 0;
  for (let y = bounds.y; y < bounds.y + bounds.h; y += tileH, tileRow += 1) {
    let tileCol = 0;
    for (let x = bounds.x; x < bounds.x + bounds.w; x += tileW, tileCol += 1) {
      r.shape.rect(x, y, Math.min(tileW, bounds.x + bounds.w - x), Math.min(tileH, bounds.y + bounds.h - y), {
        fill: (tileCol + tileRow) % 2 === 0 ? FLOOR_A : FLOOR_B, outline: null, width: 0,
      });
    }
  }

  for (const dot of floorDotsFor(bounds)) {
    r.shape.circle(dot.x, dot.y, dot.r, {
      fill: dot.light ? DOT_LIGHT : DOT_FILL,
      outline: null,
      width: 0,
    });
  }

  layout.walls.forEach((wall, index) => {
    drawWallBlock(r, wall, WALL_FILLS[index % WALL_FILLS.length]);
  });
  for (const low of layout.lowWalls) {
    drawLowWall(r, low);
  }
  layout.diagWalls.forEach((diag, index) => {
    drawDiagonal(r, diag, WALL_FILLS[(index + 1) % WALL_FILLS.length]);
  });
  for (const circle of layout.circleWalls) {
    drawPillar(r, circle);
  }

  if (view && Array.isArray(view.zone) && view.zone.length === 4) {
    drawZone(r, view.zone, time, bounds);
  }
}

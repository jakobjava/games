// The floating island: void backdrop with drifting clouds, then hex tiles
// with a light stone top, a darker side edge and a rocky underside. The
// layout (centers, tufts, pebbles, cracks, spikes) is built once with a
// seeded rng, so a frame only draws paths and never invents decoration.

import { alpha, mix, palette, shade, tint } from '../../../src/gfx/palette.js';
import { clamp } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import {
  TILE_SIZE, createTiles, tileCenter, tileCountForRing,
} from '../island.js';
import { tileFallProgress } from './state.js';
import { drawBackdrop } from './backdrop.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const TILE_RADIUS = TILE_SIZE - 1.8;

const TOP_LIGHT = tint(palette.stone, 0.38);
const TOP_MID = tint(palette.stone, 0.26);
const TOP_DARK = tint(palette.stone, 0.14);
const TOP_WARM = tint(mix(palette.stone, palette.sand, 0.22), 0.12);
const SIDE_DARK = shade(palette.stone, 0.42);
const SIDE_RIGHT = shade(palette.stone, 0.3);
const SIDE_LEFT = shade(palette.stone, 0.46);
const SPIKE_COLOR = shade(palette.stone, 0.52);
const TUFT_DARK = shade(palette.grass, 0.18);
const TUFT_LIGHT = tint(palette.grass, 0.16);
const PEBBLE = shade(palette.stone, 0.16);

/**
 * Points of a pointy-top hexagon.
 * @param {number} cx - Center x.
 * @param {number} cy - Center y.
 * @param {number} size - Hexagon size.
 * @returns {Array<object>} Corner points in order.
 */
function hexPoints(cx, cy, size) {
  const points = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3;
    points.push({ x: cx + Math.cos(angle) * size, y: cy + Math.sin(angle) * size });
  }
  return points;
}

/**
 * Fill a polygon path on the raw context, with no outline.
 * @param {object} ctx - The canvas context.
 * @param {Array<object>} points - The polygon points.
 * @param {string} fill - The fill color.
 * @returns {void}
 */
function fillPolygon(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * Build one grass tuft of bent blades at a relative offset.
 * @param {object} rng - The seeded decoration rng.
 * @param {number} x - Offset x from the tile center.
 * @param {number} y - Offset y from the tile center.
 * @returns {object} The tuft with its blades.
 */
function makeTuft(rng, x, y) {
  const blades = [];
  const count = rng.int(4, 5);
  for (let i = 0; i < count; i += 1) {
    const lean = rng.range(-10, 10);
    const height = rng.range(15, 22);
    blades.push({
      x1: x + rng.range(-3, 3),
      y1: y,
      cx: x + lean * 0.4,
      cy: y - height * 0.6,
      x2: x + lean,
      y2: y - height,
      light: rng.next() < 0.5,
    });
  }
  return { x, y, blades };
}

/**
 * Build one branching ink crack inside a tile, in relative coordinates.
 * @param {object} rng - The seeded decoration rng.
 * @returns {Array<object>} The crack polyline points.
 */
function makeCrackBranch(rng) {
  const points = [{ x: rng.range(-7, 7), y: rng.range(-7, 7) }];
  let angle = rng.range(0, Math.PI * 2);
  let { x, y } = points[0];
  const steps = rng.int(3, 4);
  for (let i = 0; i < steps; i += 1) {
    angle += rng.range(-0.55, 0.55);
    x += Math.cos(angle) * rng.range(9, 14);
    y += Math.sin(angle) * rng.range(9, 14);
    points.push({ x: clamp(x, -34, 34), y: clamp(y, -34, 34) });
  }
  return points;
}

/**
 * Build the cached island layout: tile geometry plus decoration, in the
 * same back-to-front order the tiles are created (rows from back to front).
 * @param {number} ringRadius - The island ring radius for this round.
 * @returns {Array<object>} The tile layout.
 */
function buildLayout(ringRadius) {
  const rng = createRng(ringRadius === 5 ? 'brawl-island-decor' : `brawl-island-decor-${ringRadius}`);
  const source = createTiles(ringRadius);
  const keys = new Set(source.map((tile) => `${tile.q},${tile.r}`));
  return source.map((tile, index) => {
    const center = tileCenter(tile.q, tile.r);
    const points = hexPoints(center.x, center.y, TILE_RADIUS);
    const depth = rng.range(16, 23);
    const shifted = points.map((point) => ({ x: point.x, y: point.y + depth }));
    const sidePoints = [
      points[0], points[1], points[2], points[3], points[4], points[5],
      shifted[5], shifted[4], shifted[3], shifted[2], shifted[1], shifted[0],
    ];
    const ring = Math.max(Math.abs(tile.q), Math.abs(tile.r), Math.abs(-tile.q - tile.r));
    const onLowerEdge = !keys.has(`${tile.q},${tile.r + 1}`) || !keys.has(`${tile.q - 1},${tile.r + 1}`);

    let spike = null;
    if (onLowerEdge && ring >= 3) {
      const spikeLen = rng.range(30, 68);
      const tip = { x: center.x + rng.range(-12, 12), y: points[3].y + depth + spikeLen };
      const shoulder = { x: center.x + rng.range(-16, 16), y: points[3].y + depth * 0.4 + spikeLen * 0.45 };
      spike = [points[4], points[3], points[2], shoulder, tip];
    }

    const tufts = [];
    if (rng.next() < 0.3) {
      const count = rng.next() < 0.18 ? 2 : 1;
      for (let i = 0; i < count; i += 1) {
        const angle = rng.range(0, Math.PI * 2);
        const dist = rng.range(8, 27);
        tufts.push(makeTuft(rng, center.x + Math.cos(angle) * dist, center.y + Math.sin(angle) * dist * 0.8));
      }
    }
    const pebbles = [];
    if (rng.next() < 0.5) {
      pebbles.push({
        x: center.x + rng.range(-26, 26),
        y: center.y + rng.range(-20, 24),
        rx: rng.range(4, 8),
        ry: rng.range(2.5, 4.5),
      });
    }
    let flower = null;
    if (tufts.length > 0 && rng.next() < 0.35) {
      const tuft = tufts[0];
      flower = { x: tuft.x + rng.range(-6, 6), y: tuft.y - rng.range(9, 14), petal: rng.pick([palette.accent, palette.text, palette.p7]) };
    }
    const cracks = [makeCrackBranch(rng), makeCrackBranch(rng), makeCrackBranch(rng)];

    const roll = rng.next();
    const top = tile.q === 0 && tile.r === 0
      ? TOP_LIGHT
      : (ring === ringRadius ? TOP_DARK : (roll < 0.07 ? TOP_WARM : (roll < 0.36 ? TOP_LIGHT : (roll < 0.7 ? TOP_MID : TOP_DARK))));

    return {
      index,
      q: tile.q,
      r: tile.r,
      cx: center.x,
      cy: center.y,
      points,
      sidePoints,
      faceRight: [points[2], points[3], shifted[3], shifted[2]],
      faceLeft: [points[3], points[4], shifted[4], shifted[3]],
      innerPoints: hexPoints(center.x - 3, center.y - 5, TILE_RADIUS * 0.76),
      top,
      spike,
      depth,
      tufts,
      pebbles,
      flower,
      cracks,
    };
  });
}

const layoutCache = new Map();

/**
 * The tile layout for a ring radius, built once and cached. The view's
 * tile string is in createTiles order for its ring, so the layout must
 * match the ring the round is using.
 * @param {number} ringRadius - The island ring radius.
 * @returns {Array<object>} The tile layout.
 */
function layoutFor(ringRadius) {
  const ring = Math.max(1, Math.round(ringRadius) || 5);
  if (!layoutCache.has(ring)) {
    layoutCache.set(ring, buildLayout(ring));
  }
  return layoutCache.get(ring);
}

/**
 * The ring radius a view is using, from its explicit field or tile count.
 * @param {object} view - The interpolated snapshot.
 * @returns {number} The ring radius.
 */
function ringRadiusOf(view) {
  if (view && typeof view.ringRadius === 'number' && view.ringRadius >= 1) {
    return Math.round(view.ringRadius);
  }
  const length = view && typeof view.tiles === 'string' ? view.tiles.length : 0;
  for (let ring = 1; ring <= 8; ring += 1) {
    if (tileCountForRing(ring) === length) {
      return ring;
    }
  }
  return 5;
}

/**
 * Draw one tile's grass tufts, pebbles and flower in tile-local space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tile - The layout tile.
 * @returns {void}
 */
function drawTileDecor(r, tile) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(tile.cx, tile.cy);

  ctx.fillStyle = alpha(PEBBLE, 0.55);
  for (const pebble of tile.pebbles) {
    ctx.beginPath();
    ctx.ellipse(pebble.x - tile.cx, pebble.y - tile.cy, pebble.rx, pebble.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineWidth = 4.5;
  for (const tuft of tile.tufts) {
    for (const blade of tuft.blades) {
      ctx.beginPath();
      ctx.moveTo(blade.x1 - tile.cx, blade.y1 - tile.cy);
      ctx.quadraticCurveTo(blade.cx - tile.cx, blade.cy - tile.cy, blade.x2 - tile.cx, blade.y2 - tile.cy);
      ctx.strokeStyle = blade.light ? TUFT_LIGHT : TUFT_DARK;
      ctx.stroke();
    }
  }

  if (tile.flower) {
    const fx = tile.flower.x - tile.cx;
    const fy = tile.flower.y - tile.cy;
    ctx.fillStyle = tile.flower.petal;
    for (let i = 0; i < 5; i += 1) {
      const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(angle) * 3.4, fy + Math.sin(angle) * 3.4, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw the ink cracks of a cracking tile in tile-local space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} tile - The layout tile.
 * @returns {void}
 */
function drawTileCracks(r, tile) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(tile.cx, tile.cy);
  ctx.strokeStyle = alpha(palette.ink, 0.85);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const branch of tile.cracks) {
    ctx.beginPath();
    ctx.moveTo(branch[0].x, branch[0].y);
    for (let i = 1; i < branch.length; i += 1) {
      ctx.lineTo(branch[i].x, branch[i].y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw the whole island and its void backdrop for one frame.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawIsland(r, view, time) {
  const ctx = r.ctx;
  drawBackdrop(r, time);
  const states = view && typeof view.tiles === 'string' ? view.tiles : '';
  const layout = layoutFor(ringRadiusOf(view));

  for (const tile of layout) {
    const stateChar = states[tile.index] || 'i';
    if (stateChar === 'g') {
      continue;
    }
    const fall = tileFallProgress(tile.index, stateChar, time);
    const cracking = stateChar === 'c';
    const scale = stateChar === 'f' ? 1 - 0.55 * fall * fall : 1;

    ctx.save();
    if (cracking) {
      const shakeX = Math.sin(time * 46 + tile.index * 1.7) * 1.6;
      const shakeY = Math.cos(time * 39 + tile.index * 2.3) * 1.2;
      ctx.translate(shakeX, shakeY);
    }
    if (stateChar === 'f') {
      ctx.globalAlpha = 1 - fall * 0.55;
      ctx.translate(tile.cx, tile.cy + fall * 30);
      ctx.scale(scale, scale);
      ctx.translate(-tile.cx, -tile.cy);
    }

    if (tile.spike) {
      fillPolygon(ctx, tile.spike, SPIKE_COLOR);
    }
    fillPolygon(ctx, tile.sidePoints, SIDE_DARK);
    fillPolygon(ctx, tile.faceRight, SIDE_RIGHT);
    fillPolygon(ctx, tile.faceLeft, SIDE_LEFT);

    const topColor = stateChar === 'f'
      ? shade(tile.top, fall * 0.45)
      : (cracking ? shade(tile.top, 0.18) : tile.top);
    fillPolygon(ctx, tile.points, topColor);
    if (stateChar !== 'f') {
      fillPolygon(ctx, tile.innerPoints, alpha(palette.text, 0.09));
    }

    if (stateChar !== 'f' || fall < 0.4) {
      drawTileDecor(r, tile);
    }
    if (cracking) {
      drawTileCracks(r, tile);
    }
    ctx.restore();
  }
}

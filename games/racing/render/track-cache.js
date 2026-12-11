// Tiled offscreen cache for the static track. Tiles near the camera are
// painted once (in track-paint.js) at a resolution matched to the canvas
// and blitted each frame, so a race only ever paints the track once.

import { clamp } from '../../../src/engine/math.js';
import { paintTrackTile } from './track-paint.js';

const TILE_SIZE = 1024;
const TILE_BLEED = 6;
const MAX_TILES = 16;
const tileCache = new Map();

/**
 * Make a blank canvas sized for a tile, in this document when possible.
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
 * The cache resolution relative to logical pixels, matched to the
 * backing canvas and capped so a whole track stays a sane size.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track.
 * @returns {number} The cache scale in quarter steps.
 */
function cacheScaleFor(r, track) {
  const hostCanvas = r && r.ctx ? r.ctx.canvas : null;
  const hostWidth = hostCanvas && hostCanvas.width ? hostCanvas.width : 1920;
  let scale = clamp(hostWidth / 1920, 0.6, 1);
  if (track.bounds.width * track.bounds.height > 14000000) {
    scale = Math.min(scale, 0.75);
  }
  return Math.round(scale * 4) / 4;
}

/**
 * Build one cached tile canvas for the current track and scale.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track.
 * @param {object} extras - The track extras.
 * @param {number} scale - The cache scale.
 * @param {object} tile - The tile rectangle.
 * @returns {?object} The cached canvas, or null when caching failed.
 */
function buildTile(r, track, extras, scale, tile) {
  const hostCanvas = r && r.ctx ? r.ctx.canvas : null;
  // Paint a few pixels past every edge and blit only the inner tile:
  // antialiased strokes crossing a seam then finish inside the canvas
  // instead of being clipped to a half-transparent edge pixel.
  const pixelW = Math.max(1, Math.round((tile.w + TILE_BLEED * 2) * scale));
  const pixelH = Math.max(1, Math.round((tile.h + TILE_BLEED * 2) * scale));
  const canvas = makeCanvas(hostCanvas, pixelW, pixelH);
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const paintTile = {
    x: tile.x - TILE_BLEED,
    y: tile.y - TILE_BLEED,
    w: tile.w + TILE_BLEED * 2,
    h: tile.h + TILE_BLEED * 2,
  };
  ctx.setTransform(
    scale, 0, 0, scale,
    -(tile.x - TILE_BLEED) * scale, -(tile.y - TILE_BLEED) * scale,
  );
  paintTrackTile(ctx, track, extras, paintTile);
  for (const [key, entry] of tileCache) {
    if (entry.trackId !== track.id || entry.scale !== scale) tileCache.delete(key);
  }
  const key = `${track.id}@${scale}@${tile.x},${tile.y}`;
  tileCache.set(key, { canvas, trackId: track.id, scale });
  while (tileCache.size > MAX_TILES) {
    tileCache.delete(tileCache.keys().next().value);
  }
  return canvas;
}

/**
 * Draw the cached static track tiles that intersect the view rectangle.
 * Tiles build lazily as the camera reaches them; when offscreen canvases
 * are unavailable the tile paints directly instead.
 * @param {object} r - The renderer drawing kit.
 * @param {object} track - The runtime track.
 * @param {object} extras - The track extras.
 * @param {object} viewRect - The world rectangle being viewed.
 * @returns {void}
 */
export function drawTrackTiles(r, track, extras, viewRect) {
  if (!r || !r.ctx || !track) return;
  const scale = cacheScaleFor(r, track);
  // Tiles cover the whole view, not just the track bounds: a wider or
  // taller window shows world past the bounds, and that world (ground
  // colour and patches) must paint seamlessly up to the view edge.
  const firstX = Math.floor(viewRect.x / TILE_SIZE);
  const firstY = Math.floor(viewRect.y / TILE_SIZE);
  const lastX = Math.floor((viewRect.x + viewRect.w) / TILE_SIZE);
  const lastY = Math.floor((viewRect.y + viewRect.h) / TILE_SIZE);
  for (let tileY = firstY; tileY <= lastY; tileY += 1) {
    for (let tileX = firstX; tileX <= lastX; tileX += 1) {
      const tile = {
        x: tileX * TILE_SIZE,
        y: tileY * TILE_SIZE,
        w: TILE_SIZE,
        h: TILE_SIZE,
      };
      const key = `${track.id}@${scale}@${tile.x},${tile.y}`;
      const cached = tileCache.get(key);
      if (cached) {
        blitTile(r, cached.canvas, scale, tile);
        continue;
      }
      const canvas = buildTile(r, track, extras, scale, tile);
      if (canvas) {
        blitTile(r, canvas, scale, tile);
      } else {
        paintTrackTile(r.ctx, track, extras, tile);
      }
    }
  }
}

/**
 * Blit one cached tile with a small overlap past every edge.
 *
 * Neighbours meet exactly on the shared edge only at integer device
 * pixels; at fractional logical scales the antialiased border of one
 * tile blends with whatever is beneath and leaves a one-pixel
 * hairline. Drawing each tile a few device pixels past its edge
 * (from its bleed, which paints the same world content) lets the
 * next tile overdraw the border with identical opaque pixels, so no
 * seam can show at any scale.
 * @param {object} r - The renderer drawing kit.
 * @param {object} canvas - The cached tile canvas (with bleed).
 * @param {number} scale - The tile cache scale.
 * @param {object} tile - The tile rectangle in world units.
 * @returns {void}
 */
function blitTile(r, canvas, scale, tile) {
  const hostCanvas = r.ctx ? r.ctx.canvas : null;
  const deviceScale = hostCanvas && hostCanvas.width ? hostCanvas.width / 1920 : 1;
  const overlap = Math.min(3 / Math.max(deviceScale, 0.2), TILE_BLEED - 1.5);
  const srcInset = (TILE_BLEED - overlap) * scale;
  r.ctx.drawImage(
    canvas,
    srcInset, srcInset, (tile.w + overlap * 2) * scale, (tile.h + overlap * 2) * scale,
    tile.x - overlap, tile.y - overlap, tile.w + overlap * 2, tile.h + overlap * 2,
  );
}

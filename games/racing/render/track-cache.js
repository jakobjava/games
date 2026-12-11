// Tiled offscreen cache for the static track. Tiles near the camera are
// painted once (in track-paint.js) at a resolution matched to the canvas
// and blitted each frame, so a race only ever paints the track once.

import { clamp } from '../../../src/engine/math.js';
import { paintTrackTile } from './track-paint.js';

const TILE_SIZE = 1024;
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
  const pixelW = Math.max(1, Math.round(tile.w * scale));
  const pixelH = Math.max(1, Math.round(tile.h * scale));
  const canvas = makeCanvas(hostCanvas, pixelW, pixelH);
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(scale, 0, 0, scale, -tile.x * scale, -tile.y * scale);
  paintTrackTile(ctx, track, extras, tile);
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
  const totalW = Math.ceil(track.bounds.width);
  const totalH = Math.ceil(track.bounds.height);
  const firstX = Math.max(0, Math.floor(viewRect.x / TILE_SIZE));
  const firstY = Math.max(0, Math.floor(viewRect.y / TILE_SIZE));
  const lastX = Math.min(Math.floor((totalW - 1) / TILE_SIZE), Math.floor((viewRect.x + viewRect.w) / TILE_SIZE));
  const lastY = Math.min(Math.floor((totalH - 1) / TILE_SIZE), Math.floor((viewRect.y + viewRect.h) / TILE_SIZE));
  for (let tileY = firstY; tileY <= lastY; tileY += 1) {
    for (let tileX = firstX; tileX <= lastX; tileX += 1) {
      const tile = {
        x: tileX * TILE_SIZE,
        y: tileY * TILE_SIZE,
        w: Math.min(TILE_SIZE, totalW - tileX * TILE_SIZE),
        h: Math.min(TILE_SIZE, totalH - tileY * TILE_SIZE),
      };
      if (tile.w <= 0 || tile.h <= 0) continue;
      const key = `${track.id}@${scale}@${tile.x},${tile.y}`;
      const cached = tileCache.get(key);
      if (cached) {
        r.ctx.drawImage(cached.canvas, tile.x - 2, tile.y - 2, tile.w + 4, tile.h + 4);
        continue;
      }
      const canvas = buildTile(r, track, extras, scale, tile);
      if (canvas) {
        r.ctx.drawImage(canvas, tile.x - 2, tile.y - 2, tile.w + 4, tile.h + 4);
      } else {
        paintTrackTile(r.ctx, track, extras, tile);
      }
    }
  }
}

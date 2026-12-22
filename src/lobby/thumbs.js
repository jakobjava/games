import { games as registryGames } from '../../games/registry.js';
import { avatar } from '../gfx/avatar.js';
import { shadow } from '../gfx/decor.js';
import { alpha, mix, palette, shade, tint } from '../gfx/palette.js';
import { createShapes } from '../gfx/shapes.js';
import { createText } from '../gfx/text.js';

export const THUMB_WIDTH = 480;
export const THUMB_HEIGHT = 270;

// Thumbnails are drawn in a 480x270 logical area on a canvas with twice
// the backing resolution, so they stay crisp on retina screens and when
// the lobby cards are shown large on a 1920x1080 window.
const BACKING_SCALE = 2;

const SECTION_DEFS = [
  { id: '2d', label: '2D games' },
  { id: '3d', label: '3D games' },
];

const thumbCache = new Map();

/**
 * Split registry entries into the 2D and 3D picker sections.
 * Entries without a recognisable dimension belong to the 2D section, so
 * a game is never lost from the list. Empty sections are left out.
 * @param {Array<object>} entries - Registry entries.
 * @returns {Array<{id: string, label: string, games: Array<object>}>} Sections in 2D then 3D order.
 */
export function gameSections(entries) {
  const sections = SECTION_DEFS.map((section) => ({ ...section, games: [] }));
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || !entry.id) continue;
    const section = entry.dimension === '3d' ? sections[1] : sections[0];
    section.games.push(entry);
  }
  return sections.filter((section) => section.games.length > 0);
}

/**
 * Work out side-by-side column shares for the picker sections.
 * The share follows the game counts (capped, so a section with very few
 * games still gets a usable column and the bigger section keeps most of
 * the width), which keeps both sections at a similar height instead of
 * stacking the short 3D section under a second row of 2D cards.
 * @param {Array<{id: string, games: Array<object>}>} sections - The picker sections.
 * @returns {string} A CSS grid-template-columns value for the sections.
 */
export function gameSectionColumns(sections) {
  const list = Array.isArray(sections) ? sections : [];
  if (list.length <= 1) return 'minmax(0, 1fr)';
  const twoD = list.find((section) => section.id === '2d');
  const threeD = list.find((section) => section.id === '3d');
  const twoCount = twoD ? twoD.games.length : 0;
  const threeCount = threeD ? threeD.games.length : 0;
  if (twoCount === 0 || threeCount === 0) return 'minmax(0, 1fr)';
  // From three 3D games on, their column has to fit two cards side by side.
  const most = threeCount > 2 ? 0.72 : 0.78;
  const share = Math.min(most, Math.max(0.6, twoCount / (twoCount + threeCount)));
  const twoShare = Math.round(share * 100);
  return `${twoShare}fr minmax(0, ${100 - twoShare}fr)`;
}

/**
 * Build the drawing kit (`r`) for a 480x270 thumbnail from a 2D context.
 * This mirrors the kit the full renderer hands to games, without the
 * 1920x1080 logical scaling, so thumbnail modules draw exactly like
 * game render code.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @returns {object} The thumbnail drawing kit.
 */
export function createThumbRenderer(ctx) {
  return {
    ctx,
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
    palette,
    shade,
    tint,
    mix,
    alpha,
    shape: createShapes(ctx),
    text: createText(ctx),
    avatar: (x, y, opts) => avatar(ctx, x, y, opts),
    shadow: (x, y, radius, opts) => shadow(ctx, x, y, radius, opts),
  };
}

/**
 * Points of a four-point sparkle star centred on a point.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The outer radius.
 * @returns {Array<{x: number, y: number}>} The star points.
 */
function sparklePoints(x, y, radius) {
  const inner = radius * 0.32;
  const points = [];
  for (let index = 0; index < 8; index += 1) {
    const angle = (index * Math.PI) / 4 - Math.PI / 2;
    const reach = index % 2 === 0 ? radius : inner;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Star points shared by the fallback thumbnail.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The outer radius.
 * @returns {Array<{x: number, y: number}>} The star points.
 */
function starPoints(x, y, radius) {
  return sparklePoints(x, y, radius);
}

/**
 * Draw the plain thumbnail used when a game has no illustration yet:
 * a bean with sparkles on a calm backdrop.
 * @param {object} r - The thumbnail drawing kit.
 * @param {object} entry - The registry entry, if any.
 * @returns {void}
 */
export function drawFallbackThumb(r, entry) {
  const hash = String((entry && entry.id) || '').split('')
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const slot = hash % 8;
  r.shape.rect(0, 0, THUMB_WIDTH, THUMB_HEIGHT, {
    fill: palette.surface, outline: null, width: 0,
  });
  r.shape.rect(0, 196, THUMB_WIDTH, 74, {
    fill: shade(palette.surface, 0.18), outline: null, width: 0,
  });
  const dots = [
    palette.accent, palette.p0, palette.p1, palette.success, palette.p5, palette.p6,
  ];
  dots.forEach((color, index) => {
    const x = 52 + ((index * 83 + slot * 17) % 380);
    const y = 36 + ((index * 47 + slot * 11) % 110);
    r.shape.circle(x, y, 6, { fill: color, outline: null, width: 0 });
  });
  r.shape.polygon(starPoints(92, 70, 20), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  r.shape.polygon(starPoints(392, 88, 16), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  r.shadow(240, 216, 44);
  r.avatar(240, 210, {
    player: { slot, team: null },
    mode: 'ffa',
    expression: 'happy',
    scale: 1.15,
    blink: false,
    time: 0,
  });
}

/**
 * Find the registry entry that carries the thumbnail loader for an entry.
 * Vote options that arrive from the host carry only plain data, so they
 * are matched back to the local registry by id.
 * @param {object} entry - A registry entry or a plain game option.
 * @returns {object} The entry with a loader when one is known, else the entry.
 */
export function resolveThumbEntry(entry) {
  if (!entry || typeof entry.thumb === 'function') return entry;
  const known = (registryGames || []).find((game) => game && game.id === entry.id);
  return known && typeof known.thumb === 'function' ? known : entry;
}

/**
 * Create (or reuse) the cached thumbnail canvas for a game and start its
 * lazy draw. The canvas is appended synchronously so cards never flicker
 * while the illustration loads, and later lobby repaints move the same
 * canvas instead of redrawing it.
 * @param {object} entry - The registry entry or plain game option.
 * @param {Document} [doc] - The document to create the canvas with.
 * @returns {?{canvas: HTMLCanvasElement, promise: Promise<void>}} The cached thumb, or null without a document.
 */
export function getThumbCanvas(entry, doc) {
  const resolved = resolveThumbEntry(entry);
  const id = resolved && resolved.id ? String(resolved.id) : '';
  if (id && thumbCache.has(id)) return thumbCache.get(id);
  const ownerDocument = doc
    || (typeof document !== 'undefined' ? document : null);
  if (!ownerDocument || typeof ownerDocument.createElement !== 'function') return null;
  const canvas = ownerDocument.createElement('canvas');
  canvas.width = THUMB_WIDTH * BACKING_SCALE;
  canvas.height = THUMB_HEIGHT * BACKING_SCALE;
  canvas.className = 'game-thumb-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const record = { canvas, promise: null };
  if (id) thumbCache.set(id, record);
  const drawInto = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(BACKING_SCALE, BACKING_SCALE);
    ctx.beginPath();
    ctx.rect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    ctx.clip();
    const r = createThumbRenderer(ctx);
    drawThumbModule(resolved, r);
    ctx.restore();
  };
  if (!resolved || typeof resolved.thumb !== 'function') {
    record.promise = Promise.resolve();
    drawInto();
    return record;
  }
  record.promise = (async () => {
    try {
      const loaded = await resolved.thumb();
      const draw = pickDrawThumb(loaded);
      if (!draw) throw new Error(`Thumbnail for ${id} has no drawThumb export.`);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(BACKING_SCALE, BACKING_SCALE);
      ctx.beginPath();
      ctx.rect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
      ctx.clip();
      draw(createThumbRenderer(ctx));
      ctx.restore();
    } catch (error) {
      console.warn(`Could not load the thumbnail for ${id || 'a game'}:`, error);
      drawIntoFallback(canvas, resolved);
    }
  })();
  return record;
}

/**
 * Draw the fallback illustration into a thumbnail canvas.
 * @param {HTMLCanvasElement} canvas - The canvas to draw on.
 * @param {object} entry - The registry entry, if any.
 * @returns {void}
 */
function drawIntoFallback(canvas, entry) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(BACKING_SCALE, BACKING_SCALE);
  ctx.beginPath();
  ctx.rect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
  ctx.clip();
  drawFallbackThumb(createThumbRenderer(ctx), entry);
  ctx.restore();
}

/**
 * Draw a plain entry (no loader) with the fallback illustration.
 * @param {object} entry - The registry entry, if any.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
function drawThumbModule(entry, r) {
  drawFallbackThumb(r, entry);
}

/**
 * Pick the draw function out of a loaded thumbnail module.
 * @param {*} loaded - The module namespace, or its default export.
 * @returns {?Function} The drawThumb function, or null.
 */
function pickDrawThumb(loaded) {
  if (typeof loaded === 'function') return loaded;
  if (!loaded || typeof loaded !== 'object') return null;
  if (typeof loaded.drawThumb === 'function') return loaded.drawThumb;
  const fallback = loaded.default;
  if (typeof fallback === 'function') return fallback;
  if (fallback && typeof fallback.drawThumb === 'function') return fallback.drawThumb;
  return null;
}

/**
 * Load a game's thumbnail and resolve with its cached canvas once drawn.
 * @param {object} entry - The registry entry or plain game option.
 * @param {Document} [doc] - The document to create the canvas with.
 * @returns {Promise<?HTMLCanvasElement>} The drawn canvas, or null without a document.
 */
export async function loadThumbCanvas(entry, doc) {
  const record = getThumbCanvas(entry, doc);
  if (!record) return null;
  await record.promise;
  return record.canvas;
}

/**
 * Put a game's cached thumbnail canvas inside a container element.
 * @param {HTMLElement} container - The element to fill.
 * @param {object} entry - The registry entry or plain game option.
 * @returns {Promise<?HTMLCanvasElement>} The thumbnail canvas, or null.
 */
export async function attachThumb(container, entry) {
  if (!container) return null;
  const record = getThumbCanvas(entry);
  if (!record) return null;
  container.appendChild(record.canvas);
  await record.promise;
  return record.canvas;
}

/**
 * Clip the context to a rounded rectangle path.
 * @param {object} ctx - The 2D context.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} width - The rectangle width.
 * @param {number} height - The rectangle height.
 * @param {number} radius - The corner radius.
 * @returns {void}
 */
function clipRoundRect(ctx, x, y, width, height, radius) {
  const corner = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + corner, y);
  ctx.lineTo(x + width - corner, y);
  ctx.arcTo(x + width, y, x + width, y + corner, corner);
  ctx.lineTo(x + width, y + height - corner);
  ctx.arcTo(x + width, y + height, x + width - corner, y + height, corner);
  ctx.lineTo(x + corner, y + height);
  ctx.arcTo(x, y + height, x, y + height - corner, corner);
  ctx.lineTo(x, y + corner);
  ctx.arcTo(x, y, x + corner, y, corner);
  ctx.closePath();
  ctx.clip();
}

/**
 * Draw a cached thumbnail canvas cropped to fill a rounded frame.
 * @param {object} r - The renderer.
 * @param {HTMLCanvasElement} canvas - The thumbnail canvas.
 * @param {number} x - The frame left x.
 * @param {number} y - The frame top y.
 * @param {number} width - The frame width.
 * @param {number} height - The frame height.
 * @returns {void}
 */
export function drawThumbCropped(r, canvas, x, y, width, height) {
  const sourceRatio = canvas.width / canvas.height;
  const targetRatio = width / height;
  let sourceWidth = canvas.width;
  let sourceHeight = canvas.height;
  let sourceX = 0;
  let sourceY = 0;
  if (sourceRatio > targetRatio) {
    sourceWidth = canvas.height * targetRatio;
    sourceX = (canvas.width - sourceWidth) / 2;
  } else {
    sourceHeight = canvas.width / targetRatio;
    sourceY = (canvas.height - sourceHeight) / 2;
  }
  r.ctx.save();
  clipRoundRect(r.ctx, x, y, width, height, 12);
  r.ctx.drawImage(canvas, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  r.ctx.restore();
  r.shape.roundRect(x, y, width, height, 12, {
    fill: null, outline: palette.ink, width: 3,
  });
}

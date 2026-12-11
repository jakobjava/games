import { palette } from './palette.js';

/**
 * Build the canvas font string for text options.
 * @param {object} opts - The text options.
 * @returns {string} The canvas font string.
 */
function fontString(opts) {
  const isDisplay = opts.font === 'display';
  const family = isDisplay ? 'Fredoka' : 'Nunito';
  const defaultWeight = isDisplay ? 700 : 600;
  const weight = opts.weight ?? defaultWeight;
  const size = opts.size ?? 32;
  return `${weight} ${size}px '${family}', sans-serif`;
}

/**
 * Create the text drawing helper bound to a canvas context.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @returns {Function} The text function, with a measure method.
 */
export function createText(ctx) {
  /**
   * Draw text.
   * @param {string} str - The text to draw.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {object} [opts] - Size, font, weight, align, baseline, color, outline, maxWidth and alpha options.
   * @returns {void}
   */
  function text(str, x, y, opts = {}) {
    const size = opts.size ?? 32;
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 1;
    ctx.font = fontString(opts);
    ctx.textAlign = opts.align ?? 'left';
    ctx.textBaseline = opts.baseline ?? 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (opts.outline) {
      ctx.strokeStyle = opts.outline.color ?? palette.ink;
      ctx.lineWidth = opts.outline.width ?? Math.max(2, size / 8);
      if (opts.maxWidth !== undefined && opts.maxWidth !== null) {
        ctx.strokeText(str, x, y, opts.maxWidth);
      } else {
        ctx.strokeText(str, x, y);
      }
    }
    ctx.fillStyle = opts.color ?? palette.text;
    if (opts.maxWidth !== undefined && opts.maxWidth !== null) {
      ctx.fillText(str, x, y, opts.maxWidth);
    } else {
      ctx.fillText(str, x, y);
    }
    ctx.restore();
  }

  /**
   * Measure the width of text in logical pixels.
   * @param {string} str - The text to measure.
   * @param {object} [opts] - Size, font, weight and maxWidth options.
   * @returns {number} The measured width.
   */
  text.measure = function measure(str, opts = {}) {
    ctx.save();
    ctx.font = fontString(opts);
    const width = ctx.measureText(str).width;
    ctx.restore();
    if (opts.maxWidth !== undefined && opts.maxWidth !== null) {
      return Math.min(width, opts.maxWidth);
    }
    return width;
  };

  return text;
}

/**
 * Load both game fonts.
 * Resolves after 3 seconds at the latest, so a missing font never blocks the app.
 * @returns {Promise<void>} A promise that resolves once the fonts are loaded.
 */
export function loadFonts() {
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') {
    return Promise.resolve();
  }
  let timeoutId = null;
  const timeout = new Promise((resolve) => {
    timeoutId = setTimeout(resolve, 3000);
  });
  const loaded = Promise.all([
    document.fonts.load('700 32px Fredoka'),
    document.fonts.load('600 32px Nunito'),
  ]).then(() => undefined).catch(() => undefined);
  return Promise.race([loaded, timeout]).finally(() => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  });
}

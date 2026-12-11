import { palette, shade, tint, mix, alpha } from './palette.js';
import { createShapes } from './shapes.js';
import { createText } from './text.js';
import { avatar as drawAvatar } from './avatar.js';

const LOGICAL_WIDTH = 1920;
const LOGICAL_HEIGHT = 1080;

/**
 * Create a renderer that maps the 1920x1080 logical canvas onto a canvas element.
 * @param {HTMLCanvasElement} canvas - The canvas to draw on.
 * @returns {object} The renderer object.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = typeof window !== 'undefined' ? window : globalThis;
  let currentMedia = null;

  /**
   * Size the canvas backing store to the canvas CSS size times the pixel ratio.
   * Reading getBoundingClientRect forces layout, so the size is the on-screen
   * CSS size at call time, including when this runs before the first paint.
   * @returns {void}
   */
  function resize() {
    let cssWidth = 0;
    let cssHeight = 0;
    if (typeof canvas.getBoundingClientRect === 'function') {
      const rect = canvas.getBoundingClientRect();
      cssWidth = rect.width || 0;
      cssHeight = rect.height || 0;
    }
    const clientWidth = cssWidth || canvas.clientWidth || view.innerWidth || canvas.width || LOGICAL_WIDTH;
    const clientHeight = cssHeight || canvas.clientHeight || view.innerHeight || canvas.height || LOGICAL_HEIGHT;
    const pixelRatio = view.devicePixelRatio || 1;
    const targetWidth = Math.max(1, Math.round(clientWidth * pixelRatio));
    const targetHeight = Math.max(1, Math.round(clientHeight * pixelRatio));
    if (canvas.width !== targetWidth) {
      canvas.width = targetWidth;
    }
    if (canvas.height !== targetHeight) {
      canvas.height = targetHeight;
    }
  }

  /**
   * Stop listening for pixel ratio changes on the current media query.
   * @returns {void}
   */
  function stopWatchingPixelRatio() {
    if (!currentMedia) {
      return;
    }
    if (typeof currentMedia.removeEventListener === 'function') {
      currentMedia.removeEventListener('change', handlePixelRatioChange);
    } else if (typeof currentMedia.removeListener === 'function') {
      currentMedia.removeListener(handlePixelRatioChange);
    }
    currentMedia = null;
  }

  /**
   * Listen for the next pixel ratio change, then resize and listen again.
   * @returns {void}
   */
  function handlePixelRatioChange() {
    stopWatchingPixelRatio();
    resize();
    watchPixelRatio();
  }

  /**
   * Start listening for pixel ratio changes.
   * @returns {void}
   */
  function watchPixelRatio() {
    if (typeof view.matchMedia !== 'function') {
      return;
    }
    const pixelRatio = view.devicePixelRatio || 1;
    currentMedia = view.matchMedia(`(resolution: ${pixelRatio}dppx)`);
    if (typeof currentMedia.addEventListener === 'function') {
      currentMedia.addEventListener('change', handlePixelRatioChange, { once: true });
    } else if (typeof currentMedia.addListener === 'function') {
      currentMedia.addListener(handlePixelRatioChange);
    }
  }

  /**
   * Handle a window resize by resizing the backing store.
   * @returns {void}
   */
  function handleResize() {
    resize();
  }

  if (typeof view.addEventListener === 'function') {
    view.addEventListener('resize', handleResize);
  }
  resize();
  watchPixelRatio();

  /**
   * Convert window coordinates to logical coordinates.
   * @param {number} clientX - The window x coordinate.
   * @param {number} clientY - The window y coordinate.
   * @returns {{x: number, y: number}} The logical coordinates.
   */
  function toLogical(clientX, clientY) {
    const rect = typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : {
        left: 0,
        top: 0,
        width: canvas.clientWidth || canvas.width || LOGICAL_WIDTH,
        height: canvas.clientHeight || canvas.height || LOGICAL_HEIGHT,
      };
    const width = rect.width || canvas.clientWidth || view.innerWidth || LOGICAL_WIDTH;
    const height = rect.height || canvas.clientHeight || view.innerHeight || LOGICAL_HEIGHT;
    const scale = Math.min(width / LOGICAL_WIDTH, height / LOGICAL_HEIGHT);
    if (!scale) {
      return { x: 0, y: 0 };
    }
    const offsetX = (width - LOGICAL_WIDTH * scale) / 2;
    const offsetY = (height - LOGICAL_HEIGHT * scale) / 2;
    const originX = rect.left || 0;
    const originY = rect.top || 0;
    return {
      x: (clientX - originX - offsetX) / scale,
      y: (clientY - originY - offsetY) / scale,
    };
  }

  /**
   * Clear the canvas and set up the logical transform for a frame.
   * @returns {void}
   */
  function begin() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = palette.void;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / LOGICAL_WIDTH, canvas.height / LOGICAL_HEIGHT);
    const offsetX = (canvas.width - LOGICAL_WIDTH * scale) / 2;
    const offsetY = (canvas.height - LOGICAL_HEIGHT * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();
    ctx.fillStyle = palette.night;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  /**
   * Restore the context state saved by begin.
   * @returns {void}
   */
  function end() {
    ctx.restore();
  }

  /**
   * Remove the resize and pixel ratio listeners.
   * @returns {void}
   */
  function destroy() {
    if (typeof view.removeEventListener === 'function') {
      view.removeEventListener('resize', handleResize);
    }
    stopWatchingPixelRatio();
  }

  return {
    ctx,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    palette,
    shade,
    tint,
    mix,
    alpha,
    toLogical,
    begin,
    end,
    destroy,
    avatar: (x, y, opts) => drawAvatar(ctx, x, y, opts),
    shape: createShapes(ctx),
    text: createText(ctx),
  };
}

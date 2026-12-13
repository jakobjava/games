import { palette, shade, tint, mix, alpha } from './palette.js';
import { normalizeLook } from './avatar-look.js';
import { createShapes } from './shapes.js';
import { createText } from './text.js';
import { avatar as drawAvatar } from './avatar.js';
import { createParticles } from './particles.js';
import { createCamera } from './camera.js';
import {
  shadow as drawShadow,
  nameTag as drawNameTag,
  youMarker as drawYouMarker,
  youMarkerGround as drawYouMarkerGround,
  youMarkerTop as drawYouMarkerTop,
} from './decor.js';
import { ease } from '../engine/math.js';

const LOGICAL_WIDTH = 1920;
const LOGICAL_HEIGHT = 1080;

/**
 * Create a renderer that maps the 1920x1080 logical canvas onto a canvas element.
 * The canvas fills its window: the safe area is scaled to fit and centred,
 * and `r.view` is the visible logical rectangle, which extends past the
 * safe area on wider or taller windows.
 * @param {HTMLCanvasElement} canvas - The canvas to draw on.
 * @returns {object} The renderer object.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = typeof window !== 'undefined' ? window : globalThis;
  const particles = createParticles();
  const camera = createCamera();
  // Looks by slot, registered by the match scene from its participants.
  // Some games hand the avatar only {slot, team}; the slot is unique per
  // participant, so the full outfit (hat, face, accessory) is filled in
  // here without every game having to pass it through.
  const lookBySlot = new Map();
  let afterEffectsQueue = [];
  let currentMedia = null;
  let logicalScale = 1;
  let logicalOffsetX = 0;
  let logicalOffsetY = 0;
  // The visible logical rectangle: the 1920x1080 safe area scaled to fit
  // and centred, extended past its edges on wider or taller windows.
  const viewRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };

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
    updateViewRect();
  }

  /**
   * Recompute the logical transform and the visible logical rectangle
   * from the backing store size. The safe area is scaled to fit
   * (contain) and centred, so nothing drawn inside it is ever cut off
   * and the view extends past it on wider or taller windows.
   * @returns {void}
   */
  function updateViewRect() {
    logicalScale = Math.min(canvas.width / LOGICAL_WIDTH, canvas.height / LOGICAL_HEIGHT);
    if (!(logicalScale > 0)) {
      logicalScale = 1;
    }
    logicalOffsetX = (canvas.width - LOGICAL_WIDTH * logicalScale) / 2;
    logicalOffsetY = (canvas.height - LOGICAL_HEIGHT * logicalScale) / 2;
    viewRect.x = -logicalOffsetX / logicalScale;
    viewRect.y = -logicalOffsetY / logicalScale;
    viewRect.w = canvas.width / logicalScale;
    viewRect.h = canvas.height / logicalScale;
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
    updateViewRect();
    ctx.setTransform(logicalScale, 0, 0, logicalScale, logicalOffsetX, logicalOffsetY);
    ctx.fillStyle = palette.night;
    ctx.fillRect(viewRect.x, viewRect.y, viewRect.w, viewRect.h);
    if (typeof camera.setViewSize === 'function') {
      camera.setViewSize(viewRect.w, viewRect.h);
    }
    camera.apply(ctx);
  }

  /**
   * Restore the context state saved by begin.
   * @returns {void}
   */
  function end() {
    ctx.restore();
  }

  /**
   * Run a callback in screen space: the logical transform from begin, without
   * the camera transform. The camera transform is restored afterwards. The
   * callback receives the visible logical rectangle (`r.view`) so HUD code
   * can anchor to the edges of the actual window.
   * @param {Function} fn - The callback to run, called with the view rectangle.
   * @returns {void}
   */
  function screenSpace(fn) {
    if (typeof fn !== 'function') {
      return;
    }
    ctx.save();
    ctx.setTransform(logicalScale, 0, 0, logicalScale, logicalOffsetX, logicalOffsetY);
    try {
      fn(viewRect);
    } finally {
      ctx.restore();
    }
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

  /**
   * Draw the shared "you" marker for the local player. The combined call
   * draws the ground ring and then the chevron; `ground` and `top` let a
   * game put its avatar between the two halves.
   * @param {number} x - The centre x, between the feet.
   * @param {number} y - The ground contact y.
   * @param {object} [opts] - Scale, alpha and time options.
   * @returns {void}
   */
  function youMarker(x, y, opts) {
    drawYouMarker(ctx, x, y, opts);
  }

  youMarker.ground = (x, y, opts) => drawYouMarkerGround(ctx, x, y, opts);
  youMarker.top = (x, y, opts) => drawYouMarkerTop(ctx, x, y, opts);

  /**
   * Queue a callback to run right after the particle effects are drawn
   * this frame (still in world space), then forget it. Games use this for
   * marks that nothing may cover, such as the "you" chevron: the framework
   * draws particles after game.render, so drawing inline would still put
   * the chevron under the next burst of stars.
   * @param {Function} fn - The callback to run after the effects.
   * @returns {void}
   */
  function afterEffects(fn) {
    if (typeof fn === 'function') {
      afterEffectsQueue.push(fn);
    }
  }

  /**
   * Draw the particle effects, then any callbacks queued with afterEffects.
   * @returns {void}
   */
  function drawEffects() {
    particles.draw(ctx);
    const queued = afterEffectsQueue;
    afterEffectsQueue = [];
    for (const fn of queued) {
      fn();
    }
  }

  return {
    ctx,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    view: viewRect,
    palette,
    shade,
    tint,
    mix,
    alpha,
    toLogical,
    begin,
    end,
    destroy,
    avatar: (x, y, opts) => {
      const player = opts && opts.player;
      if (opts && player && typeof player.slot === 'number'
        && !opts.look && !player.look && lookBySlot.has(player.slot)) {
        return drawAvatar(ctx, x, y, { ...opts, look: lookBySlot.get(player.slot) });
      }
      return drawAvatar(ctx, x, y, opts);
    },
    setPlayerLooks: (players) => {
      lookBySlot.clear();
      for (const player of players || []) {
        if (player && typeof player.slot === 'number') {
          lookBySlot.set(player.slot, normalizeLook(player.look));
        }
      }
    },
    shape: createShapes(ctx),
    text: createText(ctx),
    particles,
    camera,
    ease,
    shadow: (x, y, radius, opts) => drawShadow(ctx, x, y, radius, opts),
    nameTag: (x, y, opts) => drawNameTag(ctx, x, y, opts),
    youMarker,
    update: (dt) => {
      particles.update(dt);
      camera.update(dt);
    },
    drawEffects,
    afterEffects,
    screenSpace,
  };
}

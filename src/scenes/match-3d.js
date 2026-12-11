// 3D layer for the match scene: the WebGL canvas under the 2D canvas and
// the transparent 2D clear that lets the 3D view show through. Only a
// `dimension: '3d'` game gets a layer; 2D games never touch this file's
// canvases.

import { createRenderer3d } from '../gfx3d/renderer3d.js';

/**
 * Whether a game module declares itself a 3D game.
 * @param {object} game - The game module.
 * @returns {boolean} True when the game wants the 3D layer.
 */
export function is3dGame(game) {
  return Boolean(game && game.dimension === '3d');
}

/**
 * Whether a game module is a first-person 3D game.
 * @param {object} game - The game module.
 * @returns {boolean} True when pointer lock look is wanted.
 */
export function isFirstPersonGame(game) {
  return Boolean(game && game.firstPerson);
}

/**
 * Create the 3D canvas just below the 2D canvas and its renderer. The
 * canvas reuses the `#game3d` styles from base.css and sits earlier in
 * the document, so the 2D canvas paints on top of it. When WebGL is
 * unavailable the layer comes back without a renderer (the game then
 * draws its 2D fallback) instead of breaking the match.
 * @param {HTMLCanvasElement} canvas2d - The app's 2D canvas.
 * @returns {?{canvas: HTMLCanvasElement, r3d: object|null}} The layer, or
 *   null when there is no document to create it in.
 */
export function create3dLayer(canvas2d) {
  const doc = canvas2d && canvas2d.ownerDocument
    ? canvas2d.ownerDocument
    : (typeof document !== 'undefined' ? document : null);
  if (!doc || !canvas2d || typeof doc.createElement !== 'function') {
    return null;
  }
  let canvas = typeof doc.getElementById === 'function' ? doc.getElementById('game3d') : null;
  if (!canvas || canvas === canvas2d) {
    canvas = doc.createElement('canvas');
    canvas.id = 'game3d';
  }
  if (!canvas.parentNode) {
    if (canvas2d.parentNode) {
      canvas2d.parentNode.insertBefore(canvas, canvas2d);
    } else if (doc.body) {
      doc.body.appendChild(canvas);
    }
  }
  let r3d = null;
  try {
    r3d = createRenderer3d(canvas);
  } catch (error) {
    console.warn('3D layer unavailable:', error);
    r3d = null;
  }
  return { canvas, r3d };
}

/**
 * Tear down a layer from create3dLayer: dispose the WebGL renderer and
 * remove its canvas from the document.
 * @param {?{canvas: HTMLCanvasElement, r3d: object|null}} layer - The layer.
 * @returns {void}
 */
export function destroy3dLayer(layer) {
  if (!layer) {
    return;
  }
  if (layer.r3d && typeof layer.r3d.destroy === 'function') {
    layer.r3d.destroy();
  }
  const canvas = layer.canvas;
  if (canvas && typeof canvas.remove === 'function') {
    canvas.remove();
  } else if (canvas && canvas.parentNode && typeof canvas.parentNode.removeChild === 'function') {
    canvas.parentNode.removeChild(canvas);
  }
}

/**
 * Wire the first-person pause behavior into a session: Esc releases
 * pointer lock in the browser, and the unlock (not a key event) opens
 * the match menu. The initial unlocked state at match start must not
 * pause anything, so only an unlock after a lock, during play, pauses.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function attachPointerLockMenu(session) {
  if (!session || !session.firstPerson || !session.isParticipant
    || !session.input || typeof session.input.onLockChange !== 'function') {
    return;
  }
  session.offLock = session.input.onLockChange((locked) => {
    if (session.destroyed || session.done) {
      return;
    }
    if (locked) {
      session.wasPointerLocked = true;
      if (session.menu && session.menu.isOpen) {
        session.menu.setOpen(false);
      }
      return;
    }
    const wasLocked = session.wasPointerLocked;
    session.wasPointerLocked = false;
    if (wasLocked && session.phase === 'play' && session.menu && !session.menu.isOpen) {
      session.menu.setOpen(true);
    }
  });
}

/**
 * Build the game's 3D scene once for the match, when it asks via
 * `setup3d(r3d, ctx)`. Marks the session so teardown disposes it.
 * @param {object} session - The match session.
 * @param {object} context - The render context for the game.
 * @returns {void}
 */
export function startSession3d(session, context) {
  if (!session || !session.is3d || !session.layer3d || !session.layer3d.r3d
    || !session.game || typeof session.game.setup3d !== 'function') {
    return;
  }
  session.game.setup3d(session.renderer.r3d, context);
  session.setup3dCalled = true;
}

/**
 * Tear down a session's 3D side: the game's `dispose3d()` when its scene
 * was built, then the layer itself.
 * @param {object} session - The match session.
 * @returns {void}
 */
export function destroySession3d(session) {
  if (!session) {
    return;
  }
  if (session.setup3dCalled && session.game && typeof session.game.dispose3d === 'function') {
    try {
      session.game.dispose3d();
    } catch (error) {
      console.warn('dispose3d failed:', error);
    }
    session.setup3dCalled = false;
  }
  if (session.layer3d) {
    destroy3dLayer(session.layer3d);
    session.layer3d = null;
  }
}

/**
 * Make the just-begun 2D frame transparent so the 3D canvas below shows
 * through. `renderer.begin()` painted the opaque background and set the
 * logical transform; this keeps that transform (screenSpace and the shape
 * helpers rely on it) and only clears the pixels. The clip is re-established
 * over the visible rectangle (`r.view`), before the camera transform from
 * the captured matrix is restored.
 * @param {object} renderer - The 2D renderer drawing kit.
 * @returns {void}
 */
export function clear2dFor3d(renderer) {
  const ctx = renderer && renderer.ctx;
  const canvas = ctx && ctx.canvas;
  if (!ctx || !canvas || typeof ctx.getTransform !== 'function'
    || typeof ctx.clearRect !== 'function') {
    return;
  }
  const transform = ctx.getTransform();
  // Undo begin()'s save so the whole backing store can clear.
  ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  const scale = Math.min(canvas.width / renderer.width, canvas.height / renderer.height);
  const offsetX = (canvas.width - renderer.width * scale) / 2;
  const offsetY = (canvas.height - renderer.height * scale) / 2;
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  ctx.beginPath();
  const rect = renderer.view && Number.isFinite(renderer.view.x)
    && Number.isFinite(renderer.view.w)
    ? renderer.view
    : { x: 0, y: 0, w: renderer.width, h: renderer.height };
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.setTransform(transform);
}

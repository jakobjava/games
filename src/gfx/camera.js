import { createRng } from '../engine/rng.js';

const VIEW_WIDTH = 1920;
const VIEW_HEIGHT = 1080;
const SHAKE_OFFSET = 22;
const SHAKE_ROTATION = 0.025;
const TRAUMA_DECAY = 2.5;
// 90% of the way in 0.25 s: exp(-k * 0.25) = 0.1.
const FOLLOW_RATE = 9.210340371976184;

/**
 * Clamp a value between min and max.
 * @param {number} value - The value.
 * @param {number} min - The lower bound.
 * @param {number} max - The upper bound.
 * @returns {number} The clamped value.
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Smooth pseudo-noise in [-1, 1] from two sine waves with fixed phases.
 * @param {number} time - The camera time in seconds.
 * @param {number} phaseA - The phase of the main wave.
 * @param {number} phaseB - The phase of the smaller wave.
 * @param {number} frequencyA - The main angular frequency.
 * @param {number} frequencyB - The smaller angular frequency.
 * @returns {number} The noise value in [-1, 1].
 */
function sineNoise(time, phaseA, phaseB, frequencyA, frequencyB) {
  return (Math.sin(time * frequencyA + phaseA) + 0.5 * Math.sin(time * frequencyB + phaseB)) / 1.5;
}

/**
 * Create a fixed/follow camera with trauma-based screen shake. The camera
 * shows a 1920x1080 view by default (setViewSize extends it for wider or
 * taller windows) and never shows outside its bounds when the bounds are
 * at least as large as the view. In fixed mode the view is centred on the
 * bounds; in follow mode it eases toward the followed point. Zoom scales
 * the world around the view centre; fitRect picks a zoom that fits a
 * rectangle inside the view, clamped by the caller's min/max zoom so
 * characters never shrink below readable sizes.
 * @param {object} [opts] - Seed for the shake noise phases (default 2).
 * @returns {object} The camera API and read-only state (x, y, zoom, ...).
 */
export function createCamera(opts = {}) {
  const rng = createRng(opts.seed ?? 2);
  const phases = [];
  for (let index = 0; index < 6; index += 1) {
    phases.push(rng.range(0, Math.PI * 2));
  }

  let mode = 'fixed';
  let boundsX = 0;
  let boundsY = 0;
  let boundsWidth = VIEW_WIDTH;
  let boundsHeight = VIEW_HEIGHT;
  // Zoom: screen pixels per world unit (1 is one-to-one).
  let zoom = 1;
  // The visible view size in logical units. The logical centre stays the
  // safe-area centre (VIEW_WIDTH / VIEW_HEIGHT stay the screen centre);
  // a larger view just shows more world around it.
  let viewWidth = VIEW_WIDTH;
  let viewHeight = VIEW_HEIGHT;
  let centreX = VIEW_WIDTH / 2;
  let centreY = VIEW_HEIGHT / 2;
  let targetX = centreX;
  let targetY = centreY;
  let trauma = 0;
  let time = 0;
  let offsetX = 0;
  let offsetY = 0;
  let rotation = 0;

  /**
   * The visible world size: the screen view divided by the zoom.
   * @returns {{width: number, height: number}} The visible world size.
   */
  function visibleWorldSize() {
    return { width: viewWidth / zoom, height: viewHeight / zoom };
  }

  /**
   * Normalise a rectangle given as {x, y, w, h}, {x, y, width, height} or
   * {left, top, width, height}.
   * @param {object} rect - The rectangle to normalise.
   * @returns {?object} The rectangle as {x, y, width, height}, or null.
   */
  function rectOf(rect) {
    if (!rect || typeof rect !== 'object') {
      return null;
    }
    const x = typeof rect.x === 'number' ? rect.x
      : (typeof rect.left === 'number' ? rect.left : NaN);
    const y = typeof rect.y === 'number' ? rect.y
      : (typeof rect.top === 'number' ? rect.top : NaN);
    const width = typeof rect.width === 'number' ? rect.width
      : (typeof rect.w === 'number' ? rect.w : NaN);
    const height = typeof rect.height === 'number' ? rect.height
      : (typeof rect.h === 'number' ? rect.h : NaN);
    if (![x, y, width, height].every((value) => Number.isFinite(value))
      || width <= 0 || height <= 0) {
      return null;
    }
    return { x, y, width, height };
  }

  /**
   * Clamp the view centre so the view stays inside the bounds. Bounds smaller
   * than the view are centred instead (the view cannot fit inside them).
   * @returns {void}
   */
  function clampCentre() {
    const visible = visibleWorldSize();
    if (boundsWidth >= visible.width) {
      centreX = clamp(
        centreX,
        boundsX + visible.width / 2,
        boundsX + boundsWidth - visible.width / 2,
      );
    } else {
      centreX = boundsX + boundsWidth / 2;
    }
    if (boundsHeight >= visible.height) {
      centreY = clamp(
        centreY,
        boundsY + visible.height / 2,
        boundsY + boundsHeight - visible.height / 2,
      );
    } else {
      centreY = boundsY + boundsHeight / 2;
    }
  }

  /**
   * Recompute the shake offset and rotation from trauma and time.
   * @returns {void}
   */
  function computeShake() {
    const strength = trauma * trauma;
    offsetX = SHAKE_OFFSET * strength * sineNoise(time, phases[0], phases[1], 31, 47);
    offsetY = SHAKE_OFFSET * strength * sineNoise(time, phases[2], phases[3], 37, 53);
    rotation = SHAKE_ROTATION * strength * sineNoise(time, phases[4], phases[5], 29, 43);
  }

  /**
   * Add trauma for a shake. Amount is 0 to 1 and trauma is capped at 1.
   * @param {number} amount - The shake amount to add.
   * @returns {void}
   */
  function shake(amount) {
    const added = typeof amount === 'number' ? clamp(amount, 0, 1) : 0;
    trauma = clamp(trauma + added, 0, 1);
    computeShake();
  }

  /**
   * Set the camera mode: 'fixed' centres the view on the bounds at once,
   * 'follow' eases toward the followed point in update.
   * @param {string} nextMode - 'fixed' or 'follow'.
   * @returns {void}
   */
  function setMode(nextMode) {
    if (nextMode !== 'fixed' && nextMode !== 'follow') {
      return;
    }
    mode = nextMode;
    if (mode === 'fixed') {
      centreX = boundsX + boundsWidth / 2;
      centreY = boundsY + boundsHeight / 2;
      clampCentre();
    }
  }

  /**
   * Set the world point the camera should centre on in follow mode.
   * @param {number} x - The world x to follow.
   * @param {number} y - The world y to follow.
   * @returns {void}
   */
  function follow(x, y) {
    if (typeof x === 'number') {
      targetX = x;
    }
    if (typeof y === 'number') {
      targetY = y;
    }
  }

  /**
   * Set the world bounds. The view never shows outside them (when they are
   * at least as large as the view).
   * @param {number} width - The world width.
   * @param {number} height - The world height.
   * @returns {void}
   */
  function setBounds(width, height) {
    if (typeof width === 'number' && width > 0) {
      boundsWidth = width;
    }
    if (typeof height === 'number' && height > 0) {
      boundsHeight = height;
    }
    boundsX = 0;
    boundsY = 0;
    if (mode === 'fixed') {
      centreX = boundsX + boundsWidth / 2;
      centreY = boundsY + boundsHeight / 2;
    }
    clampCentre();
  }

  /**
   * Set the world bounds from a rectangle, keeping the mode. For arenas
   * whose top-left corner is not the world origin.
   * @param {object} rect - The bounds rectangle {x, y, w, h} or similar.
   * @returns {void}
   */
  function setBoundsRect(rect) {
    const bounds = rectOf(rect);
    if (!bounds) {
      return;
    }
    boundsX = bounds.x;
    boundsY = bounds.y;
    boundsWidth = bounds.width;
    boundsHeight = bounds.height;
    if (mode === 'fixed') {
      centreX = boundsX + boundsWidth / 2;
      centreY = boundsY + boundsHeight / 2;
    }
    clampCentre();
  }

  /**
   * Set the zoom: how many screen pixels one world pixel covers. The
   * centre is clamped to the bounds again at the new visible size.
   * @param {number} value - The zoom to set.
   * @returns {number} The zoom actually set.
   */
  function setZoom(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      zoom = clamp(value, 0.05, 8);
    }
    clampCentre();
    return zoom;
  }

  /**
   * Fit a world rectangle inside the view: bounds and centre become the
   * rectangle (fixed mode), zoomed to fit it whole and clamped by
   * opts.minZoom/opts.maxZoom (below the minimum it is cropped).
   * @param {object} rect - The rectangle to fit.
   * @param {object} [viewSize] - Visible size {w, h}; default current view.
   * @param {object} [opts] - {minZoom, maxZoom} clamps for the zoom.
   * @returns {number} The zoom set (current zoom if rect is invalid).
   */
  function fitRect(rect, viewSize, opts = {}) {
    const bounds = rectOf(rect);
    if (!bounds) {
      return zoom;
    }
    const size = rectOf({ x: 0, y: 0, ...(viewSize || {}) });
    const width = size ? size.width : viewWidth;
    const height = size ? size.height : viewHeight;
    const minZoom = typeof opts.minZoom === 'number' && opts.minZoom > 0 ? opts.minZoom : 0;
    const maxZoom = typeof opts.maxZoom === 'number' && opts.maxZoom > 0
      ? opts.maxZoom
      : Infinity;
    const fitted = Math.min(width / bounds.width, height / bounds.height);
    zoom = clamp(clamp(fitted, minZoom, maxZoom), 0.05, 8);
    boundsX = bounds.x;
    boundsY = bounds.y;
    boundsWidth = bounds.width;
    boundsHeight = bounds.height;
    mode = 'fixed';
    centreX = boundsX + boundsWidth / 2;
    centreY = boundsY + boundsHeight / 2;
    targetX = centreX;
    targetY = centreY;
    clampCentre();
    return zoom;
  }

  /**
   * Set the visible view size in logical units (the renderer's `r.view`
   * size). Wider or taller windows show more of the world around the
   * followed point, and bounds clamping uses the new size.
   * @param {number} width - The visible width.
   * @param {number} height - The visible height.
   * @returns {void}
   */
  function setViewSize(width, height) {
    if (typeof width === 'number' && Number.isFinite(width) && width > 0) {
      viewWidth = width;
    }
    if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
      viewHeight = height;
    }
    clampCentre();
  }

  /**
   * Advance trauma decay, follow smoothing and the shake noise by dt.
   * @param {number} dt - The elapsed time in seconds.
   * @returns {void}
   */
  function update(dt) {
    const step = typeof dt === 'number' && dt > 0 ? dt : 0;
    time += step;
    trauma = Math.max(0, trauma - TRAUMA_DECAY * step);
    if (mode === 'follow' && step > 0) {
      const factor = 1 - Math.exp(-FOLLOW_RATE * step);
      centreX += (targetX - centreX) * factor;
      centreY += (targetY - centreY) * factor;
      clampCentre();
    }
    computeShake();
  }

  /**
   * Apply the camera transform (position plus shake). This does not save or
   * restore: the renderer saves in begin and restores in end.
   * @param {CanvasRenderingContext2D} ctx - The 2D context.
   * @returns {void}
   */
  function apply(ctx) {
    if (!ctx) {
      return;
    }
    ctx.translate(VIEW_WIDTH / 2 + offsetX, VIEW_HEIGHT / 2 + offsetY);
    ctx.rotate(rotation);
    if (zoom !== 1 && typeof ctx.scale === 'function') {
      ctx.scale(zoom, zoom);
    }
    ctx.translate(-centreX, -centreY);
  }

  /**
   * Convert a screen (logical) point to world coordinates. Logical points
   * may fall outside the 1920x1080 safe area on wider or taller windows.
   * This is the exact inverse of the transform applied by apply.
   * @param {number} x - The screen x.
   * @param {number} y - The screen y.
   * @returns {{x: number, y: number}} The world point.
   */
  function toWorld(x, y) {
    const deltaX = x - VIEW_WIDTH / 2 - offsetX;
    const deltaY = y - VIEW_HEIGHT / 2 - offsetY;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return {
      x: (cos * deltaX + sin * deltaY) / zoom + centreX,
      y: (-sin * deltaX + cos * deltaY) / zoom + centreY,
    };
  }

  /**
   * Reset trauma, shake time and position. Mode and bounds are kept, and the
   * view returns to the centre of the bounds.
   * @returns {void}
   */
  function reset() {
    trauma = 0;
    time = 0;
    centreX = boundsX + boundsWidth / 2;
    centreY = boundsY + boundsHeight / 2;
    targetX = centreX;
    targetY = centreY;
    clampCentre();
    computeShake();
  }

  return {
    shake,
    setMode,
    follow,
    setBounds,
    setBoundsRect,
    setZoom,
    fitRect,
    setViewSize,
    update,
    apply,
    toWorld,
    reset,
    get mode() {
      return mode;
    },
    get trauma() {
      return trauma;
    },
    get x() {
      return centreX - viewWidth / zoom / 2;
    },
    get y() {
      return centreY - viewHeight / zoom / 2;
    },
    get viewWidth() {
      return viewWidth;
    },
    get viewHeight() {
      return viewHeight;
    },
    get zoom() {
      return zoom;
    },
    get centreX() {
      return centreX;
    },
    get centreY() {
      return centreY;
    },
    get offsetX() {
      return offsetX;
    },
    get offsetY() {
      return offsetY;
    },
    get rotation() {
      return rotation;
    },
    get bounds() {
      return {
        x: boundsX, y: boundsY, width: boundsWidth, height: boundsHeight,
      };
    },
  };
}

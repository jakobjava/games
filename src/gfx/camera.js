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
 * bounds; in follow mode it eases toward the followed point. The zoom
 * (setZoom) scales the world around the centre for fit-to-arena views.
 * @param {object} [opts] - Seed for the shake noise phases (default 2).
 * @returns {object} The camera: shake, setMode, follow, setBounds,
 *   setViewSize, update, apply, toWorld, reset and read-only state
 *   (x, y, trauma, ...).
 */
export function createCamera(opts = {}) {
  const rng = createRng(opts.seed ?? 2);
  const phases = [];
  for (let index = 0; index < 6; index += 1) {
    phases.push(rng.range(0, Math.PI * 2));
  }

  let mode = 'fixed';
  let boundsWidth = VIEW_WIDTH;
  let boundsHeight = VIEW_HEIGHT;
  // The visible view size in logical units. The logical centre stays the
  // safe-area centre (VIEW_WIDTH / VIEW_HEIGHT stay the screen centre);
  // a larger view just shows more world around it.
  let viewWidth = VIEW_WIDTH;
  let viewHeight = VIEW_HEIGHT;
  // Zoom: screen pixels per world unit. 1 shows the world one-to-one;
  // a fixed camera fitting a larger arena zooms out below 1 (and a
  // compact arena can zoom in above 1), so tanks and text shrink or
  // grow with the world instead of with the layout.
  let zoom = 1;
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
   * Clamp the view centre so the view stays inside the bounds. Bounds smaller
   * than the view are centred instead (the view cannot fit inside them).
   * @returns {void}
   */
  function clampCentre() {
    const effWidth = viewWidth / zoom;
    const effHeight = viewHeight / zoom;
    if (boundsWidth >= effWidth) {
      centreX = clamp(centreX, effWidth / 2, boundsWidth - effWidth / 2);
    } else {
      centreX = boundsWidth / 2;
    }
    if (boundsHeight >= effHeight) {
      centreY = clamp(centreY, effHeight / 2, boundsHeight - effHeight / 2);
    } else {
      centreY = boundsHeight / 2;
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
      centreX = boundsWidth / 2;
      centreY = boundsHeight / 2;
      clampCentre();
    }
  }

  /**
   * Set the zoom (screen pixels per world unit, above 0). Bounds
   * clamping and the visible rectangle use the zoomed view size.
   * @param {number} value - The zoom factor.
   * @returns {void}
   */
  function setZoom(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      zoom = value;
    }
    clampCentre();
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
    if (mode === 'fixed') {
      centreX = boundsWidth / 2;
      centreY = boundsHeight / 2;
    }
    clampCentre();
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
    ctx.scale(zoom, zoom);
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
    const deltaX = (x - VIEW_WIDTH / 2 - offsetX) / zoom;
    const deltaY = (y - VIEW_HEIGHT / 2 - offsetY) / zoom;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return {
      x: cos * deltaX + sin * deltaY + centreX,
      y: -sin * deltaX + cos * deltaY + centreY,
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
    centreX = boundsWidth / 2;
    centreY = boundsHeight / 2;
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
    setViewSize,
    setZoom,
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
      return { width: boundsWidth, height: boundsHeight };
    },
  };
}

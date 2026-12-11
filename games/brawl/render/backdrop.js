// The void backdrop behind the island: faint stars, slow cloud blobs at
// low alpha, and a stepped halo that lifts the island off the darkness.

import { alpha, palette } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: WIDTH, h: HEIGHT };
}

/**
 * Build the slow cloud blobs and the faint stars in the void.
 * @returns {{clouds: Array<object>, stars: Array<object>}} The backdrop.
 */
function buildBackdrop() {
  const rng = createRng('brawl-void-decor');
  // One shared puff template keeps every cloud a single overlapping blob
  // instead of a row of separate discs.
  const template = [
    { x: 0, y: 7, rx: 80, ry: 24 },
    { x: -52, y: 6, rx: 48, ry: 19 },
    { x: 54, y: 7, rx: 52, ry: 20 },
    { x: -28, y: -10, rx: 44, ry: 23 },
    { x: 8, y: -19, rx: 50, ry: 26 },
    { x: 40, y: -8, rx: 38, ry: 20 },
  ];
  const clouds = [];
  for (let i = 0; i < 13; i += 1) {
    const scaleJitter = rng.range(0.75, 1.3);
    const puffs = template.map((puff) => ({
      x: puff.x * scaleJitter + rng.range(-6, 6),
      y: puff.y * scaleJitter + rng.range(-3, 3),
      rx: puff.rx * scaleJitter,
      ry: puff.ry * scaleJitter,
    }));
    clouds.push({
      x: rng.range(-200, 2100),
      y: rng.range(30, HEIGHT - 30),
      speed: rng.range(6, 16),
      puffs,
    });
  }
  const stars = [];
  for (let i = 0; i < 70; i += 1) {
    stars.push({ x: rng.range(10, WIDTH - 10), y: rng.range(10, HEIGHT - 10), r: rng.range(1.2, 2.6) });
  }
  return { clouds, stars };
}

const BACKDROP = buildBackdrop();

/**
 * Wrap a drifting x coordinate inside the backdrop span.
 * @param {number} value - The unwrapped x.
 * @param {number} min - The left edge.
 * @param {number} max - The right edge.
 * @returns {number} The wrapped x.
 */
function wrapX(value, min, max) {
  const span = max - min;
  let wrapped = (value - min) % span;
  if (wrapped < 0) {
    wrapped += span;
  }
  return min + wrapped;
}

/**
 * Draw the void, stars, clouds and the soft halo behind the island.
 * @param {object} r - The renderer drawing kit.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawBackdrop(r, time) {
  const ctx = r.ctx;
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, { fill: palette.void, outline: null, width: 0 });

  ctx.save();
  ctx.fillStyle = alpha(palette.text, 0.28);
  for (const star of BACKDROP.stars) {
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Many faint stepped ellipses give a calm halo that lifts the island
  // off the void without a visible ring edge.
  for (let layer = 5; layer >= 0; layer -= 1) {
    const grow = layer * 28;
    ctx.beginPath();
    ctx.ellipse(960, 562, 562 + grow, 454 + grow * 0.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = alpha(palette.surface2, 0.032);
    ctx.fill();
  }

  ctx.save();
  ctx.fillStyle = alpha(palette.stone, 0.09);
  for (const cloud of BACKDROP.clouds) {
    const x = wrapX(cloud.x + time * cloud.speed, rect.x - 280, rect.x + rect.w + 280);
    for (const puff of cloud.puffs) {
      ctx.beginPath();
      ctx.ellipse(x + puff.x, cloud.y + puff.y, puff.rx, puff.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}


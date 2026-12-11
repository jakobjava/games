// The calm area outside the course for each Chaos Golf theme: grass tufts
// on the meadow, pebbles and dune arcs in the desert, snow drifts and
// sparkles on the glacier. Painted once into the cached course image.

import { createRng } from '../../../src/engine/rng.js';
import { palette, shade, tint } from '../../../src/gfx/palette.js';
import * as paint from './paint.js';

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Draw grass tufts scattered over the backdrop.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} theme - The course theme.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawTufts(ctx, theme, rng) {
  for (let index = 0; index < 12; index += 1) {
    const x = rng.range(80, WIDTH - 80);
    const y = rng.range(40, HEIGHT - 40);
    paint.ellipse(ctx, x, y, rng.range(90, 210), rng.range(34, 66), theme.backdropLight, 0.3);
  }
  ctx.lineCap = 'round';
  for (let index = 0; index < 80; index += 1) {
    const x = rng.range(16, WIDTH - 16);
    const y = rng.range(16, HEIGHT - 16);
    const lean = rng.range(-6, 6);
    const tall = rng.range(13, 22);
    ctx.strokeStyle = index % 3 === 0 ? theme.backdropLight : theme.backdropDark;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6 + lean * 0.4, y - tall * 0.75);
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean, y - tall);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6 + lean * 0.4, y - tall * 0.7);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let index = 0; index < 16; index += 1) {
    const x = rng.range(24, WIDTH - 24);
    const y = rng.range(24, HEIGHT - 24);
    paint.circle(ctx, x, y, 4, palette.text, null, 0, 0.75);
    paint.circle(ctx, x, y, 1.8, palette.accent, null, 0, 0.9);
  }
}

/**
 * Draw pebbles and dune arcs over a desert backdrop.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} theme - The course theme.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawDesertBackdrop(ctx, theme, rng) {
  for (let index = 0; index < 14; index += 1) {
    const x = rng.range(60, WIDTH - 60);
    const y = rng.range(40, HEIGHT - 40);
    const rx = rng.range(30, 90);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(x, y, rx, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = theme.backdropDark;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  for (let index = 0; index < 70; index += 1) {
    const x = rng.range(14, WIDTH - 14);
    const y = rng.range(14, HEIGHT - 14);
    const color = index % 4 === 0 ? shade(palette.stone, 0.25) : theme.backdropDark;
    paint.ellipse(ctx, x, y, rng.range(4, 10), rng.range(3, 6), color, 0.8);
  }
}

/**
 * Draw snow drifts and sparkles over a glacier backdrop.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} theme - The course theme.
 * @param {object} rng - The seeded decoration rng.
 * @returns {void}
 */
function drawGlacierBackdrop(ctx, theme, rng) {
  for (let index = 0; index < 12; index += 1) {
    const x = rng.range(60, WIDTH - 60);
    const y = rng.range(30, HEIGHT - 30);
    paint.ellipse(ctx, x, y, rng.range(40, 110), rng.range(12, 24), theme.backdropLight, 0.35);
  }
  for (let index = 0; index < 70; index += 1) {
    const x = rng.range(14, WIDTH - 14);
    const y = rng.range(14, HEIGHT - 14);
    const radius = rng.range(2, 4.5);
    paint.circle(ctx, x, y, radius, palette.text, null, 0, rng.range(0.4, 0.85));
  }
  for (let index = 0; index < 12; index += 1) {
    const x = rng.range(30, WIDTH - 30);
    const y = rng.range(30, HEIGHT - 30);
    const size = rng.range(10, 20);
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.55, y + size * 0.6);
    ctx.lineTo(x - size * 0.55, y + size * 0.6);
    ctx.closePath();
    ctx.fillStyle = tint(palette.ice, 0.1);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Draw the calm area outside the course for this hole's theme.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} hole - The hole definition.
 * @param {object} theme - The course theme.
 * @returns {void}
 */
export function drawBackdrop(ctx, hole, theme) {
  ctx.fillStyle = theme.backdrop;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const rng = createRng(`backdrop-${hole.id}`);
  if (theme.course === 'desert') {
    drawDesertBackdrop(ctx, theme, rng);
  } else if (theme.course === 'glacier') {
    drawGlacierBackdrop(ctx, theme, rng);
  } else {
    drawTufts(ctx, theme, rng);
  }
}


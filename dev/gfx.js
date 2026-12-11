import { createRenderer } from '../src/gfx/renderer.js';
import { loadFonts } from '../src/gfx/text.js';
import { palette, SLOT_SYMBOLS, playerColor } from '../src/gfx/palette.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const shape = renderer.shape;
const text = renderer.text;

const margin = 48;
const gap = 32;
const innerWidth = renderer.width - margin * 2;

/**
 * Draw a single static frame showing the palette, slots, text and shapes.
 * @returns {void}
 */
function drawFrame() {
  renderer.begin();

  text('Graphics check', margin, margin, {
    font: 'display',
    size: 56,
    baseline: 'top',
  });

  const tokens = Object.keys(palette);
  const columns = 10;
  const swatchWidth = (innerWidth - (columns - 1) * gap) / columns;
  const swatchHeight = 36;
  const swatchLabelHeight = 20;
  const swatchRowHeight = swatchHeight + 4 + swatchLabelHeight;
  const swatchTop = margin + 56 + gap;
  tokens.forEach((token, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = margin + column * (swatchWidth + gap);
    const y = swatchTop + row * (swatchRowHeight + gap);
    shape.roundRect(x, y, swatchWidth, swatchHeight, 8, {
      fill: palette[token],
      outline: palette.ink,
      width: 3,
    });
    text(token, x + swatchWidth / 2, y + swatchHeight + 4, {
      size: 20,
      align: 'center',
      baseline: 'top',
    });
  });

  const slotTop = swatchTop + swatchRowHeight * 3 + gap * 2 + gap;
  const slotColumns = 8;
  const slotCellWidth = (innerWidth - (slotColumns - 1) * gap) / slotColumns;
  const slotRadius = 30;
  SLOT_SYMBOLS.forEach((symbol, slot) => {
    const centerX = margin + slot * (slotCellWidth + gap) + slotCellWidth / 2;
    shape.circle(centerX, slotTop + slotRadius, slotRadius, {
      fill: playerColor(slot),
    });
    text(symbol, centerX, slotTop + slotRadius * 2 + 4, {
      size: 20,
      align: 'center',
      baseline: 'top',
    });
  });

  const textTop = slotTop + slotRadius * 2 + 4 + 20 + gap;
  const chaosWidth = text.measure('Chaos Golf', { font: 'display', size: 96 });
  text('Chaos Golf', margin, textTop, {
    font: 'display',
    size: 96,
    baseline: 'top',
  });
  text('1st', margin + chaosWidth + gap, textTop, {
    font: 'display',
    size: 72,
    baseline: 'top',
  });

  const roundTop = textTop + 96 + gap;
  const roundWidth = text.measure('Round 3 of 8', { font: 'display', size: 56 });
  text('Round 3 of 8', margin, roundTop, {
    font: 'display',
    size: 56,
    baseline: 'top',
  });
  text('Outlined text', margin + roundWidth + gap, roundTop, {
    font: 'display',
    size: 56,
    baseline: 'top',
    color: palette.accent,
    outline: { color: palette.ink, width: 8 },
  });

  const bodyTop = roundTop + 56 + gap;
  text('Good games start with snacks and end with rematches.', margin, bodyTop, {
    size: 32,
    baseline: 'top',
  });

  const smallTop = bodyTop + 32 + gap;
  text('Press Space to jump, then dash through the closing door.', margin, smallTop, {
    size: 24,
    baseline: 'top',
  });

  const shapesTop = smallTop + 24 + gap;
  let shapeX = margin;
  shape.circle(shapeX + 28, shapesTop + 28, 28, { fill: palette.accent });
  shapeX += 56 + gap;
  shape.circle(shapeX + 28, shapesTop + 28, 28, {
    fill: palette.grass,
    outline: null,
  });
  shapeX += 56 + gap;
  shape.rect(shapeX, shapesTop + 6, 120, 44, { fill: palette.water });
  shapeX += 120 + gap;
  shape.rect(shapeX, shapesTop + 6, 120, 44, {
    fill: palette.danger,
    outline: null,
  });
  shapeX += 120 + gap;
  shape.roundRect(shapeX, shapesTop + 6, 120, 44, 12, { fill: palette.sand });
  shapeX += 120 + gap;
  shape.roundRect(shapeX, shapesTop + 6, 120, 44, 12, {
    fill: palette.stone,
    outline: null,
  });
  shapeX += 120 + gap;
  shape.polygon([
    { x: shapeX + 40, y: shapesTop },
    { x: shapeX + 80, y: shapesTop + 28 },
    { x: shapeX + 40, y: shapesTop + 56 },
    { x: shapeX, y: shapesTop + 28 },
  ], { fill: palette.lava });
  shapeX += 80 + gap;
  shape.polygon([
    { x: shapeX + 40, y: shapesTop },
    { x: shapeX + 80, y: shapesTop + 28 },
    { x: shapeX + 40, y: shapesTop + 56 },
    { x: shapeX, y: shapesTop + 28 },
  ], { fill: palette.ice, outline: null });
  shapeX += 80 + gap;
  shape.line([
    { x: shapeX, y: shapesTop + 28 },
    { x: shapeX + 40, y: shapesTop + 8 },
    { x: shapeX + 80, y: shapesTop + 48 },
    { x: shapeX + 120, y: shapesTop + 28 },
  ], { outline: palette.success });

  const rampTop = shapesTop + 56 + gap;
  const rampHeight = 24;
  const rampSteps = 5;
  const rampWidth = (innerWidth - (rampSteps - 1) * gap) / rampSteps;
  const rampAmounts = [0, 0.2, 0.4, 0.6, 0.8];
  rampAmounts.forEach((amount, index) => {
    const x = margin + index * (rampWidth + gap);
    shape.rect(x, rampTop, rampWidth, rampHeight, {
      fill: renderer.shade(palette.grass, amount),
      outline: null,
    });
    shape.rect(x, rampTop + rampHeight + gap, rampWidth, rampHeight, {
      fill: renderer.tint(palette.grass, amount),
      outline: null,
    });
  });

  renderer.end();
}

window.addEventListener('resize', drawFrame);
loadFonts().then(drawFrame);

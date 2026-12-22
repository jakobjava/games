import {
  alpha, mix, palette, shade, tint,
} from '../../src/gfx/palette.js';
import { drawSceneryModel } from '../../src/gfx/props/index.js';

/**
 * Draw the lobby thumbnail: a happy hole in the middle of a town, with
 * dinner tipping in from all sides.
 * @param {object} r - The thumbnail drawing kit (480x270).
 * @returns {void}
 */
export function drawThumb(r) {
  const road = mix(palette.stone, palette.surface2, 0.58);
  r.shape.rect(0, 0, 480, 270, { fill: road, outline: null, width: 0 });
  for (const [x, y, w, h] of [[-10, -10, 150, 92], [340, -10, 150, 92], [-10, 206, 130, 80], [360, 206, 130, 80]]) {
    r.shape.roundRect(x, y, w, h, 10, { fill: tint(palette.stone, 0.4), outline: null, width: 0 });
    r.shape.roundRect(x + 8, y + 8, w - 16, h - 16, 6, { fill: palette.grass, outline: null, width: 0 });
  }
  for (let i = 0; i < 5; i += 1) {
    r.shape.rect(158 + i * 36, 32, 20, 6, { fill: alpha(palette.text, 0.6), outline: null, width: 0 });
  }
  drawSceneryModel(r, 'house', 66, 72, { size: 98 });
  drawSceneryModel(r, 'tower', 424, 76, { size: 118 });
  drawSceneryModel(r, 'pine', 24, 262, { size: 62 });
  drawSceneryModel(r, 'tree', 92, 258, { size: 60 });
  drawSceneryModel(r, 'tree', 446, 262, { size: 62, variant: 1 });

  // The hole: rim, banded shaft, dark bottom.
  const [cx, cy] = [240, 176];
  const oval = (rx, ry, y, fill) => {
    const points = Array.from({ length: 40 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 2;
      return { x: cx + Math.cos(angle) * rx, y: y + Math.sin(angle) * ry };
    });
    r.shape.polygon(points, { fill, outline: null, width: 0 });
  };
  oval(118, 80, cy, palette.ink);
  oval(114, 76, cy, tint(palette.p6, 0.12));
  oval(102, 66, cy, palette.ink);
  for (let band = 0; band < 5; band += 1) {
    oval(99 - band * 4, 63 - band * 4.6, cy + band * 5.4, mix(shade(palette.p6, 0.22), palette.void, band / 4));
  }
  r.avatar(cx, cy - 6, { player: { slot: 6, team: null }, expression: 'happy', scale: 0.78 });
  drawSceneryModel(r, 'car', cx - 62, cy + 22, { size: 74, angle: 0.62, shadow: false });
  drawSceneryModel(r, 'cone', cx + 6, cy + 52, { size: 30, angle: -0.5, shadow: false });
  drawSceneryModel(r, 'snackCart', cx + 74, cy + 16, { size: 66, angle: -0.5, shadow: false });
  drawSceneryModel(r, 'duck', 148, 246, { size: 32 });
  drawSceneryModel(r, 'hydrant', 344, 238, { size: 36 });
  drawSceneryModel(r, 'taxi', 318, 66, { size: 62, yaw: -1.2 });
}

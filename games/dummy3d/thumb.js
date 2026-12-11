import { palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Draw one chunky 3D-style cube in dimetric projection.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} cx - The cube centre x.
 * @param {number} cy - The cube centre y.
 * @param {number} size - The cube edge size.
 * @param {string} color - The main face colour.
 * @returns {void}
 */
function cube(r, cx, cy, size, color) {
  const s = size;
  const dx = s * 0.55;
  const dy = -s * 0.38;
  const top = [
    { x: cx - s / 2, y: cy - s / 2 + dy }, { x: cx + s / 2, y: cy - s / 2 + dy },
    { x: cx + s / 2 + dx, y: cy - s / 2 }, { x: cx - s / 2 + dx, y: cy - s / 2 },
  ];
  const right = [
    { x: cx + s / 2, y: cy - s / 2 + dy }, { x: cx + s / 2 + dx, y: cy - s / 2 },
    { x: cx + s / 2 + dx, y: cy + s / 2 }, { x: cx + s / 2, y: cy + s / 2 + dy },
  ];
  const front = [
    { x: cx - s / 2, y: cy - s / 2 + dy }, { x: cx + s / 2, y: cy - s / 2 + dy },
    { x: cx + s / 2, y: cy + s / 2 + dy }, { x: cx - s / 2, y: cy + s / 2 + dy },
  ];
  r.shape.polygon(front, { fill: color, outline: palette.ink, width: 4 });
  r.shape.polygon(right, { fill: shade(color, 0.3), outline: palette.ink, width: 4 });
  r.shape.polygon(top, { fill: tint(color, 0.3), outline: palette.ink, width: 4 });
}

/**
 * Draw the plain Dummy 3D thumbnail: chunky cubes and a bean behind them.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: tint(palette.ice, 0.2), outline: null, width: 0 });
  r.shape.rect(0, 196, 480, 74, { fill: palette.stone, outline: null, width: 0 });
  cube(r, 128, 186, 86, palette.water);
  cube(r, 238, 196, 70, palette.lava);
  cube(r, 342, 184, 96, palette.grass);
  r.shadow(238, 232, 40);
  r.avatar(238, 150, {
    player: { slot: 6, team: null },
    mode: 'ffa',
    expression: 'happy',
    scale: 0.9,
    blink: false,
    time: 0,
  });
}

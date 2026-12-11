import { palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Points of a rectangle rotated slightly around its centre.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} width - The rectangle width.
 * @param {number} height - The rectangle height.
 * @param {number} angle - The rotation in radians.
 * @returns {Array<{x: number, y: number}>} The corner points.
 */
function tiltedRect(cx, cy, width, height, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
    x: cx + (sx * width * cos - sy * height * sin) / 2,
    y: cy + (sx * width * sin + sy * height * cos) / 2,
  }));
}

/**
 * Points of a half-disc (builder's hard hat dome) over a centre point.
 * @param {number} cx - The centre x.
 * @param {number} cy - The flat edge y.
 * @param {number} radius - The dome radius.
 * @returns {Array<{x: number, y: number}>} The dome points.
 */
function domePoints(cx, cy, radius) {
  const points = [];
  for (let index = 0; index <= 10; index += 1) {
    const angle = Math.PI - (index * Math.PI) / 10;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy - Math.sin(angle) * radius * 0.72 });
  }
  return points;
}

/**
 * Draw the Junk Tower thumbnail: a wobbly stack of junk under a crane
 * jib, with a watermelon on the hook and a builder bean below.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Workshop backdrop and floor.
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  r.shape.rect(0, 228, 480, 42, { fill: palette.surface, outline: null, width: 0 });
  r.shape.rect(0, 228, 480, 8, { fill: shade(palette.surface, 0.3), outline: null, width: 0 });

  // The crane: mast on the left, jib across the top, tie bar.
  r.shape.rect(26, 34, 18, 196, { fill: palette.accent, outline: palette.ink, width: 4 });
  for (let rung = 0; rung < 5; rung += 1) {
    r.shape.line(
      [{ x: 28, y: 66 + rung * 36 }, { x: 42, y: 84 + rung * 36 }],
      { outline: palette.ink, width: 3 },
    );
  }
  r.shape.rect(18, 22, 446, 20, { fill: palette.accent, outline: palette.ink, width: 4 });
  r.shape.line([{ x: 35, y: 28 }, { x: 452, y: 38 }], {
    outline: palette.ink, width: 3.5,
  });
  r.shape.polygon(
    [{ x: 18, y: 22 }, { x: 58, y: 22 }, { x: 38, y: 4 }],
    { fill: palette.danger, outline: palette.ink, width: 3 },
  );

  // Building platform the tower stands on.
  r.shape.roundRect(140, 214, 210, 17, 6, {
    fill: palette.stone, outline: palette.ink, width: 3.5,
  });

  // The wobbly junk tower: crate, plank, book, brick, cone.
  r.shape.polygon(tiltedRect(245, 199, 140, 34, 0.02), {
    fill: palette.wood, outline: palette.ink, width: 4,
  });
  r.shape.line([{ x: 185, y: 190 }, { x: 305, y: 208 }], {
    outline: palette.ink, width: 3, alpha: 0.7,
  });
  r.shape.line([{ x: 305, y: 190 }, { x: 185, y: 208 }], {
    outline: palette.ink, width: 3, alpha: 0.7,
  });
  r.shape.polygon(tiltedRect(235, 176, 115, 20, -0.07), {
    fill: palette.sand, outline: palette.ink, width: 3.5,
  });
  r.shape.polygon(tiltedRect(255, 153, 92, 32, 0.1), {
    fill: palette.danger, outline: palette.ink, width: 4,
  });
  r.shape.polygon(tiltedRect(255, 153, 74, 19, 0.1), {
    fill: palette.text, outline: null, width: 0,
  });
  r.shape.polygon(tiltedRect(248, 131, 78, 22, -0.05), {
    fill: palette.stone, outline: palette.ink, width: 3.5,
  });
  // Traffic cone balanced on top, leaning with the stack.
  r.shape.polygon(
    [{ x: 230, y: 124 }, { x: 268, y: 122 }, { x: 255, y: 88 }],
    { fill: palette.lava, outline: palette.ink, width: 3.5 },
  );
  r.shape.line([{ x: 239, y: 110 }, { x: 261, y: 109 }], {
    outline: palette.text, width: 5,
  });
  r.shape.rect(222, 120, 54, 9, { fill: palette.lava, outline: palette.ink, width: 2.5 });
  // Wobble arcs either side of the top of the tower.
  for (const side of [1, -1]) {
    r.shape.line([
      { x: 250 + side * 52, y: 100 },
      { x: 250 + side * 63, y: 116 },
      { x: 250 + side * 58, y: 134 },
    ], { outline: palette.accent, width: 4.5 });
  }

  // Trolley, cable and the watermelon about to be dropped.
  r.shape.roundRect(296, 40, 38, 20, 6, {
    fill: palette.surface2, outline: palette.ink, width: 3.5,
  });
  r.shape.line([{ x: 315, y: 60 }, { x: 315, y: 96 }], {
    outline: palette.sand, width: 5,
  });
  for (const x of [298, 332]) {
    r.shape.line([{ x, y: 100 }, { x, y: 118 }], {
      outline: palette.textMuted, width: 3, alpha: 0.75,
    });
  }
  r.shape.circle(315, 120, 28, {
    fill: shade(palette.grass, 0.35), outline: palette.ink, width: 4,
  });
  for (const offset of [-13, 0, 13]) {
    r.shape.line([
      { x: 315 + offset, y: 98 },
      { x: 315 + offset * 1.25, y: 120 },
      { x: 315 + offset, y: 142 },
    ], { outline: shade(palette.grass, 0.55), width: 4 });
  }
  r.shape.circle(306, 108, 6, {
    fill: tint(palette.ink, 0.35), outline: null, width: 0, alpha: 0.9,
  });

   // The builder bean in a hard hat, looking up at the stack.
  r.shadow(388, 232, 34);
  r.avatar(388, 228, {
    player: { slot: 4, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: -2.5,
    scale: 0.95,
    blink: false,
    time: 0,
  });
  r.shape.polygon(domePoints(388, 156, 34), {
    fill: palette.accent, outline: palette.ink, width: 4,
  });
  r.shape.roundRect(348, 150, 80, 11, 5, {
    fill: palette.accent, outline: palette.ink, width: 3.5,
  });
}

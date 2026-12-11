import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Points of a pointy-top hexagon centred on a point.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} radius - The centre-to-corner radius.
 * @returns {Array<{x: number, y: number}>} The hexagon points.
 */
function hexPoints(cx, cy, radius) {
  const points = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = (Math.PI / 180) * (60 * index - 90);
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return points;
}

/**
 * Points of a starburst centred on a point.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The outer radius.
 * @returns {Array<{x: number, y: number}>} The burst points.
 */
function burstPoints(x, y, radius) {
  const points = [];
  for (let index = 0; index < 16; index += 1) {
    const angle = (index * Math.PI) / 8 - Math.PI / 2;
    const reach = index % 2 === 0 ? radius : radius * 0.45;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Draw one island hex tile, optionally cracked.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} radius - The tile radius.
 * @param {string} fill - The tile fill colour.
 * @param {boolean} cracked - Whether to draw crack lines.
 * @returns {void}
 */
function hexTile(r, cx, cy, radius, fill, cracked) {
  r.shape.polygon(hexPoints(cx, cy, radius), {
    fill, outline: palette.ink, width: 3.5,
  });
  if (!cracked) return;
  r.shape.line(
    [{ x: cx - radius * 0.4, y: cy - radius * 0.5 }, { x: cx + 2, y: cy }, { x: cx - radius * 0.25, y: cy + radius * 0.55 }],
    { outline: palette.ink, width: 3 },
  );
  r.shape.line(
    [{ x: cx + 2, y: cy }, { x: cx + radius * 0.45, y: cy + radius * 0.3 }],
    { outline: palette.ink, width: 3 },
  );
}

/**
 * Draw the Brawl Ring thumbnail: a bean punching a dizzy rival off the
 * crumbling edge of a floating hex island.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Night sky with soft clouds below the floating island.
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  for (const [x, y, radius] of [[52, 42, 26], [430, 54, 32], [392, 40, 20], [96, 28, 16]]) {
    r.shape.circle(x, y, radius, {
      fill: alpha(palette.surface2, 0.55), outline: null, width: 0,
    });
  }
  for (const [x, y] of [[150, 250], [230, 258], [330, 248], [420, 256], [70, 238]]) {
    r.shape.circle(x, y, 22, {
      fill: alpha(palette.surface2, 0.7), outline: null, width: 0,
    });
    r.shape.circle(x + 24, y + 4, 17, {
      fill: alpha(palette.surface2, 0.7), outline: null, width: 0,
    });
  }

  // The hex island: a back row, the main row, and a falling tile.
  const mainY = 196;
  const radius = 34;
  hexTile(r, 84, mainY - radius * 1.5, radius, shade(palette.grass, 0.15), false);
  hexTile(r, 144, mainY - radius * 1.5, radius, tint(palette.grass, 0.1), false);
  hexTile(r, 324, mainY - radius * 1.5, radius, shade(palette.grass, 0.15), false);
  hexTile(r, 384, mainY - radius * 1.5, radius, shade(palette.grass, 0.25), false);
  for (let index = 0; index < 6; index += 1) {
    const cx = 72 + index * 60;
    const cracked = index >= 4;
    hexTile(r, cx, mainY, radius, cracked ? palette.stone : palette.grass, cracked);
  }
  // The tile that just fell away, with motion lines above it.
  hexTile(r, 392, 238, radius * 0.72, palette.stone, true);
  for (const x of [372, 392, 412]) {
    r.shape.line([{ x, y: 218 }, { x, y: 232 }], {
      outline: palette.textMuted, width: 3, alpha: 0.8,
    });
  }

  // Ground shadows on the top row.
  r.shadow(120, mainY - 14, 36);
  r.shadow(262, mainY - 16, 36);
  r.shadow(368, mainY - 16, 32);

  // The puncher, glove first.
  r.avatar(122, mainY - 18, {
    player: { slot: 0, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: 0.1,
    scale: 1.02,
    squash: 0.12,
    blink: false,
    time: 0,
  });
  r.shape.line([{ x: 148, y: 138 }, { x: 192, y: 126 }], {
    outline: palette.ink, width: 9,
  });
  r.shape.circle(204, 124, 18, { fill: palette.text, outline: palette.ink, width: 4 });
  r.shape.circle(204, 124, 10, {
    fill: palette.danger, outline: palette.ink, width: 3,
  });
  r.shape.line([{ x: 172, y: 116 }, { x: 190, y: 112 }], {
    outline: palette.text, width: 4, alpha: 0.85,
  });

  // Impact burst between glove and victim.
  r.shape.polygon(burstPoints(232, 122, 24), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });

  // The victim, tipping off the cracked edge.
  r.avatar(262, mainY - 22, {
    player: { slot: 1, team: null },
    mode: 'ffa',
    expression: 'dizzy',
    facing: -0.7,
    tilt: 0.38,
    scale: 1.0,
    blink: false,
    time: 0,
  });
  // Damage tag: the higher the number, the bigger the launch.
  r.shape.roundRect(238, 58, 70, 34, 12, {
    fill: alpha(palette.ink, 0.82), outline: palette.accent, width: 3,
  });
  r.text('86%', 273, 76, {
    size: 22, weight: 800, align: 'center', baseline: 'middle', color: palette.accent,
  });

  // A third bean watching the launch from further along the row.
  r.avatar(368, mainY - 20, {
    player: { slot: 3, team: null },
    mode: 'ffa',
    expression: 'hurt',
    facing: Math.PI - 0.2,
    scale: 0.95,
    blink: false,
    time: 0,
  });
  // Launch motion lines trailing the victim.
  for (const [x1, y1, x2, y2] of [[296, 128, 322, 118], [300, 146, 328, 140], [298, 164, 322, 162]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 3.5, alpha: 0.7,
    });
  }
}

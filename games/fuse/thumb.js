import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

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
    const reach = index % 2 === 0 ? radius : radius * 0.42;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Draw the Hot Fuse thumbnail: a panicking bean clutching a lit bomb
 * while the others scatter across the arena.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Arena floor seen from above, with round pillars.
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  r.shape.roundRect(18, 26, 444, 222, 60, {
    fill: shade(palette.grass, 0.45), outline: palette.ink, width: 4,
  });
  r.shape.roundRect(40, 48, 400, 200, 48, {
    fill: shade(palette.grass, 0.3), outline: null, width: 0,
  });
  for (const [x, y] of [[76, 74], [404, 74], [76, 204], [404, 204]]) {
    r.shape.circle(x, y, 24, {
      fill: palette.stone, outline: palette.ink, width: 4,
    });
    r.shape.circle(x, y, 12, {
      fill: tint(palette.stone, 0.25), outline: palette.ink, width: 3,
    });
  }

  // Ground shadows.
  r.shadow(228, 222, 46);
  r.shadow(92, 216, 34);
  r.shadow(396, 220, 34);

  // The fleeing beans either side.
  r.avatar(94, 210, {
    player: { slot: 0, team: null },
    mode: 'ffa',
    expression: 'normal',
    facing: Math.PI,
    scale: 0.85,
    blink: false,
    time: 0,
  });
  r.avatar(394, 214, {
    player: { slot: 1, team: null },
    mode: 'ffa',
    expression: 'normal',
    facing: 0,
    scale: 0.85,
    blink: false,
    time: 0,
  });
  for (const [x1, y1, x2, y2] of [
    [140, 176, 168, 172], [138, 194, 166, 192],
    [344, 180, 316, 176], [346, 198, 318, 196],
  ]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.ink, width: 4, alpha: 0.6,
    });
  }

  // The carrier in the middle, sprinting with light, fast feet.
  r.avatar(228, 216, {
    player: { slot: 2, team: null },
    mode: 'ffa',
    expression: 'hurt',
    facing: 1.1,
    scale: 1.12,
    squash: 0.18,
    blink: false,
    time: 0,
  });

  // Danger dashes circling the bomb area.
  for (let index = 0; index < 10; index += 1) {
    const angle = (index * Math.PI) / 5;
    const x = 290 + Math.cos(angle) * 58;
    const y = 116 + Math.sin(angle) * 54;
    r.shape.circle(x, y, 5, {
      fill: palette.danger, outline: null, width: 0, alpha: 0.9,
    });
  }

  // The bomb itself, big and black against the carrier's side.
  r.shape.circle(290, 120, 37, {
    fill: palette.void, outline: palette.text, width: 4,
  });
  r.shape.circle(276, 106, 9, {
    fill: alpha(palette.text, 0.85), outline: null, width: 0,
  });
  r.shape.roundRect(276, 80, 28, 16, 5, {
    fill: palette.stone, outline: palette.ink, width: 3.5,
  });
  // The curling fuse, lit at the tip.
  r.shape.line([
    { x: 290, y: 80 }, { x: 296, y: 64 }, { x: 314, y: 56 },
    { x: 330, y: 62 }, { x: 338, y: 54 },
  ], { outline: palette.sand, width: 4.5 });
  r.shape.polygon(burstPoints(344, 52, 17), {
    fill: palette.lava, outline: palette.ink, width: 3,
  });
  r.shape.polygon(burstPoints(344, 52, 9), {
    fill: palette.accent, outline: null, width: 0,
  });
  for (const [x1, y1, x2, y2] of [[358, 40, 368, 32], [360, 60, 372, 58], [336, 34, 340, 24]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.accent, width: 3.5,
    });
  }
  // Sweat drops flying off the carrier.
  for (const [x, y] of [[188, 112], [176, 138], [264, 96]]) {
    r.shape.circle(x, y, 6, {
      fill: palette.water, outline: palette.ink, width: 2.5,
    });
  }
}

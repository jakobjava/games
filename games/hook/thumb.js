// Hook Rush thumbnail: a racer stretches through the front of a
// swing toward the lit ring, a rival flies in behind, and a third
// bounces off a checkpoint island below. Jungle Vines scene.

import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Draw one support line and ring for the thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Ring centre x.
 * @param {number} y - Ring centre y.
 * @param {boolean} lit - Whether the ring is the lit target.
 * @returns {void}
 */
function thumbRing(r, x, y, lit) {
  r.shape.line([
    { x, y: y - 18 },
    { x, y: 0 },
  ], { outline: palette.ink, width: 4, alpha: 0.55 });
  if (lit) {
    r.shape.circle(x, y, 34, {
      fill: alpha(palette.accent, 0.22), outline: null, width: 0,
    });
  }
  r.shape.circle(x, y, 22, {
    fill: palette.surface2,
    outline: lit ? palette.accent : palette.ink,
    width: lit ? 6 : 4,
  });
  r.shape.circle(x, y, 11, {
    fill: tint(palette.water, 0.5), outline: palette.ink, width: 3,
  });
  if (lit) {
    r.shape.circle(x, y, 6, { fill: palette.accent, outline: palette.ink, width: 2 });
  }
}

/**
 * Draw the Hook Rush thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Sky bands and sun.
  r.shape.rect(0, 0, 480, 270, { fill: tint(palette.water, 0.5), outline: null, width: 0 });
  r.shape.circle(402, 52, 52, {
    fill: alpha(palette.accent, 0.25), outline: null, width: 0,
  });
  r.shape.circle(402, 52, 32, {
    fill: alpha(palette.accent, 0.92), outline: null, width: 0,
  });
  // Far hills and mid canopy.
  for (const [x, y, radius] of [[30, 252, 96], [170, 266, 120], [330, 250, 104], [470, 262, 92]]) {
    r.shape.circle(x, y, radius, { fill: shade(palette.grass, 0.3), outline: null, width: 0 });
  }
  for (const [x, y, radius] of [[80, 266, 70], [250, 276, 84], [420, 268, 66]]) {
    r.shape.circle(x, y, radius, { fill: shade(palette.grass, 0.08), outline: null, width: 0 });
  }
  // Hanging vines.
  for (const [x, length] of [[58, 74], [206, 96], [352, 66]]) {
    r.shape.line([
      { x, y: 0 },
      { x: x + 8, y: length },
    ], { outline: shade(palette.grass, 0.25), width: 4, alpha: 0.8 });
    r.shape.circle(x + 8, length + 4, 13, {
      fill: shade(palette.grass, 0.12), outline: null, width: 0, alpha: 0.9,
    });
  }
  // The pool along the bottom.
  r.shape.rect(0, 248, 480, 22, { fill: palette.water, outline: null, width: 0 });
  r.shape.line([
    { x: 0, y: 248 },
    { x: 480, y: 248 },
  ], { outline: alpha(palette.ice, 0.8), width: 3 });

  // Rings: one passed, the hero's lit target, one ahead.
  thumbRing(r, 84, 58, false);
  thumbRing(r, 292, 44, true);
  thumbRing(r, 438, 70, false);

  // Hero racer at the front of the swing, rope to the lit ring.
  r.shape.line([{ x: 292, y: 44 }, { x: 348, y: 138 }], {
    outline: palette.ink, width: 6,
  });
  for (const [x1, y1, x2, y2] of [[238, 128, 288, 112], [232, 154, 284, 144], [248, 180, 294, 176]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 4, alpha: 0.8,
    });
  }
  r.avatar(360, 186, {
    player: { slot: 0, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: 0.55,
    scale: 1.08,
    squash: -0.22,
    tilt: 0.3,
    blink: false,
    time: 0,
  });
  r.shape.circle(372, 150, 10, {
    fill: palette.p0, outline: palette.ink, width: 3,
  });

  // Rival flying in toward the far ring.
  r.avatar(424, 128, {
    player: { slot: 1, team: null },
    mode: 'ffa',
    expression: 'happy',
    facing: 0.8,
    scale: 0.9,
    squash: -0.12,
    tilt: 0.28,
    blink: false,
    time: 0,
  });
  for (const [x1, y1, x2, y2] of [[352, 104, 386, 94], [350, 124, 388, 118]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 3.5, alpha: 0.7,
    });
  }

  // Third racer bouncing off a checkpoint island at the bottom left,
  // jump pad chevrons launched.
  r.shape.roundRect(18, 218, 150, 26, 10, {
    fill: shade(palette.grass, 0.2), outline: palette.ink, width: 4,
  });
  r.shape.roundRect(24, 205, 86, 18, 8, {
    fill: palette.props.movement, outline: palette.ink, width: 3,
  });
  r.avatar(66, 204, {
    player: { slot: 3, team: null },
    mode: 'ffa',
    expression: 'happy',
    facing: 0.7,
    scale: 0.85,
    squash: -0.18,
    tilt: 0.18,
    blink: false,
    time: 0,
  });
}

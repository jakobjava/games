// Placeholder Hook Rush thumbnail (part A): one racer swinging on a
// rope between two rings over a bright sky. Part B draws the real one.

import { alpha, palette, tint } from '../../src/gfx/palette.js';

/**
 * Draw the Hook Rush placeholder thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: tint(palette.water, 0.3), outline: null, width: 0 });
  for (const [x, y, radius] of [[60, 60, 26], [420, 44, 34], [360, 76, 18]]) {
    r.shape.circle(x, y, radius, {
      fill: alpha(palette.text, 0.5), outline: null, width: 0,
    });
  }
  // Distant green hills along the bottom.
  for (const [x, y, radius] of [[40, 280, 90], [200, 292, 110], [370, 278, 96], [480, 288, 80]]) {
    r.shape.circle(x, y, radius, { fill: palette.grass, outline: null, width: 0 });
  }

  // Two anchor rings and the rope between the swinging racer and one.
  const rings = [{ x: 96, y: 54 }, { x: 300, y: 42 }, { x: 452, y: 66 }];
  for (const ring of rings) {
    r.shape.circle(ring.x, ring.y, 21, {
      fill: palette.surface2, outline: palette.ink, width: 4,
    });
    r.shape.circle(ring.x, ring.y, 9, {
      fill: palette.accent, outline: palette.ink, width: 3,
    });
    r.shape.line([
      { x: ring.x, y: ring.y - 20 },
      { x: ring.x, y: 0 },
    ], { outline: palette.ink, width: 5 });
  }

  // The swinging racer, front of the arc, rope to the middle ring.
  r.shape.line([{ x: 300, y: 42 }, { x: 356, y: 150 }], {
    outline: palette.ink, width: 6,
  });
  r.shape.line([{ x: 356, y: 150 }, { x: 368, y: 158 }], {
    outline: palette.accent, width: 10,
  });
  r.avatar(366, 196, {
    player: { slot: 0, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: 0.5,
    scale: 1.05,
    squash: -0.14,
    tilt: 0.22,
    blink: false,
    time: 0,
  });
  // Speed lines trailing the swing.
  for (const [x1, y1, x2, y2] of [[250, 132, 292, 118], [246, 156, 292, 148], [262, 180, 302, 176]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 4, alpha: 0.85,
    });
  }

  // A second racer flying toward the far ring.
  r.shape.line([{ x: 452, y: 66 }, { x: 432, y: 108 }], {
    outline: palette.ink, width: 5,
  });
  r.avatar(430, 142, {
    player: { slot: 1, team: null },
    mode: 'ffa',
    expression: 'happy',
    facing: 0.85,
    scale: 0.92,
    squash: -0.1,
    tilt: 0.3,
    blink: false,
    time: 0,
  });

  // The lit next ring gets a star burst.
  r.shape.circle(452, 66, 30, {
    fill: null, outline: palette.accent, width: 5, alpha: 0.9,
  });
  r.text('Swing!', 240, 244, {
    size: 30, font: 'display', weight: 700, align: 'center', baseline: 'middle',
    color: palette.accent,
    outline: { color: palette.ink, width: 7 },
  });
}

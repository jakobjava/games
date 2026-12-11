import { palette, tint } from '../../src/gfx/palette.js';

/**
 * Draw the plain Dummy thumbnail: a happy bean among coins.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.surface2, outline: null, width: 0 });
  r.shape.rect(0, 204, 480, 66, {
    fill: palette.surface, outline: null, width: 0,
  });
  for (const [x, y, radius] of [[84, 96, 24], [150, 72, 18], [356, 84, 22], [404, 116, 16]]) {
    r.shape.circle(x, y, radius, {
      fill: palette.accent, outline: palette.ink, width: 4,
    });
    r.shape.circle(x, y, radius * 0.5, {
      fill: tint(palette.accent, 0.3), outline: palette.ink, width: 2.5,
    });
  }
  r.shadow(240, 216, 46);
  r.avatar(240, 208, {
    player: { slot: 4, team: null },
    mode: 'ffa',
    expression: 'happy',
    scale: 1.2,
    blink: false,
    time: 0,
  });
}

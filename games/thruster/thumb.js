import { alpha, palette, shade } from '../../src/gfx/palette.js';

/**
 * Draw one placeholder rocket ship for the thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} angle - Tilt in radians.
 * @param {string} color - The ship colour token value.
 * @returns {void}
 */
function rocket(r, x, y, angle, color) {
  r.ctx.save();
  r.ctx.translate(x, y);
  r.ctx.rotate(angle);
  r.shape.polygon([
    { x: 30, y: 0 }, { x: -16, y: -14 }, { x: -23, y: 0 }, { x: -16, y: 14 },
  ], { fill: color, outline: palette.ink, width: 3.5 });
  r.shape.circle(5, 0, 8, { fill: palette.text, outline: palette.ink, width: 2.5 });
  r.shape.polygon([
    { x: -22, y: -6 }, { x: -40, y: 0 }, { x: -22, y: 6 },
  ], { fill: palette.lava, outline: palette.ink, width: 2.5 });
  r.ctx.restore();
}

/**
 * Draw the Thruster Rush thumbnail: three rockets racing right through
 * asteroids, a boost strip and a wormhole, with the danger edge glowing.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });

  // Stars.
  for (const [x, y, rad] of [
    [40, 30, 2], [120, 70, 1.6], [210, 24, 2.2], [300, 52, 1.6],
    [390, 28, 2], [440, 90, 1.6], [80, 130, 1.8], [250, 110, 1.5],
    [350, 150, 2], [30, 210, 1.7], [180, 230, 2], [420, 200, 1.7],
  ]) {
    r.shape.circle(x, y, rad, { fill: palette.text, outline: null, width: 0 });
  }

  // A ringed planet in the corner.
  r.shape.circle(428, 46, 24, { fill: palette.props.travel, outline: palette.ink, width: 3 });
  r.shape.circle(420, 40, 7, { fill: alpha(palette.text, 0.5), outline: null, width: 0 });
  r.shape.line([{ x: 396, y: 52 }, { x: 460, y: 40 }], {
    outline: palette.accent, width: 4,
  });

  // Danger edge at the left.
  r.shape.rect(0, 0, 22, 270, {
    fill: alpha(palette.danger, 0.55), outline: null, width: 0,
  });

  // Asteroids.
  for (const [x, y, rad] of [[150, 180, 30], [255, 90, 38], [335, 205, 26], [95, 80, 20]]) {
    r.shape.circle(x, y, rad, {
      fill: shade(palette.stone, 0.15), outline: palette.ink, width: 3.5,
    });
    r.shape.circle(x - rad * 0.3, y - rad * 0.25, rad * 0.28, {
      fill: shade(palette.stone, 0.3), outline: null, width: 0,
    });
  }

  // Boost strip and wormhole.
  r.shape.rect(286, 118, 14, 84, {
    fill: palette.props.movement, outline: palette.ink, width: 3,
  });
  r.shape.circle(392, 140, 26, {
    fill: alpha(palette.props.travel, 0.5), outline: palette.props.travel, width: 4,
  });
  r.shape.circle(392, 140, 12, { fill: null, outline: palette.text, width: 3 });

  // Shield bubble.
  r.shape.circle(215, 165, 15, {
    fill: alpha(palette.success, 0.45), outline: palette.ink, width: 3,
  });

  // The racers.
  rocket(r, 118, 96, -0.18, palette.p0);
  rocket(r, 205, 140, 0.3, palette.p1);
  rocket(r, 300, 185, -0.05, palette.p3);
}

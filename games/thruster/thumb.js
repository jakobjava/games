import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Draw one faceted asteroid for the thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - The rock radius.
 * @param {number} seed - Shape seed.
 * @returns {void}
 */
function asteroid(r, x, y, radius, seed) {
  const points = [];
  for (let index = 0; index < 9; index += 1) {
    const wobble = Math.sin(seed * 13.7 + index * 2.39) * 0.16;
    const angle = (index / 9) * Math.PI * 2 + seed;
    const reach = radius * (0.86 + wobble);
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  r.shape.polygon(points, {
    fill: shade(palette.stone, 0.1), outline: palette.ink, width: 3.5,
  });
  r.shape.circle(x - radius * 0.3, y - radius * 0.18, radius * 0.2, {
    fill: alpha(shade(palette.stone, 0.3), 0.6), outline: null, width: 0,
  });
  r.shape.circle(x + radius * 0.32, y + radius * 0.28, radius * 0.13, {
    fill: alpha(shade(palette.stone, 0.3), 0.6), outline: null, width: 0,
  });
}

/**
 * Draw one thumbnail rocket with the pilot's face in the cockpit.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} angle - Tilt in radians.
 * @param {number} slot - The pilot slot.
 * @param {string} expression - The avatar expression.
 * @returns {void}
 */
function rocket(r, x, y, angle, slot, expression) {
  const color = palette[`p${slot}`];
  r.ctx.save();
  r.ctx.translate(x, y);
  r.ctx.rotate(angle);
  // Flame.
  r.shape.polygon([
    { x: -17, y: -5 }, { x: -38, y: 0 }, { x: -17, y: 5 },
  ], { fill: palette.lava, outline: palette.ink, width: 2.5 });
  r.shape.polygon([
    { x: -17, y: -2.5 }, { x: -29, y: 0 }, { x: -17, y: 2.5 },
  ], { fill: palette.accent, outline: null, width: 0 });
  // Fins and hull.
  r.shape.polygon([
    { x: -5, y: -7 }, { x: -19, y: -16 }, { x: -19, y: -3 },
  ], { fill: shade(color, 0.28), outline: palette.ink, width: 2.5 });
  r.shape.polygon([
    { x: -5, y: 7 }, { x: -19, y: 16 }, { x: -19, y: 3 },
  ], { fill: shade(color, 0.28), outline: palette.ink, width: 2.5 });
  r.shape.polygon([
    { x: 24, y: 0 }, { x: 11, y: -9 }, { x: -7, y: -10 },
    { x: -15, y: 0 }, { x: -7, y: 10 }, { x: 11, y: 9 },
  ], { fill: color, outline: palette.ink, width: 3.5 });
  // Cockpit with the pilot inside, under a glass shine.
  r.shape.circle(5, 0, 11, { fill: palette.ice, outline: palette.ink, width: 3 });
  r.avatar(5, 10, {
    player: { slot, team: null },
    mode: 'ffa',
    expression,
    facing: 0,
    scale: 0.22,
    blink: false,
    time: 0,
  });
  r.shape.circle(5, 0, 11, {
    fill: alpha(palette.ice, 0.25), outline: null, width: 0,
  });
  r.shape.circle(1, -5, 3, {
    fill: alpha(palette.text, 0.8), outline: null, width: 0,
  });
  r.ctx.restore();
}

/**
 * Draw the Thruster Rush thumbnail: three rockets with pilots racing
 * right through chunky asteroids, past a boost strip and a wormhole,
 * with a ringed planet and the danger edge glowing at the left.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.void, outline: null, width: 0 });

  // Nebula washes in soft violet and blue.
  for (const [x, y, rx, ry, color, amount] of [
    [130, 70, 150, 52, palette.props.travel, 0.16],
    [330, 190, 170, 60, palette.props.bounce, 0.13],
    [410, 60, 110, 42, palette.p5, 0.12],
  ]) {
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    r.ctx.fillStyle = alpha(color, amount);
    r.ctx.fill();
    r.ctx.restore();
  }

  // Stars.
  for (const [x, y, rad] of [
    [40, 30, 2], [120, 70, 1.6], [210, 24, 2.2], [300, 52, 1.6],
    [390, 28, 2], [440, 90, 1.6], [80, 130, 1.8], [250, 110, 1.5],
    [350, 150, 2], [30, 210, 1.7], [180, 230, 2], [420, 200, 1.7],
    [150, 160, 1.4], [270, 240, 1.8], [60, 250, 1.5],
  ]) {
    r.shape.circle(x, y, rad, { fill: palette.text, outline: null, width: 0 });
  }

  // A ringed planet in the corner.
  r.ctx.save();
  r.ctx.beginPath();
  r.ctx.ellipse(428, 46, 42, 13, -0.32, 0, Math.PI * 2);
  r.ctx.strokeStyle = alpha(palette.accent, 0.7);
  r.ctx.lineWidth = 4;
  r.ctx.stroke();
  r.ctx.restore();
  r.shape.circle(428, 46, 24, { fill: palette.props.travel, outline: palette.ink, width: 3 });
  r.shape.circle(420, 40, 7, { fill: alpha(tint(palette.props.travel, 0.4), 0.8), outline: null, width: 0 });
  r.shape.circle(436, 54, 5, { fill: alpha(shade(palette.props.travel, 0.25), 0.7), outline: null, width: 0 });

  // Danger edge at the left, in layered bands.
  r.shape.rect(0, 0, 26, 270, {
    fill: alpha(palette.danger, 0.5), outline: null, width: 0,
  });
  r.shape.rect(0, 0, 10, 270, {
    fill: alpha(palette.danger, 0.45), outline: null, width: 0,
  });

  // Chunky asteroids.
  asteroid(r, 150, 188, 30, 1.3);
  asteroid(r, 252, 88, 38, 2.7);
  asteroid(r, 338, 210, 25, 4.1);
  asteroid(r, 92, 78, 19, 5.9);

  // Boost strip with streaming chevrons.
  r.shape.rect(286, 116, 15, 88, {
    fill: shade(palette.props.movement, 0.14), outline: palette.ink, width: 3,
  });
  for (let index = 0; index < 3; index += 1) {
    const y = 132 + index * 26;
    r.shape.polygon([
      { x: 290, y }, { x: 297, y: y + 8 }, { x: 290, y: y + 16 },
    ], { fill: palette.text, outline: null, width: 0 });
  }

  // Wormhole swirl.
  r.shape.circle(394, 142, 26, {
    fill: shade(palette.props.travel, 0.28), outline: palette.ink, width: 3.5,
  });
  for (let arm = 0; arm < 3; arm += 1) {
    const start = arm * (Math.PI * 2 / 3) + 0.4;
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.arc(394, 142, 15, start, start + 1.7);
    r.ctx.strokeStyle = tint(palette.props.travel, 0.45);
    r.ctx.lineWidth = 4;
    r.ctx.lineCap = 'round';
    r.ctx.stroke();
    r.ctx.restore();
  }
  r.shape.circle(394, 142, 6, {
    fill: alpha(tint(palette.props.travel, 0.6), 0.9), outline: palette.ink, width: 2.5,
  });

  // Shield bubble.
  r.shape.circle(212, 168, 16, {
    fill: alpha(palette.success, 0.2), outline: palette.success, width: 3,
  });
  r.shape.polygon([
    { x: 212, y: 159 }, { x: 219, y: 163 }, { x: 219, y: 170 },
    { x: 212, y: 177 }, { x: 205, y: 170 }, { x: 205, y: 163 },
  ], { fill: palette.success, outline: palette.ink, width: 2.5 });

  // The racers, pilots aboard.
  rocket(r, 118, 94, -0.16, 0, 'determined');
  rocket(r, 206, 138, 0.28, 1, 'normal');
  rocket(r, 306, 186, -0.04, 3, 'happy');
}

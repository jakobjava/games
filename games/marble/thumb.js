import {
  alpha, palette, shade, tint,
} from '../../src/gfx/palette.js';

// Marble Run lobby thumbnail: glossy patterned marbles with their avatar
// passengers visible inside, racing down a sky track toward the finish
// arch. Drawn in the shared 480x270 thumbnail kit, fully deterministic.

/**
 * Points of an axis-aligned ellipse.
 * @param {number} cx - Centre x.
 * @param {number} cy - Centre y.
 * @param {number} rx - Horizontal radius.
 * @param {number} ry - Vertical radius.
 * @returns {Array<{x: number, y: number}>} Polygon points.
 */
function ellipsePoints(cx, cy, rx, ry) {
  const points = [];
  for (let index = 0; index < 20; index += 1) {
    const angle = (index / 20) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry });
  }
  return points;
}

/**
 * Track surface left/right edge x at a given y (perspective trapezoid).
 * @param {number} y - Y position between the far (118) and near (270) edges.
 * @returns {{left: number, right: number}} Edge x positions.
 */
function trackEdgesAt(y) {
  const frac = (y - 118) / 152;
  return { left: 190 - 230 * frac, right: 290 + 230 * frac };
}

/**
 * Draw one glossy marble with its passenger inside the shell.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Ball radius.
 * @param {number} slot - Player slot (colour and symbol).
 * @returns {void}
 */
function marble(r, x, y, radius, slot) {
  const color = palette[`p${slot}`];
  // Ground shadow.
  r.shape.polygon(ellipsePoints(x, y + radius * 0.92, radius * 0.95, radius * 0.26), {
    fill: alpha(palette.ink, 0.28), outline: null, width: 0,
  });
  // Passenger inside: feet near the ball's inner floor, face uppermost.
  r.avatar(x, y + radius * 0.78, {
    player: { slot, team: null },
    mode: 'ffa',
    expression: slot === 0 ? 'determined' : 'happy',
    scale: radius * 0.0135,
    blink: false,
    time: 0,
  });
  // Translucent shell over the passenger.
  r.shape.circle(x, y, radius, {
    fill: alpha(color, 0.5), outline: null, width: 0,
  });
  // Pattern bands clipped to the ball, turning with the roll.
  r.ctx.save();
  r.ctx.beginPath();
  r.ctx.arc(x, y, radius, 0, Math.PI * 2);
  r.ctx.clip();
  r.shape.polygon([
    { x: x - radius, y: y + radius * 0.55 },
    { x: x + radius * 0.15, y: y - radius },
    { x: x + radius * 0.7, y: y - radius },
    { x: x + radius * 0.4, y: y + radius * 0.4 },
    { x: x - radius * 0.2, y: y + radius },
    { x: x - radius, y: y + radius },
  ], { fill: alpha(shade(color, 0.3), 0.4), outline: null, width: 0 });
  r.shape.rect(x - radius, y - radius * 0.16, radius * 2, radius * 0.32, {
    fill: alpha(tint(color, 0.45), 0.55), outline: null, width: 0,
  });
  r.ctx.restore();
  // Glossy highlight and ink outline.
  r.shape.polygon(ellipsePoints(x - radius * 0.38, y - radius * 0.45, radius * 0.34, radius * 0.18), {
    fill: alpha(palette.text, 0.8), outline: null, width: 0,
  });
  r.shape.circle(x, y, radius, {
    fill: null, outline: palette.ink, width: Math.max(3, radius * 0.09),
  });
}

/**
 * Draw a small floating island with a tree.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Top surface y.
 * @param {number} size - Island scale.
 * @param {string} topToken - Island top colour token.
 * @returns {void}
 */
function island(r, x, y, size, topToken) {
  r.shape.polygon([
    { x: x - 30 * size, y },
    { x: x + 30 * size, y },
    { x: x + 6 * size, y: y + 34 * size },
  ], { fill: shade(palette.stone, 0.22), outline: palette.ink, width: 3 });
  r.shape.polygon(ellipsePoints(x, y, 34 * size, 9 * size), {
    fill: palette[topToken], outline: palette.ink, width: 3,
  });
  r.shape.line([{ x, y: y - 2 * size }, { x, y: y - 14 * size }], {
    outline: palette.wood, width: 3.5 * size,
  });
  r.shape.circle(x, y - 22 * size, 11 * size, {
    fill: palette.grass, outline: palette.ink, width: 3,
  });
}

/**
 * Draw the Marble Run thumbnail: marbles with passengers inside racing
 * down a sky track toward the finish arch.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Sky with a pale horizon band and a small sun.
  r.shape.rect(0, 0, 480, 270, { fill: palette.water, outline: null, width: 0 });
  r.shape.rect(0, 150, 480, 120, {
    fill: alpha(palette.ice, 0.45), outline: null, width: 0,
  });
  r.shape.circle(52, 40, 17, { fill: palette.accent, outline: palette.ink, width: 3 });
  for (const angle of [0, 1.26, 2.51, 3.77, 5.03]) {
    r.shape.line([
      { x: 52 + Math.cos(angle) * 24, y: 40 + Math.sin(angle) * 24 },
      { x: 52 + Math.cos(angle) * 31, y: 40 + Math.sin(angle) * 31 },
    ], { outline: palette.accent, width: 4 });
  }
  // Clouds.
  for (const [cx, cy, s] of [[150, 44, 1], [348, 30, 0.8], [428, 74, 0.65]]) {
    for (const [dx, dy, rad] of [[-16, 2, 11], [0, -3, 15], [17, 2, 10]]) {
      r.shape.circle(cx + dx * s, cy + dy * s, rad * s, {
        fill: alpha(palette.text, 0.92), outline: null, width: 0,
      });
    }
  }
  // Floating islands.
  island(r, 64, 132, 1, 'grass');
  island(r, 412, 104, 0.75, 'sand');
  island(r, 158, 88, 0.55, 'grass');

  // Track drop shadow, then the surface in perspective.
  r.shape.polygon([
    { x: 190, y: 134 }, { x: 290, y: 134 }, { x: 520, y: 288 }, { x: -40, y: 288 },
  ], { fill: alpha(palette.stone, 0.35), outline: null, width: 0 });
  r.shape.polygon([
    { x: 190, y: 118 }, { x: 290, y: 118 }, { x: 520, y: 270 }, { x: -40, y: 270 },
  ], { fill: palette.sand, outline: null, width: 0 });
  // Far edge thickness.
  r.shape.rect(190, 118, 100, 9, {
    fill: shade(palette.sand, 0.25), outline: null, width: 0,
  });
  // Edge trims.
  r.shape.polygon([
    { x: 190, y: 118 }, { x: 202, y: 118 }, { x: 58, y: 270 }, { x: -40, y: 270 },
  ], { fill: palette.danger, outline: null, width: 0 });
  r.shape.polygon([
    { x: 278, y: 118 }, { x: 290, y: 118 }, { x: 520, y: 270 }, { x: 422, y: 270 },
  ], { fill: palette.danger, outline: null, width: 0 });
  // Transverse pattern lines and centre dashes showing speed.
  for (const [y, width] of [[150, 3], [185, 4], [225, 5]]) {
    const edges = trackEdgesAt(y);
    r.shape.line([
      { x: edges.left + 10, y }, { x: edges.right - 10, y },
    ], { outline: alpha(palette.ink, 0.22), width });
  }
  for (const [cy, w, h] of [[138, 9, 13], [168, 13, 19], [208, 19, 27]]) {
    r.shape.polygon([
      { x: 240 - w / 2, y: cy - h / 2 },
      { x: 240 + w / 2, y: cy - h / 2 },
      { x: 240 + w * 0.7, y: cy + h / 2 },
      { x: 240 - w * 0.7, y: cy + h / 2 },
    ], { fill: alpha(palette.text, 0.85), outline: null, width: 0 });
  }
  // Boost pad with chevrons in the foreground.
  r.shape.polygon([
    { x: 64, y: 244 }, { x: 152, y: 232 }, { x: 166, y: 258 }, { x: 80, y: 270 },
  ], { fill: palette.accent, outline: palette.ink, width: 3.5 });
  for (const [cx, cy] of [[104, 244], [132, 240]]) {
    r.shape.polygon([
      { x: cx - 11, y: cy + 7 }, { x: cx, y: cy - 8 }, { x: cx + 11, y: cy + 7 },
    ], { fill: palette.danger, outline: palette.ink, width: 2.5 });
  }
  // A bumper pole at the right edge.
  r.shape.polygon(ellipsePoints(368, 220, 15, 5), {
    fill: shade(palette.stone, 0.1), outline: palette.ink, width: 3,
  });
  r.shape.rect(362, 192, 12, 26, {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  r.shape.circle(368, 186, 11, {
    fill: palette.danger, outline: palette.ink, width: 3,
  });

  // Finish arch with bulbs, bunting and side flags.
  r.shape.polygon(ellipsePoints(240, 121, 54, 8), {
    fill: alpha(palette.success, 0.5), outline: null, width: 0,
  });
  for (const x of [192, 280]) {
    r.shape.rect(x, 60, 8, 60, {
      fill: palette.accent, outline: palette.ink, width: 3,
    });
    r.shape.circle(x + 4, 56, 6, {
      fill: palette.accent, outline: palette.ink, width: 3,
    });
  }
  r.shape.rect(182, 52, 116, 13, {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  for (let index = 0; index < 7; index += 1) {
    r.shape.circle(196 + index * 15, 58, 4, {
      fill: index % 2 ? palette.ink : palette.text, outline: null, width: 0,
    });
  }
  const pennantColors = [palette.danger, palette.accent, palette.success, palette.water, palette.text];
  for (let index = 0; index < 7; index += 1) {
    const x = 198 + index * 14;
    r.shape.polygon([
      { x: x - 6, y: 66 }, { x: x + 6, y: 66 }, { x, y: 80 },
    ], { fill: pennantColors[index % pennantColors.length], outline: palette.ink, width: 2 });
  }
  for (const [x, flagToken, dir] of [[172, palette.danger, -1], [308, palette.accent, 1]]) {
    r.shape.rect(x - 2, 56, 4, 64, {
      fill: palette.text, outline: palette.ink, width: 2.5,
    });
    r.shape.rect(dir < 0 ? x - 26 : x + 2, 56, 26, 14, {
      fill: flagToken, outline: palette.ink, width: 2.5,
    });
  }

  // The field racing away: far marbles first, hero marble last.
  marble(r, 252, 133, 11, 4);
  marble(r, 274, 152, 17, 1);
  marble(r, 198, 184, 27, 3);
  // Dust puffs kicked up behind the hero marble.
  marble(r, 308, 206, 47, 0);
  for (const [x, y, rad] of [[272, 250, 8], [322, 254, 6], [350, 246, 5]]) {
    r.shape.circle(x, y, rad, {
      fill: alpha(palette.text, 0.8), outline: null, width: 0,
    });
  }
}

import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Points of a rectangle rotated around its centre.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} width - The rectangle width.
 * @param {number} height - The rectangle height.
 * @param {number} angle - The rotation in radians.
 * @returns {Array<{x: number, y: number}>} The corner points.
 */
function rotatedRect(cx, cy, width, height, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
    x: cx + (sx * width * cos - sy * height * sin) / 2,
    y: cy + (sx * width * sin + sy * height * cos) / 2,
  }));
}

/**
 * A point offset from a centre along rotated local axes.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} lx - The local x offset.
 * @param {number} ly - The local y offset.
 * @param {number} angle - The rotation in radians.
 * @returns {{x: number, y: number}} The world point.
 */
function localPoint(cx, cy, lx, ly, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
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
    const reach = index % 2 === 0 ? radius : radius * 0.42;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Draw one top-down cartoon tank: tread tracks, hull and turret.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} cx - The tank centre x.
 * @param {number} cy - The tank centre y.
 * @param {number} angle - The hull heading in radians.
 * @param {number} slot - The owner slot.
 * @returns {void}
 */
function tank(r, cx, cy, angle, slot) {
  const body = palette[`p${slot}`];
  // Tread tracks either side of the hull.
  for (const side of [-1, 1]) {
    const track = localPoint(cx, cy, 0, side * 30, angle);
    r.shape.polygon(rotatedRect(track.x, track.y, 86, 18, angle), {
      fill: palette.ink, outline: palette.ink, width: 2,
    });
    for (let step = -2; step <= 2; step += 1) {
      const tread = localPoint(cx, cy, step * 17, side * 30, angle);
      r.shape.circle(tread.x, tread.y, 3.5, {
        fill: palette.stone, outline: null, width: 0,
      });
    }
  }
  // Hull.
  r.shape.polygon(rotatedRect(cx, cy, 92, 54, angle), {
    fill: body, outline: palette.ink, width: 4,
  });
  // Barrel pointing along the heading.
  const barrelBase = localPoint(cx, cy, 16, 0, angle);
  const barrelTip = localPoint(cx, cy, 74, 0, angle);
  r.shape.line([barrelBase, barrelTip], {
    outline: shade(body, 0.25), width: 13,
  });
  const tipEnd = localPoint(cx, cy, 78, 0, angle);
  r.shape.circle(tipEnd.x, tipEnd.y, 6, {
    fill: palette.ink, outline: palette.ink, width: 2,
  });
  // Turret dome with a hatch dot.
  r.shape.circle(cx, cy, 22, {
    fill: tint(body, 0.25), outline: palette.ink, width: 4,
  });
  r.shape.circle(cx, cy, 10, {
    fill: shade(body, 0.2), outline: palette.ink, width: 3,
  });
}

/**
 * Draw the Ricochet Tanks thumbnail: two tanks in a stone arena, a
 * shell bouncing twice around a corner towards the red tank.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Arena floor.
  r.shape.rect(0, 0, 480, 270, { fill: palette.surface, outline: null, width: 0 });
  r.shape.rect(0, 0, 480, 270, {
    fill: alpha(palette.night, 0.35), outline: null, width: 0,
  });

  // Stone arena walls.
  const walls = [
    [16, 52, 168, 28], [300, 30, 164, 28],
    [252, 92, 22, 92], [84, 150, 26, 98],
    [224, 168, 120, 26], [268, 66, 110, 24],
    [16, 222, 150, 28], [402, 140, 26, 106],
  ];
  for (const [x, y, w, h] of walls) {
    r.shape.roundRect(x, y, w, h, 6, {
      fill: palette.stone, outline: palette.ink, width: 3.5,
    });
    r.shape.line([{ x: x + 10, y: y + h / 2 }, { x: x + w - 10, y: y + h / 2 }], {
      outline: alpha(palette.ink, 0.35), width: 3,
    });
  }

  // Track marks behind the blue tank.
  for (const [x1, y1, x2, y2] of [[44, 196, 78, 188], [48, 212, 82, 204]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: alpha(palette.ink, 0.55), width: 5,
    });
  }

  // The mine waiting in the lower lane.
  const mineX = 322;
  const mineY = 224;
  for (let index = 0; index < 8; index += 1) {
    const angle = (index * Math.PI) / 4;
    r.shape.line([
      { x: mineX + Math.cos(angle) * 13, y: mineY + Math.sin(angle) * 13 },
      { x: mineX + Math.cos(angle) * 24, y: mineY + Math.sin(angle) * 24 },
    ], { outline: palette.ink, width: 4 });
  }
  r.shape.circle(mineX, mineY, 15, {
    fill: palette.void, outline: palette.textMuted, width: 3.5,
  });
  r.shape.circle(mineX, mineY, 5, {
    fill: palette.danger, outline: palette.ink, width: 2,
  });

  // Tanks: blue firing up the lane, red caught in the open.
  tank(r, 120, 198, -0.55, 1);
  tank(r, 368, 106, Math.PI + 0.5, 0);

  // The bouncing shell: a bright trail ricocheting around the corner.
  const shellPath = [
    { x: 188, y: 160 }, { x: 252, y: 160 }, { x: 244, y: 100 }, { x: 334, y: 100 },
  ];
  r.shape.line(shellPath, { outline: palette.lava, width: 6, alpha: 0.9 });
  for (const [x, y] of [[210, 160], [230, 160], [248, 134], [246, 114], [282, 100], [308, 100]]) {
    r.shape.circle(x, y, 4, {
      fill: palette.accent, outline: null, width: 0,
    });
  }
  // Bounce sparks at both corners of the ricochet.
  r.shape.polygon(burstPoints(252, 160, 16), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  r.shape.polygon(burstPoints(245, 98, 16), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  // Muzzle flash at the blue tank's barrel tip.
  r.shape.polygon(burstPoints(190, 158, 15), {
    fill: palette.accent, outline: palette.ink, width: 3,
  });
  // The shell itself, and the impact burst on the red tank's hull.
  r.shape.circle(340, 100, 10, {
    fill: palette.accent, outline: palette.ink, width: 3.5,
  });
  r.shape.polygon(burstPoints(352, 102, 19), {
    fill: palette.lava, outline: palette.ink, width: 3,
  });
}

import { alpha, palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Corners of a rectangle rotated around its centre.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} width - The rectangle width.
 * @param {number} height - The rectangle height.
 * @param {number} angle - The rotation in radians.
 * @returns {Array<{x: number, y: number}>} The corner points.
 */
function rotatedRectPoints(cx, cy, width, height, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    [-width / 2, -height / 2], [width / 2, -height / 2],
    [width / 2, height / 2], [-width / 2, height / 2],
  ];
  return corners.map(([lx, ly]) => ({
    x: cx + lx * cos - ly * sin,
    y: cy + lx * sin + ly * cos,
  }));
}

/**
 * A point offset from a kart centre along its local axes.
 * @param {number} cx - The kart centre x.
 * @param {number} cy - The kart centre y.
 * @param {number} lx - The local x offset.
 * @param {number} ly - The local y offset.
 * @param {number} angle - The kart heading in radians.
 * @returns {{x: number, y: number}} The world point.
 */
function localPoint(cx, cy, lx, ly, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
}

/**
 * Draw one top-down kart with its bean driver.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} cx - The kart centre x.
 * @param {number} cy - The kart centre y.
 * @param {number} angle - The kart heading in radians.
 * @param {number} slot - The driver slot.
 * @param {number} size - The kart scale (1 is the lead kart).
 * @returns {void}
 */
function kart(r, cx, cy, angle, slot, size) {
  const width = 88 * size;
  const height = 52 * size;
  const body = shade(palette[`p${slot}`], 0.3);
  // Wheels peek out at the four corners.
  for (const [lx, ly] of [[-30, -26], [30, -26], [-30, 26], [30, 26]]) {
    const wheel = localPoint(cx, cy, lx * size, ly * size, angle);
    r.shape.polygon(rotatedRectPoints(wheel.x, wheel.y, 23 * size, 14 * size, angle), {
      fill: palette.ink, outline: palette.ink, width: 2,
    });
  }
  // Nose cone and body.
  const noseWide = localPoint(cx, cy, width * 0.62, height * 0.3, angle);
  const noseNarrow = localPoint(cx, cy, width * 0.62, -height * 0.3, angle);
  r.shape.polygon(rotatedRectPoints(cx, cy, width, height, angle), {
    fill: body, outline: palette.ink, width: 4,
  });
  r.shape.polygon([
    localPoint(cx, cy, width / 2 - 4 * size, -height * 0.34, angle),
    noseNarrow,
    noseWide,
    localPoint(cx, cy, width / 2 - 4 * size, height * 0.34, angle),
  ], { fill: tint(body, 0.22), outline: palette.ink, width: 3.5 });
  // Rear wing.
  r.shape.polygon(rotatedRectPoints(
    localPoint(cx, cy, -width * 0.48, 0, angle).x,
    localPoint(cx, cy, -width * 0.48, 0, angle).y,
    12 * size, height * 1.04, angle,
  ), { fill: shade(body, 0.45), outline: palette.ink, width: 3 });
  // The driver sits in the middle, looking into the drift.
  const seat = localPoint(cx, cy, -4 * size, 2 * size, angle);
  r.avatar(seat.x, seat.y + 10 * size, {
    player: { slot, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: angle,
    scale: 0.52 * size,
    blink: false,
    time: 0,
  });
}

/**
 * Draw the Drift Derby thumbnail: two karts sliding through a bend,
 * skid marks and drift smoke behind the leader.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Grass with mowing stripes running down the frame.
  r.shape.rect(0, 0, 480, 270, { fill: palette.grass, outline: null, width: 0 });
  for (let stripe = 0; stripe < 3; stripe += 1) {
    r.shape.rect(72 + stripe * 160, 0, 72, 270, {
      fill: tint(palette.grass, 0.13), outline: null, width: 0,
    });
  }
  // The bend: white edge under a dark asphalt ribbon in an S-curve.
  const road = [
    { x: -24, y: 216 }, { x: 96, y: 198 }, { x: 176, y: 148 },
    { x: 246, y: 96 }, { x: 330, y: 62 }, { x: 512, y: 44 },
  ];
  r.shape.line(road, { outline: palette.text, width: 88 });
  r.shape.line(road, { outline: shade(palette.stone, 0.38), width: 78 });
  // Dashed centre line following the curve.
  const dashes = [
    [[-14, 212], [44, 203]], [[76, 192], [122, 174]], [[158, 148], [196, 120]],
    [[232, 96], [274, 76]], [[312, 62], [360, 54]], [[400, 50], [452, 46]],
  ];
  for (const [[x1, y1], [x2, y2]] of dashes) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 6, alpha: 0.9,
    });
  }

  // Skid marks trailing the lead kart through the bend.
  const skidA = [
    { x: 92, y: 176 }, { x: 150, y: 152 }, { x: 194, y: 122 }, { x: 224, y: 104 },
  ];
  const skidB = [
    { x: 104, y: 196 }, { x: 158, y: 176 }, { x: 202, y: 146 }, { x: 232, y: 126 },
  ];
  r.shape.line(skidA, { outline: palette.ink, width: 8, alpha: 0.65 });
  r.shape.line(skidB, { outline: palette.ink, width: 8, alpha: 0.65 });

  // Boost pad chevrons on the road.
  for (const offset of [-26, 0, 26]) {
    const cx = 368 + offset;
    const cy = 54 - offset * 0.12;
    r.shape.polygon([
      { x: cx - 16, y: cy - 18 }, { x: cx + 18, y: cy - 4 }, { x: cx - 14, y: cy + 10 },
    ], { fill: palette.accent, outline: palette.ink, width: 3.5 });
  }

  // Traffic cone on the inside of the bend.
  r.shape.polygon(
    [{ x: 322, y: 116 }, { x: 344, y: 116 }, { x: 337, y: 84 }],
    { fill: palette.lava, outline: palette.ink, width: 3.5 },
  );
  r.shape.line([{ x: 328, y: 102 }, { x: 338, y: 102 }], {
    outline: palette.text, width: 5,
  });
  r.shape.rect(316, 114, 34, 8, { fill: palette.lava, outline: palette.ink, width: 2.5 });

  // Tyre stack guarding the outside of the bend.
  for (const [x, y, radius] of [[430, 124, 23], [404, 148, 19], [440, 156, 17]]) {
    r.shape.circle(x, y, radius, {
      fill: palette.ink, outline: palette.ink, width: 3.5,
    });
    r.shape.circle(x, y, radius * 0.45, {
      fill: palette.stone, outline: palette.ink, width: 3,
    });
  }

  // The chaser kart, smaller and further back.
  kart(r, 100, 198, -0.32, 1, 0.9);

  // Drift smoke puffing from the lead kart's rear.
  for (const [x, y, radius] of [[196, 128, 13], [178, 140, 17], [160, 154, 12]]) {
    r.shape.circle(x, y, radius, {
      fill: alpha(palette.text, 0.75), outline: null, width: 0,
    });
  }

  // The lead kart, sideways in a full drift.
  kart(r, 262, 96, -0.85, 0, 1.1);

  // Speed lines behind the lead kart.
  for (const [x1, y1, x2, y2] of [[196, 66, 224, 58], [188, 86, 218, 80], [206, 44, 232, 38]]) {
    r.shape.line([{ x: x1, y: y1 }, { x: x2, y: y2 }], {
      outline: palette.text, width: 4, alpha: 0.85,
    });
  }
}

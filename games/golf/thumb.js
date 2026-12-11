import { palette, shade, tint } from '../../src/gfx/palette.js';

/**
 * Points of a four-point sparkle star centred on a point.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The outer radius.
 * @returns {Array<{x: number, y: number}>} The star points.
 */
function sparklePoints(x, y, radius) {
  const inner = radius * 0.3;
  const points = [];
  for (let index = 0; index < 8; index += 1) {
    const angle = (index * Math.PI) / 4 - Math.PI / 2;
    const reach = index % 2 === 0 ? radius : inner;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  return points;
}

/**
 * Draw one player-coloured golf ball: a white ball with a slot-colour
 * band and a dimple dot.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The ball radius.
 * @param {string} color - The slot colour.
 * @returns {void}
 */
function golfBall(r, x, y, radius, color) {
  r.shape.circle(x, y, radius, { fill: color, outline: palette.ink, width: 3.5 });
  r.shape.circle(x - radius * 0.28, y - radius * 0.3, radius * 0.38, {
    fill: tint(color, 0.55), outline: null, width: 0,
  });
  r.shape.circle(x + radius * 0.22, y + radius * 0.18, radius * 0.16, {
    fill: null, outline: palette.ink, width: 1.5,
  });
}

/**
 * Draw the Chaos Golf thumbnail: coloured balls racing along a sand
 * path to a flagged cup, with a bean putter watching the shot.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  // Fairway with mowing stripes.
  r.shape.rect(0, 0, 480, 270, { fill: palette.grass, outline: null, width: 0 });
  for (let stripe = 0; stripe < 3; stripe += 1) {
    r.shape.rect(80 + stripe * 160, 0, 80, 270, {
      fill: tint(palette.grass, 0.14), outline: null, width: 0,
    });
  }
  // Bushes in the corners.
  for (const [x, y, radius] of [[26, 34, 24], [58, 22, 17], [452, 240, 26], [420, 252, 18]]) {
    r.shape.circle(x, y, radius, {
      fill: shade(palette.grass, 0.22), outline: palette.ink, width: 3,
    });
  }
  // Sand path from the tee to the cup.
  const path = [
    { x: 24, y: 168 }, { x: 150, y: 142 }, { x: 268, y: 152 },
    { x: 356, y: 128 }, { x: 412, y: 116 },
  ];
  r.shape.line(path, { outline: tint(palette.sand, 0.25), width: 44 });
  r.shape.line(path, { outline: palette.sand, width: 34 });
  // Sand bunker at the bottom: a flat oval hollow.
  const bunkerPoints = [];
  for (let index = 0; index < 14; index += 1) {
    const angle = (index * Math.PI * 2) / 14;
    bunkerPoints.push({
      x: 204 + Math.cos(angle) * 72,
      y: 240 + Math.sin(angle) * 25,
    });
  }
  r.shape.polygon(bunkerPoints, {
    fill: palette.sand, outline: palette.ink, width: 3,
  });
  const bunkerInner = bunkerPoints.map((point) => ({
    x: 204 + (point.x - 204) * 0.66,
    y: 240 + (point.y - 240) * 0.6,
  }));
  r.shape.polygon(bunkerInner, {
    fill: tint(palette.sand, 0.18), outline: null, width: 0,
  });

  // The cup and its flag.
  r.shape.line([{ x: 414, y: 116 }, { x: 414, y: 48 }], {
    outline: palette.ink, width: 5,
  });
  r.shape.polygon(
    [{ x: 414, y: 48 }, { x: 454, y: 61 }, { x: 414, y: 76 }],
    { fill: palette.danger, outline: palette.ink, width: 3 },
  );
  r.shape.circle(414, 118, 21, { fill: palette.void, outline: palette.ink, width: 4 });
  r.shape.circle(414, 118, 13, { fill: palette.ink, outline: null, width: 0 });
  // A ball dropping in.
  golfBall(r, 400, 102, 13, palette.p2);
  r.shape.polygon(sparklePoints(448, 94, 13), {
    fill: palette.accent, outline: palette.ink, width: 2.5,
  });
  r.shape.polygon(sparklePoints(376, 76, 9), {
    fill: palette.accent, outline: palette.ink, width: 2.5,
  });

  // Dotted trail of the race so far.
  const trail = [
    [170, 140], [196, 134], [222, 132], [248, 136], [274, 140], [300, 136], [326, 128],
  ];
  for (const [x, y] of trail) {
    r.shape.circle(x, y, 3.5, { fill: palette.text, outline: null, width: 0, alpha: 0.8 });
  }

  // Rival balls on the path, with speed lines behind them.
  for (const [x, y] of [[96, 152], [150, 138], [206, 142]]) {
    r.shape.line([{ x: x - 30, y: y - 2 }, { x: x - 14, y: y - 2 }], {
      outline: palette.ink, width: 3, alpha: 0.55,
    });
    r.shape.line([{ x: x - 26, y: y + 7 }, { x: x - 13, y: y + 7 }], {
      outline: palette.ink, width: 3, alpha: 0.55,
    });
  }
  golfBall(r, 214, 138, 15, palette.p1);
  golfBall(r, 320, 128, 15, palette.p3);
  golfBall(r, 264, 154, 14, palette.p5);

  // The putter bean at the tee, lined up on the first ball.
  r.shadow(60, 212, 36);
  r.avatar(60, 206, {
    player: { slot: 0, team: null },
    mode: 'ffa',
    expression: 'determined',
    facing: 0.15,
    scale: 1.05,
    blink: false,
    time: 0,
  });
  r.shape.line([{ x: 84, y: 160 }, { x: 120, y: 190 }], {
    outline: palette.ink, width: 6,
  });
  r.shape.line([{ x: 120, y: 190 }, { x: 120, y: 200 }], {
    outline: palette.ink, width: 6,
  });
  r.shape.line([{ x: 110, y: 198 }, { x: 134, y: 198 }], {
    outline: palette.ink, width: 6,
  });
  golfBall(r, 154, 184, 13, palette.p0);
}

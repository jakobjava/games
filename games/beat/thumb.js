import { palette, tint } from '../../src/gfx/palette.js';

const LANE_COLORS = [palette.p0, palette.p1, palette.p2, palette.p3];

/**
 * Points of a lane gem shape: circle (drawn separately), triangle,
 * square or diamond.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Overall size.
 * @returns {Array<{x: number, y: number}>} Polygon points.
 */
function shapePoints(lane, x, y, radius) {
  if (lane === 1) {
    return [
      { x, y: y - radius },
      { x: x + radius * 0.92, y: y + radius * 0.78 },
      { x: x - radius * 0.92, y: y + radius * 0.78 },
    ];
  }
  if (lane === 2) {
    const s = radius * 0.82;
    return [
      { x: x - s, y: y - s }, { x: x + s, y: y - s },
      { x: x + s, y: y + s }, { x: x - s, y: y + s },
    ];
  }
  return [
    { x, y: y - radius },
    { x: x + radius * 0.85, y },
    { x, y: y + radius },
    { x: x - radius * 0.85, y },
  ];
}

/**
 * Draw one chunky lane-shaped gem with a bright facet.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} lane - Lane 0 to 3.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Overall size.
 * @param {string} fill - Gem color.
 * @returns {void}
 */
function gem(r, lane, x, y, radius, fill) {
  const opts = { fill, outline: palette.ink, width: 3.5 };
  if (lane === 0) {
    r.shape.circle(x, y, radius * 0.88, opts);
    r.shape.circle(x, y - radius * 0.2, radius * 0.4, {
      fill: tint(fill, 0.45), outline: null, width: 0, alpha: 0.85,
    });
  } else if (lane === 2) {
    const s = radius * 0.82;
    r.shape.roundRect(x - s, y - s, s * 2, s * 2, radius * 0.2, opts);
    const f = radius * 0.4;
    r.shape.roundRect(x - f, y - f - radius * 0.18, f * 2, f * 2, radius * 0.12, {
      fill: tint(fill, 0.45), outline: null, width: 0, alpha: 0.85,
    });
  } else {
    r.shape.polygon(shapePoints(lane, x, y, radius), opts);
    r.shape.polygon(shapePoints(lane, x, y - radius * 0.18, radius * 0.45), {
      fill: tint(fill, 0.45), outline: null, width: 0, alpha: 0.85,
    });
  }
  r.shape.circle(x - radius * 0.32, y - radius * 0.4, Math.max(2, radius * 0.15), {
    fill: palette.text, outline: null, width: 0, alpha: 0.9,
  });
}

/**
 * Four-point star sparkle points for the hit burst.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Outer radius.
 * @returns {Array<{x: number, y: number}>} Star points.
 */
function starPoints(x, y, radius) {
  const points = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : radius * 0.42;
    points.push({ x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r });
  }
  return points;
}

/**
 * Draw the Beat Battle thumbnail: the four-lane highway with shaped
 * gems, a hold note, hit receptors and a judgment burst, dancers on
 * both side stages, and light beams from above.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  // Light beams swaying in from the top corners.
  r.shape.polygon([
    { x: 8, y: 0 }, { x: 52, y: 0 }, { x: 96, y: 190 }, { x: 52, y: 190 },
  ], { fill: palette.accent, outline: null, width: 0, alpha: 0.1 });
  r.shape.polygon([
    { x: 428, y: 0 }, { x: 472, y: 0 }, { x: 424, y: 190 }, { x: 384, y: 190 },
  ], { fill: palette.water, outline: null, width: 0, alpha: 0.1 });
  // Back-wall dots.
  for (const [x, y, color] of [[24, 26, palette.p7], [70, 14, palette.accent], [440, 34, palette.p3], [398, 18, palette.accent]]) {
    r.shape.circle(x, y, 5, { fill: color, outline: null, width: 0, alpha: 0.7 });
  }
  // Stage floor and side platforms.
  r.shape.rect(0, 214, 480, 56, { fill: palette.surface, outline: null, width: 0 });
  r.shape.roundRect(2, 150, 108, 104, 8, { fill: palette.surface2, outline: null, width: 0 });
  r.shape.roundRect(370, 150, 108, 104, 8, { fill: palette.surface2, outline: null, width: 0 });
  r.shape.rect(2, 150, 108, 5, { fill: palette.p7, outline: null, width: 0, alpha: 0.8 });
  r.shape.rect(370, 150, 108, 5, { fill: palette.water, outline: null, width: 0, alpha: 0.8 });

  const laneW = 62;
  const highwayX = 116;
  for (let lane = 0; lane < 4; lane += 1) {
    r.shape.rect(highwayX + lane * laneW, 0, laneW, 270, {
      fill: LANE_COLORS[lane], outline: null, width: 0, alpha: lane % 2 ? 0.17 : 0.1,
    });
    if (lane > 0) {
      r.shape.line([
        { x: highwayX + lane * laneW, y: 0 },
        { x: highwayX + lane * laneW, y: 270 },
      ], { outline: palette.ink, width: 2.5, alpha: 0.7 });
    }
  }
  // Beat lines.
  for (const y of [44, 104, 164]) {
    r.shape.line([
      { x: highwayX + 4, y }, { x: highwayX + laneW * 4 - 4, y },
    ], { outline: palette.ink, width: 2, alpha: 0.3 });
  }
  // Falling shaped gems, one per lane at different heights.
  gem(r, 0, highwayX + 31, 58, 16, LANE_COLORS[0]);
  gem(r, 1, highwayX + 62 + 31, 112, 16, LANE_COLORS[1]);
  gem(r, 2, highwayX + 124 + 31, 36, 16, LANE_COLORS[2]);
  gem(r, 3, highwayX + 186 + 31, 88, 16, LANE_COLORS[3]);
  // A hold note dropping into lane four, tail cap aloft.
  r.shape.roundRect(highwayX + 186 + 17, 118, 28, 66, 9, {
    fill: LANE_COLORS[3], outline: palette.ink, width: 3.5, alpha: 0.92,
  });
  gem(r, 3, highwayX + 186 + 31, 184, 16, LANE_COLORS[3]);
  // Hit line with lane-shaped receptors.
  r.shape.rect(highwayX, 212, laneW * 4, 5, { fill: palette.accent, outline: null, width: 0 });
  for (let lane = 0; lane < 4; lane += 1) {
    const x = highwayX + lane * laneW + 31;
    if (lane === 0) {
      r.shape.circle(x, 214, 15, { fill: LANE_COLORS[0], outline: palette.ink, width: 3.5 });
    } else {
      r.shape.polygon(shapePoints(lane, x, 214, 17), {
        fill: LANE_COLORS[lane], outline: palette.ink, width: 3.5,
      });
    }
  }
  // Hit burst and the judgment word.
  for (const [x, y, radius, color] of [
    [209, 186, 13, palette.accent],
    [246, 196, 9, palette.text],
    [178, 200, 8, palette.p0],
  ]) {
    r.shape.polygon(starPoints(x, y, radius), { fill: color, outline: null, width: 0, alpha: 0.95 });
  }
  r.text('Perfect!', highwayX + laneW * 2, 248, {
    font: 'display', size: 32, weight: 700, align: 'center', baseline: 'middle',
    color: palette.accent, outline: { color: palette.ink, width: 6 },
  });
  // Two dancers bopping on the side stages.
  r.shadow(56, 244, 30);
  r.avatar(56, 252, {
    player: { slot: 6, team: null }, mode: 'ffa', expression: 'happy',
    facing: 0, tilt: 0.1, squash: -0.3, scale: 0.92, time: 0,
  });
  r.shadow(424, 244, 30);
  r.avatar(424, 252, {
    player: { slot: 0, team: null }, mode: 'ffa', expression: 'happy',
    facing: Math.PI, tilt: -0.1, squash: -0.3, scale: 0.92, time: 0.4,
  });
}

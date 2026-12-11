import { palette } from '../../src/gfx/palette.js';

const LANE_COLORS = [palette.p0, palette.p1, palette.p2, palette.p3];

/**
 * A diamond gem for the thumbnail.
 * @param {object} r - The thumbnail drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - Gem radius.
 * @param {string} fill - Gem color.
 * @returns {void}
 */
function gem(r, x, y, radius, fill) {
  r.shape.polygon([
    { x, y: y - radius },
    { x: x + radius * 0.85, y },
    { x, y: y + radius },
    { x: x - radius * 0.85, y },
  ], { fill, outline: palette.ink, width: 4 });
  r.shape.polygon([
    { x, y: y - radius * 0.45 },
    { x: x + radius * 0.38, y },
    { x, y: y + radius * 0.45 },
    { x: x - radius * 0.38, y },
  ], { fill: palette.text, outline: null, width: 0, alpha: 0.85 });
}

/**
 * Draw the Beat Battle thumbnail: four highway lanes with gems
 * falling toward the hit line, and a bean bopping along.
 * @param {object} r - The thumbnail drawing kit.
 * @returns {void}
 */
export function drawThumb(r) {
  r.shape.rect(0, 0, 480, 270, { fill: palette.night, outline: null, width: 0 });
  const laneW = 62;
  const highwayX = 150;
  for (let lane = 0; lane < 4; lane += 1) {
    r.shape.rect(highwayX + lane * laneW, 0, laneW, 270, {
      fill: LANE_COLORS[lane], outline: null, width: 0, alpha: lane % 2 ? 0.16 : 0.1,
    });
    r.shape.line([
      { x: highwayX + (lane + 1) * laneW, y: 0 },
      { x: highwayX + (lane + 1) * laneW, y: 270 },
    ], { outline: palette.ink, width: 2.5, alpha: 0.7 });
  }
  // Falling gems, one per lane at different heights.
  gem(r, highwayX + 0 * laneW + 31, 52, 17, LANE_COLORS[0]);
  gem(r, highwayX + 1 * laneW + 31, 108, 17, LANE_COLORS[1]);
  gem(r, highwayX + 2 * laneW + 31, 30, 17, LANE_COLORS[2]);
  gem(r, highwayX + 3 * laneW + 31, 82, 17, LANE_COLORS[3]);
  // A hold note dropping into lane two.
  r.shape.roundRect(highwayX + 2 * laneW + 16, 120, 30, 62, 8, {
    fill: LANE_COLORS[2], outline: palette.ink, width: 3.5, alpha: 0.9,
  });
  gem(r, highwayX + 2 * laneW + 31, 182, 17, LANE_COLORS[2]);
  // Hit line with lane receptors.
  r.shape.rect(highwayX, 212, laneW * 4, 5, { fill: palette.accent, outline: null, width: 0 });
  for (let lane = 0; lane < 4; lane += 1) {
    r.shape.circle(highwayX + lane * laneW + 31, 214, 17, {
      fill: LANE_COLORS[lane], outline: palette.ink, width: 3.5,
    });
  }
  r.text('Perfect!', highwayX + laneW * 2, 252, {
    font: 'display', size: 34, weight: 700, align: 'center', baseline: 'middle',
    color: palette.accent, outline: { color: palette.ink, width: 6 },
  });
  // The dancer at the side, mid-bop.
  r.shadow(56, 232, 30);
  r.avatar(56, 252, {
    player: { slot: 6, team: null },
    mode: 'ffa',
    expression: 'happy',
    scale: 0.95,
    time: 0,
  });
  r.shape.circle(56, 96, 7, { fill: palette.accent, outline: palette.ink, width: 3 });
  r.shape.circle(88, 70, 5, { fill: palette.p7, outline: palette.ink, width: 3 });
  r.shape.circle(30, 64, 5, { fill: palette.p3, outline: palette.ink, width: 3 });
}

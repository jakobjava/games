// Pitch drawing for Bean Football: mowing stripes, shared props,
// white lines, and hatched goal nets that bulge when a goal lands.

import {
  alpha, palette, shade, teamColor, tint,
} from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { createProps, propsView, applyPropsView } from '../../src/props/index.js';
import { drawProps } from '../../src/gfx/props/index.js';
import {
  CENTER_X, CENTER_Y, POST_RADIUS, PITCH_HEIGHT, PITCH_WIDTH,
  buildPitch, pitchGeomOf,
} from './pitch.js';

let cachedPitchKey = null;
let cachedFullProps = null;

/**
 * Full static props for a pitch id at a pitch size, rebuilt when either
 * changes (prop spots scale into each size).
 * @param {string} pitchId - The pitch id from the view.
 * @param {object} geom - The pitch geometry from the view.
 * @returns {Array<object>} Full prop view objects.
 */
function fullPropsFor(pitchId, geom) {
  const key = `${pitchId}:${geom.width}x${geom.height}`;
  if (cachedPitchKey !== key || !cachedFullProps) {
    cachedPitchKey = key;
    cachedFullProps = propsView(
      createProps(buildPitch(pitchId, geom).propDefs, { dimension: '2d' }),
      { full: true },
    );
  }
  return cachedFullProps;
}

/**
 * Draw the pitch: stripes, lines, props, nets and posts.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawPitch(r, view, time) {
  const geom = pitchGeomOf(view && view.pitchGeom);
  const scaleX = geom.width / PITCH_WIDTH;
  const scaleY = geom.height / PITCH_HEIGHT;
  const base = view.pitch === 'ice' ? shade(palette.ice, 0.12) : palette.grass;
  const ctx2d = r.ctx;
  let clipped = false;
  if (ctx2d && typeof ctx2d.save === 'function'
    && typeof ctx2d.beginPath === 'function'
    && typeof ctx2d.roundRect === 'function'
    && typeof ctx2d.clip === 'function') {
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.roundRect(geom.left, geom.top, geom.width,
      geom.height, geom.cornerRadius);
    ctx2d.clip();
    clipped = true;
  }
  const bands = 10;
  const bandW = geom.width / bands;
  for (let index = 0; index < bands; index += 1) {
    r.shape.rect(geom.left + index * bandW, geom.top, bandW + 1,
      geom.height, {
        fill: index % 2 === 0 ? tint(base, 0.05) : shade(base, 0.05),
        outline: null,
        width: 0,
      });
  }
  if (clipped) {
    ctx2d.restore();
  }

  const props = applyPropsView(fullPropsFor(view.pitch, geom), view.props || []);
  drawProps(r, props, { time });

  const line = { fill: null, outline: palette.text, width: 5 };
  r.shape.roundRect(geom.left, geom.top, geom.width,
    geom.height, geom.cornerRadius, line);
  r.shape.line([
    { x: CENTER_X, y: geom.top },
    { x: CENTER_X, y: geom.bottom },
  ], line);
  r.shape.circle(CENTER_X, CENTER_Y, 110 * ((scaleX + scaleY) / 2), line);
  r.shape.circle(CENTER_X, CENTER_Y, 7, {
    fill: palette.text, outline: null, width: 0,
  });
  r.shape.rect(geom.left, CENTER_Y - 210 * scaleY, 220 * scaleX, 420 * scaleY, line);
  r.shape.rect(geom.right - 220 * scaleX, CENTER_Y - 210 * scaleY, 220 * scaleX, 420 * scaleY, line);

  const ballNow = Array.isArray(view.ball) ? view.ball[0] : view.ball;
  for (const side of ['left', 'right']) {
    const isLeft = side === 'left';
    const goalX = isLeft ? geom.left : geom.right;
    const out = isLeft ? -1 : 1;
    const backX = goalX + out * geom.goalDepth;
    const frameColor = teamColor(isLeft ? 0 : 1);
    let bulge = 0;
    if (view.phase === 'goal' && ballNow) {
      const penetration = isLeft
        ? clamp((geom.left - ballNow.x) / geom.goalDepth, 0, 1)
        : clamp((ballNow.x - geom.right) / geom.goalDepth, 0, 1);
      const decay = clamp(1 - (view.phaseTime || 0) / 1.4, 0, 1);
      bulge = penetration * (8 + 16 * decay);
    }
    const backPointAt = (frac) => ({
      x: backX + out * bulge * Math.pow(Math.sin(Math.PI * frac), 0.8),
      y: geom.goalTop + frac * (geom.goalBottom - geom.goalTop),
    });
    const netPoints = [
      { x: goalX, y: geom.goalTop },
      backPointAt(0),
      backPointAt(0.25),
      backPointAt(0.5),
      backPointAt(0.75),
      backPointAt(1),
      { x: goalX, y: geom.goalBottom },
    ];
    r.shape.polygon(netPoints, {
      fill: alpha(palette.text, 0.14),
      outline: frameColor,
      width: 4,
    });
    const hatch = { outline: alpha(palette.text, 0.4), width: 2 };
    for (const frac of [0.2, 0.4, 0.5, 0.6, 0.8]) {
      const front = { x: goalX, y: geom.goalTop + frac * (geom.goalBottom - geom.goalTop) };
      r.shape.line([front, backPointAt(frac)], hatch);
    }
    r.shape.line([backPointAt(0.5), { x: goalX, y: CENTER_Y }], hatch);
  }
  for (const post of geom.posts) {
    r.shape.circle(post.x, post.y, POST_RADIUS, {
      fill: palette.text, outline: palette.ink, width: 3,
    });
  }
}


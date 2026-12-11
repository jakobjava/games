// Pitch drawing for Bean Football: mowing stripes, shared props,
// white lines, and hatched goal nets that bulge when a goal lands.

import {
  alpha, palette, shade, teamColor, tint,
} from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { createProps, propsView, applyPropsView } from '../../src/props/index.js';
import { drawProps } from '../../src/gfx/props/index.js';
import {
  CENTER_X, CENTER_Y, GOAL_BOTTOM, GOAL_DEPTH, GOAL_TOP, PITCH_BOTTOM,
  PITCH_LEFT, PITCH_RIGHT, PITCH_TOP, POSTS, POST_RADIUS, CORNER_RADIUS,
  buildPitch,
} from './pitch.js';

let cachedPitchId = null;
let cachedFullProps = null;

/**
 * Full static props for a pitch id, rebuilt when the pitch changes.
 * @param {string} pitchId - The pitch id from the view.
 * @returns {Array<object>} Full prop view objects.
 */
function fullPropsFor(pitchId) {
  if (cachedPitchId !== pitchId || !cachedFullProps) {
    cachedPitchId = pitchId;
    cachedFullProps = propsView(
      createProps(buildPitch(pitchId).propDefs, { dimension: '2d' }),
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
  const base = view.pitch === 'ice' ? shade(palette.ice, 0.12) : palette.grass;
  const ctx2d = r.ctx;
  let clipped = false;
  if (ctx2d && typeof ctx2d.save === 'function'
    && typeof ctx2d.beginPath === 'function'
    && typeof ctx2d.roundRect === 'function'
    && typeof ctx2d.clip === 'function') {
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.roundRect(PITCH_LEFT, PITCH_TOP, PITCH_RIGHT - PITCH_LEFT,
      PITCH_BOTTOM - PITCH_TOP, CORNER_RADIUS);
    ctx2d.clip();
    clipped = true;
  }
  const bands = 10;
  const bandW = (PITCH_RIGHT - PITCH_LEFT) / bands;
  for (let index = 0; index < bands; index += 1) {
    r.shape.rect(PITCH_LEFT + index * bandW, PITCH_TOP, bandW + 1,
      PITCH_BOTTOM - PITCH_TOP, {
        fill: index % 2 === 0 ? tint(base, 0.05) : shade(base, 0.05),
        outline: null,
        width: 0,
      });
  }
  if (clipped) {
    ctx2d.restore();
  }

  const props = applyPropsView(fullPropsFor(view.pitch), view.props || []);
  drawProps(r, props, { time });

  const line = { fill: null, outline: palette.text, width: 5 };
  r.shape.roundRect(PITCH_LEFT, PITCH_TOP, PITCH_RIGHT - PITCH_LEFT,
    PITCH_BOTTOM - PITCH_TOP, CORNER_RADIUS, line);
  r.shape.line([
    { x: CENTER_X, y: PITCH_TOP },
    { x: CENTER_X, y: PITCH_BOTTOM },
  ], line);
  r.shape.circle(CENTER_X, CENTER_Y, 110, line);
  r.shape.circle(CENTER_X, CENTER_Y, 7, {
    fill: palette.text, outline: null, width: 0,
  });
  r.shape.rect(PITCH_LEFT, CENTER_Y - 210, 220, 420, line);
  r.shape.rect(PITCH_RIGHT - 220, CENTER_Y - 210, 220, 420, line);

  const ballNow = Array.isArray(view.ball) ? view.ball[0] : view.ball;
  for (const side of ['left', 'right']) {
    const isLeft = side === 'left';
    const goalX = isLeft ? PITCH_LEFT : PITCH_RIGHT;
    const out = isLeft ? -1 : 1;
    const backX = goalX + out * GOAL_DEPTH;
    const frameColor = teamColor(isLeft ? 0 : 1);
    let bulge = 0;
    if (view.phase === 'goal' && ballNow) {
      const penetration = isLeft
        ? clamp((PITCH_LEFT - ballNow.x) / GOAL_DEPTH, 0, 1)
        : clamp((ballNow.x - PITCH_RIGHT) / GOAL_DEPTH, 0, 1);
      const decay = clamp(1 - (view.phaseTime || 0) / 1.4, 0, 1);
      bulge = penetration * (8 + 16 * decay);
    }
    const backPointAt = (frac) => ({
      x: backX + out * bulge * Math.pow(Math.sin(Math.PI * frac), 0.8),
      y: GOAL_TOP + frac * (GOAL_BOTTOM - GOAL_TOP),
    });
    const netPoints = [
      { x: goalX, y: GOAL_TOP },
      backPointAt(0),
      backPointAt(0.25),
      backPointAt(0.5),
      backPointAt(0.75),
      backPointAt(1),
      { x: goalX, y: GOAL_BOTTOM },
    ];
    r.shape.polygon(netPoints, {
      fill: alpha(palette.text, 0.14),
      outline: frameColor,
      width: 4,
    });
    const hatch = { outline: alpha(palette.text, 0.4), width: 2 };
    for (const frac of [0.2, 0.4, 0.5, 0.6, 0.8]) {
      const front = { x: goalX, y: GOAL_TOP + frac * (GOAL_BOTTOM - GOAL_TOP) };
      r.shape.line([front, backPointAt(frac)], hatch);
    }
    r.shape.line([backPointAt(0.5), { x: goalX, y: CENTER_Y }], hatch);
  }
  for (const post of POSTS) {
    r.shape.circle(post.x, post.y, POST_RADIUS, {
      fill: palette.text, outline: palette.ink, width: 3,
    });
  }
}


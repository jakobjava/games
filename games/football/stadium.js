// Stadium dressing around the pitch: stands full of tiny bean
// spectators in both team colours, ad boards and corner flags.
// The crowd is mostly a cached offscreen layer (built once from a
// fixed logical region around the pitch); a subset of spectators
// is left out of the cache and drawn live so they can bob idly and
// jump when the crowd cheers (goals and the finale reveal). Nothing
// is drawn over the pitch itself: boards sit outside the lines and
// flags stand on the corners.

import { palette, shade, teamColor } from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { pitchGeomOf } from './pitch.js';

// One fixed logical region covers the stands around every pitch size
// (the large pitch plus its nets and six stand rows).
const REGION_X = -420;
const REGION_Y = -320;
const REGION_W = 2760;
const REGION_H = 1760;
const CACHE_SCALE = 0.6;

const TOP_ADS = [
  'Beans. Mostly harmless.',
  'Net bulge protection included',
];
const BOTTOM_ADS = [
  "Kickoff o'clock, every hour",
  'Your ad here. Sorry.',
  'Squeaky boots half price',
  'Gravity not included',
];

let crowdCache = null;
let crowdCacheKey = null;
let jumpers = [];
let cheerStartedAt = -100;

/**
 * A small deterministic rng (mulberry32) for the crowd layout.
 * @param {number} seed - The seed.
 * @returns {Function} A function returning numbers in [0, 1).
 */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Start a crowd cheer at a render-clock moment (a goal just landed).
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function cheerAt(time) {
  if (typeof time === 'number' && Number.isFinite(time)) {
    cheerStartedAt = time;
  }
}

/**
 * Crowd excitement 0..1 from the view phase and the last cheer.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {number} The excitement level.
 */
function excitementOf(view, time) {
  let level = 0;
  if (view.phase === 'goal') {
    level = clamp(1 - (view.phaseTime || 0) / 1.4, 0, 1);
  } else if (view.phase === 'finale' && (view.phaseTime || 0) >= 2.4) {
    level = 0.9;
  }
  const sinceCheer = time - cheerStartedAt;
  if (sinceCheer >= 0 && sinceCheer < 2.4) {
    level = Math.max(level, 1 - sinceCheer / 2.4);
  }
  return level;
}

/**
 * Draw one tiny spectator bean into a 2D context.
 * @param {object} ctx - The canvas context (cache or main).
 * @param {number} x - Centre x.
 * @param {number} y - Centre y (bean centre).
 * @param {string} color - The body colour.
 * @param {string} headColor - The head colour.
 * @param {number} size - The bean size scale.
 * @returns {void}
 */
function drawBean(ctx, x, y, color, headColor, size) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y + 2 * size, 5.5 * size, 7 * size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = headColor;
  ctx.beginPath();
  ctx.arc(x, y - 6 * size, 3.6 * size, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Build the cached crowd layer once per pitch size: stand shapes plus
 * every spectator except the animated subset, in a fixed logical region.
 * @param {?object} doc - The canvas owner document from the renderer.
 * @param {object} geom - The pitch geometry for this round.
 * @returns {?object} The cache canvas, or null when unavailable.
 */
function buildCrowdCache(doc, geom) {
  const goalOut = geom.goalDepth + 14;
  const outerLeft = geom.left - goalOut;
  const outerRight = geom.right + goalOut;
  const cacheKey = `${geom.width}x${geom.height}`;
  if (crowdCache && crowdCacheKey === cacheKey) {
    return crowdCache;
  }
  if (!doc || typeof doc.createElement !== 'function') {
    return null;
  }
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = Math.round(REGION_W * CACHE_SCALE);
    canvas.height = Math.round(REGION_H * CACHE_SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.scale(CACHE_SCALE, CACHE_SCALE);
    ctx.translate(-REGION_X, -REGION_Y);

    const rng = seededRandom(20261211);
    jumpers = [];
    let seatIndex = 0;
    const headColors = [palette.sand, shade(palette.sand, 0.25), palette.textMuted];
    const placeSeat = (x, y) => {
      seatIndex += 1;
      const teamIndex = x < 960 ? 0 : 1;
      let color = teamColor(teamIndex);
      const roll = rng();
      if (roll < 0.08) {
        color = palette.textMuted;
      } else if (roll < 0.38) {
        color = teamColor(1 - teamIndex);
      }
      const headColor = headColors[Math.floor(rng() * headColors.length)];
      const size = 0.85 + rng() * 0.35;
      if (seatIndex % 9 === 0) {
        jumpers.push({
          x, y, color, headColor, size, phase: rng() * Math.PI * 2,
        });
        return;
      }
      drawBean(ctx, x, y, color, headColor, size);
    };

    ctx.fillStyle = palette.surface;
    const band = (polygon) => {
      ctx.beginPath();
      polygon.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.fill();
    };
    band([
      { x: outerLeft - 112, y: geom.top - 70 },
      { x: outerRight + 80, y: geom.top - 70 },
      { x: outerRight + 220, y: geom.top - 210 },
      { x: outerLeft - 252, y: geom.top - 210 },
    ]);
    band([
      { x: outerLeft - 112, y: geom.bottom + 70 },
      { x: outerRight + 80, y: geom.bottom + 70 },
      { x: outerRight + 220, y: geom.bottom + 210 },
      { x: outerLeft - 252, y: geom.bottom + 210 },
    ]);
    band([
      { x: outerLeft - 40, y: geom.top - 50 },
      { x: outerLeft - 40, y: geom.bottom - 40 },
      { x: outerLeft - 180, y: geom.bottom + 100 },
      { x: outerLeft - 180, y: geom.top - 190 },
    ]);
    band([
      { x: outerRight + 40, y: geom.top - 50 },
      { x: outerRight + 40, y: geom.bottom - 40 },
      { x: outerRight + 180, y: geom.bottom + 100 },
      { x: outerRight + 180, y: geom.top - 190 },
    ]);

    ctx.strokeStyle = shade(palette.surface, 0.35);
    ctx.lineWidth = 2;
    for (let row = 0; row <= 6; row += 1) {
      const yTop = geom.top - 86 - row * 24;
      const yBottom = geom.bottom + 86 + row * 24;
      const spread = row * 20;
      ctx.beginPath();
      ctx.moveTo(outerLeft - 92 - spread, yTop);
      ctx.lineTo(outerRight + 60 + spread, yTop);
      ctx.moveTo(outerLeft - 92 - spread, yBottom);
      ctx.lineTo(outerRight + 60 + spread, yBottom);
      ctx.stroke();
    }

    for (let row = 0; row < 6; row += 1) {
      const yTop = geom.top - 86 - row * 24;
      const yBottom = geom.bottom + 86 + row * 24;
      const spread = row * 18;
      for (let x = outerLeft - 72 - spread; x < outerRight + 40 + spread; x += 17) {
        const jx = x + rng() * 6;
        if (rng() > 0.1) placeSeat(jx, yTop + (rng() - 0.5) * 4);
        if (rng() > 0.1) placeSeat(jx + 8, yBottom + (rng() - 0.5) * 4);
      }
      const xLeft = outerLeft - 58 - row * 24;
      const xRight = outerRight + 58 + row * 24;
      for (let y = geom.top - 60; y < geom.bottom - 30; y += 17) {
        const jy = y + rng() * 6;
        if (rng() > 0.1) placeSeat(xLeft + (rng() - 0.5) * 4, jy);
        if (rng() > 0.1) placeSeat(xRight + (rng() - 0.5) * 4, jy + 8);
      }
    }
    crowdCache = canvas;
    crowdCacheKey = cacheKey;
    return crowdCache;
  } catch {
    return null;
  }
}

/**
 * Draw one wide, muted ad board with a funny, brand-free text.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The board left x.
 * @param {number} w - The board width.
 * @param {number} y - The board top y.
 * @param {string} text - The board text.
 * @param {number} index - Board index, for fill variety.
 * @returns {void}
 */
function drawAdBoard(r, x, w, y, text, index) {
  const fills = [
    shade(palette.surface2, 0.15),
    shade(teamColor(0), 0.5),
    shade(palette.surface2, 0.35),
    shade(teamColor(1), 0.5),
  ];
  r.shape.rect(x, y, w, 38, {
    fill: fills[index % fills.length],
    outline: null,
    width: 0,
  });
  r.text(text, x + w / 2, y + 20, {
    size: 22,
    weight: 800,
    align: 'center',
    baseline: 'middle',
    color: palette.textMuted,
    maxWidth: w - 28,
  });
}

/**
 * Draw the stadium surroundings behind the pitch: arena floor,
 * cached stands and crowd, animated jumpers and ad boards. Call
 * before the pitch so nothing covers play.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawStadium(r, view, time) {
  if (!r || !r.shape) {
    return;
  }
  const geom = pitchGeomOf(view && view.pitchGeom);
  const goalOut = geom.goalDepth + 14;
  const outerLeft = geom.left - goalOut;
  const outerRight = geom.right + goalOut;
  const rect = r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.w)
    ? r.view
    : { x: 0, y: 0, w: 1920, h: 1080 };
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.surface, outline: null, width: 0,
  });
  r.shape.roundRect(outerLeft - 52, geom.top - 46, outerRight - outerLeft + 104,
    geom.height + 92, 28, {
      fill: shade(palette.surface2, 0.3), outline: null, width: 0,
    });

  const doc = r.ctx && r.ctx.canvas ? r.ctx.canvas.ownerDocument : null;
  const cache = buildCrowdCache(doc, geom);
  if (cache && r.ctx && typeof r.ctx.drawImage === 'function') {
    r.ctx.drawImage(cache, REGION_X, REGION_Y, REGION_W, REGION_H);
  }

  const excitement = excitementOf(view || {}, time || 0);
  const ctx = r.ctx;
  if (ctx && jumpers.length > 0) {
    for (const bean of jumpers) {
      if (bean.x < rect.x - 20 || bean.x > rect.x + rect.w + 20
        || bean.y < rect.y - 20 || bean.y > rect.y + rect.h + 20) {
        continue;
      }
      const idleBob = Math.sin(time * 2 + bean.phase) * 1.6;
      const jump = excitement > 0.03
        ? Math.abs(Math.sin(time * 9 + bean.phase)) * (4 + 11 * excitement)
        : 0;
      drawBean(ctx, bean.x, bean.y - idleBob - jump, bean.color, bean.headColor, bean.size);
    }
  }

  // Top boards sit either side of the score pill; bottom boards span
  // the pitch width at this size.
  const topBoardW = Math.min(410, Math.max(180, geom.width * 0.24));
  drawAdBoard(r, geom.left + 60, topBoardW, geom.top - 46, TOP_ADS[0], 0);
  drawAdBoard(r, geom.right - 60 - topBoardW, topBoardW, geom.top - 46, TOP_ADS[1], 3);
  const bottomW = (geom.width - 120 - 30) / BOTTOM_ADS.length;
  BOTTOM_ADS.forEach((text, index) => {
    drawAdBoard(r, geom.left + 60 + index * (bottomW + 10), bottomW, geom.bottom + 8, text, index + 1);
  });
}

/**
 * Draw the four corner flags on the pitch corners. Call after the
 * pitch so the poles stand on the lines.
 * @param {object} r - The renderer drawing kit.
 * @param {number} time - The render time in seconds.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {void}
 */
export function drawCornerFlags(r, time, geomInput) {
  if (!r || !r.shape) {
    return;
  }
  const geom = pitchGeomOf(geomInput);
  const corners = [
    { x: geom.left, y: geom.top, team: 0, flagSide: 1 },
    { x: geom.right, y: geom.top, team: 1, flagSide: -1 },
    { x: geom.left, y: geom.bottom, team: 0, flagSide: 1 },
    { x: geom.right, y: geom.bottom, team: 1, flagSide: -1 },
  ];
  for (const corner of corners) {
    const sway = Math.sin((time || 0) * 3 + corner.x * 0.01 + corner.y * 0.01) * 2;
    const topX = corner.x + (corner.x === geom.left ? -9 : 9);
    const topY = corner.y - 36;
    r.shape.line([
      { x: corner.x, y: corner.y + 4 },
      { x: topX, y: topY },
    ], { outline: palette.ink, width: 4 });
    r.shape.polygon([
      { x: topX, y: topY },
      { x: topX + corner.flagSide * 24, y: topY + 8 + sway },
      { x: topX, y: topY + 16 },
    ], { fill: teamColor(corner.team), outline: palette.ink, width: 3 });
  }
}

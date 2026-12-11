// Track surface model: a course is a ribbon of samples along a centreline
// (heading, width, banking, cross-section profile). This module is the one
// place that turns samples into a smooth surface point and normal, so the
// simulation, the renderer, bots and shadows all agree and a marble rolls
// over sample and segment joins with no step or flicker. Pure data only:
// samples are plain objects built by courses/build.js.

import { clamp } from '../../src/engine/math.js';
import { RADIUS } from './movement.js';

const EPS = 1e-9;

/**
 * Surface height offset across the track at a lateral offset.
 * @param {object} sample - Sample (or interpolated params) {halfW, bank, sideRise, profilePow}.
 * @param {number} u - Lateral offset in metres (positive to the right).
 * @returns {number} Height above the centreline at that offset.
 */
export function profileHeight(sample, u) {
  const halfW = Math.max(0.2, sample.halfW || 1);
  const t = clamp(u / halfW, -1, 1);
  const rise = (sample.sideRise || 0) * Math.pow(Math.abs(t), sample.profilePow || 2);
  return (sample.bank || 0) * u + rise;
}

/**
 * Slope of the profile across the track at a lateral offset (dy per metre).
 * @param {object} sample - Sample params.
 * @param {number} u - Lateral offset.
 * @returns {number} Profile derivative across.
 */
export function profileSlope(sample, u) {
  const halfW = Math.max(0.2, sample.halfW || 1);
  const t = clamp(u / halfW, -1, 1);
  const pow = sample.profilePow || 2;
  const side = sample.sideRise || 0;
  const shape = side > 0 && Math.abs(t) > EPS
    ? (side * pow / halfW) * Math.sign(t) * Math.pow(Math.abs(t), pow - 1)
    : 0;
  return (sample.bank || 0) + shape;
}

/**
 * Surface point on one sample at a lateral offset.
 * @param {object} sample - Track sample.
 * @param {number} u - Lateral offset.
 * @returns {{x: number, y: number, z: number}} Surface point.
 */
export function sampleSurfacePoint(sample, u) {
  const clamped = clamp(u, -sample.halfW, sample.halfW);
  return {
    x: sample.x + sample.rx * clamped,
    y: sample.y + profileHeight(sample, clamped),
    z: sample.z + sample.rz * clamped,
  };
}

/**
 * Interpolated frame params between two samples.
 * @param {object} a - First sample.
 * @param {object} b - Second sample.
 * @param {number} f - Fraction 0..1.
 * @returns {object} Interpolated {x,y,z,rx,rz,hx,hz,halfW,bank,sideRise,profilePow,guard,s}.
 */
function interpParams(a, b, f) {
  const lerp = (p, q) => p + (q - p) * f;
  let rx = lerp(a.rx, b.rx);
  let rz = lerp(a.rz, b.rz);
  let hx = lerp(a.hx, b.hx);
  let hz = lerp(a.hz, b.hz);
  const rl = Math.hypot(rx, rz) || 1;
  const hl = Math.hypot(hx, hz) || 1;
  rx /= rl; rz /= rl; hx /= hl; hz /= hl;
  return {
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    rx, rz, hx, hz,
    halfW: lerp(a.halfW, b.halfW),
    bank: lerp(a.bank || 0, b.bank || 0),
    sideRise: lerp(a.sideRise || 0, b.sideRise || 0),
    profilePow: lerp(a.profilePow || 2, b.profilePow || 2),
    guard: f < 0.5 ? a.guard : b.guard,
    token: f < 0.5 ? a.token : b.token,
    s: lerp(a.s, b.s),
    mainProg: lerp(a.mainProg ?? a.s, b.mainProg ?? b.s),
  };
}

/**
 * Surface frame (point, normal, tangents) on a segment at fraction and offset.
 * @param {Array<object>} samples - Track samples.
 * @param {number} index - Segment start index.
 * @param {number} f - Fraction along the segment.
 * @param {number} u - Lateral offset (clamped to the track edge).
 * @returns {object} {point, normal, forward, right, params, u}.
 */
export function surfaceFrame(samples, index, f, u) {
  const a = samples[index];
  const b = samples[index + 1] || a;
  const params = interpParams(a, b, f);
  const clampedU = clamp(u, -params.halfW, params.halfW);
  const point = {
    x: params.x + params.rx * clampedU,
    y: params.y + profileHeight(params, clampedU),
    z: params.z + params.rz * clampedU,
  };
  const pa = sampleSurfacePoint(a, clampedU);
  const pb = sampleSurfacePoint(b, clampedU);
  let tx = pb.x - pa.x;
  let ty = pb.y - pa.y;
  let tz = pb.z - pa.z;
  const tl = Math.hypot(tx, ty, tz);
  if (tl > EPS) { tx /= tl; ty /= tl; tz /= tl; } else { tx = params.hx; ty = 0; tz = params.hz; }
  const slope = profileSlope(params, clampedU);
  let ux = params.rx;
  let uy = slope;
  let uz = params.rz;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  // Normal = across x along, oriented upward.
  let nx = uy * tz - uz * ty;
  let ny = uz * tx - ux * tz;
  let nz = ux * ty - uy * tx;
  const nl = Math.hypot(nx, ny, nz);
  if (nl > EPS) { nx /= nl; ny /= nl; nz /= nl; } else { nx = 0; ny = 1; nz = 0; }
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  return {
    point,
    normal: { x: nx, y: ny, z: nz },
    forward: { x: tx, y: ty, z: tz },
    right: { x: ux, y: uy, z: uz },
    params,
    u: clampedU,
  };
}

/**
 * Best track candidate on one sample list near a position.
 * @param {Array<object>} samples - Track samples.
 * @param {object} pos - Query position {x,y,z}.
 * @param {number} hintIndex - Segment index to centre the search on (-1 = all).
 * @param {number} window - Segments searched each side of the hint.
 * @param {number} lateralSlack - How far past the edge still counts.
 * @returns {?object} Candidate {index, frac, u, frame, score} or null.
 */
function bestOnTrack(samples, pos, hintIndex, window, lateralSlack) {
  if (!samples || samples.length < 2) return null;
  let from = 0;
  let to = samples.length - 2;
  if (Number.isFinite(hintIndex) && hintIndex >= 0 && samples.length > 2) {
    const hint = Math.floor(Math.min(hintIndex, samples.length - 2));
    from = Math.max(0, hint - window);
    to = Math.min(samples.length - 2, hint + window);
  }
  let best = null;
  for (let i = from; i <= to; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.noSurf || b.noSurf) continue;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let f = 0;
    if (lenSq > EPS) {
      f = clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / lenSq, 0, 1);
    }
    const cx = a.x + abx * f;
    const cz = a.z + abz * f;
    let rx = a.rx + (b.rx - a.rx) * f;
    let rz = a.rz + (b.rz - a.rz) * f;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const u = (pos.x - cx) * rx + (pos.z - cz) * rz;
    const halfW = a.halfW + (b.halfW - a.halfW) * f;
    if (Math.abs(u) > halfW + lateralSlack) continue;
    const frame = surfaceFrame(samples, i, f, u);
    const contactX = frame.point.x + frame.normal.x * RADIUS;
    const contactY = frame.point.y + frame.normal.y * RADIUS;
    const contactZ = frame.point.z + frame.normal.z * RADIUS;
    const score = (pos.x - contactX) ** 2 + (pos.y - contactY) ** 2 + (pos.z - contactZ) ** 2;
    if (!best || score < best.score) {
      best = { index: i, frac: f, u, frame, score };
    }
  }
  return best;
}

/**
 * Nearest track point regardless of lateral distance (for race progress,
 * fall checks and shadows). Searches the main track around a hint.
 * @param {object} course - Course definition.
 * @param {object} pos - Query position.
 * @param {number} hintIndex - Main segment hint (-1 = all).
 * @returns {?object} {index, frac, mainProg, surfaceY, frame, u} or null.
 */
export function nearestTrackPoint(course, pos, hintIndex = -1) {
  const samples = course.samples;
  if (!samples || samples.length < 2) return null;
  let from = 0;
  let to = samples.length - 2;
  if (Number.isFinite(hintIndex) && hintIndex >= 0 && samples.length > 2) {
    const hint = Math.floor(Math.min(hintIndex, samples.length - 2));
    from = Math.max(0, hint - 40);
    to = Math.min(samples.length - 2, hint + 40);
  }
  let best = null;
  for (let i = from; i <= to; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    if (!a || !b) continue;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let f = 0;
    if (lenSq > EPS) {
      f = clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / lenSq, 0, 1);
    }
    const frame = surfaceFrame(samples, i, f, 0);
    // Score by 3D distance to the surface point at the marble's lateral
    // offset (clamped), so stacked spiral levels stay apart.
    const cx = a.x + abx * f;
    const cz = a.z + abz * f;
    let rx = a.rx + (b.rx - a.rx) * f;
    let rz = a.rz + (b.rz - a.rz) * f;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const u = (pos.x - cx) * rx + (pos.z - cz) * rz;
    const full = surfaceFrame(samples, i, f, u);
    const dx = pos.x - full.point.x;
    const dy = pos.y - full.point.y;
    const dz = pos.z - full.point.z;
    const score = dx * dx + dy * dy + dz * dz;
    void frame;
    if (!best || score < best.score) {
      best = {
        index: i, frac: f, u, frame: full, score,
        mainProg: full.params.mainProg,
        surfaceY: full.point.y,
      };
    }
  }
  return best;
}

/**
 * Alt-track segment index nearest a main-progress value.
 * @param {Array<object>} samples - Alt samples (each with mainProg).
 * @param {number} mainProg - Main progress value.
 * @returns {number} Segment index hint.
 */
function altIndexForProg(samples, mainProg) {
  let lo = 0;
  let hi = samples.length - 2;
  let best = 0;
  let bestDist = Infinity;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const dist = Math.abs((samples[mid].mainProg ?? samples[mid].s) - mainProg);
    if (dist < bestDist) { bestDist = dist; best = mid; }
    if ((samples[mid].mainProg ?? samples[mid].s) < mainProg) lo = mid + 1;
    else hi = mid - 1;
  }
  return best;
}

/**
 * Full support query: track ribbon (main and shortcuts) plus disc, seesaw
 * and moving-block platforms. Returns the candidate whose contact point is
 * nearest the sphere centre, with a signed distance along its normal.
 * @param {object} course - Course definition.
 * @param {{x: number, y: number, z: number}} pos - Sphere centre.
 * @param {object} hint - {trackId, trackIndex, mainIndex, mainProg}.
 * @param {?object} platformAt - {discs, seesaws, movers} platform surface
 *   resolver from elements.js (mover surfaces need prop state), or null.
 * @param {number} time - Seconds since play started (for movers/seesaws).
 * @returns {?object} Support {kind, dist, point, normal, forward, right, u,
 *   trackId, trackIndex, mainIndex, mainProg, surfId, guard} or null.
 */
export function querySupport(course, pos, hint, platformAt, time) {
  const h = hint || {};
  const mainIndex = typeof h.mainIndex === 'number' ? h.mainIndex : -1;
  const trackId = typeof h.trackId === 'number' ? h.trackId : 0;
  let best = null;

  const consider = (candidate) => {
    if (!candidate) return;
    if (!best || candidate.score < best.score) best = candidate;
  };

  const mainHint = trackId === 0 && typeof h.trackIndex === 'number' ? h.trackIndex : mainIndex;
  const mainCand = bestOnTrack(course.samples, pos, mainHint, 36, RADIUS * 0.9);
  if (mainCand) {
    const { frame } = mainCand;
    const dist = (pos.x - frame.point.x) * frame.normal.x
      + (pos.y - frame.point.y) * frame.normal.y
      + (pos.z - frame.point.z) * frame.normal.z;
    consider({
      kind: 'track', trackId: 0, trackIndex: mainCand.index, index: mainCand.index,
      frac: mainCand.frac, u: mainCand.u, frame,
      point: frame.point, normal: frame.normal, forward: frame.forward, right: frame.right,
      dist, mainProg: frame.params.mainProg, mainIndex: mainCand.index,
      halfW: frame.params.halfW, guard: Boolean(frame.params.guard),
      score: mainCand.score, surfId: -1,
    });
  }

  const alts = course.altTracks || [];
  for (let alt = 0; alt < alts.length; alt += 1) {
    const samples = alts[alt].samples;
    let altHint = -1;
    if (trackId === alt + 1 && typeof h.trackIndex === 'number') altHint = h.trackIndex;
    else if (typeof h.mainProg === 'number') altHint = altIndexForProg(samples, h.mainProg);
    const cand = bestOnTrack(samples, pos, altHint, 40, RADIUS * 0.9);
    if (!cand) continue;
    const { frame } = cand;
    const dist = (pos.x - frame.point.x) * frame.normal.x
      + (pos.y - frame.point.y) * frame.normal.y
      + (pos.z - frame.point.z) * frame.normal.z;
    consider({
      kind: 'track', trackId: alt + 1, trackIndex: cand.index, index: cand.index,
      frac: cand.frac, u: cand.u, frame,
      point: frame.point, normal: frame.normal, forward: frame.forward, right: frame.right,
      dist, mainProg: frame.params.mainProg,
      mainIndex: typeof samples[cand.index].mainIndex === 'number'
        ? samples[cand.index].mainIndex : mainIndex,
      halfW: frame.params.halfW, guard: Boolean(frame.params.guard),
      score: cand.score, surfId: -1,
    });
  }

  if (platformAt && typeof platformAt === 'function') {
    const extras = platformAt(course, pos, time) || [];
    for (const cand of extras) {
      // A marble already riding a platform keeps it on ties (a docked
      // moving block shares its top height with the track at the edge).
      if (best && cand.kind === h.surfKind && cand.surfId === h.surfId
        && cand.score <= best.score + 0.16) {
        best = { ...cand, score: Math.min(cand.score, best.score) - 1e-9 };
      } else {
        consider(cand);
      }
    }
  }
  return best;
}

/**
 * Surface height under a position (for blob shadows): nearest track surface
 * at or below a reference height, or null beyond reach.
 * @param {object} course - Course definition.
 * @param {number} x - World x.
 * @param {number} z - World z.
 * @param {number} fromY - Highest surface accepted.
 * @param {number} hintIndex - Main segment hint.
 * @returns {?number} Surface height, or null.
 */
export function surfaceHeightAt(course, x, z, fromY, hintIndex = -1) {
  const near = nearestTrackPoint(course, { x, y: fromY, z }, hintIndex);
  if (!near) return null;
  const frame = near.frame;
  if (Math.abs(near.u) > frame.params.halfW + 0.4) return null;
  return frame.point.y <= fromY + 0.01 ? frame.point.y : null;
}

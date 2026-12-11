// Drift Derby bot racing-line data: an optimized line per track plus
// corner-speed profiles. Built once per track (outside the game state)
// from the public centerline geometry and cached here; bots then read
// it like a driver who has memorized the circuit. The line leans into
// each corner by an amount derived from the corner curvature and the
// road width, spread wide on entry and exit by smoothing, then refined
// once against the curvature of the line itself. Speed profiles add
// braking before corners (backward pass) and acceleration out of them
// (forward pass), so hard bots brake exactly late enough.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import { TOP_SPEED } from './kart.js';
import { SURFACES, distanceToPolyline } from './track.js';
import { optimumForTrack } from './bot-optimum.js';

const LINE_LIMIT = 0.74;
const CORNER_SPEED_K = 450;
const SURFACE_FACTOR = {
  road: 1, dirt: 0.97, grass: 0.9, sand: 0.88, ice: 0.78, snow: 0.92,
};
const packCache = new Map();

/**
 * Wrap a sample index into range.
 * @param {number} index - Any integer index.
 * @param {number} count - Sample count.
 * @returns {number} The wrapped index.
 */
export function wrapIndex(index, count) {
  return ((index % count) + count) % count;
}

/**
 * Triangular smoothing passes over a per-sample array, clamped per sample.
 * @param {Array<object>} samples - Centerline samples (for road widths).
 * @param {Array<number>} values - The values to smooth.
 * @param {number} halfWidth - Kernel half width in samples.
 * @param {number} passes - Number of smoothing passes.
 * @param {number} limitFraction - Clamp each value to half width times this.
 * @returns {Array<number>} The smoothed values.
 */
function smoothValues(samples, values, halfWidth, passes, limitFraction) {
  const count = samples.length;
  let current = values.slice();
  for (let pass = 0; pass < passes; pass += 1) {
    const source = current.slice();
    const next = new Array(count);
    for (let i = 0; i < count; i += 1) {
      let sum = 0;
      let weightSum = 0;
      for (let j = -halfWidth; j <= halfWidth; j += 1) {
        const weight = halfWidth + 1 - Math.abs(j);
        sum += source[wrapIndex(i + j, count)] * weight;
        weightSum += weight;
      }
      const limit = samples[i].w * limitFraction;
      next[i] = clamp(sum / weightSum, -limit, limit);
    }
    current = next;
  }
  return current;
}

/**
 * Curvature of a polyline of points, at a span of samples each side.
 * @param {Array<object>} points - Polyline points in driving order.
 * @param {number} span - Samples to each side for the tangent change.
 * @returns {Array<number>} Signed curvature per point.
 */
function polylineCurvature(points, span) {
  const count = points.length;
  const tangents = points.map((point, i) => {
    const a = points[wrapIndex(i - 1, count)];
    const b = points[wrapIndex(i + 1, count)];
    return Math.atan2(b.y - a.y, b.x - a.x);
  });
  const result = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const a = points[wrapIndex(i - span, count)];
    const b = points[wrapIndex(i + span, count)];
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    result[i] = wrapAngle(
      tangents[wrapIndex(i + span, count)] - tangents[wrapIndex(i - span, count)],
    ) / dist;
  }
  return result;
}

/**
 * Corner-speed factor for the surface at a point on the line.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} The factor, at most 1.
 */
function lineSurfaceFactor(track, x, y) {
  let surface = track.roadSurface;
  for (const zone of track.zones) {
    if (Math.hypot(x - zone.x, y - zone.y) <= zone.r) surface = zone.surface;
  }
  return SURFACE_FACTOR[surface] || 1;
}

/**
 * Resolve racing-line parameters for a track: an explicit override
 * (the offline optimizer evaluating a candidate), else the generated
 * optimum for the track, else the hand-tuned defaults.
 * @param {object} track - The runtime track.
 * @param {object} [override] - {limit, cornerK} candidate parameters.
 * @returns {{limit: number, cornerK: number}} The line parameters.
 */
function lineParamsFor(track, override) {
  const entry = override || (optimumForTrack(track.id) || {}).line || {};
  const limit = typeof entry.limit === 'number' ? entry.limit : LINE_LIMIT;
  const cornerK = typeof entry.cornerK === 'number' ? entry.cornerK : CORNER_SPEED_K;
  return {
    limit: clamp(limit, 0.3, 0.95),
    cornerK: clamp(cornerK, 100, 1400),
  };
}

/**
 * Cache key for a line pack built with particular parameters.
 * @param {object} track - The runtime track.
 * @param {object} params - The resolved line parameters.
 * @returns {string} The cache key.
 */
function packKeyFor(track, params) {
  return `${track.id}:${Math.round(params.limit * 1000)}:${Math.round(params.cornerK)}`;
}

/**
 * Build the cached line pack for a track: optimized offsets, line
 * curvature, corner speeds, pad positions and shortcut plans.
 * @param {object} track - The runtime track.
 * @param {object} [params] - The resolved line parameters.
 * @returns {object} The line pack.
 */
function buildPack(track, params) {
  const lineLimit = params ? params.limit : LINE_LIMIT;
  const cornerSpeedK = params ? params.cornerK : CORNER_SPEED_K;
  const samples = track.samples;
  const count = samples.length;

  // Cumulative centerline distance starting at sample 0.
  const cum = new Array(count).fill(0);
  for (let i = 1; i < count; i += 1) {
    cum[i] = cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
  }
  const closing = Math.hypot(samples[0].x - samples[count - 1].x, samples[0].y - samples[count - 1].y);
  const loopLength = cum[count - 1] + closing;

  const linePoint = (i, offset) => ({
    x: samples[i].x + samples[i].nx * offset,
    y: samples[i].y + samples[i].ny * offset,
  });

  // Ideal offsets saturate inside tight corners, then spread wide.
  let offsets = samples.map((sample) => clamp(
    sample.curvature * 70000, -sample.w * lineLimit, sample.w * lineLimit,
  ));
  offsets = smoothValues(samples, offsets, 10, 2, lineLimit);
  // One refinement round against the line's own curvature: where the
  // line still bends hard, lean further in; where it bends the wrong
  // way (overshoot), come back toward the center.
  let points = samples.map((sample, i) => linePoint(i, offsets[i]));
  const lineKappaRound = polylineCurvature(points, 5);
  offsets = offsets.map((offset, i) => {
    const limit = samples[i].w * lineLimit;
    const want = clamp(lineKappaRound[i] * 90000, -limit, limit);
    return clamp(offset * 0.55 + want * 0.45, -limit, limit);
  });
  offsets = smoothValues(samples, offsets, 10, 1, lineLimit);
  points = samples.map((sample, i) => linePoint(i, offsets[i]));

  let kappa = polylineCurvature(points, 3);
  kappa = smoothValues(samples, kappa, 2, 1, 10);
  const cornerSpeed = samples.map((sample, i) => {
    const base = TOP_SPEED / (1 + Math.abs(kappa[i]) * cornerSpeedK);
    return base * lineSurfaceFactor(track, points[i].x, points[i].y);
  });

  const pads = track.pads.map((pad) => {
    let bestIndex = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < count; i += 1) {
      const dx = samples[i].x - pad.x;
      const dy = samples[i].y - pad.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = i;
      }
    }
    const line = points[bestIndex];
    return {
      ...pad,
      distAlong: cum[bestIndex],
      lineDist: Math.hypot(pad.x - line.x, pad.y - line.y),
    };
  });

  // Kart distAlong values use the sample.dist numbering of track.js,
  // which starts at the closing segment; pack distances start at
  // sample 0. Keep the offset so bots convert with toPackDistance.
  const stateOffset = samples[0].dist;
  const toPack = (stateDist) => ((stateDist - stateOffset) % loopLength + loopLength) % loopLength;
  const indexAtPackDist = (packDist) => {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i < count; i += 1) {
      const gap = Math.abs(cum[i] - packDist);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    return best;
  };

  const shortcuts = track.shortcuts.map((shortcut) => {
    const cumShortcut = [0];
    for (let i = 1; i < shortcut.points.length; i += 1) {
      cumShortcut.push(cumShortcut[i - 1] + Math.hypot(
        shortcut.points[i].x - shortcut.points[i - 1].x,
        shortcut.points[i].y - shortcut.points[i - 1].y,
      ));
    }
    const cutLength = cumShortcut[cumShortcut.length - 1];
    const entryPackDist = toPack(shortcut.entryDist);
    const exitPackDist = toPack(shortcut.exitDist);
    const mainLength = ((exitPackDist - entryPackDist) % loopLength + loopLength) % loopLength;
    const surfaceSpeed = (SURFACES[shortcut.surface] || SURFACES.dirt).speed;
    // Time the main road at corner speeds along its samples, against
    // the narrow, slower shortcut plus a penalty for its bends and
    // the braking its mouths force.
    let mainTime = 0;
    let cursor = indexAtPackDist(entryPackDist);
    let walked = 0;
    while (walked < mainLength && mainLength > 0) {
      const next = (cursor + 1) % count;
      const ds = next === 0 ? loopLength - cum[cursor] : cum[next] - cum[cursor];
      mainTime += ds / Math.max(140, cornerSpeed[cursor]);
      walked += ds;
      cursor = next;
    }
    const cutTime = cutLength / (TOP_SPEED * surfaceSpeed * 0.82) + 0.6;
    let capSpeed = TOP_SPEED * surfaceSpeed * 0.92;
    for (let i = 1; i < shortcut.points.length - 1; i += 1) {
      const a = shortcut.points[i - 1];
      const b = shortcut.points[i];
      const c = shortcut.points[i + 1];
      const bend = Math.abs(wrapAngle(
        Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x),
      ));
      capSpeed = Math.min(capSpeed, (TOP_SPEED * surfaceSpeed) / (1 + bend * 1.1));
    }
    return {
      ...shortcut,
      entryPackDist,
      exitPackDist,
      cum: cumShortcut,
      cutLength,
      mainLength,
      ratio: mainTime > 0 ? cutTime / mainTime : 2,
      capSpeed: Math.max(180, capSpeed),
    };
  });

  return {
    trackId: track.id,
    lineParams: params || lineParamsFor(track, null),
    length: loopLength,
    stateOffset,
    cum,
    offsets,
    kappa,
    cornerSpeed,
    pads,
    shortcuts,
    profiles: new Map(),
  };
}

/**
 * Get the cached racing-line pack for a track, building it once per
 * parameter set. Without an override the generated optimum for the
 * track (or the defaults before the optimizer has run) is used.
 * @param {object} track - The runtime track.
 * @param {object} [override] - {limit, cornerK} line parameters.
 * @returns {object} The line pack.
 */
export function getLinePack(track, override) {
  const params = lineParamsFor(track, override);
  const key = packKeyFor(track, params);
  let pack = packCache.get(key);
  if (!pack) {
    pack = buildPack(track, params);
    packCache.set(key, pack);
    while (packCache.size > 24) {
      packCache.delete(packCache.keys().next().value);
    }
  }
  return pack;
}

/**
 * Convert a kart/track distAlong value into pack distance coordinates.
 * @param {object} pack - The line pack.
 * @param {number} stateDist - A distAlong in track.js numbering.
 * @returns {number} The distance in pack numbering, within one loop.
 */
export function toPackDistance(pack, stateDist) {
  const length = pack.length;
  return ((stateDist - pack.stateOffset) % length + length) % length;
}

/**
 * Forward distance between two pack distances, within one loop.
 * @param {object} pack - The line pack.
 * @param {number} from - Start pack distance.
 * @param {number} to - End pack distance.
 * @returns {number} Forward distance in [0, length).
 */
export function packForwardDistance(pack, from, to) {
  const length = pack.length;
  return ((to - from) % length + length) % length;
}

/**
 * Point on the centerline and racing line at a distance along the loop.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {number} dist - Distance along (wraps around the loop).
 * @returns {object} Center, line point, normal, width, curvature, offset.
 */
export function lineAtDistance(track, pack, dist) {
  const samples = track.samples;
  const count = samples.length;
  const length = pack.length;
  const wrapped = ((dist % length) + length) % length;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (pack.cum[mid] <= wrapped) low = mid;
    else high = mid - 1;
  }
  const a = samples[low];
  const b = samples[(low + 1) % count];
  const aDist = pack.cum[low];
  const bDist = low + 1 < count ? pack.cum[low + 1] : length;
  const segLen = Math.max(1, bDist - aDist);
  const t = clamp((wrapped - aDist) / segLen, 0, 1);
  const offsetA = pack.offsets[low];
  const offsetB = pack.offsets[(low + 1) % count];
  const offset = offsetA + (offsetB - offsetA) * t;
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  let nx = a.nx + (b.nx - a.nx) * t;
  let ny = a.ny + (b.ny - a.ny) * t;
  const nLen = Math.hypot(nx, ny) || 1;
  nx /= nLen;
  ny /= nLen;
  return {
    x,
    y,
    lineX: x + nx * offset,
    lineY: y + ny * offset,
    nx,
    ny,
    w: a.w + (b.w - a.w) * t,
    offset,
    kappa: pack.kappa[low] + (pack.kappa[(low + 1) % count] - pack.kappa[low]) * t,
    index: low,
    distAlong: wrapped,
  };
}

/**
 * Nearest arc position of a point on a shortcut polyline.
 * @param {object} plan - The shortcut plan from the line pack.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} Arc length along the shortcut.
 */
export function shortcutArcAt(plan, x, y) {
  const found = distanceToPolyline(plan.points, x, y);
  const segLen = plan.cum[found.seg + 1] - plan.cum[found.seg];
  return plan.cum[found.seg] + segLen * found.t;
}

/**
 * Point on a shortcut polyline at an arc length.
 * @param {object} plan - The shortcut plan from the line pack.
 * @param {number} arc - Arc length (clamped to the shortcut).
 * @returns {{x: number, y: number}} The point.
 */
export function pointOnShortcut(plan, arc) {
  const clamped = clamp(arc, 0, plan.cutLength);
  let seg = 0;
  while (seg < plan.cum.length - 2 && plan.cum[seg + 1] < clamped) seg += 1;
  const segLen = Math.max(1, plan.cum[seg + 1] - plan.cum[seg]);
  const t = clamp((clamped - plan.cum[seg]) / segLen, 0, 1);
  const a = plan.points[seg];
  const b = plan.points[seg + 1];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

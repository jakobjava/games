// Spline track building: centerline sampling, surfaces table, racing
// line, checkpoints, pads and shortcuts. Surface, wall and gate queries
// over the built track live in track-query.js.
//
// A track definition (see tracks/*.js) gives Catmull-Rom control points
// with a road half width each, an optional runoff strip of slow surface
// inside the walls, boost pads, jump pads, surface patches and shortcut
// corridors. buildTrack samples the spline into a dense centerline; the
// racing line offsets each sample toward the inside of upcoming corners.
// All of this is static data built outside the game state.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import { closestPointOnSegment } from '../../src/engine/collide.js';

const SAMPLE_STEP = 35;
const SEARCH_WINDOW = 48;

export const SURFACES = {
  road: { grip: 9.5, speed: 1, accel: 1, drag: 0.35 },
  dirt: { grip: 6.5, speed: 0.97, accel: 0.95, drag: 0.45 },
  grass: { grip: 5, speed: 0.62, accel: 0.65, drag: 1.1 },
  sand: { grip: 3.8, speed: 0.55, accel: 0.6, drag: 1.3 },
  ice: { grip: 1.35, speed: 0.94, accel: 0.9, drag: 0.2 },
  snow: { grip: 2.6, speed: 0.72, accel: 0.8, drag: 0.8 },
  // Props surface zones (ice/mud/water) and lava pits keep kart-scale
  // numbers here; the props library itself reports its own grip scale,
  // which games map through this table (see track-query.js).
  mud: { grip: 3.2, speed: 0.62, accel: 0.75, drag: 1.1 },
  water: { grip: 4.5, speed: 0.68, accel: 0.8, drag: 0.9 },
  lava: { grip: 3, speed: 0.55, accel: 0.7, drag: 1.2 },
};

/**
 * Catmull-Rom point on a closed loop of control points.
 * @param {Array<object>} points - Control points with x and y.
 * @param {number} index - Segment start index.
 * @param {number} t - Fraction along the segment, 0 to 1.
 * @returns {{x: number, y: number}} The spline point.
 */
function splinePoint(points, index, t) {
  const count = points.length;
  const p0 = points[(index - 1 + count) % count];
  const p1 = points[index % count];
  const p2 = points[(index + 1) % count];
  const p3 = points[(index + 2) % count];
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
      + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2
      + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Sample the spline into a centerline with tangents, widths and curvature.
 * @param {object} def - The track definition.
 * @returns {Array<object>} Samples in driving order.
 */
function buildSamples(def) {
  const points = def.points;
  const samples = [];
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    const approx = Math.hypot(next.x - points[index].x, next.y - points[index].y);
    const steps = Math.max(4, Math.round(approx / SAMPLE_STEP));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const at = splinePoint(points, index, t);
      samples.push({
        x: at.x,
        y: at.y,
        w: points[index].w + (next.w - points[index].w) * t,
        dist: 0,
        tx: 1,
        ty: 0,
        nx: 0,
        ny: 1,
        curvature: 0,
        lineX: at.x,
        lineY: at.y,
        lineOffset: 0,
      });
    }
  }
  let dist = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    const prev = samples[(index - 1 + samples.length) % samples.length];
    const next = samples[(index + 1) % samples.length];
    dist += Math.hypot(sample.x - prev.x, sample.y - prev.y);
    sample.dist = dist;
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    sample.tx = tx;
    sample.ty = ty;
    sample.nx = -ty;
    sample.ny = tx;
  }
  // Curvature from the tangent change over nearby samples, then a racing
  // line that leans into the corner by a smoothed, width-clamped offset.
  const count = samples.length;
  const offsets = new Array(count).fill(0);
  for (let index = 0; index < count; index += 1) {
    const behind = samples[(index - 6 + count) % count];
    const ahead = samples[(index + 6) % count];
    const base = samples[index];
    const span = Math.hypot(ahead.x - behind.x, ahead.y - behind.y) || 1;
    base.curvature = wrapAngle(Math.atan2(ahead.ty, ahead.tx) - Math.atan2(behind.ty, behind.tx)) / span;
  }
  for (let index = 0; index < count; index += 1) {
    let sum = 0;
    for (let j = -6; j <= 6; j += 1) {
      const sample = samples[(index + j + count) % count];
      const limit = sample.w * 0.55;
      sum += clamp(sample.curvature * 32000, -limit, limit);
    }
    offsets[index] = sum / 13;
  }
  for (let index = 0; index < count; index += 1) {
    const sample = samples[index];
    const limit = sample.w * 0.55;
    sample.lineOffset = clamp(offsets[index], -limit, limit);
    sample.lineX = sample.x + sample.nx * sample.lineOffset;
    sample.lineY = sample.y + sample.ny * sample.lineOffset;
  }
  return samples;
}

/**
 * Normalize the elevated (bridge) declarations of a track definition
 * into distance bands along the centerline. A section may give a center
 * fraction `at` with a pixel `span`, or `start`/`end` positions (each a
 * fraction of the loop when at most 1, otherwise pixels along it). This
 * is the generic crossing contract: any track can declare raised
 * sections and every system (simulation, bots, renderer, minimap)
 * reads the same bands from the built track.
 * @param {object} def - The track definition.
 * @param {number} length - The centerline loop length.
 * @returns {Array<object>} Bands with start distance, span and level.
 */
function elevatedBandsFor(def, length) {
  const toDist = (value) => (value <= 1 ? value * length : value);
  return (def.elevated || []).map((section) => {
    let start;
    let span;
    if (typeof section.start === 'number' && typeof section.end === 'number') {
      start = toDist(section.start);
      const end = toDist(section.end);
      span = ((end - start) % length + length) % length;
    } else {
      const center = toDist(typeof section.at === 'number' ? section.at : 0);
      span = typeof section.span === 'number' ? section.span : 950;
      start = center - span / 2;
    }
    return {
      start: ((start % length) + length) % length,
      span: Math.max(0, Math.min(length, span)),
      level: typeof section.level === 'number' ? Math.round(section.level) : 1,
    };
  });
}

/**
 * The driving level at a distance along the loop (0 ground, 1 raised).
 * @param {Array<object>} bands - Normalized elevated bands.
 * @param {number} length - The centerline loop length.
 * @param {number} dist - Distance along the centerline.
 * @returns {number} The level.
 */
function levelForDist(bands, length, dist) {
  for (const band of bands) {
    const forward = ((dist - band.start) % length + length) % length;
    if (forward <= band.span) return band.level;
  }
  return 0;
}

/**
 * The driving level at a distance along a built track.
 * @param {object} track - The runtime track.
 * @param {number} distAlong - Distance along the centerline.
 * @returns {number} The level, 0 for the ground level.
 */
export function levelAtDistance(track, distAlong) {
  if (!track || !track.elevatedBands || track.elevatedBands.length === 0) return 0;
  return levelForDist(track.elevatedBands, track.length, distAlong);
}

/**
 * Closest distance from a point to a polyline, with the closest point.
 * @param {Array<object>} points - Polyline points.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {{dist: number, x: number, y: number, seg: number}} The closest point.
 */
export function distanceToPolyline(points, x, y) {
  let best = null;
  for (let index = 0; index < points.length - 1; index += 1) {
    const close = closestPointOnSegment({ x, y }, points[index], points[index + 1]);
    const dist = Math.hypot(x - close.x, y - close.y);
    if (!best || dist < best.dist) {
      best = { dist, x: close.x, y: close.y, seg: index, t: close.t };
    }
  }
  if (!best) return { dist: Infinity, x: points[0].x, y: points[0].y, seg: 0, t: 0 };
  return best;
}

/**
 * Build the runtime track used by the simulation and the renderer.
 * @param {object} def - Track definition from tracks/*.js.
 * @returns {object} The runtime track.
 */
export function buildTrack(def) {
  const samples = buildSamples(def);
  const count = samples.length;
  const length = samples[count - 1].dist + Math.hypot(
    samples[0].x - samples[count - 1].x, samples[0].y - samples[count - 1].y,
  );
  const runoff = typeof def.runoff === 'number' ? def.runoff : 100;
  for (const sample of samples) {
    sample.wall = sample.w + runoff;
  }
  const elevatedBands = elevatedBandsFor(def, length);

  const gateCount = Math.max(4, def.checkpoints || 8);
  const checkpoints = [];
  // Explicit fractions let a track keep gates out of shortcut spans, so a
  // shortcut taker never misses a gate it cannot cross.
  const fractions = Array.isArray(def.checkpointFractions) && def.checkpointFractions.length >= 4
    ? def.checkpointFractions
    : null;
  for (let index = 0; index < (fractions ? fractions.length : gateCount); index += 1) {
    const sampleIndex = fractions
      ? Math.round(fractions[index] * count) % count
      : Math.round((index * count) / gateCount) % count;
    const sample = samples[sampleIndex];
    checkpoints.push({
      index: sampleIndex,
      x: sample.x,
      y: sample.y,
      nx: sample.nx,
      ny: sample.ny,
      tx: sample.tx,
      ty: sample.ty,
      half: sample.wall,
      dist: sample.dist,
      level: levelForDist(elevatedBands, length, sample.dist),
    });
  }

  const gatePads = [];
  const shortcuts = (def.shortcuts || []).map((shortcut, index) => {
    // Corner-cut the shortcut polyline (Chaikin smoothing, endpoints
    // kept) so its walls are rounded arcs instead of sharp kinks a
    // sliding kart could snag on.
    let points = shortcut.points.map((point) => ({ x: point.x, y: point.y }));
    for (let round = 0; round < 2 && points.length > 2; round += 1) {
      const cut = [points[0]];
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i];
        const b = points[i + 1];
        cut.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        cut.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      cut.push(points[points.length - 1]);
      points = cut;
    }
    const entry = nearestOnPoints(samples, points[0].x, points[0].y);
    const exit = nearestOnPoints(samples, points[points.length - 1].x, points[points.length - 1].y);
    const cum = [0];
    for (let i = 1; i < points.length; i += 1) {
      cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    }
    const cutLength = cum[cum.length - 1];
    const built = {
      id: shortcut.id || `shortcut-${index}`,
      points,
      cum,
      cutLength,
      w: shortcut.w || 78,
      runoff: typeof shortcut.runoff === 'number' ? shortcut.runoff : 45,
      surface: shortcut.surface || 'dirt',
      entryDist: entry.distAlong,
      exitDist: exit.distAlong,
      boostGateArc: null,
      gatePoint: null,
      gatePadArc: null,
    };
    if (shortcut.boostGate) {
      // A boost-gated shortcut: a striped gate partway along the cut
      // lets only boosted (or airborne) karts through, and a boost
      // pad just before it is the intended key. Unboosted karts
      // bounce off the gate and can retry over the pad.
      const pointAt = (arc) => {
        const clamped = Math.max(0, Math.min(cutLength, arc));
        let seg = 0;
        while (seg < cum.length - 2 && cum[seg + 1] < clamped) seg += 1;
        const segLen = Math.max(1, cum[seg + 1] - cum[seg]);
        const t = Math.max(0, Math.min(1, (clamped - cum[seg]) / segLen));
        const a = points[seg];
        const b = points[seg + 1];
        let tx = b.x - a.x;
        let ty = b.y - a.y;
        const len = Math.hypot(tx, ty) || 1;
        tx /= len;
        ty /= len;
        return {
          x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
          tx, ty, nx: -ty, ny: tx,
        };
      };
      built.boostGateArc = cutLength * 0.45;
      built.gatePoint = pointAt(built.boostGateArc);
      built.gatePadArc = Math.max(60, built.boostGateArc - 150);
      const padPoint = pointAt(built.gatePadArc);
      gatePads.push({
        // Deliberately narrower than the shortcut: threading the
        // pad is the skill the gate rewards.
        id: `${built.id}-gate-pad`,
        x: padPoint.x, y: padPoint.y, r: 54, level: 2, trackLevel: 0,
      });
    }
    return built;
  });

  // Item box rows: each declared row (a centerline fraction, or an
  // explicit point) places three boxes across the road. Box respawn
  // state lives in the game state; this static layout rides along
  // with the built track every client already rebuilds.
  const itemBoxes = [];
  (def.itemBoxes || []).forEach((row, rowIndex) => {
    if (row && typeof row.x === 'number' && typeof row.y === 'number') {
      itemBoxes.push({
        id: `box-${rowIndex}-1`,
        x: row.x, y: row.y, r: row.r || 58,
        trackLevel: levelForDist(
          elevatedBands, length, nearestOnPoints(samples, row.x, row.y).distAlong,
        ),
      });
      return;
    }
    const fraction = typeof row === 'number' ? row : (row && typeof row.at === 'number' ? row.at : 0);
    const dist = fraction * length;
    const at = sampleAtDistance({ samples, length }, dist);
    [-0.62, -0.31, 0, 0.31, 0.62].forEach((side, column) => {
      itemBoxes.push({
        id: `box-${rowIndex}-${column}`,
        x: at.x + at.nx * side * at.w,
        y: at.y + at.ny * side * at.w,
        r: 58,
        trackLevel: levelForDist(elevatedBands, length, dist),
        distAlong: dist,
      });
    });
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.x - sample.wall - 60);
    minY = Math.min(minY, sample.y - sample.wall - 60);
    maxX = Math.max(maxX, sample.x + sample.wall + 60);
    maxY = Math.max(maxY, sample.y + sample.wall + 60);
  }

  // Curb block length: an even number of blocks around the whole loop
  // (about 58 px each) so the alternating pattern wraps seamlessly at
  // the start line and never jumps at section joins.
  const curbBlocks = Math.max(2, 2 * Math.round(length / 116));

  return {
    id: def.id,
    name: def.name,
    theme: def.theme || 'meadow',
    roadSurface: def.roadSurface || 'road',
    offSurface: def.offSurface || 'grass',
    runoff,
    curbBlockLen: length / curbBlocks,
    samples,
    length,
    checkpoints,
    elevatedBands,
    pads: [
      ...(def.pads || []).map((pad, index) => ({
        id: pad.id || `pad-${index}`,
        x: pad.x, y: pad.y, r: pad.r || 85, level: pad.level || 2,
        trackLevel: levelForDist(
          elevatedBands, length, nearestOnPoints(samples, pad.x, pad.y).distAlong,
        ),
      })),
      ...gatePads,
    ],
    itemBoxes,
    jumps: (def.jumps || []).map((jump, index) => ({
      id: jump.id || `jump-${index}`,
      x: jump.x, y: jump.y, r: jump.r || 95,
      trackLevel: levelForDist(
        elevatedBands, length, nearestOnPoints(samples, jump.x, jump.y).distAlong,
      ),
    })),
    zones: (def.zones || []).map((zone) => ({
      x: zone.x, y: zone.y, r: zone.r, surface: zone.surface,
    })),
    // Props library map data (see src/props): the simulation builds the
    // live props from these in setup, clients rebuild the same static
    // layout from the track id, and only dynamic rows ride along in
    // snapshots. Each entry gains the driving level of the road under
    // it so bridges layer correctly.
    propDefs: (def.props || []).map((prop) => ({
      ...prop,
      trackLevel: levelForDist(
        elevatedBands, length, nearestOnPoints(samples, prop.x, prop.y).distAlong,
      ),
    })),
    shortcuts,
    bounds: {
      minX: Math.max(0, minX), minY: Math.max(0, minY),
      width: maxX + 200, height: maxY + 200,
    },
  };
}

/**
 * Nearest sample to a point by brute force (used while building only).
 * @param {Array<object>} samples - Centerline samples.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {{distAlong: number, index: number}} The nearest sample position.
 */
function nearestOnPoints(samples, x, y) {
  let bestIndex = 0;
  let bestDistSq = Infinity;
  for (let index = 0; index < samples.length; index += 1) {
    const dx = samples[index].x - x;
    const dy = samples[index].y - y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIndex = index;
    }
  }
  const sample = samples[bestIndex];
  return { distAlong: sample.dist, index: bestIndex };
}

/**
 * Find the closest centerline segment to a point.
 * @param {object} track - The runtime track.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [hint] - A nearby sample index to search around first.
 * @returns {object} Nearest segment info with lateral offset along the track.
 */
export function nearestOnTrack(track, x, y, hint) {
  const samples = track.samples;
  const count = samples.length;
  let bestIndex = 0;
  let bestDistSq = Infinity;
  const scan = (from, to) => {
    for (let index = from; index <= to; index += 1) {
      const at = ((index % count) + count) % count;
      const dx = samples[at].x - x;
      const dy = samples[at].y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = at;
      }
    }
  };
  let usedHint = false;
  if (Number.isInteger(hint) && hint >= 0 && hint < count) {
    scan(hint - SEARCH_WINDOW, hint + SEARCH_WINDOW);
    usedHint = true;
    // A best sample pinned to the window edge may be the wrong leg of a
    // hairpin, so fall back to a full scan in that case.
    const along = Math.abs(((bestIndex - hint + count * 1.5) % count) - count / 2);
    if (along > SEARCH_WINDOW - 3) usedHint = false;
  }
  if (!usedHint) {
    bestDistSq = Infinity;
    scan(0, count - 1);
  }

  let best = null;
  for (const segStart of [(bestIndex - 1 + count) % count, bestIndex]) {
    const segEnd = (segStart + 1) % count;
    const a = samples[segStart];
    const b = samples[segEnd];
    const close = closestPointOnSegment({ x, y }, a, b);
    const distSq = (x - close.x) * (x - close.x) + (y - close.y) * (y - close.y);
    if (!best || distSq < best.distSq) {
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const t = close.t;
      best = {
        distSq,
        index: segStart,
        t,
        x: close.x,
        y: close.y,
        distAlong: a.dist + segLen * t,
        w: a.w + (b.w - a.w) * t,
        wall: a.wall + (b.wall - a.wall) * t,
        tx: a.tx + (b.tx - a.tx) * t,
        ty: a.ty + (b.ty - a.ty) * t,
        nx: a.nx + (b.nx - a.nx) * t,
        ny: a.ny + (b.ny - a.ny) * t,
      };
    }
  }
  const nLen = Math.hypot(best.nx, best.ny) || 1;
  best.nx /= nLen;
  best.ny /= nLen;
  const tLen = Math.hypot(best.tx, best.ty) || 1;
  best.tx /= tLen;
  best.ty /= tLen;
  best.lateral = (x - best.x) * best.nx + (y - best.y) * best.ny;
  best.dist = Math.sqrt(best.distSq);
  best.lineX = best.x + best.nx * ((samples[bestIndex].lineOffset || 0));
  best.lineY = best.y + best.ny * ((samples[bestIndex].lineOffset || 0));
  return best;
}

/**
 * Point and direction on the centerline at a distance along the loop.
 * @param {object} track - The runtime track.
 * @param {number} dist - Distance along the centerline (wraps around).
 * @returns {object} The interpolated centerline point.
 */
export function sampleAtDistance(track, dist) {
  const samples = track.samples;
  const count = samples.length;
  const wrapped = ((dist % track.length) + track.length) % track.length;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (samples[mid].dist <= wrapped) low = mid;
    else high = mid - 1;
  }
  const a = samples[low];
  const b = samples[(low + 1) % count];
  const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const t = clamp((wrapped - a.dist) / segLen, 0, 1);
  let tx = a.tx + (b.tx - a.tx) * t;
  let ty = a.ty + (b.ty - a.ty) * t;
  const tLen = Math.hypot(tx, ty) || 1;
  tx /= tLen;
  ty /= tLen;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx,
    ty,
    nx: -ty,
    ny: tx,
    w: a.w + (b.w - a.w) * t,
    wall: a.wall + (b.wall - a.wall) * t,
    lineX: a.lineX + (b.lineX - a.lineX) * t,
    lineY: a.lineY + (b.lineY - a.lineY) * t,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    distAlong: wrapped,
    index: low,
  };
}

/**
 * Forward distance from one centerline position to another, in [0, length).
 * @param {object} track - The runtime track.
 * @param {number} from - Start distance.
 * @param {number} to - End distance.
 * @returns {number} The forward distance.
 */
export function forwardDistance(track, from, to) {
  const length = track.length;
  return ((to - from) % length + length) % length;
}

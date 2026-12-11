// The bot spline (path) for a course: point tracing while building, and
// cumulative lengths, closest-point queries and final assembly after.

const EPS = 1e-9;

/**
 * Linear interpolation between two numbers.
 * @param {number} a - Start value.
 * @param {number} b - End value.
 * @param {number} t - Fraction along the way.
 * @returns {number} The interpolated value.
 */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Add a path point unless it duplicates the last one.
 * @param {object} builder - The course builder.
 * @param {object} point - Path point {x, y, z} with optional flags.
 * @returns {void}
 */
export function pushPath(builder, point) {
  const last = builder.path[builder.path.length - 1];
  if (last && Math.abs(last.x - point.x) < 0.01
    && Math.abs(last.y - point.y) < 0.01 && Math.abs(last.z - point.z) < 0.01) {
    if (point.risk) last.risk = 1;
    if (point.hop) last.hop = 1;
    return;
  }
  builder.path.push(point);
}

/**
 * Trace the spline from its last point to a new end point, sampling every
 * 5 m at most. opts: {risk, hop} flags carried by the new points.
 * @param {object} builder - The course builder.
 * @param {object} end - End point {x, y, z}.
 * @param {object} [opts] - {risk, hop} flags.
 * @returns {void}
 */
export function tracePath(builder, end, opts = {}) {
  const from = builder.path.length
    ? builder.path[builder.path.length - 1]
    : { x: builder.x, y: builder.y, z: builder.z };
  const dist = Math.hypot(end.x - from.x, end.z - from.z);
  const steps = Math.max(1, Math.ceil(dist / 5));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const point = {
      x: lerp(from.x, end.x, t),
      y: lerp(from.y, end.y, t),
      z: lerp(from.z, end.z, t),
    };
    if (opts.risk) point.risk = 1;
    if (opts.hop && i === steps) point.hop = 1;
    pushPath(builder, point);
  }
}

/**
 * Cumulative 3D lengths along a path.
 * @param {Array<object>} path - Path points.
 * @returns {{cum: Array<number>, total: number}} Cumulative lengths.
 */
export function pathLengths(path) {
  const cum = [0];
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    cum.push(cum[i - 1] + len);
  }
  return { cum, total: cum[cum.length - 1] || 0 };
}

/**
 * Closest point on a path to a position, by XZ projection on segments.
 * Searches a window around hintIndex when one is given.
 * @param {Array<object>} path - Path points.
 * @param {Array<number>} cum - Cumulative lengths from pathLengths.
 * @param {{x: number, y: number, z: number}} pos - Query position.
 * @param {number} [hintIndex] - Segment index to centre the search on.
 * @param {number} [window] - Segments searched each side of the hint.
 * @returns {{progress: number, index: number, surfaceY: number}} Closest data.
 */
export function closestOnPath(path, cum, pos, hintIndex = -1, window = 28) {
  let from = 0;
  let to = path.length - 2;
  if (hintIndex >= 0 && path.length > 2) {
    from = Math.max(0, hintIndex - window);
    to = Math.min(path.length - 2, hintIndex + window);
  }
  let best = null;
  for (let i = from; i <= to; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq > EPS) {
      t = ((pos.x - a.x) * abx + (pos.z - a.z) * abz) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const distSq = (pos.x - cx) * (pos.x - cx) + (pos.z - cz) * (pos.z - cz);
    if (!best || distSq < best.distSq) {
      best = {
        distSq,
        index: i,
        progress: cum[i] + t * (cum[i + 1] - cum[i]),
        surfaceY: lerp(a.y, b.y, t),
      };
    }
  }
  if (!best) return { progress: 0, index: 0, surfaceY: pos.y };
  return { progress: best.progress, index: best.index, surfaceY: best.surfaceY };
}

/**
 * Finalize a built course: compute lengths, checkpoint progress values,
 * finish progress and shortcut entry/exit path indices.
 * @param {object} builder - The finished builder.
 * @returns {object} The course definition.
 */
export function finalizeCourse(builder) {
  const { cum, total } = pathLengths(builder.path);
  const course = {
    id: builder.id,
    name: builder.name,
    blocks: builder.blocks,
    path: builder.path,
    cum,
    totalLength: total,
    gaps: builder.gaps,
    spinners: builder.spinners,
    bumpers: builder.bumpers,
    boosts: builder.boosts,
    movers: builder.movers,
    shortcuts: builder.shortcuts.map((shortcut) => ({
      ...shortcut,
      entryIndex: closestOnPath(builder.path, cum, shortcut.entry).index,
      exitIndex: closestOnPath(builder.path, cum, shortcut.exit).index,
    })),
    startLine: builder.startLine,
    checkpoints: builder.checkpoints.map((point) => ({
      ...point,
      progress: closestOnPath(builder.path, cum, point).progress,
    })),
    finish: builder.finish,
    finishProgress: builder.finish
      ? closestOnPath(builder.path, cum, builder.finish).progress
      : total,
  };
  return course;
}

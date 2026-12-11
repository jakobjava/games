// Course builder: courses are authored as centreline segments (straights,
// curves, climbs, gaps) and sampled every couple of metres into ribbon
// samples. The same samples drive the physics surface, the rendered ribbon
// and the bot spline, so what is authored is exactly what is rolled on.

import { clamp } from '../../../src/engine/math.js';
import { createProps } from '../../../src/props/index.js';
import { profileHeight, surfaceFrame } from '../track.js';
import { attachFeatures } from './features.js';

const EPS = 1e-9;

/**
 * Quintic smootherstep on [0,1] (zero slope at both ends).
 * @param {number} x - Input fraction.
 * @returns {number} Smoothed fraction.
 */
function smoother(x) {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Trapezoidal turn profile: heading turns at a near-constant rate through
 * the middle of a segment, with smootherstep ramps at both ends. Compared
 * with a plain smootherstep (peak turn rate 1.875x the mean), the peak
 * curvature is about 1.33x, so hairpins flow at speed instead of spiking.
 * @param {number} x - Input fraction 0..1.
 * @returns {number} Turn progress 0..1 (zero slope at both ends).
 */
function turnFrac(x) {
  const f = clamp(x, 0, 1);
  const ramp = 0.25;
  const rate = 1 / (1 - ramp);
  // Integral of smootherstep from 0 to u.
  const smootherInt = (u) => {
    const t = clamp(u, 0, 1);
    return t * t * t * t * (t * (t - 3) + 2.5);
  };
  if (f < ramp) return rate * ramp * smootherInt(f / ramp);
  if (f > 1 - ramp) return 1 - rate * ramp * smootherInt((1 - f) / ramp);
  return rate * ramp * 0.5 + rate * (f - ramp);
}

/**
 * Forward and right vectors for a heading yaw (0 = -Z, positive turns left).
 * @param {number} yaw - Heading yaw.
 * @returns {{hx: number, hz: number, rx: number, rz: number}} Unit vectors.
 */
function headingVectors(yaw) {
  return {
    hx: -Math.sin(yaw), hz: -Math.cos(yaw),
    rx: Math.cos(yaw), rz: -Math.sin(yaw),
  };
}

/**
 * Create a course builder.
 * @param {string} id - Course id.
 * @param {string} name - Display name.
 * @param {object} [opts] - {pattern, trim} theme extras.
 * @returns {object} The builder (course under construction).
 */
export function createBuilder(id, name, opts = {}) {
  const builder = {
    id,
    name,
    theme: {
      pattern: (opts && opts.pattern) || 'stripes',
      trim: (opts && opts.trim) || 'accent',
    },
    samples: [],
    altTracks: [],
    checkpoints: [],
    gaps: [],
    discs: [],
    seesaws: [],
    propDefs: [],
    shortcuts: [],
    startLine: null,
    finish: null,
    x: 0,
    y: 0,
    z: 10,
    yaw: 0,
    grade: 0,
    s: 0,
    params: {
      halfW: 5, bank: 0, sideRise: 0, profilePow: 2, guard: false, token: 'sand',
    },
    shortcutState: null,
  };

  /**
   * Append one sample at the cursor with the given frame params.
   * @param {object} params - Frame params {halfW, bank, sideRise, profilePow, guard, token}.
   * @param {object} [extra] - {noSurf} extras.
   * @returns {object} The sample.
   */
  function pushSample(params, extra = {}) {
    const { hx, hz, rx, rz } = headingVectors(builder.yaw);
    const sample = {
      x: builder.x, y: builder.y, z: builder.z,
      hx, hz, rx, rz, yaw: builder.yaw,
      halfW: params.halfW, bank: params.bank || 0,
      sideRise: params.sideRise || 0, profilePow: params.profilePow || 2,
      guard: Boolean(params.guard), token: params.token || 'sand',
      noSurf: Boolean(extra.noSurf),
      s: builder.s, mainProg: builder.s, mainIndex: builder.samples.length,
    };
    builder.samples.push(sample);
    return sample;
  }

  /**
   * Add the initial sample behind the start line.
   * @param {object} [params] - Start platform params {width, token}.
   * @returns {object} The builder.
   */
  builder.begin = (params = {}) => {
    builder.x = 0;
    builder.y = 0;
    builder.z = 10;
    builder.yaw = 0;
    builder.grade = 0;
    builder.params = {
      halfW: (params.width || 12) / 2, bank: 0, sideRise: 0, profilePow: 2,
      guard: false, token: params.token || 'sand',
    };
    pushSample(builder.params);
    builder.seg(10, { width: params.width || 12, token: params.token || 'sand' });
    const start = builder.samples[builder.samples.length - 1];
    builder.startLine = {
      x: start.x, y: start.y, z: start.z, yaw: start.yaw, index: builder.samples.length - 1,
    };
    builder.checkpoints.push({ index: builder.samples.length - 1 });
    return builder;
  };

  /**
   * Lay one centreline segment. opts: {dy (total height change), curve
   * (total yaw change, radians), width, profile ('flat'|'halfpipe'|
   * 'funnel'), sideRise, bank, guard, token, noSurf, step}.
   * Grade, width and profile blend in over the first metres so joins are
   * continuous; yaw eases with smootherstep so curvature starts at zero.
   * @param {number} len - Segment length in metres.
   * @param {object} [opts] - Segment options.
   * @returns {object} Record {startIndex, endIndex}.
   */
  builder.seg = (len, opts = {}) => {
    const stepSize = opts.step || 2;
    const steps = Math.max(1, Math.ceil(len / stepSize));
    const stepLen = len / steps;
    const startIndex = builder.samples.length - 1;
    const startYaw = builder.yaw;
    const startGrade = builder.grade;
    const targetGrade = len > 0 ? (opts.dy || 0) / len : 0;
    const startParams = { ...builder.params };
    const targetHalfW = opts.width !== undefined ? opts.width / 2 : startParams.halfW;
    // Most of the course is a rounded channel: a U profile with raised,
    // guarded sides, so the marble rides up the walls in curves and stays
    // on the track at speed. Narrow beams keep a nearly flat, unguarded
    // profile (they are the risky shortcuts, never the main line).
    const isChannel = targetHalfW >= 2.2;
    const channelRise = clamp(targetHalfW * 0.42, 1.3, 2.3);
    const targetParams = {
      halfW: targetHalfW,
      bank: opts.bank !== undefined ? opts.bank : 0,
      sideRise: opts.sideRise !== undefined ? opts.sideRise
        : (opts.profile === 'funnel' ? 2.6
          : opts.profile === 'halfpipe' ? 2.0
          : (isChannel ? channelRise : 0.35)),
      profilePow: opts.profile === 'funnel' ? 1.7
        : (opts.profile === 'halfpipe' || isChannel ? 2.4 : 2),
      guard: opts.guard !== undefined ? Boolean(opts.guard) : isChannel,
      token: opts.token !== undefined ? opts.token : startParams.token,
    };
    const curve = opts.curve || 0;
    for (let i = 1; i <= steps; i += 1) {
      const fMid = (i - 0.5) / steps;
      const fEnd = i / steps;
      const yawMid = startYaw + curve * turnFrac(fMid);
      const gradeBlend = smoother(Math.min(1, (fMid * len) / 6));
      const grade = startGrade + (targetGrade - startGrade) * gradeBlend;
      const fx = -Math.sin(yawMid);
      const fz = -Math.cos(yawMid);
      builder.x += fx * stepLen;
      builder.z += fz * stepLen;
      builder.y += grade * stepLen;
      builder.s += stepLen;
      builder.yaw = startYaw + curve * turnFrac(fEnd);
      const blend = smoother(Math.min(1, (fEnd * len) / 6));
      const params = {
        halfW: startParams.halfW + (targetParams.halfW - startParams.halfW) * blend,
        bank: startParams.bank + (targetParams.bank - startParams.bank) * blend,
        sideRise: startParams.sideRise + (targetParams.sideRise - startParams.sideRise) * blend,
        profilePow: startParams.profilePow + (targetParams.profilePow - startParams.profilePow) * blend,
        guard: blend < 1 ? startParams.guard : targetParams.guard,
        token: targetParams.token,
      };
      pushSample(params, { noSurf: opts.noSurf });
    }
    builder.grade = targetGrade;
    builder.params = targetParams;
    return { startIndex, endIndex: builder.samples.length - 1 };
  };

  /**
   * Flat segment. opts are seg opts.
   * @param {number} len - Length.
   * @param {object} [opts] - Options.
   * @returns {object} Segment record.
   */
  builder.flat = (len, opts = {}) => builder.seg(len, { ...opts, dy: 0 });

  /**
   * Ramp segment with a total height change.
   * @param {number} len - Length.
   * @param {number} dy - Height change (negative is downhill).
   * @param {object} [opts] - Options.
   * @returns {object} Segment record.
   */
  builder.ramp = (len, dy, opts = {}) => builder.seg(len, { ...opts, dy });

  /**
   * Curved segment turning by totalYaw radians.
   * @param {number} len - Length.
   * @param {number} totalYaw - Total heading change (positive turns left).
   * @param {object} [opts] - Options (dy, width, bank, ...).
   * @returns {object} Segment record.
   */
  builder.curve = (len, totalYaw, opts = {}) => builder.seg(len, { ...opts, curve: totalYaw });

  /**
   * Narrow beam as the main route.
   * @param {number} len - Length.
   * @param {object} [opts] - {width, dy, curve, token}.
   * @returns {object} Segment record.
   */
  builder.beam = (len, opts = {}) => builder.seg(len, { width: opts.width || 1.9, ...opts });

  /**
   * Half-pipe channel segment.
   * @param {number} len - Length.
   * @param {object} [opts] - Options (sideRise, width, dy, token).
   * @returns {object} Segment record.
   */
  builder.halfPipe = (len, opts = {}) => builder.seg(len, { profile: 'halfpipe', ...opts });

  /**
   * Funnel segment (steep curved profile).
   * @param {number} len - Length.
   * @param {object} [opts] - Options.
   * @returns {object} Segment record.
   */
  builder.funnel = (len, opts = {}) => builder.seg(len, { profile: 'funnel', ...opts });

  /**
   * Gap with no surface to hop, jump or drop across.
   * @param {number} len - Gap length.
   * @param {object} [opts] - {dy (landing height change), token}.
   * @returns {object} The gap record (indices resolved at finalize).
   */
  builder.gap = (len, opts = {}) => {
    const startIndex = builder.samples.length - 1;
    const record = builder.seg(len, { noSurf: true, step: 1, dy: opts.dy || 0, token: opts.token });
    const gapRecord = {
      trackId: 0, startIndex, endIndex: record.endIndex, len, drop: -(opts.dy || 0),
    };
    builder.gaps.push(gapRecord);
    // The landing sample itself carries surface again, as a wide guarded
    // channel mouth: jumps land in a big forgiving trough, never on a beam.
    const landing = builder.samples[builder.samples.length - 1];
    landing.noSurf = false;
    landing.sideRise = Math.max(landing.sideRise || 0, 1.6);
    landing.profilePow = Math.max(landing.profilePow || 2, 2.4);
    landing.guard = true;
    return gapRecord;
  };

  /**
   * Record a checkpoint at the current sample.
   * @returns {object} The checkpoint record.
   */
  builder.checkpoint = () => {
    const record = { index: builder.samples.length - 1 };
    builder.checkpoints.push(record);
    return record;
  };

  /**
   * Record the finish at the current sample.
   * @returns {object} The finish record.
   */
  builder.finishHere = () => {
    builder.finish = { index: builder.samples.length - 1 };
    return builder.finish;
  };

  attachFeatures(builder);

  return builder;
};

/**
 * Cumulative 3D lengths along a path of points.
 * @param {Array<object>} path - Path points {x,y,z}.
 * @returns {{cum: Array<number>, total: number}} Cumulative lengths.
 */
export function pathLengths(path) {
  const cum = [0];
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  return { cum, total: cum[cum.length - 1] || 0 };
}

/**
 * Closest point on a sample path to a position (xz projection on segments,
 * surface height from the profile). Windowed around a hint when given.
 * @param {Array<object>} path - Samples.
 * @param {Array<number>} cum - Cumulative lengths (unused; samples carry s).
 * @param {{x: number, y: number, z: number}} pos - Query position.
 * @param {number} [hintIndex] - Segment index to centre the search on.
 * @param {number} [window] - Segments searched each side of the hint.
 * @returns {{progress: number, index: number, surfaceY: number}} Closest data.
 */
export function closestOnPath(path, cum, pos, hintIndex = -1, window = 36) {
  void cum;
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
    let f = 0;
    if (lenSq > EPS) {
      f = clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / lenSq, 0, 1);
    }
    let rx = a.rx + (b.rx - a.rx) * f;
    let rz = a.rz + (b.rz - a.rz) * f;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const u = (pos.x - (a.x + abx * f)) * rx + (pos.z - (a.z + abz * f)) * rz;
    const frame = surfaceFrame(path, i, f, u);
    const dx = pos.x - frame.point.x;
    const dy = pos.y - frame.point.y;
    const dz = pos.z - frame.point.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (!best || distSq < best.distSq) {
      best = {
        distSq, index: i,
        progress: frame.params.mainProg,
        surfaceY: frame.point.y,
      };
    }
  }
  if (!best) return { progress: 0, index: 0, surfaceY: pos.y };
  return { progress: best.progress, index: best.index, surfaceY: best.surfaceY };
}

/**
 * Finalize a built course: arc lengths, checkpoint/finish progress, gap
 * ranges and normalized props (the props library owns the prop defs).
 * @param {object} builder - The finished builder.
 * @returns {object} The course definition.
 */
export function finalizeCourse(builder) {
  const samples = builder.samples;
  // Recompute main arc lengths from the actual sample positions.
  let s = 0;
  samples.forEach((sample, index) => {
    if (index > 0) {
      const prev = samples[index - 1];
      s += Math.hypot(sample.x - prev.x, sample.y - prev.y, sample.z - prev.z);
    }
    sample.s = s;
    sample.mainProg = s;
    sample.mainIndex = index;
    sample.cum = s;
  });
  // Alt samples were placed against pre-finalize mainProg values; refresh
  // them from the mainIndex they were copied from.
  for (const alt of builder.altTracks) {
    let altS = 0;
    alt.samples.forEach((sample, index) => {
      if (index > 0) {
        const prev = alt.samples[index - 1];
        altS += Math.hypot(sample.x - prev.x, sample.y - prev.y, sample.z - prev.z);
      }
      sample.s = altS;
      const main = samples[sample.mainIndex];
      if (main) sample.mainProg = main.s;
    });
    alt.entryProg = samples[alt.entryIndex].s;
    alt.exitProg = samples[alt.exitIndex].s;
  }
  const propsTemplate = createProps(builder.propDefs, { dimension: '3d' });
  const byId = (index) => samples[index];
  const checkpoints = builder.checkpoints.map((record) => {
    const sample = byId(record.index);
    return {
      x: sample.x, y: sample.y, z: sample.z, yaw: sample.yaw,
      index: record.index, progress: sample.s,
    };
  });
  const finishSample = builder.finish ? byId(builder.finish.index) : samples[samples.length - 1];
  const course = {
    id: builder.id,
    name: builder.name,
    theme: builder.theme,
    samples,
    path: samples,
    cum: samples.map((sample) => sample.s),
    totalLength: s,
    altTracks: builder.altTracks,
    shortcuts: builder.altTracks,
    checkpoints,
    discs: builder.discs,
    seesaws: builder.seesaws,
    propDefs: builder.propDefs,
    propsTemplate,
    movers: propsTemplate.filter((prop) => prop.type === 'movingBlock'),
    gaps: builder.gaps.map((gap) => ({
      ...gap,
      x: samples[gap.startIndex].x, y: samples[gap.startIndex].y, z: samples[gap.startIndex].z,
      s0: samples[gap.startIndex].s, s1: samples[gap.endIndex].s,
      drop: Math.max(0, samples[gap.startIndex].y - samples[gap.endIndex].y),
    })),
    startLine: {
      x: builder.startLine.x, y: builder.startLine.y, z: builder.startLine.z,
      yaw: builder.startLine.yaw, index: builder.startLine.index,
      progress: samples[builder.startLine.index].s,
    },
    finish: {
      x: finishSample.x, y: finishSample.y, z: finishSample.z,
      yaw: finishSample.yaw, index: builder.finish ? builder.finish.index : samples.length - 1,
      progress: finishSample.s,
    },
    finishProgress: finishSample.s,
  };
  // Convenience prop groupings for bots, tests and the renderer.
  course.spinners = propsTemplate.filter((prop) => prop.type === 'spinner');
  course.bumpers = propsTemplate.filter((prop) => prop.type === 'bumper');
  course.boosts = propsTemplate.filter((prop) => prop.type === 'boost');
  course.jumpPads = propsTemplate.filter((prop) => prop.type === 'jumpPad');
  course.conveyors = propsTemplate.filter((prop) => prop.type === 'conveyor');
  return course;
}

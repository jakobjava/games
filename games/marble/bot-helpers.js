import { closestOnPath } from './courses/build.js';
import { moverCenterAt } from './elements.js';
import { groundVectors } from './movement.js';

// Bot course-reading helpers: difficulty settings, feature progress
// ranges (movers, spinners, discs, seesaws), track point queries and
// curvature. Pure reads over the course definition, cached per course.

export const SETTINGS = {
  easy: {
    thinkTicks: 36, speed: 7, riskSpeed: 4.2, lookahead: 6, lineError: 1.4,
    turnRate: 2.4, gain: 0.24, latAccel: 4.2, dashChance: 0, shortcut: false,
  },
  normal: {
    thinkTicks: 18, speed: 10, riskSpeed: 5.2, lookahead: 9, lineError: 0.7,
    turnRate: 4, gain: 0.3, latAccel: 6, dashChance: 0.35, shortcut: false,
  },
  hard: {
    thinkTicks: 9, speed: 12.5, riskSpeed: 6.5, lookahead: 12, lineError: 0.22,
    turnRate: 6.5, gain: 0.38, latAccel: 7.5, dashChance: 0.8, shortcut: true,
  },
};

const progCache = new Map();

/**
 * Yaw that faces from one point toward another.
 * @param {object} from - Start point {x, z}.
 * @param {object} to - Target point {x, z}.
 * @returns {number} The yaw in radians.
 */
export function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/**
 * Main-track progress values for course features, computed once.
 * @param {object} course - The course definition.
 * @returns {object} {movers, spinners, discs, seesaws} with progress ranges.
 */
export function featureProgs(course) {
  let cached = progCache.get(course.id);
  if (cached) return cached;
  const at = (point) => closestOnPath(course.samples, course.cum, point).progress;
  cached = {
    movers: course.movers.map((prop, index) => ({
      prop,
      index,
      entryProg: at({ x: prop.sx, y: prop.sy + (prop.h || 0), z: prop.sz }),
      exitProg: at({ x: prop.tx, y: prop.ty + (prop.h || 0), z: prop.tz }),
    })),
    spinners: course.spinners.map((prop) => ({
      prop, prog: at({ x: prop.x, y: prop.y, z: prop.z }),
    })),
    discs: course.discs.map((disc) => ({
      disc, prog: at({ x: disc.x, y: disc.topY, z: disc.z }),
    })),
    seesaws: course.seesaws.map((seesaw) => ({
      seesaw, prog: at({ x: seesaw.x, y: seesaw.y, z: seesaw.z }),
    })),
  };
  progCache.set(course.id, cached);
  return cached;
}

/**
 * Main sample at or after a progress value.
 * @param {object} course - Course definition.
 * @param {number} prog - Progress along the main track.
 * @returns {object} The sample.
 */
export function mainSampleAt(course, prog) {
  const samples = course.samples;
  let lo = 0;
  let hi = samples.length - 1;
  let index = samples.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s >= prog) {
      index = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return samples[index];
}

/**
 * Point ahead on the marble's current track (alt samples, then main).
 * @param {object} course - Course definition.
 * @param {object} me - The bot marble.
 * @param {number} dist - Distance ahead in metres.
 * @returns {object} Target sample-like point {x,y,z,halfW,guard,sideRise}.
 */
export function pointAhead(course, me, dist) {
  const trackId = me.trackId || 0;
  if (trackId > 0) {
    const alt = course.altTracks[trackId - 1];
    if (alt) {
      const samples = alt.samples;
      let index = typeof me.trackIndex === 'number' ? me.trackIndex : 0;
      const targetS = (samples[Math.min(index, samples.length - 1)].s || 0) + dist;
      while (index < samples.length - 1 && samples[index].s < targetS) index += 1;
      if (samples[index].s >= targetS - 0.05 || index < samples.length - 1) {
        if (samples[index].s >= targetS - 0.05) return samples[index];
      }
      // Past the alt exit: continue on the main track.
      const remaining = dist - Math.max(0, samples[samples.length - 1].s
        - (samples[Math.min(me.trackIndex || 0, samples.length - 1)].s || 0));
      return mainSampleAt(course, alt.exitProg + Math.max(2, remaining));
    }
  }
  return mainSampleAt(course, (me.progress || 0) + dist);
}

/**
 * Curvature (rad per metre) of the main track around a sample index.
 * @param {object} course - Course definition.
 * @param {number} index - Sample index.
 * @returns {number} Curvature magnitude.
 */
export function curvatureAt(course, index) {
  const samples = course.samples;
  const a = samples[Math.max(0, index - 2)];
  const b = samples[Math.min(samples.length - 1, index + 2)];
  if (!a || !b) return 0;
  const cross = a.hx * b.hz - a.hz * b.hx;
  const dot = a.hx * b.hx + a.hz * b.hz;
  const angle = Math.abs(Math.atan2(cross, dot));
  const dist = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
  return angle / dist;
}

/**
 * Convert a desired world force direction into a move input for a yaw.
 * @param {object} dir - Desired force {x, z}, length at most 1.
 * @param {number} yaw - Current camera yaw.
 * @returns {{x: number, y: number}} Move input (y negative is forward).
 */
export function worldToMove(dir, yaw) {
  const { forward, right } = groundVectors(yaw);
  return {
    x: dir.x * right.x + dir.z * right.z,
    y: -(dir.x * forward.x + dir.z * forward.z),
  };
}


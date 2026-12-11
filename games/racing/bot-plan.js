// Drift Derby speed and corner planning on top of the racing line in
// bot-line.js: per-difficulty speed profiles (corner speeds with
// backward braking and forward acceleration passes) and next-corner
// detection used for drift planning. Pure functions of the cached
// line pack; no state lives here.

import { clamp } from '../../src/engine/math.js';
import { lineAtDistance, wrapIndex } from './bot-line.js';

/**
 * Speed profile for a difficulty: corner speeds with a backward braking
 * pass and a forward acceleration pass around the whole loop.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {string} key - Cache key (the bot difficulty).
 * @param {object} params - {cornerScale, topSpeed, brakeDecel, accel}.
 * @returns {Array<number>} Target speed per centerline sample.
 */
export function getSpeedProfile(track, pack, key, params) {
  const cached = pack.profiles.get(key);
  if (cached) return cached;
  const count = track.samples.length;
  const speeds = pack.cornerSpeed.map((speed) => Math.min(
    params.topSpeed, speed * params.cornerScale,
  ));
  const segLen = (i) => {
    const next = (i + 1) % count;
    const a = pack.cum[i];
    const b = next === 0 ? pack.length : pack.cum[next];
    return Math.max(10, b - a);
  };
  for (let loop = 0; loop < 3; loop += 1) {
    for (let i = count - 1; i >= 0; i -= 1) {
      const next = speeds[(i + 1) % count];
      const allowed = Math.sqrt(next * next + 2 * params.brakeDecel * segLen(i));
      if (allowed < speeds[i]) speeds[i] = allowed;
    }
  }
  for (let loop = 0; loop < 2; loop += 1) {
    for (let i = 0; i < count; i += 1) {
      const prev = speeds[wrapIndex(i - 1, count)];
      const allowed = Math.sqrt(prev * prev + 2 * params.accel * segLen(wrapIndex(i - 1, count)));
      if (allowed < speeds[i]) speeds[i] = allowed;
    }
  }
  for (let i = 0; i < count; i += 1) {
    speeds[i] = Math.max(120, speeds[i]);
  }
  pack.profiles.set(key, speeds);
  return speeds;
}

/**
 * Profile speed interpolated at a distance along the loop.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {Array<number>} profile - Speeds per sample.
 * @param {number} dist - Distance along (wraps).
 * @returns {number} The interpolated speed in px/s.
 */
export function speedAtDistance(track, pack, profile, dist) {
  const at = lineAtDistance(track, pack, dist);
  const count = profile.length;
  const a = profile[at.index];
  const b = profile[(at.index + 1) % count];
  const segA = pack.cum[at.index];
  const segB = at.index + 1 < count ? pack.cum[at.index + 1] : pack.length;
  const t = clamp((at.distAlong - segA) / Math.max(1, segB - segA), 0, 1);
  return a + (b - a) * t;
}

/**
 * The next corner ahead: segment where line curvature stays one sign.
 * @param {object} track - The runtime track.
 * @param {object} pack - The line pack.
 * @param {Array<number>} profile - Speeds per sample.
 * @param {number} fromDist - Distance to start scanning from.
 * @param {number} kappaThresh - Curvature that counts as cornering.
 * @param {number} maxScan - How far ahead to scan, in px.
 * @returns {?object} Corner entry/exit distances, sign, bend and length.
 */
export function findNextCorner(track, pack, profile, fromDist, kappaThresh, maxScan) {
  const count = track.samples.length;
  const segDs = (i) => {
    const next = (i + 1) % count;
    return next === 0 ? pack.length - pack.cum[i] : pack.cum[next] - pack.cum[i];
  };
  const keepsCorner = (i, sign) => Math.sign(pack.kappa[i]) === sign
    && Math.abs(pack.kappa[i]) >= kappaThresh * 0.45;

  const start = lineAtDistance(track, pack, fromDist);
  let entry = -1;
  let sign = 0;
  let travelled = 0;
  for (let step = 0; step < count; step += 1) {
    const i = wrapIndex(start.index + step, count);
    if (step > 0) travelled += segDs(wrapIndex(i - 1, count));
    if (travelled > maxScan) break;
    if (Math.abs(pack.kappa[i]) >= kappaThresh) {
      entry = i;
      sign = Math.sign(pack.kappa[i]);
      break;
    }
  }
  if (entry < 0) return null;

  // Extend from the entry while curvature holds its sign, bridging a
  // single-sample dip so a noisy mid-corner sample ends nothing.
  let exit = entry;
  let bend = Math.abs(pack.kappa[entry]) * segDs(entry);
  let length = segDs(entry);
  let speedSum = profile[entry];
  let speedCount = 1;
  let cursor = entry;
  for (let step = 0; step < count; step += 1) {
    const next = wrapIndex(cursor + 1, count);
    if (keepsCorner(next, sign)) {
      bend += Math.abs(pack.kappa[next]) * segDs(next);
      length += segDs(next);
      speedSum += profile[next];
      speedCount += 1;
      exit = next;
      cursor = next;
      continue;
    }
    const after = wrapIndex(cursor + 2, count);
    if (keepsCorner(next, sign) || !keepsCorner(after, sign)) break;
    bend += Math.abs(pack.kappa[next]) * segDs(next) + Math.abs(pack.kappa[after]) * segDs(after);
    length += segDs(next) + segDs(after);
    speedSum += profile[next] + profile[after];
    speedCount += 2;
    exit = after;
    cursor = after;
  }
  return {
    entryDist: pack.cum[entry],
    exitDist: pack.cum[exit],
    sign,
    bend,
    length,
    avgSpeed: speedSum / speedCount,
  };
}


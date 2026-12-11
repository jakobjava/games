// Offline optimizer for Drift Derby hard bots. Run by hand:
//
//   timeout 1500 node tools/optimize-racing.mjs [trackId ...]
//
// It searches the best driving per track (racing-line width and corner
// speed shape, braking and acceleration profile, drift start and
// release timing, boost-pad aim, shortcut and teleporter use, hazard
// handling, and per-corner drift start/release points) with real
// simulated laps of the actual kart physics: every candidate drives
// two laps through the real game step and its best lap is scored.
// The search is coordinate descent with shrinking steps, seeded
// random probes, a local refinement around the incumbent, and a
// per-corner drift pass; each entry also records the theoretical
// bound (the racing line driven flat out at top speed) and how far
// the validated lap sits from it. Winners are written to
// games/racing/bot-optimum.js, which the bot follows (hard with tiny
// noise, normal scaled back). Nothing here is part of the game at
// runtime; it only produces that data file.

import { writeFileSync } from 'node:fs';
import { createSimulation } from '../src/engine/sim.js';
import { createRng } from '../src/engine/rng.js';
import racing from '../games/racing/game.js';
import { botInputWith } from '../games/racing/bot.js';
import { BOT_OPTIMUM } from '../games/racing/bot-optimum.js';
import { TOP_SPEED } from '../games/racing/kart.js';
import { SURFACES } from '../games/racing/track.js';
import { getLinePack } from '../games/racing/bot-line.js';
import { findNextCorner, getSpeedProfile } from '../games/racing/bot-plan.js';
import { TRACK_IDS, getTrack } from '../games/racing/tracks/index.js';

const SEARCH_SEED = 7;
const VALIDATE_SEEDS = [7, 42, 99];
const MAX_TICKS = 60 * 240;

const BASELINE = {
  lineParams: { limit: 0.74, cornerK: 450 },
  cornerScale: 1.75,
  brakeDecel: 1100,
  accel: 640,
  lookaheadScale: 1.08,
  driftStartScale: 1,
  driftDurationScale: 1,
  driftCooldownTicks: 42,
  driftMinSpeed: 240,
  driftMinBend: 0.28,
  kappaThresh: 0.0009,
  padAimDist: 340,
  padAimRange: 330,
  boxAimRange: 340,
  itemChance: 1,
  trickChance: 1,
  draftChance: 0.9,
  shortcutMaxRatio: 0.97,
  shortcutSpeedScale: 1,
  teleportMaxRatio: 0.98,
  hazardRange: 420,
  hazardSlow: 0.55,
  driftCorners: {},
};

// Coordinate search space: [flat key or line key, step, min, max].
// Line keys are written "line.limit" / "line.cornerK".
const SPACE = [
  ['cornerScale', 0.18, 1.2, 2.6],
  ['brakeDecel', 180, 600, 1900],
  ['accel', 90, 420, 1100],
  ['lookaheadScale', 0.1, 0.8, 1.45],
  ['driftStartScale', 0.15, 0.55, 1.7],
  ['driftDurationScale', 0.1, 0.85, 1.35],
  ['driftCooldownTicks', 14, 0, 90],
  ['driftMinSpeed', 40, 160, 360],
  ['driftMinBend', 0.07, 0.12, 0.55],
  ['kappaThresh', 0.00015, 0.0005, 0.0016],
  ['padAimDist', 70, 60, 560],
  ['padAimRange', 60, 120, 600],
  ['shortcutMaxRatio', 0.12, 0, 1.05],
  ['shortcutSpeedScale', 0.06, 0.82, 1.08],
  ['teleportMaxRatio', 0.12, 0, 1.05],
  ['hazardRange', 60, 140, 640],
  ['hazardSlow', 0.08, 0.35, 0.95],
  ['line.limit', 0.06, 0.5, 0.74],
  ['line.cornerK', 90, 220, 850],
];

/**
 * Read one candidate field.
 * @param {object} params - The candidate parameters.
 * @param {string} key - Flat key or "line.something".
 * @returns {number} The field value.
 */
function readField(params, key) {
  return key.startsWith('line.') ? params.lineParams[key.slice(5)] : params[key];
}

/**
 * Write one candidate field.
 * @param {object} params - The candidate parameters to mutate.
 * @param {string} key - Flat key or "line.something".
 * @param {number} value - The new value.
 * @returns {void}
 */
function writeField(params, key, value) {
  if (key.startsWith('line.')) params.lineParams[key.slice(5)] = value;
  else params[key] = value;
}

/**
 * Copy candidate parameters deeply enough for the search.
 * @param {object} params - The candidate parameters.
 * @returns {object} An independent copy.
 */
function cloneParams(params) {
  return {
    ...params,
    lineParams: { ...params.lineParams },
    driftCorners: JSON.parse(JSON.stringify(params.driftCorners || {})),
  };
}

/**
 * Drive one candidate for two laps on one seed through the real game
 * simulation and score its best lap.
 * @param {string} trackId - The track to race.
 * @param {object} params - The candidate driving parameters.
 * @param {number} seed - The simulation seed.
 * @returns {{time: number, finished: boolean, wallHits: number}} Result.
 */
function evaluate(trackId, params, seed) {
  const sim = createSimulation(racing, {
    players: [{
      id: 'p1', name: 'Optimizer', slot: 0, team: null, isBot: false, difficulty: null,
    }],
    teams: [],
    mode: 'ffa',
    seed,
    settings: { track: trackId, laps: 2 },
  });
  const ctx = {
    players: [{ id: 'p1', difficulty: 'perfect' }],
    memory: {},
    rng: createRng(`optimum-${trackId}-${seed}`),
    tick: 0,
    time: 0,
    mode: 'ffa',
    settings: { track: trackId, laps: 2 },
  };
  let wallHits = 0;
  while (!sim.isOver() && sim.tick < MAX_TICKS) {
    ctx.tick = sim.tick;
    ctx.time = sim.time;
    const input = botInputWith(sim.state, 'p1', ctx, params);
    sim.step({ p1: input });
    for (const event of sim.drainEvents()) {
      if (event.type === 'wallHit') wallHits += 1;
    }
  }
  const kart = sim.state.karts[0];
  if (!kart.finished || kart.bestLapTime === null || kart.bestLapTime === undefined) {
    return { time: 9999, finished: false, wallHits };
  }
  return { time: kart.bestLapTime, finished: true, wallHits };
}

/**
 * Mean best lap over the validation seeds for a candidate.
 * @param {string} trackId - The track to race.
 * @param {object} params - The candidate driving parameters.
 * @returns {number} The mean best lap, or a large number if unfinished.
 */
function validate(trackId, params) {
  let total = 0;
  for (const seed of VALIDATE_SEEDS) {
    const result = evaluate(trackId, params, seed);
    if (!result.finished) return 9999;
    total += result.time;
  }
  return total / VALIDATE_SEEDS.length;
}

/**
 * Theoretical bound for a track: the length of the racing line (with
 * the candidate line parameters) driven flat out at the road surface
 * top speed, ignoring braking, corners and acceleration. Boost pads
 * and shortcuts can beat it, so it is a reference line, not a wall:
 * the gap says how much cornering and traffic still cost.
 * @param {string} trackId - The track to measure.
 * @param {object} params - The candidate parameters (line shape).
 * @returns {number} Bound lap time in seconds.
 */
function boundLapTime(trackId, params) {
  const track = getTrack(trackId);
  const pack = getLinePack(track, params.lineParams);
  const samples = track.samples;
  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const ax = a.x + a.nx * pack.offsets[i];
    const ay = a.y + a.ny * pack.offsets[i];
    const nextOffset = pack.offsets[(i + 1) % count];
    const bx = b.x + b.nx * nextOffset;
    const by = b.y + b.ny * nextOffset;
    length += Math.hypot(bx - ax, by - ay);
  }
  const surface = SURFACES[track.roadSurface] || SURFACES.road;
  return length / (TOP_SPEED * surface.speed);
}

/**
 * Enumerate the corners of a track as tuning buckets: repeatedly ask
 * the bot planner for the next corner, stepping past each exit.
 * @param {string} trackId - The track to enumerate.
 * @param {object} params - The candidate parameters for the profile.
 * @returns {Array<string>} Corner keys (entry distance buckets).
 */
function cornerBuckets(trackId, params) {
  const track = getTrack(trackId);
  const pack = getLinePack(track, params.lineParams);
  const profile = getSpeedProfile(track, pack, `optimize-${trackId}`, {
    cornerScale: params.cornerScale,
    topSpeed: TOP_SPEED,
    brakeDecel: params.brakeDecel,
    accel: params.accel,
  });
  const keys = [];
  const seen = new Set();
  // Sweep the whole loop in steps and collect every distinct corner
  // the planner sees; entry buckets deduplicate the repeats.
  for (let cursor = 0; cursor < pack.length; cursor += 400) {
    const corner = findNextCorner(track, pack, profile, cursor, params.kappaThresh, 2200);
    if (!corner) continue;
    const key = `${Math.round(corner.entryDist / 50)}`;
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/**
 * Search one track: baseline, coordinate descent with shrinking
 * steps, seeded random probes, a local refinement around the best,
 * then per-corner drift start/release tuning, keeping only real
 * improvements on the search seed.
 * @param {string} trackId - The track to optimize.
 * @returns {{params: object, time: number, baselineTime: number, evaluations: number}} Winner.
 */
function optimizeTrack(trackId) {
  const rng = createRng(`optimize-search-${trackId}`);
  const baselineResult = evaluate(trackId, BASELINE, SEARCH_SEED);
  let best = cloneParams(BASELINE);
  let bestTime = baselineResult.time;
  let evaluations = 1;
  // Re-running the optimizer refines the incumbent optimum in the
  // generated file instead of starting over from the baseline.
  const previous = BOT_OPTIMUM[trackId];
  if (previous && previous.driving) {
    const incumbent = cloneParams({
      ...cloneParams(BASELINE),
      ...previous.driving,
      lineParams: { ...previous.line },
    });
    const incumbentResult = evaluate(trackId, incumbent, SEARCH_SEED);
    evaluations += 1;
    if (incumbentResult.finished && incumbentResult.time < bestTime) {
      best = incumbent;
      bestTime = incumbentResult.time;
    }
  }
  const tryCandidate = (candidate) => {
    const result = evaluate(trackId, candidate, SEARCH_SEED);
    evaluations += 1;
    if (result.finished && result.time < bestTime - 0.005) {
      best = cloneParams(candidate);
      bestTime = result.time;
      return true;
    }
    return false;
  };
  const coordinateRound = (scale) => {
    for (const [key, step, min, max] of SPACE) {
      for (const direction of [1, -1]) {
        const candidate = cloneParams(best);
        const current = readField(candidate, key);
        let value = current + direction * step * scale;
        if (key === 'driftCooldownTicks') value = Math.round(value);
        value = Math.min(max, Math.max(min, value));
        if (value === current) continue;
        writeField(candidate, key, value);
        tryCandidate(candidate);
      }
    }
  };

  // Phase 1: coordinate descent with shrinking steps.
  let scale = 1;
  for (let round = 0; round < 4; round += 1) {
    coordinateRound(scale);
    scale *= 0.55;
  }

  // Phase 2: seeded random probes around the incumbent catch
  // interactions the one-coordinate steps miss (early drift starts
  // with longer holds, wider lines with later braking).
  for (let probe = 0; probe < 90; probe += 1) {
    const candidate = cloneParams(best);
    for (const [key, step, min, max] of SPACE) {
      if (!rng.chance(0.45)) continue;
      let value = readField(candidate, key) + rng.range(-1.8, 1.8) * step;
      if (key === 'driftCooldownTicks') value = Math.round(value);
      writeField(candidate, key, Math.min(max, Math.max(min, value)));
    }
    tryCandidate(candidate);
  }

  // Phase 3: local refinement tight around the best, in ever finer
  // steps, until a full round stops improving.
  for (const fineScale of [0.3, 0.16, 0.08]) {
    const before = bestTime;
    coordinateRound(fineScale);
    if (bestTime >= before - 0.005 && fineScale < 0.16) break;
  }

  // Phase 4: per-corner drift tuning. Each corner gets its own drift
  // start and release multipliers, searched one corner at a time
  // against the full simulated lap (a corner's tuning only pays if
  // the whole lap still improves).
  const corners = cornerBuckets(trackId, best);
  const variants = [
    [0.65, 1], [1.35, 1], [1, 0.8], [1, 1.25],
    [0.8, 1.2], [1.25, 0.85], [0.7, 1.3], [1, 1],
  ];
  for (const key of corners) {
    const current = best.driftCorners[key] || { start: 1, dur: 1 };
    for (const [startMul, durMul] of variants) {
      const start = Math.round(current.start * startMul * 100) / 100;
      const dur = Math.round(current.dur * durMul * 100) / 100;
      if (start === current.start && dur === current.dur) continue;
      const candidate = cloneParams(best);
      candidate.driftCorners[key] = {
        start: Math.min(1.8, Math.max(0.45, start)),
        dur: Math.min(1.7, Math.max(0.6, dur)),
      };
      tryCandidate(candidate);
    }
  }
  // Phase 5: one last fine global round with the corner tuning in place.
  coordinateRound(0.12);

  const bound = boundLapTime(trackId, best);
  process.stdout.write(
    `${trackId}: baseline ${baselineResult.time.toFixed(2)}s -> `
    + `${bestTime.toFixed(2)}s (${evaluations} simulated candidates, `
    + `${corners.length} corners tuned, top-speed bound ${bound.toFixed(2)}s, `
    + `gap ${(((bestTime - bound) / bound) * 100).toFixed(1)}%)\n`,
  );
  return {
    params: best,
    time: bestTime,
    baselineTime: baselineResult.time,
    evaluations,
    boundTime: bound,
  };
}

/**
 * Round a number for the generated data file.
 * @param {number} value - The value.
 * @returns {number} Rounded to at most four decimals.
 */
function rounded(value) {
  return Math.round(value * 10000) / 10000;
}

/**
 * Render one track entry of the generated optimum file.
 * @param {object} result - The optimizer result for the track.
 * @returns {string} The entry source text.
 */
function entrySource(result) {
  const params = result.params;
  const driving = {
    cornerScale: rounded(params.cornerScale),
    brakeDecel: Math.round(params.brakeDecel),
    accel: Math.round(params.accel),
    lookaheadScale: rounded(params.lookaheadScale),
    driftStartScale: rounded(params.driftStartScale),
    driftDurationScale: rounded(params.driftDurationScale),
    driftCooldownTicks: Math.round(params.driftCooldownTicks),
    driftMinSpeed: Math.round(params.driftMinSpeed),
    driftMinBend: rounded(params.driftMinBend),
    kappaThresh: rounded(params.kappaThresh),
    padAimDist: Math.round(params.padAimDist),
    padAimRange: Math.round(params.padAimRange),
    shortcutMaxRatio: rounded(params.shortcutMaxRatio),
    shortcutSpeedScale: rounded(params.shortcutSpeedScale),
    teleportMaxRatio: rounded(params.teleportMaxRatio ?? 0.98),
    hazardRange: Math.round(params.hazardRange ?? 420),
    hazardSlow: rounded(params.hazardSlow ?? 0.55),
  };
  const driftCorners = {};
  for (const [key, tuning] of Object.entries(params.driftCorners || {})) {
    if (!tuning) continue;
    const start = rounded(tuning.start);
    const dur = rounded(tuning.dur);
    if (start !== 1 || dur !== 1) driftCorners[key] = { start, dur };
  }
  if (Object.keys(driftCorners).length > 0) driving.driftCorners = driftCorners;
  const line = {
    limit: rounded(params.lineParams.limit),
    cornerK: Math.round(params.lineParams.cornerK),
  };
  const boundGap = result.boundTime > 0
    ? Math.round(((result.validatedTime - result.boundTime) / result.boundTime) * 1000) / 10
    : null;
  return {
    lapTime: rounded(result.time),
    baselineLapTime: rounded(result.baselineTime),
    validatedLapTime: rounded(result.validatedTime),
    baselineValidatedLapTime: rounded(result.baselineValidatedTime),
    boundLapTime: rounded(result.boundTime || 0),
    boundGapPct: boundGap,
    candidates: Math.round(result.evaluations || 0),
    line,
    driving,
  };
}

/**
 * Main: optimize the requested tracks (default all) and rewrite the
 * generated data file for the whole roster.
 * @returns {void}
 */
function main() {
  const wanted = process.argv.slice(2).filter((arg) => TRACK_IDS.includes(arg));
  const trackIds = wanted.length > 0 ? wanted : TRACK_IDS;
  const results = {};
  for (const trackId of trackIds) {
    const found = getTrack(trackId);
    if (!found) continue;
    const result = optimizeTrack(trackId);
    result.baselineValidatedTime = validate(trackId, BASELINE);
    result.validatedTime = validate(trackId, result.params);
    if (!Number.isFinite(result.validatedTime) || result.validatedTime >= 9999
      || result.validatedTime > result.baselineValidatedTime + 0.05) {
      process.stdout.write(
        `${trackId}: validation disagreed (${result.validatedTime}), keeping baseline\n`,
      );
      result.params = cloneParams(BASELINE);
      result.time = result.baselineTime;
      result.validatedTime = result.baselineValidatedTime;
      result.boundTime = boundLapTime(trackId, result.params);
    }
    results[trackId] = entrySource(result);
    process.stdout.write(
      `${trackId}: validated baseline ${result.baselineValidatedTime.toFixed(2)}s `
      + `-> optimum ${result.validatedTime.toFixed(2)}s (mean best lap, seeds `
      + `${VALIDATE_SEEDS.join('/')})\n`,
    );
  }

  // Keep entries for tracks not re-optimized in this run (the module
  // imported above still holds the file as it was at process start).
  const merged = { ...BOT_OPTIMUM, ...results };
  const lines = [
    '// Optimized bot driving data per track, generated offline by',
    '// tools/optimize-racing.mjs from real simulated laps of the kart',
    '// physics (search over racing line, braking and acceleration profile,',
    '// drift start/release timing, boost-pad aim and shortcut use). Do not',
    '// edit by hand: rerun the optimizer after changing a track or the kart',
    '// handling. Hard and perfect bots follow this optimum (hard with tiny',
    '// noise), normal follows it scaled back, easy keeps its own cautious',
    '// settings on the same line.',
    '',
    'export const BOT_OPTIMUM = {',
  ];
  for (const trackId of TRACK_IDS) {
    const entry = merged[trackId];
    if (!entry) continue;
    lines.push(`  ${JSON.stringify(trackId)}: ${JSON.stringify(entry)},`);
  }
  lines.push(
    '};',
    '',
    '/**',
    ' * The optimized driving data for a track, if the optimizer has run.',
    ' * @param {string} trackId - The track id.',
    ' * @returns {?object} The optimum entry, or null.',
    ' */',
    'export function optimumForTrack(trackId) {',
    '  return BOT_OPTIMUM[trackId] || null;',
    '}',
    '',
  );
  writeFileSync(new URL('../games/racing/bot-optimum.js', import.meta.url), lines.join('\n'));
  process.stdout.write('Wrote games/racing/bot-optimum.js\n');
}

main();

// Drift Derby rules: race setup, laps and checkpoints, collisions, pads,
// positions and the 20 s finish rule. Results live in results.js.

import { round1, round2 } from '../../src/engine/math.js';
import { createProps, propsView, stepProps } from '../../src/props/index.js';
import {
  JUMP_PAD_TIME, KART_RADIUS, TRICK_TIME, applyBoost, startHop, stepKart,
} from './kart.js';
import { levelAtDistance, nearestOnTrack } from './track.js';
import { ordinal, playerName } from './results.js';
import {
  collideWalls, crossedGate, jumpAt, padAt, propSurfaceAt, spawnPoint, surfaceAt,
} from './track-query.js';
import {
  ITEM_CODE, collectItemBox, updateBoostGate, updateOils, updateShells,
  updateSlipstreamMagnet, useItem,
} from './mechanics.js';

export const HARD_LIMIT = 240;
export const FINISH_WINDOW = 20;
export const LAP_CHOICES = [2, 3, 5];

// Prop types whose state changes between snapshots (moving blocks and
// spinners move, barrels fuse and hide, bumpers and teleporters flash).
// Everything else is static layout the client rebuilds from the track
// definition, so only these rows ride along in the compact view.
const DYNAMIC_PROP_TYPES = new Set([
  'movingBlock', 'spinner', 'barrel', 'bumper', 'teleporter', 'crate',
]);

/**
 * Effective hard time limit for a race: 5-lap races get room for slow
 * fields while staying inside the roundSeconds*1.5 contract cap.
 * @param {object} state - The game state.
 * @returns {number} Seconds.
 */
export function raceLimit(state) {
  const laps = state && state.lapsTotal ? state.lapsTotal : 3;
  return Math.min(295, Math.max(HARD_LIMIT, laps * 60));
}

const BONUS_PER_RECORD = 3;
const MAX_BONUS = 20;

/**
 * Create the initial kart state for one participant on the grid.
 * @param {object} track - The runtime track.
 * @param {object} info - The participant info.
 * @param {number} index - Participant index.
 * @returns {object} The kart state.
 */
function createKart(track, info, index) {
  const spawn = spawnPoint(track, index);
  return {
    id: info.id,
    team: info.team === undefined ? null : info.team,
    slot: typeof info.slot === 'number' ? info.slot : index,
    x: spawn.x,
    y: spawn.y,
    r: KART_RADIUS,
    vx: 0,
    vy: 0,
    angle: spawn.angle,
    forwardSpeed: 0,
    drifting: false,
    driftTime: 0,
    boostTime: 0,
    boostLevel: 0,
    hopTime: 0,
    surface: track.roadSurface,
    sampleIndex: spawn.sampleIndex,
    distAlong: spawn.distAlong,
    level: levelAtDistance(track, spawn.distAlong),
    totalProgress: -spawn.behind,
    lap: 0,
    nextGate: 1,
    lapStartTime: 0,
    lapTimes: [],
    bestLapTime: null,
    finished: false,
    finishTime: null,
    finishTick: -1,
    place: index + 1,
    bonus: 0,
    boosts: 0,
    bumps: 0,
    padId: null,
    padCd: 0,
    jumpCd: 0,
    wallCd: 0,
    bumpCd: 0,
    shortcutCd: 0,
    inShortcut: false,
    // New mechanics: tricks, spins, items, slipstream, magnet.
    trickT: 0,
    trickDone: false,
    airTime: 0,
    spinTime: 0,
    spinDir: 1,
    item: null,
    shieldTime: 0,
    magnetTime: 0,
    slipTime: 0,
    slipCd: 0,
    oilCd: 0,
    cutId: null,
    cutArc: -1,
    prevX: spawn.x,
    prevY: spawn.y,
  };
}

/**
 * Rank karts: finishers by finish time, then the rest by progress.
 * @param {Array<object>} karts - The kart states.
 * @returns {Array<object>} Karts best first.
 */
function rankedKarts(karts) {
  return karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

/**
 * Refresh the live place numbers from the current ranking.
 * @param {object} state - The game state.
 * @returns {void}
 */
function refreshPlaces(state) {
  const order = rankedKarts(state.karts);
  order.forEach((kart, index) => {
    kart.place = index + 1;
  });
}

/**
 * Set up a race on the given track: laps from settings, grid placed.
 * @param {object} ctx - The simulation context.
 * @param {object} track - The runtime track for this round.
 * @returns {object} The initial state.
 */
export function setupRound(ctx, track) {
  const settings = ctx.settings || {};
  const wantedLaps = Number.parseInt(settings.laps, 10);
  const state = {
    trackId: track.id,
    lapsTotal: LAP_CHOICES.includes(wantedLaps) ? wantedLaps : 3,
    time: 0,
    props: createProps(track.propDefs || [], { dimension: '2d' }),
    // Item boxes (static layout from the track, respawn timers
    // here), dropped oils and fired shells: all plain data.
    itemBoxes: (track.itemBoxes || []).map((box) => ({ ...box, readyAt: 0 })),
    oils: [],
    shells: [],
    oilSeq: 0,
    shellSeq: 0,
    karts: (ctx.players || []).map((info, index) => createKart(track, info, index)),
    leaderFinishAt: null,
    finishCount: 0,
    bestLapTime: null,
    bestLapBy: null,
    finalLapFeedDone: false,
  };
  refreshPlaces(state);
  return state;
}

/**
 * Push overlapping karts apart and bounce their velocities.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function collideKarts(state, ctx) {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      // Karts on different levels (bridge over ground road) never meet.
      if ((a.level || 0) !== (b.level || 0)) continue;
      // A kart in the air sails over grounded karts (and vice versa).
      if (a.hopTime > 0 || b.hopTime > 0) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      if (dist >= KART_RADIUS * 2) continue;
      let nx = 1;
      let ny = 0;
      if (dist > 0.001) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        dist = 0;
      }
      const overlap = KART_RADIUS * 2 - dist;
      a.x -= (nx * overlap) / 2;
      a.y -= (ny * overlap) / 2;
      b.x += (nx * overlap) / 2;
      b.y += (ny * overlap) / 2;
      const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relative >= 0) continue;
      const aSpeed = a.vx * nx + a.vy * ny;
      const bSpeed = b.vx * nx + b.vy * ny;
      const impulse = (-(1 + 0.55) * relative) / 2;
      a.vx -= impulse * nx * 0.92;
      a.vy -= impulse * ny * 0.92;
      b.vx += impulse * nx * 0.92;
      b.vy += impulse * ny * 0.92;
      const impact = -relative;
      const faster = aSpeed < bSpeed ? b : a;
      faster.bumps += 1;
      if (impact > 130 && a.bumpCd <= 0 && b.bumpCd <= 0) {
        const attacker = aSpeed > bSpeed ? a : b;
        const other = attacker === a ? b : a;
        ctx.emit('bump', {
          playerId: attacker.id, otherId: other.id,
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, speed: Math.round(impact),
        });
        a.bumpCd = 0.35;
        b.bumpCd = 0.35;
      }
    }
  }
}

/**
 * Update one kart's progress along the centerline and its surface state.
 * @param {object} track - The runtime track.
 * @param {object} kart - The kart state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function updateProgress(track, kart, ctx, props) {
  const found = surfaceAt(track, kart.x, kart.y, kart.sampleIndex);
  kart.sampleIndex = found.nearest.index;
  kart.surface = found.surface;
  if (!found.shortcut) {
    const propSurface = propSurfaceAt(props, kart.x, kart.y);
    if (propSurface) kart.surface = propSurface.surface;
  }
  const wasShortcut = kart.inShortcut;
  kart.inShortcut = Boolean(found.shortcut);
  if (kart.inShortcut && !wasShortcut && kart.shortcutCd <= 0) {
    ctx.emit('feed', { text: `${playerName(ctx, kart.id)} took the shortcut. Bold.` });
    kart.shortcutCd = 8;
  }

  const length = track.length;
  let delta = ((found.nearest.distAlong - kart.distAlong) % length + length) % length;
  if (delta > length / 2) delta -= length;
  if (!wasShortcut && !kart.inShortcut && Math.abs(delta) > 140) {
    delta = Math.sign(delta) * 140;
  }
  kart.totalProgress += delta;
  kart.distAlong = found.nearest.distAlong;
  kart.level = kart.inShortcut ? 0 : levelAtDistance(track, kart.distAlong);
}

/**
 * Apply boost pads and jump pads under a kart after it moves.
 * @param {object} track - The runtime track.
 * @param {object} kart - The kart state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function applyPads(track, kart, ctx) {
  const pad = padAt(track, kart.x, kart.y, kart.level || 0);
  if (pad && kart.padId !== pad.id && kart.padCd <= 0) {
    applyBoost(kart, pad.level);
    kart.boosts += 1;
    kart.padCd = 1.2;
    ctx.emit('boost', { playerId: kart.id, level: pad.level, x: kart.x, y: kart.y, padId: pad.id });
  }
  kart.padId = pad ? pad.id : null;

  const jump = jumpAt(track, kart.x, kart.y, kart.level || 0);
  if (jump && kart.jumpCd <= 0 && kart.hopTime <= 0) {
    // Jump pads launch a longer flight than the driver's own hop, so a
    // pond, lava pool or gap under the arc can actually be cleared.
    if (startHop(kart, JUMP_PAD_TIME)) kart.jumpCd = 2.5;
  }
}

/**
 * Advance checkpoint and lap state for one kart that crossed a gate.
 * @param {object} state - The game state.
 * @param {object} kart - The kart state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function completeLap(state, kart, ctx) {
  const lapTime = ctx.time - kart.lapStartTime;
  kart.lap += 1;
  kart.lapTimes.push(Math.round(lapTime * 100) / 100);
  kart.lapStartTime = ctx.time;
  if (kart.bestLapTime === null || lapTime < kart.bestLapTime) {
    kart.bestLapTime = lapTime;
  }

  const isRecord = state.bestLapTime === null || lapTime < state.bestLapTime;
  if (isRecord && lapTime > 0) {
    state.bestLapTime = lapTime;
    state.bestLapBy = kart.id;
    kart.bonus = Math.min(MAX_BONUS, kart.bonus + BONUS_PER_RECORD);
    ctx.emit('feed', { text: `${playerName(ctx, kart.id)} set the fastest lap.` });
  }

  if (kart.lap >= state.lapsTotal) {
    kart.finished = true;
    kart.finishTime = ctx.time;
    kart.finishTick = ctx.tick;
    state.finishCount += 1;
    kart.place = state.finishCount;
    if (state.leaderFinishAt === null) state.leaderFinishAt = ctx.time;
    ctx.emit('finish', {
      playerId: kart.id, x: kart.x, y: kart.y, place: state.finishCount, time: round1(ctx.time),
    });
    ctx.emit('feed', {
      text: `${playerName(ctx, kart.id)} finished ${ordinal(state.finishCount)}.`,
    });
    return;
  }

  ctx.emit('lap', {
    playerId: kart.id, lap: kart.lap, lapTime: round1(lapTime), x: kart.x, y: kart.y,
  });
  if (kart.lap === state.lapsTotal - 1 && !state.finalLapFeedDone) {
    state.finalLapFeedDone = true;
    ctx.emit('feed', { text: `Final lap for ${playerName(ctx, kart.id)}.` });
  }
}

/**
 * Advance the whole race by one tick.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} track - The runtime track.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepRound(state, inputs, track, ctx) {
  state.time = ctx.time;
  const dt = ctx.dt;

  for (const kart of state.karts) {
    kart.prevX = kart.x;
    kart.prevY = kart.y;
    kart.padCd = Math.max(0, kart.padCd - dt);
    kart.jumpCd = Math.max(0, kart.jumpCd - dt);
    kart.wallCd = Math.max(0, kart.wallCd - dt);
    kart.bumpCd = Math.max(0, kart.bumpCd - dt);
    kart.shortcutCd = Math.max(0, kart.shortcutCd - dt);
    kart.oilCd = Math.max(0, (kart.oilCd || 0) - dt);
    useItem(state, track, kart, inputs ? inputs[kart.id] : null, ctx);

    const found = surfaceAt(track, kart.x, kart.y, kart.sampleIndex);
    kart.sampleIndex = found.nearest.index;
    let surfaceProps = found.props;
    if (!found.shortcut) {
      const propSurface = propSurfaceAt(state.props, kart.x, kart.y);
      if (propSurface) surfaceProps = propSurface.props;
    }
    const outcome = stepKart(kart, inputs ? inputs[kart.id] : null, dt, surfaceProps);
    if (outcome.driftStarted) {
      ctx.emit('driftStart', { playerId: kart.id, x: kart.x, y: kart.y, angle: kart.angle });
    }
    if (outcome.boostLevel > 0) {
      kart.boosts += 1;
      ctx.emit('boost', { playerId: kart.id, level: outcome.boostLevel, x: kart.x, y: kart.y });
    }
    if (outcome.trickSuccess) {
      kart.boosts += 1;
      ctx.emit('trick', {
        playerId: kart.id, ok: true, level: outcome.trickLevel, x: kart.x, y: kart.y,
      });
      ctx.emit('boost', {
        playerId: kart.id, level: outcome.trickLevel, x: kart.x, y: kart.y, trick: true,
      });
    } else if (outcome.trickFailed) {
      ctx.emit('trick', { playerId: kart.id, ok: false, x: kart.x, y: kart.y });
    }

    const wall = collideWalls(track, kart);
    if (wall.hit && wall.impact > 140 && kart.wallCd <= 0) {
      kart.wallCd = 0.3;
      ctx.emit('wallHit', {
        playerId: kart.id, x: kart.x, y: kart.y, speed: Math.round(wall.impact),
      });
    }
  }

  collideKarts(state, ctx);

  // Interactive props (boost strips, conveyors, teleporters, bumpers,
  // spinners, moving blocks, barrels and surface drag): grounded
  // karts only, so a kart in the air sails over props as it sails
  // over other karts. The library forwards its events (teleport,
  // explode, prop hits) to clients through ctx.emit.
  const grounded = state.karts.filter((kart) => kart.hopTime <= 0);
  const propStart = new Map(grounded.map((kart) => [kart.id, { x: kart.x, y: kart.y }]));
  const propEvents = stepProps(state.props, ctx, grounded, { dimension: '2d' });
  for (const event of propEvents) {
    if (event.type !== 'teleport' || !event.bodyId) continue;
    const kart = state.karts.find((candidate) => candidate.id === event.bodyId);
    if (!kart) continue;
    // Re-anchor the kart on the exit road before progress and gates
    // are measured, so the teleport jump counts as forward progress
    // and the long segment across the map can never cross a gate.
    const nearest = nearestOnTrack(track, kart.x, kart.y);
    const length = track.length;
    let delta = ((nearest.distAlong - kart.distAlong) % length + length) % length;
    if (delta > length / 2) delta -= length;
    kart.totalProgress += delta;
    kart.distAlong = nearest.distAlong;
    kart.sampleIndex = nearest.index;
    kart.prevX = kart.x;
    kart.prevY = kart.y;
  }
  // Props may have pushed a kart into a wall; settle only the karts
  // they actually moved (an untouched kart stays exactly predictable
  // for the client's predictSelf, which never runs props).
  for (const kart of state.karts) {
    const before = propStart.get(kart.id);
    if (before && Math.hypot(kart.x - before.x, kart.y - before.y) > 0.01) {
      collideWalls(track, kart);
    }
  }
  collideKarts(state, ctx);

  updateSlipstreamMagnet(state, ctx, dt);
  updateOils(state, ctx);
  updateShells(state, track, ctx, dt);

  for (const kart of state.karts) {
    updateProgress(track, kart, ctx, state.props);
    applyPads(track, kart, ctx);
    collectItemBox(state, kart, ctx);
    updateBoostGate(track, kart, ctx);
    if (!kart.finished && crossedGate(track, kart.nextGate, kart.prevX, kart.prevY, kart.x, kart.y, kart.level || 0)) {
      const gateIndex = kart.nextGate;
      kart.nextGate = (kart.nextGate + 1) % track.checkpoints.length;
      if (gateIndex === 0) {
        completeLap(state, kart, ctx);
      }
    }
  }

  refreshPlaces(state);
}

/**
 * Whether the race has ended: everyone in, the 20 s window closed,
 * or the hard time limit reached.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {boolean} True when the race is over.
 */
export function isRaceOver(state, ctx) {
  if (state.karts.length > 0 && state.karts.every((kart) => kart.finished)) return true;
  if (state.leaderFinishAt !== null && ctx.time - state.leaderFinishAt >= FINISH_WINDOW) return true;
  return ctx.time >= raceLimit(state);
}

/**
 * Make the compact client snapshot: rounded kart fields and live places.
 * @param {object} state - The game state.
 * @returns {object} The snapshot for clients.
 */
export function makeView(state) {
  const scores = {};
  for (const kart of state.karts) {
    scores[kart.id] = kart.place;
  }
  const left = state.leaderFinishAt !== null
    ? Math.max(0, FINISH_WINDOW - (state.time - state.leaderFinishAt))
    : Math.max(0, raceLimit(state) - state.time);
  const propRows = (state.props || []).map((prop) => (
    DYNAMIC_PROP_TYPES.has(prop.type) ? propsView([prop])[0] : null
  ));
  return {
    trackId: state.trackId,
    laps: state.lapsTotal,
    timeLeft: round1(left),
    scores,
    props: propRows,
    boxes: (state.itemBoxes || []).map((box) => (state.time >= box.readyAt ? 1 : 0)),
    oils: (state.oils || []).map((oil) => [round1(oil.x), round1(oil.y)]),
    shells: (state.shells || []).map((shell) => [round1(shell.x), round1(shell.y)]),
    karts: state.karts.map((kart) => {
      const entry = {
        id: kart.id,
        x: round1(kart.x),
        y: round1(kart.y),
        vx: round1(kart.vx),
        vy: round1(kart.vy),
        a: round2(kart.angle),
        drift: Boolean(kart.drifting),
        d: round2(kart.driftTime),
        b: round2(kart.boostTime),
        bl: kart.boostLevel,
        h: round2(kart.hopTime),
        surf: kart.surface,
        lvl: kart.level || 0,
        lt: round1(Math.max(0, state.time - kart.lapStartTime)),
        best: kart.bestLapTime === null || kart.bestLapTime === undefined
          ? null : round2(kart.bestLapTime),
        lap: Math.min(kart.lap + 1, state.lapsTotal),
        cp: kart.nextGate,
        pos: kart.place,
        prog: round1(kart.totalProgress),
        fin: Boolean(kart.finished),
      };
      // Mechanics fields ride along only while active, keeping the
      // snapshot small in normal play (interpolation reads the
      // newer snapshot's keys, renderers default missing to 0).
      if (kart.item) entry.it = ITEM_CODE[kart.item] || kart.item;
      const slip = round2(Math.max(0, Math.min(1, kart.slipTime || 0)));
      if (slip > 0) entry.ss = slip;
      if (kart.shieldTime > 0) entry.sh = round2(kart.shieldTime);
      if (kart.magnetTime > 0) entry.mg = round2(kart.magnetTime);
      if (kart.spinTime > 0) entry.sp = round2(kart.spinTime);
      // Trick state in one field: 0..1 progress while tricking,
      // 2 = trick completed and waiting for the landing.
      if (kart.trickDone) entry.tr = 2;
      else if (kart.trickT > 0) entry.tr = round2(Math.min(1, kart.trickT / TRICK_TIME));
      return entry;
    }),
  };
}


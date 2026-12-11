// Junk Tower rules: the shared object sequence, crane timing, drops,
// resting-height measurement, records, settle phase and results.
//
// The state is plain JSON data. Planck bodies live in physics.js and
// are mirrored into each lane's objects array every tick.

import { clamp, round1, round2, wrapAngle } from '../../src/engine/math.js';
import {
  CRANE_CLEARANCE_METRES, CRANE_MIN_CLEARANCE_METRES, objectBottomOffset, objectById,
  objectTopOffset, pickObjectId,
} from './objects.js';
import {
  SETTLE_MAX_SECONDS, SETTLE_MIN_SECONDS, SETTLE_REST_SECONDS, finaleSchedule,
} from './finale-timeline.js';
import {
  CRANE_DESCEND_SPEED, CRANE_RISE_SPEED, KILL_Y, REST_ANGULAR_SPEED, REST_LINEAR_SPEED,
  cleanupPhysics, craneXAt, createPhysics, destroyObject, freezeAllBodies, placeObject,
  stepPhysics,
} from './physics.js';

/** Default round length; also kept as the old name for readers. */
export const BUILD_SECONDS = 60;
export const DEFAULT_BUILD_SECONDS = 60;
export const ROUND_LENGTHS = [45, 60, 90];
export const SETTLE_SECONDS = SETTLE_MAX_SECONDS;
export const SPAWN_DELAY_TICKS = 21;
// The accelerating count-up tick runs through the last stretch.
const COUNT_TICK_SECONDS = 15;

/**
 * The round length from the lobby setting, falling back to 60 s.
 * @param {object} settings - The lobby settings from the context.
 * @returns {number} One of 45, 60 or 90.
 */
export function buildSecondsFromSettings(settings) {
  const value = Number(settings && settings.roundLength);
  return ROUND_LENGTHS.includes(value) ? value : DEFAULT_BUILD_SECONDS;
}

const SEQUENCE_LENGTH = 240;
// Bottom reach assumed for the empty claw while the next object is on
// its way, roughly the middle of the catalog's flat-side reaches. It
// keeps the empty crane near the height the next held object needs
// without chasing each drop up and down.
const EMPTY_CRANE_BOTTOM_EXTENT = 0.85;
const REST_SECONDS = 1;
const TOPPLE_SPEED = 1.1;
const LAND_MIN_STRENGTH = 1.2;
const RECORD_FEED_TICKS = 240;

/**
 * Round a value to 4 decimal places for stored state.
 * @param {number} value - The value to round.
 * @returns {number} The rounded value.
 */
function round4(value) {
  const rounded = Math.round(value * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Emit an event when the context supports it.
 * @param {object} ctx - The simulation context.
 * @param {string} type - The event type.
 * @param {object} data - The event payload.
 * @returns {void}
 */
function emitEvent(ctx, type, data) {
  if (ctx && typeof ctx.emit === 'function') ctx.emit(type, data);
}

/**
 * Check whether a button went down this tick.
 * @param {?object} input - The player input.
 * @param {string} button - The button name.
 * @returns {boolean} True when pressed.
 */
function pressed(input, button) {
  return Boolean(input && input.pressed && input.pressed[button]);
}

/**
 * Find a player's display name.
 * @param {Map} names - Player id to name.
 * @param {string} playerId - The player id.
 * @returns {string} The name, or the id when unknown.
 */
function playerName(names, playerId) {
  return names.get(playerId) || playerId;
}

/**
 * Lowercase the first letter of a display name for use mid-sentence.
 * @param {string} text - The text to adjust.
 * @returns {string} The adjusted text.
 */
function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/**
 * How far below the crane centre the held object (or empty claw)
 * reaches in its current rotation.
 * @param {object} lane - The lane state.
 * @returns {number} The bottom extent in metres.
 */
function craneBottomExtent(lane) {
  if (!lane.heldType) return EMPTY_CRANE_BOTTOM_EXTENT;
  const def = objectById(lane.heldType);
  return objectBottomOffset(def, (lane.heldSteps * Math.PI) / 4);
}

/**
 * The lowest crane centre that keeps the held object's bottom a clear
 * margin above a given top point.
 * @param {object} lane - The lane state.
 * @param {number} topY - The highest point to stay clear of.
 * @returns {number} The crane centre height in metres.
 */
function requiredCraneY(lane, topY) {
  const top = Math.max(0, Number.isFinite(topY) ? topY : 0);
  return top + CRANE_CLEARANCE_METRES + craneBottomExtent(lane);
}

/**
 * Lift the crane at once to the hard floor above every object in the
 * lane: the held object's bottom never ends a tick closer than the
 * minimum clearance to any body. Used before a drop and after the
 * physics step, so the held object can never overlap a body in the
 * state a client or test observes, even if something bounced up
 * into it this tick. The crane still reels up smoothly to the full
 * clearance target in moveCrane; this floor only catches the tick
 * or two where a rotation or a bounce would otherwise cross a body.
 * @param {object} lane - The lane state.
 * @returns {void}
 */
function raiseCraneAboveObjects(lane) {
  if (!lane.heldType) return;
  const required = Math.max(0, lane.topY || 0) + CRANE_MIN_CLEARANCE_METRES
    + craneBottomExtent(lane);
  if (lane.craneY < required) lane.craneY = round4(required);
}

/**
 * Spawn the next held object into a lane.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @returns {void}
 */
function spawnNext(state, lane) {
  lane.heldType = state.order[lane.nextIndex % state.order.length] || null;
  lane.heldSteps = 0;
  lane.spawnIn = 0;
}

/**
 * Drop the held object from the crane into the lane world.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function dropHeld(state, lane, ctx) {
  const angle = wrapAngle((lane.heldSteps * Math.PI) / 4);
  const dropped = placeObject(state, lane, lane.heldType, lane.craneX, lane.craneY, angle);
  lane.lastDropId = dropped.id;
  lane.drops += 1;
  emitEvent(ctx, 'drop', {
    playerId: lane.playerId,
    objectType: dropped.type,
    instanceId: dropped.id,
    x: round1(dropped.x),
    y: round1(dropped.y),
    angle: round2(dropped.angle),
  });
  lane.heldType = null;
  lane.heldSteps = 0;
  lane.nextIndex += 1;
  lane.spawnIn = SPAWN_DELAY_TICKS;
}

/**
 * Set up a round: the shared object order and one lane per player.
 * @param {object} ctx - The simulation context.
 * @returns {object} The initial game state.
 */
export function setupRound(ctx) {
  const buildSeconds = buildSecondsFromSettings(ctx && ctx.settings);
  const physicsId = `tower-${ctx.rng.int(0, 999999999)}`;
  const order = [];
  for (let index = 0; index < SEQUENCE_LENGTH; index += 1) {
    order.push(pickObjectId(ctx.rng));
  }
  const lanes = (ctx.players || []).map((player, index) => {
    const slot = Number.isInteger(player.slot) ? player.slot : index;
    const phase = (slot % 8) * 0.85;
    return {
      playerId: player.id,
      slot,
      cranePhase: phase,
      craneX: round4(craneXAt(phase, 0, buildSeconds)),
      craneY: round4(
        CRANE_CLEARANCE_METRES + objectBottomOffset(objectById(order[0] || 'crate'), 0),
      ),
      height: 0,
      finalHeight: null,
      place: 0,
      teamPlace: 0,
      topY: 0,
      clearTopY: 0,
      lastDropId: 0,
      drops: 0,
      lost: 0,
      topples: 0,
      nextIndex: 0,
      heldType: order[0] || null,
      heldSteps: 0,
      spawnIn: 0,
      nextObjectId: 1,
      objects: [],
    };
  });
  const state = {
    physicsId,
    phase: 'build',
    finished: false,
    order,
    lanes,
    elapsed: 0,
    tickCount: 0,
    buildSeconds,
    timeLeft: buildSeconds,
    settleLeft: SETTLE_MAX_SECONDS,
    settleElapsed: 0,
    settleTotal: 0,
    revealElapsed: 0,
    revealTotal: 0,
    winnerAt: 0,
    measureOrder: [],
    winnerAnnounced: false,
    nextCountTickAt: Math.max(0, buildSeconds - COUNT_TICK_SECONDS),
    bestHeight: 0,
    bestPlayerId: null,
    lastRecordFeedTick: -100000,
  };
  createPhysics(state);
  return state;
}

/**
 * Move a crane smoothly toward its target height. The target keeps
 * the held object's bottom a clear margin above the stack top (every
 * object that has landed, resting or not), never mind the official
 * resting height used for scoring. Rising is brisk; descending is a
 * slow ease, so the crane never bobs down when objects topple away.
 * @param {object} lane - The lane state.
 * @param {number} dt - The tick duration in seconds.
 * @returns {void}
 */
function moveCrane(lane, dt) {
  const target = requiredCraneY(lane, lane.clearTopY);
  if (lane.craneY < target) {
    lane.craneY = Math.min(target, lane.craneY + CRANE_RISE_SPEED * dt);
  } else if (lane.craneY > target) {
    lane.craneY = Math.max(target, lane.craneY - CRANE_DESCEND_SPEED * dt);
  }
  lane.craneX = round4(lane.craneX);
  lane.craneY = round4(lane.craneY);
}

/**
 * Apply this tick's rotations to the held object.
 * @param {object} lane - The lane state.
 * @param {?object} input - The player input.
 * @returns {void}
 */
function rotateHeld(lane, input) {
  if (!lane.heldType) return;
  let rotations = 0;
  if (pressed(input, 'secondary')) rotations += 1;
  if (pressed(input, 'alt')) rotations += 1;
  if (pressed(input, 'ability')) rotations += 1;
  if (rotations > 0) {
    lane.heldSteps = (lane.heldSteps + rotations) % 8;
  }
}

/**
 * Count down the spawn delay and bring in the next held object.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @returns {void}
 */
function advanceSpawn(state, lane) {
  if (lane.heldType || lane.spawnIn <= 0) return;
  lane.spawnIn -= 1;
  if (lane.spawnIn <= 0) spawnNext(state, lane);
}

/**
 * Emit land events from physics impacts, once per object per tick.
 * @param {object} state - The game state.
 * @param {Array} impacts - The recorded impacts.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function emitLandEvents(state, impacts, ctx) {
  const strongest = new Map();
  for (const impact of impacts) {
    if (impact.strength < LAND_MIN_STRENGTH) continue;
    const key = `${impact.playerId}:${impact.instanceId}`;
    const previous = strongest.get(key);
    if (!previous || impact.strength > previous.strength) strongest.set(key, impact);
  }
  for (const impact of strongest.values()) {
    const lane = state.lanes.find((entry) => entry.playerId === impact.playerId);
    if (!lane) continue;
    const dropped = lane.objects.find((entry) => entry.id === impact.instanceId);
    if (!dropped || dropped.landAnnounced) continue;
    dropped.landAnnounced = true;
    emitEvent(ctx, 'land', {
      playerId: impact.playerId,
      objectType: dropped.type,
      instanceId: dropped.id,
      strength: round1(impact.strength),
      x: round1(dropped.x),
      y: round1(dropped.y),
    });
  }
}

/**
 * Refresh rest timers, top points and lost objects for one lane.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @param {number} dt - The tick duration in seconds.
 * @param {Map} names - Player id to name.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function refreshLane(state, lane, dt, names, ctx) {
  const lost = [];
  for (const dropped of lane.objects) {
    const def = objectById(dropped.type);
    const speed = Math.hypot(dropped.vx, dropped.vy);
    const angularSpeed = Math.abs(dropped.av);
    dropped.wasResting = dropped.resting;
    if (speed < REST_LINEAR_SPEED && angularSpeed < REST_ANGULAR_SPEED) {
      dropped.restTime = round4(dropped.restTime + dt);
    } else {
      dropped.restTime = 0;
    }
    dropped.resting = dropped.restTime >= REST_SECONDS;
    dropped.topY = round4(dropped.y + objectTopOffset(def, dropped.angle));
    if (dropped.resting) {
      dropped.toppleAnnounced = false;
      dropped.landAnnounced = false;
    } else if (
      dropped.wasResting
      && !dropped.toppleAnnounced
      && (speed > TOPPLE_SPEED || angularSpeed > TOPPLE_SPEED)
    ) {
      dropped.toppleAnnounced = true;
      lane.topples += 1;
      emitEvent(ctx, 'topple', {
        playerId: lane.playerId,
        objectType: dropped.type,
        instanceId: dropped.id,
        x: round1(dropped.x),
        y: round1(dropped.y),
      });
    }
    if (dropped.y < KILL_Y) lost.push(dropped);
  }
  for (const dropped of lost) {
    const def = objectById(dropped.type);
    destroyObject(state, lane, dropped.id);
    lane.lost += 1;
    emitEvent(ctx, 'lost', {
      playerId: lane.playerId,
      objectType: dropped.type,
      instanceId: dropped.id,
      x: round1(dropped.x),
      y: round1(dropped.y),
    });
    emitEvent(ctx, 'feed', {
      text: `${playerName(names, lane.playerId)} lost a ${lowerFirst(def.name)}.`,
    });
  }
  lane.topY = round4(lane.objects.reduce((top, entry) => Math.max(top, entry.topY), 0));
  // The crane steers by the stack top: every object except the one
  // just dropped from the crane, which is still falling through the
  // air on its way to the stack (or past it into the void). Chasing
  // that fall would bounce the crane up after every drop.
  lane.clearTopY = round4(lane.objects.reduce((top, entry) => {
    if (entry.id === lane.lastDropId && !entry.touched) return top;
    return Math.max(top, entry.topY);
  }, 0));
  lane.height = round2(
    lane.objects.reduce((top, entry) => (entry.resting ? Math.max(top, entry.topY) : top), 0),
  );
}

/**
 * The height a lane is measured at after settling: the highest point
 * of objects calm for at least SETTLE_REST_SECONDS. A collapse in
 * the last seconds therefore counts, and so does an object that was
 * still falling at time up but landed and settled.
 * @param {object} lane - The lane state.
 * @returns {number} The measured height in metres.
 */
export function settledHeight(lane) {
  return round2(lane.objects.reduce((top, entry) => (
    entry.restTime >= SETTLE_REST_SECONDS ? Math.max(top, entry.topY) : top
  ), 0));
}

/**
 * Whether every object in every lane has settled calm.
 * @param {object} state - The game state.
 * @returns {boolean} True when nothing is still moving.
 */
function allSettled(state) {
  return state.lanes.every((lane) => lane.objects.every(
    (entry) => entry.restTime >= SETTLE_REST_SECONDS,
  ));
}

/**
 * Finish the settle: freeze the measured heights, work out places
 * and the measuring order (lowest first), and freeze the world so
 * nothing topples while the tapes run.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function finishSettle(state, ctx) {
  const teamOf = new Map((ctx.players || []).map((player) => [player.id, player.team || null]));
  const teamTotals = new Map();
  const teamDrops = new Map();
  for (const lane of state.lanes) {
    lane.finalHeight = settledHeight(lane);
    const team = teamOf.get(lane.playerId);
    if (team) {
      teamTotals.set(team, (teamTotals.get(team) || 0) + lane.finalHeight);
      teamDrops.set(team, (teamDrops.get(team) || 0) + lane.drops);
    }
  }
  for (const lane of state.lanes) {
    const team = teamOf.get(lane.playerId);
    lane.place = 1 + state.lanes.filter((other) => (
      other.finalHeight > lane.finalHeight
      || (other.finalHeight === lane.finalHeight && other.drops < lane.drops)
    )).length;
    lane.teamPlace = team ? 1 + [...teamTotals.entries()].filter(([id, total]) => (
      total > teamTotals.get(team)
      || (total === teamTotals.get(team) && (teamDrops.get(id) || 0) < (teamDrops.get(team) || 0))
    )).length : 0;
  }
  const ranked = state.lanes.slice().sort((first, second) => {
    const firstTeam = teamTotals.get(teamOf.get(first.playerId)) || 0;
    const secondTeam = teamTotals.get(teamOf.get(second.playerId)) || 0;
    if (firstTeam !== secondTeam) return firstTeam - secondTeam;
    if (first.finalHeight !== second.finalHeight) return first.finalHeight - second.finalHeight;
    if (first.drops !== second.drops) return second.drops - first.drops;
    return first.playerId < second.playerId ? 1 : -1;
  });
  state.measureOrder = ranked.map((lane) => lane.playerId);
  state.settleTotal = round4(state.settleElapsed);
  const schedule = finaleSchedule(state.lanes.length);
  state.revealTotal = schedule.totalSeconds;
  state.winnerAt = schedule.winnerAt;
  state.revealElapsed = 0;
  state.winnerAnnounced = false;
  state.phase = 'reveal';
  freezeAllBodies(state);
}

/**
 * Advance the whole round by one tick.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepRound(state, inputs, ctx) {
  if (state.finished) return;
  const dt = ctx && Number.isFinite(ctx.dt) && ctx.dt > 0 ? ctx.dt : 1 / 60;
  const now = state.elapsed;
  state.tickCount += 1;

  const buildSeconds = Number.isFinite(state.buildSeconds) && state.buildSeconds > 0
    ? state.buildSeconds
    : DEFAULT_BUILD_SECONDS;

  if (state.phase === 'build' && now >= buildSeconds - 1e-9) {
    // Time up: the cranes stop and take their held objects back.
    // Nothing new is dropped from here on; the world settles and the
    // heights are measured only once it rests (see finishSettle).
    state.phase = 'settle';
    state.settleElapsed = 0;
    state.settleLeft = SETTLE_MAX_SECONDS;
    for (const lane of state.lanes) {
      lane.heldType = null;
      lane.heldSteps = 0;
      lane.spawnIn = 0;
    }
    emitEvent(ctx, 'timeUp', {});
    emitEvent(ctx, 'feed', { text: 'Time! Cranes stopped, towers settle.' });
  }

  // An accelerating tick through the last stretch: one calm tick at
  // 15 seconds left, quickening to four a second at the buzzer.
  if (state.phase === 'build' && now >= (state.nextCountTickAt || 0) && now < buildSeconds) {
    const left = Math.max(0, buildSeconds - now);
    const interval = 0.25 + 0.75 * clamp(left / COUNT_TICK_SECONDS, 0, 1);
    state.nextCountTickAt = round4(now + interval);
    emitEvent(ctx, 'countTick', {
      pitch: round2(1.5 - 0.5 * clamp(left / COUNT_TICK_SECONDS, 0, 1)),
      timeLeft: round1(left),
    });
  }

  const names = new Map((ctx.players || []).map((player) => [player.id, player.name]));
  // Lanes whose crane already moved this tick before a drop, so the
  // empty crane is not moved twice in one tick afterwards.
  const droppedThisTick = new Set();
  for (const lane of state.lanes) {
    const input = inputs ? inputs[lane.playerId] : null;
    let dropQueued = false;
    if (state.phase === 'build') {
      lane.craneX = round4(craneXAt(lane.cranePhase, now, buildSeconds));
      rotateHeld(lane, input);
      // A drop queued on the tick an object spawns stays queued for
      // the next tick, as before: the spawn alone uses this tick.
      dropQueued = Boolean(
        lane.heldType && (pressed(input, 'primary') || pressed(input, 'jump')),
      );
      advanceSpawn(state, lane);
    }
    // Steady crane motion happens against last tick's stack top, then
    // the hard floor (against every object's top) catches anything
    // a rotation or a spawn has brought too close. Only a carrying
    // crane moves before the drop, so a drop always leaves from a
    // clear height; an empty crane moves after the physics.
    if (lane.heldType) {
      moveCrane(lane, dt);
      raiseCraneAboveObjects(lane);
    }
    if (dropQueued && lane.heldType) {
      dropHeld(state, lane, ctx);
      droppedThisTick.add(lane.playerId);
    }
  }

  const impacts = stepPhysics(state, dt);
  emitLandEvents(state, impacts, ctx);
  for (const lane of state.lanes) {
    refreshLane(state, lane, dt, names, ctx);
  }
  for (const lane of state.lanes) {
    if (lane.heldType) {
      // Bodies moved this tick: keep the held object clear of all of
      // them in the state this tick leaves behind.
      raiseCraneAboveObjects(lane);
    } else if (!droppedThisTick.has(lane.playerId)) {
      moveCrane(lane, dt);
    }
  }

  for (const lane of state.lanes) {
    if (state.phase !== 'reveal' && state.phase !== 'finished'
      && lane.height > state.bestHeight + 1e-9) {
      state.bestHeight = lane.height;
      state.bestPlayerId = lane.playerId;
      emitEvent(ctx, 'newRecord', {
        playerId: lane.playerId,
        height: round1(lane.height),
      });
      if (state.tickCount - state.lastRecordFeedTick >= RECORD_FEED_TICKS) {
        state.lastRecordFeedTick = state.tickCount;
        emitEvent(ctx, 'feed', {
          text: `${playerName(names, lane.playerId)} leads at ${lane.height.toFixed(1)} m.`,
        });
      }
    }
  }

  if (state.phase === 'settle') {
    state.settleElapsed = round4(state.settleElapsed + dt);
    state.settleLeft = Math.max(0, SETTLE_MAX_SECONDS - state.settleElapsed);
    const settled = state.settleElapsed >= SETTLE_MIN_SECONDS && allSettled(state);
    if (settled || state.settleElapsed >= SETTLE_MAX_SECONDS) {
      finishSettle(state, ctx);
    }
  } else if (state.phase === 'reveal') {
    state.revealElapsed = round4(state.revealElapsed + dt);
    if (!state.winnerAnnounced && state.revealElapsed >= state.winnerAt) {
      state.winnerAnnounced = true;
      const winnerId = state.measureOrder[state.measureOrder.length - 1] || null;
      if (winnerId) emitEvent(ctx, 'winner', { playerId: winnerId });
    }
    if (state.revealElapsed >= (state.revealTotal || 0)) {
      state.phase = 'finished';
      state.finished = true;
      state.timeLeft = 0;
    }
  }
  if (!state.finished) {
    const totalLeft = state.phase === 'build'
      ? buildSeconds - now
      : state.phase === 'settle'
        ? state.settleLeft
        : 0;
    state.timeLeft = round4(Math.max(0, totalLeft));
  }
  state.elapsed = now + dt;
}

/**
 * Whether the round has finished settling after the cranes stopped.
 * @param {object} state - The game state.
 * @returns {boolean} True when the round is over.
 */
export function isRoundOver(state) {
  if (!state.finished) return false;
  cleanupPhysics(state);
  return true;
}

// Junk Tower rules: the shared object sequence, crane timing, drops,
// resting-height measurement, records, settle phase and results.
//
// The state is plain JSON data. Planck bodies live in physics.js and
// are mirrored into each lane's objects array every tick.

import { round1, round2, wrapAngle } from '../../src/engine/math.js';
import { objectById, objectTopOffset, pickObjectId } from './objects.js';
import {
  DROP_HEIGHT, KILL_Y, REST_ANGULAR_SPEED, REST_LINEAR_SPEED,
  cleanupPhysics, craneXAt, createPhysics, destroyObject, placeObject, stepPhysics,
} from './physics.js';

export const BUILD_SECONDS = 90;
export const SETTLE_SECONDS = 3;
export const SPAWN_DELAY_TICKS = 36;

const SEQUENCE_LENGTH = 240;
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
      craneX: round4(craneXAt(phase, 0)),
      craneY: DROP_HEIGHT,
      height: 0,
      topY: 0,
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
    timeLeft: BUILD_SECONDS + SETTLE_SECONDS,
    settleLeft: SETTLE_SECONDS,
    bestHeight: 0,
    bestPlayerId: null,
    lastRecordFeedTick: -100000,
  };
  createPhysics(state);
  return state;
}

/**
 * Move a crane toward its target height above the tower.
 * @param {object} lane - The lane state.
 * @param {number} dt - The tick duration in seconds.
 * @returns {void}
 */
function moveCrane(lane, dt) {
  // Base the crane on the resting tower only, so a falling object
  // does not lift the crane and give the next drop a long fall.
  const target = lane.height + DROP_HEIGHT;
  const maxStep = 5 * dt;
  if (lane.craneY < target) {
    lane.craneY = Math.min(target, lane.craneY + maxStep);
  } else if (lane.craneY > target) {
    lane.craneY = Math.max(target, lane.craneY - maxStep);
  }
  lane.craneX = round4(lane.craneX);
  lane.craneY = round4(lane.craneY);
}

/**
 * Handle rotations, drops and respawns for one lane.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @param {?object} input - The player input.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function processLaneInput(state, lane, input, ctx) {
  if (lane.heldType) {
    let rotations = 0;
    if (pressed(input, 'secondary')) rotations += 1;
    if (pressed(input, 'alt')) rotations += 1;
    if (pressed(input, 'ability')) rotations += 1;
    if (rotations > 0) {
      lane.heldSteps = (lane.heldSteps + rotations) % 8;
    }
    if (pressed(input, 'primary') || pressed(input, 'jump')) {
      dropHeld(state, lane, ctx);
    }
    return;
  }
  if (lane.spawnIn > 0) {
    lane.spawnIn -= 1;
    if (lane.spawnIn <= 0) spawnNext(state, lane);
  }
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
  lane.height = round2(
    lane.objects.reduce((top, entry) => (entry.resting ? Math.max(top, entry.topY) : top), 0),
  );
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

  if (state.phase === 'build' && now >= BUILD_SECONDS - 1e-9) {
    state.phase = 'settle';
    state.settleLeft = SETTLE_SECONDS;
    for (const lane of state.lanes) {
      lane.heldType = null;
      lane.heldSteps = 0;
      lane.spawnIn = 0;
    }
    emitEvent(ctx, 'feed', { text: 'Cranes stopped. Three seconds to settle.' });
  }

  const names = new Map((ctx.players || []).map((player) => [player.id, player.name]));
  for (const lane of state.lanes) {
    moveCrane(lane, dt);
    if (state.phase === 'build') {
      lane.craneX = round4(craneXAt(lane.cranePhase, now));
    }
    if (state.phase === 'build') {
      processLaneInput(state, lane, inputs ? inputs[lane.playerId] : null, ctx);
    }
  }

  const impacts = stepPhysics(state, dt);
  emitLandEvents(state, impacts, ctx);
  for (const lane of state.lanes) {
    refreshLane(state, lane, dt, names, ctx);
  }

  for (const lane of state.lanes) {
    if (lane.height > state.bestHeight + 1e-9) {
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
    state.settleLeft -= dt;
    if (state.settleLeft <= 0) {
      state.phase = 'finished';
      state.finished = true;
      state.timeLeft = 0;
    }
  }
  if (!state.finished) {
    const totalLeft = state.phase === 'settle'
      ? state.settleLeft
      : BUILD_SECONDS + SETTLE_SECONDS - now;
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

// Junk Tower physics: one planck world per player lane.
//
// Worlds live outside the plain-data game state, keyed by
// state.physicsId. The state mirrors body positions, angles and
// velocities so clients and tests never touch planck objects.

import {
  Box, Circle, Polygon, Vec2, World,
} from '../../assets/vendor/planck/planck.mjs';
import { wrapAngle } from '../../src/engine/math.js';
import { objectById, objectTopOffset } from './objects.js';

export const PLATFORM_HALF = 4;
export const PLATFORM_TOP = 0;
export const KILL_Y = -4;
// Brisk cartoon gravity: a crate dropped 5 m lands in about 0.75 s
// instead of the old floaty 0.95 s, so drops feel immediate.
export const GRAVITY_Y = -18;
export const REST_LINEAR_SPEED = 0.18;
export const REST_ANGULAR_SPEED = 0.25;
export const CRANE_AMPLITUDE = 3.1;

// The crane climbs briskly to stay clear of the tower, but only eases
// back down slowly, so it never bobs down when a tower topples.
export const CRANE_RISE_SPEED = 10;
export const CRANE_DESCEND_SPEED = 0.55;

// Swing frequency in cycles per second. It eases up over the round
// (0.20 to 0.30) and then speeds up again through the last 15 seconds
// (0.30 to 0.48) for a tense finish, whatever round length was picked.
const CRANE_BASE_FREQUENCY = 0.2;
const CRANE_LATE_FREQUENCY = 0.3;
const CRANE_FINAL_FREQUENCY = 0.48;
const CRANE_RUSH_SECONDS = 15;
const SUB_STEPS = 2;
const VELOCITY_ITERATIONS = 10;
const POSITION_ITERATIONS = 4;
// A body calmer than this for this many ticks is put to sleep, so a
// settled stack stops jittering instead of wobbling forever. The
// calm has to last a good while so a precarious stack still gets
// its chance to tip before it freezes. Planck wakes
// sleeping bodies again the moment something new lands on them.
const CALM_LINEAR_SPEED = 0.1;
const CALM_ANGULAR_SPEED = 0.17;
const CALM_TICKS = 24;

const worldsByPhysicsId = new Map();

/**
 * Round a physics value for the mirrored state, never negative zero.
 * @param {number} value - The value to round.
 * @returns {number} The value rounded to 4 decimal places.
 */
function round4(value) {
  const rounded = Math.round(value * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * The crane swing frequency at a moment in the round.
 * @param {number} time - Seconds since play started.
 * @param {number} [buildSeconds=60] - Round length in seconds.
 * @returns {number} The frequency in cycles per second.
 */
export function craneFrequencyAt(time, buildSeconds = 60) {
  const t = Math.max(0, Number.isFinite(time) ? time : 0);
  const build = Number.isFinite(buildSeconds) && buildSeconds > 0 ? buildSeconds : 60;
  const rushStart = Math.max(1, build - CRANE_RUSH_SECONDS);
  if (t <= rushStart) {
    const progress = Math.min(1, t / rushStart);
    return CRANE_BASE_FREQUENCY
      + (CRANE_LATE_FREQUENCY - CRANE_BASE_FREQUENCY) * progress;
  }
  const progress = Math.min(1, (t - rushStart) / CRANE_RUSH_SECONDS);
  return CRANE_LATE_FREQUENCY
    + (CRANE_FINAL_FREQUENCY - CRANE_LATE_FREQUENCY) * progress;
}

/**
 * The crane's horizontal position at a moment in the round. The swing
 * is the integral of craneFrequencyAt, so the speed-up in the last
 * 15 seconds is smooth rather than a jump.
 * @param {number} phase - The lane's starting phase in radians.
 * @param {number} time - Seconds since play started.
 * @param {number} [buildSeconds=60] - Round length in seconds.
 * @returns {number} The crane x in metres from the lane centre.
 */
export function craneXAt(phase, time, buildSeconds = 60) {
  const t = Math.max(0, Number.isFinite(time) ? time : 0);
  const build = Number.isFinite(buildSeconds) && buildSeconds > 0 ? buildSeconds : 60;
  const rushStart = Math.max(1, build - CRANE_RUSH_SECONDS);
  const span = CRANE_LATE_FREQUENCY - CRANE_BASE_FREQUENCY;
  let cycles;
  if (t <= rushStart) {
    cycles = CRANE_BASE_FREQUENCY * t + (0.5 * span * t * t) / rushStart;
  } else {
    const headCycles = CRANE_BASE_FREQUENCY * rushStart + 0.5 * span * rushStart;
    const rush = t - rushStart;
    const rushSpan = CRANE_FINAL_FREQUENCY - CRANE_LATE_FREQUENCY;
    cycles = headCycles + CRANE_LATE_FREQUENCY * rush
      + (0.5 * rushSpan * rush * rush) / CRANE_RUSH_SECONDS;
  }
  return CRANE_AMPLITUDE * Math.sin(phase + cycles * Math.PI * 2);
}

/**
 * The crane's fastest horizontal speed at a moment in the round.
 * @param {number} time - Seconds since play started.
 * @param {number} [buildSeconds=60] - Round length in seconds.
 * @returns {number} The speed in metres per second.
 */
export function craneMaxSpeedAt(time, buildSeconds = 60) {
  return CRANE_AMPLITUDE * Math.PI * 2 * craneFrequencyAt(time, buildSeconds);
}

/**
 * Get the physics entry for a state, creating it when missing.
 * @param {object} state - The game state.
 * @returns {object} The entry with per-lane worlds and pending impacts.
 */
function entryFor(state) {
  let entry = worldsByPhysicsId.get(state.physicsId);
  if (!entry) {
    entry = createPhysics(state);
  }
  return entry;
}

/**
 * Create one planck world per lane, each with its own platform.
 * @param {object} state - The game state.
 * @returns {object} The physics entry.
 */
export function createPhysics(state) {
  const existing = worldsByPhysicsId.get(state.physicsId);
  if (existing) return existing;
  const entry = { lanes: {}, impacts: [] };
  for (const lane of state.lanes || []) {
    const world = new World({
      gravity: new Vec2(0, GRAVITY_Y),
      allowSleep: true,
    });
    const platform = world.createBody({ position: new Vec2(0, -0.5) });
    platform.createFixture(new Box(PLATFORM_HALF, 0.5), { friction: 1.0, density: 0 });
    const record = {
      playerId: lane.playerId, world, bodies: {}, touchedIds: new Set(), calm: {},
    };
    world.on('begin-contact', (contact) => {
      recordImpact(entry, record, contact);
    });
    entry.lanes[lane.playerId] = record;
  }
  worldsByPhysicsId.set(state.physicsId, entry);
  return entry;
}

/**
 * Record a landing impact from a new contact.
 * @param {object} entry - The physics entry.
 * @param {object} record - The lane record.
 * @param {object} contact - The planck contact.
 * @returns {void}
 */
function recordImpact(entry, record, contact) {
  const bodyA = contact.getFixtureA().getBody();
  const bodyB = contact.getFixtureB().getBody();
  // Remember every body that has touched something, however gently.
  // The crane uses this to tell a freshly dropped object still falling
  // through the air from part of the tower stack.
  for (const body of [bodyA, bodyB]) {
    const data = body.getUserData();
    if (data && typeof data.instanceId === 'number') record.touchedIds.add(data.instanceId);
  }
  const velocityA = bodyA.getLinearVelocity();
  const velocityB = bodyB.getLinearVelocity();
  const relative = Math.hypot(velocityA.x - velocityB.x, velocityA.y - velocityB.y);
  const candidates = [
    { body: bodyA, other: bodyB, speed: Math.hypot(velocityA.x, velocityA.y) },
    { body: bodyB, other: bodyA, speed: Math.hypot(velocityB.x, velocityB.y) },
  ];
  for (const candidate of candidates) {
    const data = candidate.body.getUserData();
    if (!data || typeof data.instanceId !== 'number') continue;
    const otherVelocity = candidate.other.getLinearVelocity();
    const otherSpeed = Math.hypot(otherVelocity.x, otherVelocity.y);
    if (candidate.speed < 0.5 || candidate.speed + 0.01 < otherSpeed) continue;
    entry.impacts.push({
      playerId: record.playerId,
      instanceId: data.instanceId,
      strength: relative,
    });
  }
}

/**
 * Whether a physics entry exists for an id.
 * @param {string} physicsId - The state physics id.
 * @returns {boolean} True when worlds are held for the id.
 */
export function hasPhysicsWorld(physicsId) {
  return worldsByPhysicsId.has(physicsId);
}

/**
 * How many physics entries are currently held.
 * @returns {number} The entry count.
 */
export function physicsWorldCount() {
  return worldsByPhysicsId.size;
}

/**
 * Delete the physics worlds for a state or an id.
 * @param {object|string} stateOrId - The game state or its physics id.
 * @returns {boolean} True when an entry was removed.
 */
export function cleanupPhysics(stateOrId) {
  const physicsId = typeof stateOrId === 'string'
    ? stateOrId
    : (stateOrId ? stateOrId.physicsId : null);
  if (!physicsId) return false;
  return worldsByPhysicsId.delete(physicsId);
}

/**
 * Build the planck shape for an object definition.
 * @param {object} def - The object definition.
 * @returns {object} The planck shape.
 */
function shapeFor(def) {
  if (def.shape === 'circle') {
    return new Circle(new Vec2(0, 0), def.radius);
  }
  return new Polygon(def.points.map(([x, y]) => new Vec2(x, y)));
}

/**
 * Create a body for a dropped or placed object and mirror it in the state.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @param {string} type - The object catalog id.
 * @param {number} x - The centre x in metres.
 * @param {number} y - The centre y in metres.
 * @param {number} angle - The rotation in radians.
 * @returns {object} The mirrored object entry in the lane.
 */
export function placeObject(state, lane, type, x, y, angle) {
  const def = objectById(type);
  const entry = entryFor(state);
  const record = entry.lanes[lane.playerId];
  const instanceId = lane.nextObjectId;
  lane.nextObjectId += 1;
  const body = record.world.createBody({
    type: 'dynamic',
    position: new Vec2(x, y),
    angle,
    allowSleep: true,
    // Almost no linear damping so drops fall briskly. Angular
    // damping stays modest so landed junk keeps some wobble and
    // off-centre drops can still tip a stack over.
    linearDamping: 0.02,
    angularDamping: 0.5,
  });
  body.createFixture(shapeFor(def), {
    density: def.density,
    friction: def.friction,
    restitution: def.restitution,
  });
  body.setUserData({ playerId: lane.playerId, instanceId });
  record.bodies[instanceId] = body;
  const mirrored = {
    id: instanceId,
    type: def.id,
    x: round4(x),
    y: round4(y),
    angle: round4(wrapAngle(angle)),
    vx: 0,
    vy: 0,
    av: 0,
    restTime: 0,
    resting: false,
    wasResting: false,
    toppleAnnounced: false,
    landAnnounced: false,
    touched: false,
    topY: round4(y + objectTopOffset(def, angle)),
  };
  lane.objects.push(mirrored);
  return mirrored;
}

/**
 * Destroy an object's body and remove its mirrored entry.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @param {number} instanceId - The object instance id.
 * @returns {?object} The removed mirrored entry, or null when absent.
 */
export function destroyObject(state, lane, instanceId) {
  const entry = worldsByPhysicsId.get(state.physicsId);
  const record = entry ? entry.lanes[lane.playerId] : null;
  const body = record ? record.bodies[instanceId] : null;
  if (record && body) {
    record.world.destroyBody(body);
    delete record.bodies[instanceId];
    delete record.calm[instanceId];
  }
  const index = lane.objects.findIndex((entryObject) => entryObject.id === instanceId);
  if (index < 0) return null;
  return lane.objects.splice(index, 1)[0];
}

/**
 * Step every lane world and mirror body motion into the state.
 * @param {object} state - The game state.
 * @param {number} dt - The tick duration in seconds.
 * @returns {Array<object>} Landing impacts recorded this tick.
 */
export function stepPhysics(state, dt) {
  const entry = entryFor(state);
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
  for (const lane of state.lanes || []) {
    const record = entry.lanes[lane.playerId];
    if (!record) continue;
    for (let step = 0; step < SUB_STEPS; step += 1) {
      record.world.step(stepDt / SUB_STEPS, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    for (const mirrored of lane.objects) {
      const body = record.bodies[mirrored.id];
      if (!body) continue;
      const position = body.getPosition();
      const velocity = body.getLinearVelocity();
      mirrored.x = round4(position.x);
      mirrored.y = round4(position.y);
      mirrored.angle = round4(wrapAngle(body.getAngle()));
      mirrored.vx = round4(velocity.x);
      mirrored.vy = round4(velocity.y);
      mirrored.av = round4(body.getAngularVelocity());
      if (record.touchedIds && record.touchedIds.has(mirrored.id)) mirrored.touched = true;
      // Put a body that has stayed calm on a surface to sleep, so a
      // finished stack rests still instead of creeping and jittering.
      // A body in free fall is never calm for long, and planck wakes
      // sleeping bodies on the next impact.
      const calm = mirrored.touched
        && Math.hypot(mirrored.vx, mirrored.vy) < CALM_LINEAR_SPEED
        && Math.abs(mirrored.av) < CALM_ANGULAR_SPEED;
      if (calm && mirrored.touched) {
        record.calm[mirrored.id] = (record.calm[mirrored.id] || 0) + 1;
        if (record.calm[mirrored.id] >= CALM_TICKS && body.isAwake()) {
          body.setAwake(false);
        }
      } else {
        record.calm[mirrored.id] = 0;
      }
    }
  }
  const impacts = entry.impacts;
  entry.impacts = [];
  return impacts;
}

/**
 * Freeze every body in every lane, for the measuring moment: once
 * the heights are taken, nothing may topple and change them while
 * the tapes run.
 * @param {object} state - The game state.
 * @returns {void}
 */
export function freezeAllBodies(state) {
  const entry = worldsByPhysicsId.get(state.physicsId);
  if (!entry) return;
  for (const record of Object.values(entry.lanes)) {
    for (const body of Object.values(record.bodies)) {
      body.setAwake(false);
    }
  }
}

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
export const GRAVITY_Y = -10;
export const REST_LINEAR_SPEED = 0.18;
export const REST_ANGULAR_SPEED = 0.25;
export const CRANE_AMPLITUDE = 3.1;

// The crane climbs briskly to stay clear of the tower, but only eases
// back down slowly, so it never bobs down when a tower topples.
export const CRANE_RISE_SPEED = 10;
export const CRANE_DESCEND_SPEED = 0.55;

// Swing frequency in cycles per second: about 1.6 times the original
// pace at the start (0.208 vs 0.13) and at the end of the round
// (0.432 vs 0.27), still rising slowly throughout.
const CRANE_BASE_FREQUENCY = 0.208;
const CRANE_FINAL_FREQUENCY = 0.432;
const CRANE_RAMP_PER_SECOND = (CRANE_FINAL_FREQUENCY - CRANE_BASE_FREQUENCY) / 90;
const SUB_STEPS = 2;
const VELOCITY_ITERATIONS = 10;
const POSITION_ITERATIONS = 4;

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
 * The crane's horizontal position at a moment in the round.
 * @param {number} phase - The lane's starting phase in radians.
 * @param {number} time - Seconds since play started.
 * @returns {number} The crane x in metres from the lane centre.
 */
export function craneXAt(phase, time) {
  const t = Math.max(0, Number.isFinite(time) ? time : 0);
  const cycles = CRANE_BASE_FREQUENCY * t + 0.5 * CRANE_RAMP_PER_SECOND * t * t;
  return CRANE_AMPLITUDE * Math.sin(phase + cycles * Math.PI * 2);
}

/**
 * The crane's fastest horizontal speed at a moment in the round.
 * @param {number} time - Seconds since play started.
 * @returns {number} The speed in metres per second.
 */
export function craneMaxSpeedAt(time) {
  const t = Math.max(0, Number.isFinite(time) ? time : 0);
  return CRANE_AMPLITUDE * Math.PI * 2 * (CRANE_BASE_FREQUENCY + CRANE_RAMP_PER_SECOND * t);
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
      playerId: lane.playerId, world, bodies: {}, touchedIds: new Set(),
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
    linearDamping: 0.08,
    angularDamping: 0.3,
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
    }
  }
  const impacts = entry.impacts;
  entry.impacts = [];
  return impacts;
}

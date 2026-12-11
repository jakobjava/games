import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../games/tower/game.js';
import { placeObject, hasPhysicsWorld, cleanupPhysics } from '../games/tower/physics.js';
import { createSimulation } from '../src/engine/sim.js';

/**
 * Make a participant for a test simulation.
 * @param {number} index - The player index.
 * @param {string} difficulty - Bot difficulty, or 'human'.
 * @returns {object} The participant.
 */
function participant(index, difficulty) {
  const isBot = difficulty !== 'human';
  return {
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot,
    difficulty: isBot ? difficulty : null,
  };
}

/**
 * Make a simulation and remember to release its physics worlds.
 * @param {Array<object>} players - The participants.
 * @param {number} seed - The round seed.
 * @returns {object} The simulation.
 */
function makeSim(players, seed) {
  return createSimulation(game, { players, mode: 'ffa', seed, settings: {} });
}

/**
 * Step a simulation for a number of ticks, collecting event types.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to step.
 * @param {Array} [events] - Optional array to collect events into.
 * @returns {void}
 */
function stepTicks(sim, ticks, events) {
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step({});
    if (events) events.push(...sim.drainEvents());
  }
}

/**
 * Release a simulation's physics worlds when a test is done with it.
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function release(sim) {
  cleanupPhysics(sim.state);
}

test('a crate placed on a crate stays put', () => {
  const sim = makeSim([participant(0, 'human')], 3);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 0.75, 0);
  const upper = placeObject(sim.state, lane, 'crate', 0, 2.27, 0);
  stepTicks(sim, 240);
  assert.ok(Math.abs(upper.x) < 0.2, `upper crate drifted to x=${upper.x}`);
  assert.ok(Math.abs(upper.angle) < 0.05, `upper crate tilted to ${upper.angle}`);
  assert.ok(upper.y > 2.1 && upper.y < 2.4, `upper crate settled at y=${upper.y}`);
  assert.equal(upper.resting, true, 'upper crate should be resting');
  assert.ok(lane.height > 2.9, `height should count the stack, was ${lane.height}`);
  release(sim);
});

test('an object dropped off-centre on a round object topples', () => {
  const sim = makeSim([participant(0, 'human')], 4);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'watermelon', 0, 0.8, 0);
  const crate = placeObject(sim.state, lane, 'crate', 0.95, 2.32, 0);
  stepTicks(sim, 240);
  const toppled = Math.abs(crate.angle) > 0.3 || crate.x > 1.6 || crate.y < 1.9;
  assert.equal(toppled, true,
    `off-centre crate should topple, was x=${crate.x} y=${crate.y} angle=${crate.angle}`);
  release(sim);
});

test('a lost object is removed from the lane', () => {
  const sim = makeSim([participant(0, 'human')], 5);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', -6, 3, 0);
  const events = [];
  stepTicks(sim, 180, events);
  assert.equal(lane.objects.length, 0, 'lost crate should be removed');
  assert.equal(lane.lost, 1, 'lane should count the lost object');
  assert.ok(events.some((event) => event.type === 'lost'), 'a lost event should fire');
  release(sim);
});

test('height only counts objects resting for a full second', () => {
  const sim = makeSim([participant(0, 'human')], 6);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 1.6, 0);
  stepTicks(sim, 30);
  assert.equal(lane.height, 0, 'a just-landed crate must not count yet');
  stepTicks(sim, 150);
  assert.ok(lane.height > 1.4, `resting crate should count, height was ${lane.height}`);
  release(sim);
});

test('every player gets the same object order', () => {
  const sim = makeSim([participant(0, 'human'), participant(1, 'human')], 7);
  const [first, second] = sim.state.lanes;
  assert.equal(first.heldType, second.heldType, 'lanes should hold the same first object');
  sim.step({
    p1: { pressed: { jump: true } },
    p2: { pressed: { jump: true } },
  });
  const events = sim.drainEvents();
  assert.equal(events.filter((event) => event.type === 'drop').length, 2);
  stepTicks(sim, 40);
  assert.equal(first.heldType, sim.state.order[1]);
  assert.equal(second.heldType, sim.state.order[1]);
  const more = [];
  stepTicks(sim, 90, more);
  assert.ok(more.some((event) => event.type === 'land' && event.data.strength > 0),
    'a landing event with impact strength should fire');
  release(sim);
});

test('the same seed gives the same result twice', () => {
  const players = [participant(0, 'easy'), participant(1, 'hard')];
  const first = makeSim(players, 99);
  stepTicks(first, 600);
  const firstState = JSON.stringify(first.state);
  release(first);
  const second = makeSim(players, 99);
  stepTicks(second, 600);
  assert.equal(JSON.stringify(second.state), firstState);
  release(second);
});

test('the view packs at most twenty objects per lane', () => {
  const players = Array.from({ length: 8 }, (_, index) => participant(index, 'human'));
  const sim = makeSim(players, 11);
  for (const lane of sim.state.lanes) {
    for (let index = 0; index < 25; index += 1) {
      placeObject(sim.state, lane, 'crate', 0, 0.75 + index * 1.6, 0);
    }
  }
  const view = sim.view();
  for (const lane of view.lanes) {
    const packed = lane.objs ? lane.objs.split(';').filter(Boolean) : [];
    assert.ok(packed.length <= 20, `lane packed ${packed.length} objects`);
    assert.equal(lane.n, 25, 'lane should report its full object count');
  }
  const bytes = Buffer.byteLength(JSON.stringify(view), 'utf8');
  assert.ok(bytes < 4096, `view was ${bytes} bytes`);
  release(sim);
});

test('the physics world is cleaned up when the round ends', () => {
  const sim = makeSim([participant(0, 'hard')], 5);
  const physicsId = sim.state.physicsId;
  assert.equal(hasPhysicsWorld(physicsId), true);
  let guard = 0;
  while (!sim.isOver() && guard < 135 * 60) {
    sim.step({});
    guard += 1;
  }
  assert.equal(sim.isOver(), true, 'the round should end by itself');
  assert.equal(hasPhysicsWorld(physicsId), false, 'worlds should be deleted at the end');
});

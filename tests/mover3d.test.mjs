import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
} from '../src/engine/world3d.js';
import {
  moveCharacter, createCharacterState, PLAYER_HEIGHT,
} from '../src/engine/mover3d.js';

const DT = 1 / 60;

function box(minX, minY, minZ, maxX, maxY, maxZ) {
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

// Runs ticks of movement and returns every state, starting after tick one.
function simulate(state, wish, opts, ticks, jumpTicks = new Set()) {
  const states = [];
  let current = state;
  for (let tick = 0; tick < ticks; tick++) {
    current = moveCharacter(
      current, wish, { ...opts, jump: jumpTicks.has(tick) }, DT,
    );
    states.push(current);
  }
  return states;
}

function floorWorld() {
  return createWorld([box(-20, -1, -20, 20, 0, 20)]);
}

test('walking on flat ground stays grounded at floor height', () => {
  const world = floorWorld();
  const start = createCharacterState({ x: 0, y: 0, z: 0 });
  start.grounded = true;
  const states = simulate(start, { x: 1, z: 0 }, { world, speed: 4 }, 60);
  const last = states[states.length - 1];
  assert.ok(last.pos.x > 3.5, `moved east, x=${last.pos.x}`);
  closeY(last.pos.y, 0);
  assert.equal(last.grounded, true);
  closeY(last.vel.y, 0);
  for (const state of states) {
    closeY(state.pos.y, 0);
    assert.equal(state.grounded, true);
  }
});

function closeY(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `y: expected ${expected}, got ${actual}`);
}

test('moveCharacter is pure and carries extra state fields over', () => {
  const world = floorWorld();
  const start = {
    ...createCharacterState({ x: 0, y: 0, z: 0 }),
    grounded: true,
    id: 'p1',
    hp: 80,
  };
  const next = moveCharacter(start, { x: 0, z: -1 }, { world }, DT);
  assert.deepEqual(start.pos, { x: 0, y: 0, z: 0 });
  assert.deepEqual(start.vel, { x: 0, y: 0, z: 0 });
  assert.notEqual(next, start);
  assert.notEqual(next.pos, start.pos);
  assert.equal(next.id, 'p1');
  assert.equal(next.hp, 80);
  assert.ok(next.pos.z < 0);
});

test('jumping leaves the ground and lands back on it', () => {
  const world = floorWorld();
  const start = { ...createCharacterState({ x: 0, y: 0, z: 0 }), grounded: true };
  const states = simulate(start, { x: 0, z: 0 }, { world }, 90, new Set([0]));
  assert.ok(states[0].pos.y > 0.05, `jump rises, y=${states[0].pos.y}`);
  assert.equal(states[0].grounded, false);
  const top = Math.max(...states.map((s) => s.pos.y));
  assert.ok(top > 1, `jump apex is high, top=${top}`);
  const last = states[states.length - 1];
  closeY(last.pos.y, 0);
  assert.equal(last.grounded, true);
});

test('a low step is walked up, a tall block is not', () => {
  const world = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    box(2, 0, -3, 8, 0.3, 3),
  ]);
  const start = { ...createCharacterState({ x: 0, y: 0, z: 0 }), grounded: true };
  const states = simulate(start, { x: 1, z: 0 }, { world, speed: 3 }, 120);
  const last = states[states.length - 1];
  assert.ok(last.pos.x > 4, `crossed onto the step, x=${last.pos.x}`);
  closeY(last.pos.y, 0.3);
  assert.equal(last.grounded, true);

  const tall = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    box(2, 0, -3, 8, 1.0, 3),
  ]);
  const blocked = simulate(start, { x: 1, z: 0 }, { world: tall, speed: 3 }, 120);
  const blockedLast = blocked[blocked.length - 1];
  assert.ok(blockedLast.pos.x < 2, `stopped at the tall block, x=${blockedLast.pos.x}`);
  assert.ok(blockedLast.pos.x > 1.2);
  closeY(blockedLast.pos.y, 0);
});

test('walking up a ramp gains height and stays grounded', () => {
  // Ramp rises from y=0 at z=4 to y=1 at z=-4 (uphill toward -Z).
  const world = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    { ...box(-2, 0, -4, 2, 1, 4), ramp: 'north' },
  ]);
  const surfaceAt = (z) => ((4 - z) / 8) * 1;
  const start = {
    ...createCharacterState({ x: 0, y: surfaceAt(2), z: 2 }),
    grounded: true,
  };
  const states = simulate(start, { x: 0, z: -1 }, { world, speed: 3 }, 70);
  for (const state of states) {
    if (state.pos.z > 0) {
      assert.equal(state.grounded, true, `grounded on ramp at z=${state.pos.z}`);
    }
  }
  const onRamp = states.filter((s) => s.pos.z > -2);
  const last = onRamp[onRamp.length - 1];
  assert.ok(last.pos.z < 0, `climbed, z=${last.pos.z}`);
  assert.ok(last.pos.y > 0.6, `gained height, y=${last.pos.y}`);
  // Feet rest on the slope: the highest surface point under the body is
  // the uphill edge, so y is at most a footprint's slope rise above the
  // center surface and never below it.
  assert.ok(last.pos.y >= surfaceAt(last.pos.z) - 1e-9);
  assert.ok(last.pos.y <= surfaceAt(last.pos.z - 0.4) + 1e-9);
});

test('walking down a ramp follows the slope back down', () => {
  const world = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    { ...box(-2, 0, -4, 2, 1, 4), ramp: 'north' },
  ]);
  const start = {
    ...createCharacterState({ x: 0, y: 1, z: -3 }),
    grounded: true,
  };
  const states = simulate(start, { x: 0, z: 1 }, { world, speed: 3 }, 180);
  const last = states[states.length - 1];
  assert.ok(last.pos.z > 3, `descended, z=${last.pos.z}`);
  closeY(last.pos.y, surfaceAtDown(last.pos.z));
  assert.equal(last.grounded, true);

  function surfaceAtDown(z) {
    return Math.min(1, Math.max(0, ((4 - z) / 8)));
  }
});

test('a diagonal wish slides along a wall instead of sticking', () => {
  const world = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    box(3, 0, -20, 4, 3, 20),
  ]);
  const start = { ...createCharacterState({ x: 0, y: 0, z: 0 }), grounded: true };
  const states = simulate(start, { x: 1, z: 1 }, { world, speed: 4 }, 120);
  const last = states[states.length - 1];
  // Blocked in x at the wall face (body radius from it), free in z.
  assert.ok(last.pos.x <= 2.6 + 1e-9, `x never enters wall, x=${last.pos.x}`);
  assert.ok(last.pos.x > 2.5, `x rests at the wall, x=${last.pos.x}`);
  assert.ok(last.pos.z > 1, `kept sliding in z, z=${last.pos.z}`);
  assert.equal(last.grounded, true);
});

test('jumping into a ceiling bumps and stops rising', () => {
  const world = createWorld([
    box(-20, -1, -20, 20, 0, 20),
    box(-3, 2.4, -3, 3, 3, 3),
  ]);
  const start = { ...createCharacterState({ x: 0, y: 0, z: 0 }), grounded: true };
  const states = simulate(start, { x: 0, z: 0 }, { world }, 120, new Set([0]));
  for (const state of states) {
    assert.ok(
      state.pos.y + PLAYER_HEIGHT <= 2.4 + 1e-9,
      `head never enters ceiling, head=${state.pos.y + PLAYER_HEIGHT}`,
    );
  }
  const bumped = states.find((s) => s.pos.y + PLAYER_HEIGHT >= 2.4 - 1e-9);
  assert.ok(bumped, 'the jump reaches the ceiling');
  assert.ok(bumped.vel.y <= 0, `rise stopped by the bump, vy=${bumped.vel.y}`);
  const last = states[states.length - 1];
  closeY(last.pos.y, 0);
  assert.equal(last.grounded, true);
});

test('a fast fall lands on a thin floor instead of tunneling', () => {
  const world = createWorld([box(-5, -0.1, -5, 5, 0, 5)]);
  const start = createCharacterState({ x: 0, y: 5, z: 0 }, { x: 0, y: -30, z: 0 });
  const states = simulate(start, { x: 0, z: 0 }, { world }, 60);
  for (const state of states) {
    assert.ok(state.pos.y >= -1e-9, `never below the floor, y=${state.pos.y}`);
  }
  const last = states[states.length - 1];
  closeY(last.pos.y, 0);
  assert.equal(last.grounded, true);
  closeY(last.vel.y, 0);
});

test('walking off a ledge starts falling', () => {
  const world = createWorld([box(-5, -1, -5, 1, 0, 5)]);
  const start = { ...createCharacterState({ x: 0, y: 0, z: 0 }), grounded: true };
  const states = simulate(start, { x: 1, z: 0 }, { world, speed: 3 }, 120);
  const last = states[states.length - 1];
  assert.ok(last.pos.x > 1, `walked off, x=${last.pos.x}`);
  assert.ok(last.pos.y < -0.5, `fell, y=${last.pos.y}`);
  assert.equal(last.grounded, false);
});

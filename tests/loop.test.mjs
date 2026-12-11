import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoop } from '../src/engine/loop.js';

// Fake clock and frame scheduler: time only moves when a test advances it,
// and frames only run when a test pumps them.
function createHarness(loopOptions = {}) {
  let timeMs = 0;
  let nextId = 1;
  let requestCount = 0;
  let cancelCount = 0;
  const pending = new Map();
  const steps = [];
  const renders = [];

  const loop = createLoop({
    step: (dt) => steps.push(dt),
    render: (alpha, frameSeconds) => renders.push({ alpha, frameSeconds }),
    now: () => timeMs,
    requestFrame: (callback) => {
      requestCount++;
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancelFrame: (id) => {
      cancelCount++;
      pending.delete(id);
    },
    ...loopOptions,
  });

  return {
    loop,
    steps,
    renders,
    advance(ms) {
      timeMs += ms;
    },
    pump() {
      const entry = pending.entries().next().value;
      if (!entry) {
        return false;
      }
      pending.delete(entry[0]);
      entry[1]();
      return true;
    },
    get pendingCount() {
      return pending.size;
    },
    get requestCount() {
      return requestCount;
    },
    get cancelCount() {
      return cancelCount;
    },
  };
}

test('one second of 16.67 ms frames gives about 60 steps', () => {
  const harness = createHarness();
  harness.loop.start();
  for (let i = 0; i < 60; i++) {
    harness.advance(1000 / 60);
    harness.pump();
  }
  assert.ok(
    harness.steps.length >= 59 && harness.steps.length <= 61,
    `expected about 60 steps, got ${harness.steps.length}`,
  );
  assert.equal(harness.renders.length, 60);
  for (const dt of harness.steps) {
    assert.equal(dt, 1 / 60);
  }
  harness.loop.stop();
});

test('a 2 s gap runs at most maxStepsPerFrame steps and drops the backlog', () => {
  const harness = createHarness();
  harness.loop.start();
  harness.advance(2000);
  harness.pump();
  assert.equal(harness.steps.length, 5);

  // The backlog was dropped, so the next normal frame is a single step.
  harness.advance(1000 / 60);
  harness.pump();
  assert.equal(harness.steps.length, 6);
  harness.loop.stop();
});

test('a custom maxStepsPerFrame caps catch-up steps', () => {
  const harness = createHarness({ maxStepsPerFrame: 3 });
  harness.loop.start();
  harness.advance(5000);
  harness.pump();
  assert.equal(harness.steps.length, 3);
  harness.loop.stop();
});

test('alpha stays in [0, 1) and frameSeconds is clamped to 0.25', () => {
  const harness = createHarness();
  harness.loop.start();
  const advances = [8, 9, 25, 3, 16.67, 100, 2000, 1000 / 60, 4];
  for (const ms of advances) {
    harness.advance(ms);
    harness.pump();
  }
  for (const render of harness.renders) {
    assert.ok(render.alpha >= 0 && render.alpha < 1, `alpha ${render.alpha} out of range`);
    assert.ok(render.frameSeconds >= 0 && render.frameSeconds <= 0.25);
  }
  const longGap = harness.renders[harness.renders.length - 3];
  assert.equal(longGap.frameSeconds, 0.25);
  harness.loop.stop();
});

test('half a step of time renders with alpha about 0.5 and no step', () => {
  const harness = createHarness();
  harness.loop.start();
  harness.advance(1000 / 120);
  harness.pump();
  assert.equal(harness.steps.length, 0);
  assert.equal(harness.renders.length, 1);
  assert.ok(Math.abs(harness.renders[0].alpha - 0.5) < 0.01);
  harness.loop.stop();
});

test('stop stops further frames and steps', () => {
  const harness = createHarness();
  harness.loop.start();
  assert.equal(harness.loop.running, true);
  harness.advance(1000 / 60);
  harness.pump();
  const stepsAtStop = harness.steps.length;
  const rendersAtStop = harness.renders.length;
  harness.loop.stop();
  assert.equal(harness.loop.running, false);
  harness.advance(1000);
  assert.equal(harness.pump(), false);
  assert.equal(harness.steps.length, stepsAtStop);
  assert.equal(harness.renders.length, rendersAtStop);
});

test('start while running and stop while stopped are no-ops', () => {
  const harness = createHarness();
  harness.loop.stop();
  assert.equal(harness.cancelCount, 0);
  harness.loop.start();
  harness.loop.start();
  assert.equal(harness.requestCount, 1);
  assert.equal(harness.pendingCount, 1);
  harness.loop.stop();
  harness.loop.stop();
  assert.equal(harness.cancelCount, 1);
});

test('restarting after stop does not burst to catch up', () => {
  const harness = createHarness();
  harness.loop.start();
  harness.advance(20);
  harness.pump();
  harness.loop.stop();
  harness.advance(10000);
  harness.loop.start();
  harness.advance(20);
  harness.pump();
  assert.equal(harness.steps.length, 2);
  harness.loop.stop();
});

test('a custom stepRate changes dt', () => {
  const harness = createHarness({ stepRate: 30 });
  harness.loop.start();
  harness.advance(1000 / 30);
  harness.pump();
  assert.equal(harness.steps.length, 1);
  assert.equal(harness.steps[0], 1 / 30);
  harness.loop.stop();
});

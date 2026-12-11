import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createParticles } from '../src/gfx/particles.js';
import { palette } from '../src/gfx/palette.js';

function createMockContext() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    save() {
      calls.push(['save']);
    },
    restore() {
      calls.push(['restore']);
    },
    beginPath() {
      calls.push(['beginPath']);
    },
    arc(x, y, radius, startAngle, endAngle) {
      calls.push(['arc', x, y, radius, startAngle, endAngle]);
    },
    ellipse(x, y, radiusX, radiusY, rotation, startAngle, endAngle) {
      calls.push(['ellipse', x, y, radiusX, radiusY, rotation, startAngle, endAngle]);
    },
    moveTo(x, y) {
      calls.push(['moveTo', x, y]);
    },
    lineTo(x, y) {
      calls.push(['lineTo', x, y]);
    },
    closePath() {
      calls.push(['closePath']);
    },
    fillRect(x, y, width, height) {
      calls.push(['fillRect', x, y, width, height]);
    },
    fill() {
      calls.push(['fill', ctx.fillStyle, ctx.globalAlpha]);
    },
    stroke() {
      calls.push(['stroke', ctx.strokeStyle, ctx.lineWidth, ctx.globalAlpha]);
    },
  };
  return ctx;
}

function drawCalls(particles) {
  const ctx = createMockContext();
  particles.draw(ctx);
  return ctx.calls;
}

test('count is zero at first and matches the burst count after a burst', () => {
  const particles = createParticles({ seed: 1 });
  assert.equal(particles.count, 0);
  particles.burst(100, 100);
  assert.equal(particles.count, 12);
  particles.burst(200, 100, { count: 5 });
  assert.equal(particles.count, 17);
});

test('particles expire when their life runs out', () => {
  const particles = createParticles({ seed: 7 });
  particles.burst(0, 0, { count: 10, life: [0.5, 0.5] });
  assert.equal(particles.count, 10);
  particles.update(0.49);
  assert.equal(particles.count, 10);
  particles.update(0.02);
  assert.equal(particles.count, 0);
});

test('default bursts expire within a second', () => {
  const particles = createParticles({ seed: 3 });
  particles.burst(50, 50, { count: 30 });
  particles.update(1);
  assert.equal(particles.count, 0);
});

test('the pool cap is never exceeded and the oldest are replaced', () => {
  const particles = createParticles({ max: 10, seed: 11 });
  particles.burst(0, 0, { count: 25 });
  assert.equal(particles.count, 10);
  particles.burst(10, 10, { count: 8 });
  assert.equal(particles.count, 10);
  particles.update(0.1);
  assert.equal(particles.count, 10);
});

test('clear removes every particle', () => {
  const particles = createParticles({ seed: 5 });
  particles.burst(0, 0, { count: 20 });
  particles.clear();
  assert.equal(particles.count, 0);
  assert.deepEqual(drawCalls(particles), []);
});

test('the same seed gives the same draw calls', () => {
  const burstOpts = {
    count: 20,
    shape: 'star',
    colors: [palette.accent, palette.p0],
    speed: [100, 300],
    size: [4, 9],
    life: [0.4, 0.8],
    gravity: 120,
    spin: 3,
  };
  const first = createParticles({ seed: 42 });
  const second = createParticles({ seed: 42 });
  first.burst(300, 200, burstOpts);
  second.burst(300, 200, burstOpts);
  first.update(0.12);
  second.update(0.12);
  assert.equal(first.count, second.count);
  assert.deepEqual(drawCalls(first), drawCalls(second));
});

test('a different seed gives different draw calls', () => {
  const first = createParticles({ seed: 42 });
  const second = createParticles({ seed: 43 });
  first.burst(300, 200, { count: 20 });
  second.burst(300, 200, { count: 20 });
  first.update(0.12);
  second.update(0.12);
  assert.notDeepEqual(drawCalls(first), drawCalls(second));
});

test('every shape draws without error', () => {
  for (const shape of ['circle', 'star', 'spark', 'square']) {
    const particles = createParticles({ seed: 9 });
    particles.burst(100, 100, { count: 6, shape });
    particles.update(0.05);
    const calls = drawCalls(particles);
    assert.ok(calls.some((call) => call[0] === 'fill' || call[0] === 'stroke'), `${shape} drew nothing`);
  }
});

test('particles shrink and fade in the last part of their life', () => {
  const particles = createParticles({ seed: 13 });
  particles.burst(100, 100, { count: 4, life: [1, 1], size: [8, 8], shape: 'circle' });
  const early = drawCalls(particles).filter((call) => call[0] === 'arc');
  particles.update(0.8);
  const late = drawCalls(particles).filter((call) => call[0] === 'arc');
  const lateFill = drawCalls(particles).find((call) => call[0] === 'fill');
  assert.equal(early.length, 4);
  assert.ok(late[0][3] < early[0][3], 'radius should shrink near the end of life');
  assert.ok(lateFill[2] < 1, 'alpha should fade near the end of life');
});

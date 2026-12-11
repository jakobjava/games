import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../src/gfx/camera.js';

function assertNear(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: expected ${expected}, got ${actual}`);
}

function multiplyMatrix(first, second) {
  return {
    a: first.a * second.a + first.c * second.b,
    b: first.b * second.a + first.d * second.b,
    c: first.a * second.c + first.c * second.d,
    d: first.b * second.c + first.d * second.d,
    e: first.a * second.e + first.c * second.f + first.e,
    f: first.b * second.e + first.d * second.f + first.f,
  };
}

function createMatrixContext() {
  let matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const stack = [];
  return {
    save() {
      stack.push({ ...matrix });
    },
    restore() {
      matrix = stack.pop() ?? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    translate(x, y) {
      matrix = multiplyMatrix(matrix, { a: 1, b: 0, c: 0, d: 1, e: x, f: y });
    },
    rotate(angle) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      matrix = multiplyMatrix(matrix, { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
    },
    scale(x, y) {
      matrix = multiplyMatrix(matrix, { a: x, b: 0, c: 0, d: y, e: 0, f: 0 });
    },
    transformPoint(x, y) {
      return {
        x: matrix.a * x + matrix.c * y + matrix.e,
        y: matrix.b * x + matrix.d * y + matrix.f,
      };
    },
  };
}

test('trauma decays by 2.5 per second to zero', () => {
  const camera = createCamera({ seed: 2 });
  camera.shake(0.8);
  assertNear(camera.trauma, 0.8, 'trauma after shake');
  camera.update(0.2);
  assertNear(camera.trauma, 0.3, 'trauma after 0.2 s');
  camera.update(1);
  assert.equal(camera.trauma, 0);
});

test('shake adds trauma but never above 1', () => {
  const camera = createCamera({ seed: 2 });
  camera.shake(0.7);
  camera.shake(0.7);
  assert.equal(camera.trauma, 1);
  camera.shake(5);
  assert.equal(camera.trauma, 1);
});

test('fixed mode stays centred on the default bounds and ignores follow', () => {
  const camera = createCamera({ seed: 2 });
  assert.equal(camera.mode, 'fixed');
  assertNear(camera.x, 0, 'fixed camera x');
  assertNear(camera.y, 0, 'fixed camera y');
  camera.follow(5000, 5000);
  camera.update(1);
  assertNear(camera.x, 0, 'fixed camera x after follow');
  assertNear(camera.y, 0, 'fixed camera y after follow');
});

test('follow moves about 90 percent of the way in 0.25 s', () => {
  const camera = createCamera({ seed: 2 });
  camera.setMode('follow');
  camera.setBounds(3840, 2160);
  camera.follow(1960, 540);
  camera.update(0.25);
  assertNear(camera.centreX, 1860, 'centre x after 0.25 s');
  assertNear(camera.centreY, 540, 'centre y after 0.25 s');
});

test('follow respects the bounds at both corners', () => {
  const camera = createCamera({ seed: 2 });
  camera.setBounds(3840, 2160);
  camera.setMode('follow');
  camera.follow(10000, 10000);
  for (let step = 0; step < 240; step += 1) {
    camera.update(1 / 60);
  }
  assertNear(camera.x, 3840 - 1920, 'camera x at the far corner');
  assertNear(camera.y, 2160 - 1080, 'camera y at the far corner');
  camera.follow(-10000, -10000);
  for (let step = 0; step < 240; step += 1) {
    camera.update(1 / 60);
  }
  assertNear(camera.x, 0, 'camera x at the near corner');
  assertNear(camera.y, 0, 'camera y at the near corner');
});

test('toWorld inverts the offset without shake', () => {
  const camera = createCamera({ seed: 2 });
  camera.setBounds(3840, 2160);
  camera.setMode('follow');
  camera.follow(2500, 1200);
  camera.update(2);
  assert.equal(camera.trauma, 0);
  for (const point of [[0, 0], [960, 540], [1919, 1079], [300, 700]]) {
    const world = camera.toWorld(point[0], point[1]);
    assertNear(world.x - camera.x, point[0], `world x for screen ${point}`);
    assertNear(world.y - camera.y, point[1], `world y for screen ${point}`);
  }
  const centreWorld = camera.toWorld(960, 540);
  assertNear(centreWorld.x, camera.centreX, 'screen centre maps to camera centre x');
  assertNear(centreWorld.y, camera.centreY, 'screen centre maps to camera centre y');
});

test('toWorld inverts the full apply transform, shake included', () => {
  const camera = createCamera({ seed: 2 });
  camera.setBounds(3840, 2160);
  camera.setMode('follow');
  camera.follow(2500, 1200);
  camera.update(0.5);
  camera.shake(0.7);
  camera.update(0.05);
  camera.setZoom(0.6);
  const ctx = createMatrixContext();
  camera.apply(ctx);
  for (const point of [[0, 0], [960, 540], [1919, 1079], [300, 700]]) {
    const world = camera.toWorld(point[0], point[1]);
    const screen = ctx.transformPoint(world.x, world.y);
    assertNear(screen.x, point[0], `screen x for ${point}`);
    assertNear(screen.y, point[1], `screen y for ${point}`);
  }
});

test('reset clears trauma and returns to the bounds centre', () => {
  const camera = createCamera({ seed: 2 });
  camera.setBounds(3840, 2160);
  camera.setMode('follow');
  camera.follow(3000, 1500);
  camera.update(1);
  camera.shake(1);
  camera.reset();
  assert.equal(camera.trauma, 0);
  assertNear(camera.offsetX, 0, 'shake offset x after reset');
  assertNear(camera.offsetY, 0, 'shake offset y after reset');
  assertNear(camera.rotation, 0, 'shake rotation after reset');
  assertNear(camera.centreX, 1920, 'centre x after reset');
  assertNear(camera.centreY, 1080, 'centre y after reset');
});

test('the same seed gives the same shake offsets', () => {
  const first = createCamera({ seed: 9 });
  const second = createCamera({ seed: 9 });
  first.shake(0.9);
  second.shake(0.9);
  first.update(0.07);
  second.update(0.07);
  assertNear(first.offsetX, second.offsetX, 'offset x for the same seed');
  assertNear(first.offsetY, second.offsetY, 'offset y for the same seed');
  assertNear(first.rotation, second.rotation, 'rotation for the same seed');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vec, add, sub, scale, dot, cross, length, lengthSq, distance, normalize,
  rotate, fromAngle, angleOf, perp, addMut, scaleMut,
  clamp, lerp, invLerp, approach, wrapAngle, lerpAngle, round1, round2, ease,
} from '../src/engine/math.js';

function close(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`,
  );
}

function vecClose(actual, x, y, message) {
  close(actual.x, x, `${message || 'vector'} x`);
  close(actual.y, y, `${message || 'vector'} y`);
}

test('vec defaults to zero and stores components', () => {
  assert.deepEqual(vec(), { x: 0, y: 0 });
  assert.deepEqual(vec(2, 3), { x: 2, y: 3 });
});

test('add and sub return new vectors without mutating inputs', () => {
  const a = { x: 1, y: 2 };
  const b = { x: 3, y: -1 };
  const sum = add(a, b);
  assert.deepEqual(sum, { x: 4, y: 1 });
  assert.deepEqual(sub(a, b), { x: -2, y: 3 });
  assert.notEqual(sum, a);
  assert.notEqual(sum, b);
  assert.deepEqual(a, { x: 1, y: 2 });
  assert.deepEqual(b, { x: 3, y: -1 });
});

test('scale multiplies both components', () => {
  assert.deepEqual(scale({ x: 2, y: -3 }, 2), { x: 4, y: -6 });
  vecClose(scale({ x: 2, y: -3 }, 0), 0, 0);
});

test('dot and cross on simple cases', () => {
  assert.equal(dot({ x: 1, y: 2 }, { x: 3, y: 4 }), 11);
  assert.equal(cross({ x: 1, y: 0 }, { x: 0, y: 1 }), 1);
  assert.equal(cross({ x: 0, y: 1 }, { x: 1, y: 0 }), -1);
  assert.equal(cross({ x: 2, y: 3 }, { x: 4, y: 5 }), -2);
});

test('length, lengthSq and distance', () => {
  assert.equal(length({ x: 3, y: 4 }), 5);
  assert.equal(lengthSq({ x: 3, y: 4 }), 25);
  assert.equal(length({ x: 0, y: 0 }), 0);
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.equal(distance({ x: 1, y: 1 }, { x: 1, y: 1 }), 0);
});

test('normalize gives a unit vector and handles zero', () => {
  vecClose(normalize({ x: 3, y: 4 }), 0.6, 0.8);
  assert.deepEqual(normalize({ x: 0, y: 0 }), { x: 0, y: 0 });
  vecClose(normalize({ x: -5, y: 0 }), -1, 0);
});

test('rotate, fromAngle, angleOf and perp', () => {
  vecClose(rotate({ x: 1, y: 0 }, Math.PI / 2), 0, 1);
  vecClose(rotate({ x: 0, y: 1 }, Math.PI), 0, -1);
  vecClose(fromAngle(0), 1, 0);
  vecClose(fromAngle(Math.PI / 2, 2), 0, 2);
  close(angleOf({ x: 1, y: 0 }), 0);
  close(angleOf({ x: 0, y: 1 }), Math.PI / 2);
  close(angleOf({ x: -1, y: 0 }), Math.PI);
  assert.deepEqual(perp({ x: 2, y: 3 }), { x: -3, y: 2 });
});

test('addMut and scaleMut write into their first argument', () => {
  const a = { x: 1, y: 2 };
  const result = addMut(a, { x: 3, y: 4 });
  assert.equal(result, a);
  assert.deepEqual(a, { x: 4, y: 6 });
  const scaled = scaleMut(a, 0.5);
  assert.equal(scaled, a);
  assert.deepEqual(a, { x: 2, y: 3 });
});

test('clamp, lerp and invLerp', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  assert.equal(lerp(0, 10, 0.25), 2.5);
  assert.equal(lerp(10, 0, 1), 0);
  assert.equal(invLerp(0, 10, 2.5), 0.25);
  assert.equal(invLerp(5, 5, 5), 0);
});

test('approach moves by at most maxStep in either direction', () => {
  assert.equal(approach(0, 10, 3), 3);
  assert.equal(approach(10, 0, 3), 7);
  assert.equal(approach(9, 10, 3), 10);
  assert.equal(approach(5, 5, 3), 5);
});

test('wrapAngle maps into (-PI, PI]', () => {
  close(wrapAngle(0), 0);
  close(wrapAngle(Math.PI / 2), Math.PI / 2);
  close(wrapAngle(Math.PI), Math.PI);
  close(wrapAngle(-Math.PI), Math.PI);
  close(wrapAngle(Math.PI * 2), 0);
  close(wrapAngle(Math.PI * 3), Math.PI);
  close(wrapAngle(-Math.PI * 3), Math.PI);
  close(wrapAngle(Math.PI * 2 + 0.5), 0.5);
  close(wrapAngle(-Math.PI * 2 - 0.5), -0.5);
});

test('lerpAngle crosses the PI boundary the short way', () => {
  const start = Math.PI - 0.1;
  const end = -Math.PI + 0.1;
  close(lerpAngle(start, end, 0), start);
  close(lerpAngle(start, end, 0.5), Math.PI);
  close(wrapAngle(lerpAngle(start, end, 1)), end);
  close(lerpAngle(0, Math.PI / 2, 0.5), Math.PI / 4);
});

test('round1 and round2 return numbers rounded to 1 and 2 places', () => {
  assert.equal(round1(1.24), 1.2);
  assert.equal(round1(1.26), 1.3);
  assert.equal(round1(-1.26), -1.3);
  assert.equal(round2(1.234), 1.23);
  assert.equal(round2(1.236), 1.24);
  assert.equal(round2(-2.3456), -2.35);
  assert.equal(typeof round1(1), 'number');
  assert.equal(Object.is(round1(-0.04), -0), false);
  assert.equal(Object.is(round2(-0.004), -0), false);
});

test('every easing function returns 0 at t=0 and 1 at t=1', () => {
  for (const [name, fn] of Object.entries(ease)) {
    close(fn(0), 0, `${name}(0)`);
    close(fn(1), 1, `${name}(1)`);
  }
});

test('easing functions at simple intermediate points', () => {
  close(ease.linear(0.3), 0.3);
  close(ease.inQuad(0.5), 0.25);
  close(ease.outQuad(0.5), 0.75);
  close(ease.inOutQuad(0.25), 0.125);
  close(ease.inOutQuad(0.75), 0.875);
  close(ease.outCubic(0.5), 0.875);
  close(ease.inOutSine(0.5), 0.5);
  assert.ok(ease.outBack(0.5) > 1, 'outBack should overshoot');
  close(ease.outElastic(0.5), 1.015625);
});

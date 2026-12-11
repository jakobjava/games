import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vec3, add, sub, scale, dot, cross, length, lengthSq, distance, normalize,
  fromYawPitch, addMut, subMut, scaleMut,
} from '../src/engine/vec3.js';

function close(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`,
  );
}

function vecClose(actual, x, y, z, message) {
  close(actual.x, x, `${message || 'vector'} x`);
  close(actual.y, y, `${message || 'vector'} y`);
  close(actual.z, z, `${message || 'vector'} z`);
}

test('vec3 defaults to zero and stores components', () => {
  assert.deepEqual(vec3(), { x: 0, y: 0, z: 0 });
  assert.deepEqual(vec3(2, 3, 4), { x: 2, y: 3, z: 4 });
});

test('add and sub return new vectors without mutating inputs', () => {
  const a = { x: 1, y: 2, z: 3 };
  const b = { x: 3, y: -1, z: 0 };
  const sum = add(a, b);
  assert.deepEqual(sum, { x: 4, y: 1, z: 3 });
  assert.deepEqual(sub(a, b), { x: -2, y: 3, z: 3 });
  assert.notEqual(sum, a);
  assert.notEqual(sum, b);
  assert.deepEqual(a, { x: 1, y: 2, z: 3 });
  assert.deepEqual(b, { x: 3, y: -1, z: 0 });
});

test('scale multiplies all components', () => {
  assert.deepEqual(scale({ x: 2, y: -3, z: 1 }, 2), { x: 4, y: -6, z: 2 });
  vecClose(scale({ x: 2, y: -3, z: 1 }, 0), 0, 0, 0);
});

test('dot and cross on simple cases', () => {
  assert.equal(dot({ x: 1, y: 2, z: 3 }, { x: 3, y: 4, z: 5 }), 26);
  vecClose(cross({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), 0, 0, 1);
  vecClose(cross({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }), 0, 0, -1);
  vecClose(cross({ x: 2, y: 3, z: 4 }, { x: 5, y: 6, z: 7 }), -3, 6, -3);
});

test('length, lengthSq and distance', () => {
  assert.equal(length({ x: 2, y: 3, z: 6 }), 7);
  assert.equal(lengthSq({ x: 2, y: 3, z: 6 }), 49);
  assert.equal(length({ x: 0, y: 0, z: 0 }), 0);
  assert.equal(distance({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 }), 0);
  close(distance({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 2 }), 3);
});

test('normalize gives a unit vector and handles zero', () => {
  vecClose(normalize({ x: 0, y: 3, z: 4 }), 0, 0.6, 0.8);
  assert.deepEqual(normalize({ x: 0, y: 0, z: 0 }), { x: 0, y: 0, z: 0 });
  vecClose(normalize({ x: -5, y: 0, z: 0 }), -1, 0, 0);
});

test('addMut, subMut and scaleMut write into their first argument', () => {
  const a = { x: 1, y: 2, z: 3 };
  assert.equal(addMut(a, { x: 3, y: 4, z: 5 }), a);
  assert.deepEqual(a, { x: 4, y: 6, z: 8 });
  assert.equal(subMut(a, { x: 1, y: 1, z: 1 }), a);
  assert.deepEqual(a, { x: 3, y: 5, z: 7 });
  assert.equal(scaleMut(a, 0.5), a);
  assert.deepEqual(a, { x: 1.5, y: 2.5, z: 3.5 });
});

test('fromYawPitch: yaw 0 looks down -Z, positive yaw turns left', () => {
  vecClose(fromYawPitch(0, 0), 0, 0, -1, 'forward');
  vecClose(fromYawPitch(Math.PI / 2, 0), -1, 0, 0, 'left');
  vecClose(fromYawPitch(-Math.PI / 2, 0), 1, 0, 0, 'right');
  vecClose(fromYawPitch(Math.PI, 0), 0, 0, 1, 'back');
});

test('fromYawPitch: positive pitch looks up, result stays unit length', () => {
  vecClose(fromYawPitch(0, Math.PI / 2), 0, 1, 0, 'up');
  vecClose(fromYawPitch(0, -Math.PI / 2), 0, -1, 0, 'down');
  const dir = fromYawPitch(0.7, 0.3);
  close(length(dir), 1, 'unit length');
  close(dir.y, Math.sin(0.3), 'pitch component');
  close(Math.hypot(dir.x, dir.z), Math.cos(0.3), 'horizontal component');
  // A quarter turn left and up by 45 degrees splits x/z evenly.
  const turned = fromYawPitch(Math.PI / 4, Math.PI / 4);
  close(turned.x, -0.5, 'turned x');
  close(turned.z, -0.5, 'turned z');
  close(turned.y, Math.SQRT1_2, 'turned y');
});

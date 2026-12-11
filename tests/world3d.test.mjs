import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld, queryBox, aabbOverlaps, surfaceYAt, rampNormal,
  isWalkableTop, surfaceTopInRect, blockContainsPoint, aabbOverlapsBlock,
  groundHeightAt,
} from '../src/engine/world3d.js';

function close(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`,
  );
}

function box(minX, minY, minZ, maxX, maxY, maxZ) {
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

test('createWorld sorts corners, clones blocks and computes bounds', () => {
  const input = { min: { x: 4, y: 2, z: 4 }, max: { x: 0, y: 0, z: 0 } };
  const world = createWorld([input]);
  assert.deepEqual(world.blocks[0].min, { x: 0, y: 0, z: 0 });
  assert.deepEqual(world.blocks[0].max, { x: 4, y: 2, z: 4 });
  assert.equal(world.blocks[0].ramp, null);
  assert.deepEqual(world.bounds, {
    min: { x: 0, y: 0, z: 0 },
    max: { x: 4, y: 2, z: 4 },
  });
  input.min.x = 99;
  assert.equal(world.blocks[0].min.x, 0, 'stored block is a clone');
});

test('empty world has no bounds and answers empty queries', () => {
  const world = createWorld([]);
  assert.equal(world.bounds, null);
  assert.deepEqual(world.queryBox(box(-1, -1, -1, 1, 1, 1)), []);
  assert.equal(groundHeightAt(world, 0, 0), null);
});

test('queryBox returns nearby blocks only, once each', () => {
  const near = box(0, 0, 0, 2, 2, 2);
  const far = box(20, 0, 20, 22, 2, 22);
  // Small cells so the big block spans several cells.
  const world = createWorld([near, far], 1);
  const hits = world.queryBox(box(1, 1, 1, 3, 3, 3));
  assert.equal(hits.length, 1);
  assert.equal(hits[0], world.blocks[0]);
  assert.deepEqual(queryBox(world, box(19, 0, 19, 21, 1, 21)), [world.blocks[1]]);
  assert.deepEqual(world.queryBox(box(8, 8, 8, 9, 9, 9)), []);
});

test('ramp directions accept cardinal vectors and names, reject the rest', () => {
  const world = createWorld([
    { ...box(0, 0, 0, 2, 1, 8), ramp: { x: 0, z: -1 } },
    { ...box(4, 0, 0, 6, 1, 8), ramp: 'north' },
    { ...box(8, 0, 0, 10, 1, 8), ramp: { x: 2, z: 0 } },
  ]);
  assert.deepEqual(world.blocks[0].ramp, { x: 0, z: -1 });
  assert.deepEqual(world.blocks[1].ramp, { x: 0, z: -1 });
  assert.deepEqual(world.blocks[2].ramp, { x: 1, z: 0 });
  assert.throws(
    () => createWorld([{ ...box(0, 0, 0, 1, 1, 1), ramp: { x: 1, z: 1 } }]),
    RangeError,
  );
  assert.throws(
    () => createWorld([{ ...box(0, 0, 0, 1, 1, 1), ramp: 'up-left' }]),
    RangeError,
  );
});

test('surfaceYAt gives box tops and ramp heights', () => {
  const world = createWorld([
    box(0, 0, 0, 4, 2, 4),
    // Uphill toward -Z: at z=8 the surface is 0, at z=0 it is 2.
    { ...box(0, 0, 0, 4, 2, 8), ramp: 'north' },
  ]);
  close(surfaceYAt(world.blocks[0], 2, 2), 2);
  close(surfaceYAt(world.blocks[1], 2, 8), 0);
  close(surfaceYAt(world.blocks[1], 2, 4), 1);
  close(surfaceYAt(world.blocks[1], 2, 0), 2);
  assert.equal(surfaceYAt(world.blocks[1], 9, 4), null);
  assert.equal(surfaceYAt(world.blocks[1], 2, 9), null);
});

test('rampNormal tilts uphill and steep ramps are not walkable', () => {
  const gentle = createWorld([{ ...box(0, 0, 0, 4, 1, 4), ramp: 'north' }]).blocks[0];
  const normal = rampNormal(gentle);
  close(normal.y, 1 / Math.sqrt(1 + 0.0625), 'gentle normal y');
  close(normal.z, 0.25 / Math.sqrt(1.0625), 'gentle normal z');
  close(normal.x, 0);
  assert.equal(isWalkableTop(gentle), true);

  const steep = createWorld([{ ...box(0, 0, 0, 4, 4, 1), ramp: 'north' }]).blocks[0];
  assert.equal(isWalkableTop(steep), false);
  assert.equal(isWalkableTop({ min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 }, ramp: null }), true);
});

test('surfaceTopInRect finds the highest surface point in a footprint', () => {
  const ramp = createWorld([{ ...box(0, 0, 0, 4, 2, 8), ramp: 'north' }]).blocks[0];
  close(surfaceTopInRect(ramp, 1, 3, 2, 6), 1.5, 'uphill edge of the rect');
  close(surfaceTopInRect(ramp, 1, 3, 6, 7), 0.5);
  assert.equal(surfaceTopInRect(ramp, 10, 12, 0, 1), null);
  assert.equal(surfaceTopInRect(ramp, 4, 6, 0, 2), null, 'edge touch has no area');
});

test('blockContainsPoint respects the wedge shape', () => {
  const ramp = createWorld([{ ...box(0, 0, 0, 4, 2, 8), ramp: 'north' }]).blocks[0];
  assert.equal(blockContainsPoint(ramp, { x: 2, y: 0.5, z: 6 }), true);
  assert.equal(blockContainsPoint(ramp, { x: 2, y: 1.5, z: 6 }), false);
  assert.equal(blockContainsPoint(ramp, { x: 2, y: 1.8, z: 0.5 }), true);
  assert.equal(blockContainsPoint(ramp, { x: 9, y: 0, z: 0 }), false);
});

test('aabbOverlapsBlock is exact for ramps and strict for boxes', () => {
  const ramp = createWorld([{ ...box(0, 0, 0, 4, 2, 8), ramp: 'north' }]).blocks[0];
  // Above the low end of the slope: bounding boxes overlap, wedges do not.
  const aboveLow = box(1, 1, 6, 3, 3, 7);
  assert.equal(aabbOverlaps(ramp, aboveLow), true);
  assert.equal(aabbOverlapsBlock(aboveLow, ramp), false);
  // Crossing the slope near the high end does penetrate.
  assert.equal(aabbOverlapsBlock(box(1, 1, 0, 3, 3, 1), ramp), true);
  // Standing exactly on a box top is touching, not penetrating.
  const floor = createWorld([box(0, -1, 0, 4, 0, 4)]).blocks[0];
  assert.equal(aabbOverlapsBlock(box(1, 0, 1, 3, 2, 3), floor), false);
  assert.equal(aabbOverlapsBlock(box(1, -0.5, 1, 3, 2, 3), floor), true);
});

test('groundHeightAt picks the highest walkable surface below fromY', () => {
  const world = createWorld([
    box(-5, -1, -5, 5, 0, 5),
    box(-2, 0, -2, 2, 2, 2),
    { ...box(-5, 0, 6, 5, 2, 14), ramp: 'north' },
  ]);
  close(groundHeightAt(world, 4, 4), 0);
  close(groundHeightAt(world, 0, 0), 2);
  close(groundHeightAt(world, 0, 0, 1), 0, 'fromY below the plateau');
  close(groundHeightAt(world, 0, 10), 1, 'mid ramp');
  assert.equal(groundHeightAt(world, 20, 20), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/engine/world3d.js';
import {
  raycast, raycastWorld, raycastSphere, raycastCapsule, raycastPlayers,
} from '../src/engine/ray3d.js';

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

test('ray hits a box face with distance, point, normal and block index', () => {
  const world = createWorld([box(4, -1, -2, 6, 2, 2), box(20, -1, -1, 21, 1, 1)]);
  const hit = raycastWorld(world, { x: 0, y: 0.5, z: 0 }, { x: 1, y: 0, z: 0 });
  assert.ok(hit);
  close(hit.distance, 4);
  close(hit.point.x, 4);
  close(hit.point.y, 0.5);
  close(hit.normal.x, -1);
  close(hit.normal.y, 0);
  close(hit.normal.z, 0);
  assert.equal(hit.kind, 'world');
  assert.equal(hit.blockIndex, 0);
  assert.equal(hit.id, null);
});

test('unnormalized directions still report world-unit distances', () => {
  const world = createWorld([box(4, -1, -2, 6, 2, 2)]);
  const hit = raycastWorld(world, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
  close(hit.distance, 4);
});

test('ray misses and maxDist cutoffs return null', () => {
  const world = createWorld([box(4, -1, -2, 6, 2, 2)]);
  assert.equal(raycastWorld(world, { x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }), null);
  assert.equal(raycastWorld(world, { x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }), null);
  assert.equal(
    raycastWorld(world, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 3),
    null,
  );
  const atLimit = raycastWorld(world, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 4);
  assert.ok(atLimit);
  close(atLimit.distance, 4);
});

test('ray from on a surface along it grazes past instead of hitting', () => {
  const world = createWorld([
    box(-10, -1, -10, 10, 0, 10),
    box(5, 0, -1, 6, 3, 1),
  ]);
  // Standing on the floor (y=0) looking east: the floor must not block,
  // but the wall ahead must.
  const hit = raycastWorld(world, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  assert.ok(hit);
  assert.equal(hit.blockIndex, 1);
  close(hit.distance, 5);
});

test('ray hits a ramp slope with the slope normal', () => {
  // Uphill toward -Z, rising 1 over a run of 8: surface y at z=0 is 0.5.
  const world = createWorld([{ ...box(-4, 0, -4, 4, 1, 4), ramp: 'north' }]);
  const hit = raycastWorld(world, { x: 0, y: 0.5, z: 10 }, { x: 0, y: 0, z: -1 });
  assert.ok(hit);
  close(hit.distance, 10);
  close(hit.point.z, 0);
  close(hit.point.y, 0.5);
  close(hit.normal.y, 1 / Math.sqrt(1 + 0.125 * 0.125), 'slope normal y');
  close(hit.normal.z, 0.125 / Math.sqrt(1 + 0.125 * 0.125), 'slope normal z');
  close(hit.normal.x, 0);
});

test('ray down onto a ramp hits the slope, not the bounding box top', () => {
  const world = createWorld([{ ...box(-4, 0, -4, 4, 1, 4), ramp: 'north' }]);
  const hit = raycastWorld(world, { x: 0, y: 5, z: 2 }, { x: 0, y: -1, z: 0 });
  assert.ok(hit);
  // Surface at z=2 is (4-2)/8 = 0.25, so the hit is 4.75 below the origin.
  close(hit.distance, 4.75);
  close(hit.point.y, 0.25);
});

test('sphere hit, miss, and a shot from inside', () => {
  const hit = raycastSphere(
    { x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1,
  );
  assert.ok(hit);
  close(hit.distance, 4);
  close(hit.normal.x, -1);
  assert.equal(hit.kind, 'sphere');

  assert.equal(
    raycastSphere({ x: 0, y: 3, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1),
    null,
  );

  const inside = raycastSphere(
    { x: 5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1,
  );
  assert.ok(inside);
  close(inside.distance, 0);
});

test('capsule hits on the side and on the end cap', () => {
  const a = { x: 5, y: 0, z: 0 };
  const b = { x: 5, y: 3, z: 0 };
  const side = raycastCapsule({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, a, b, 0.5);
  assert.ok(side);
  close(side.distance, 4.5);
  close(side.normal.x, -1);
  assert.equal(side.kind, 'capsule');

  const cap = raycastCapsule({ x: 5, y: -5, z: 0 }, { x: 0, y: 1, z: 0 }, a, b, 0.5);
  assert.ok(cap);
  close(cap.distance, 4.5);
  close(cap.normal.y, -1);

  // Past the end along the axis misses the cap and the cylinder span.
  assert.equal(
    raycastCapsule({ x: 6.4, y: -5, z: 0 }, { x: 0, y: 1, z: 0 }, a, b, 0.5),
    null,
  );
});

test('player hits distinguish head shots from body shots', () => {
  const players = [{ id: 'p1', pos: { x: 0, y: 0, z: 0 } }];
  // Head center is at height 1.8 - 0.32 = 1.48.
  const head = raycastPlayers({ x: 0, y: 1.48, z: -5 }, { x: 0, y: 0, z: 1 }, players);
  assert.ok(head);
  assert.equal(head.kind, 'head');
  assert.equal(head.id, 'p1');
  close(head.distance, 5 - 0.32);

  const body = raycastPlayers({ x: 0, y: 0.8, z: -5 }, { x: 0, y: 0, z: 1 }, players);
  assert.ok(body);
  assert.equal(body.kind, 'body');
  close(body.distance, 5 - 0.4);

  assert.equal(
    raycastPlayers({ x: 3, y: 0.8, z: -5 }, { x: 0, y: 0, z: 1 }, players),
    null,
  );
});

test('raycast returns the closest hit overall', () => {
  const world = createWorld([box(-1, -1, 8, 1, 3, 9)]);
  const origin = { x: 0, y: 0.8, z: -5 };
  const players = [{ kind: 'player', id: 'p1', pos: { x: 0, y: 0, z: 0 } }];
  const hitPlayer = raycast(origin, { x: 0, y: 0, z: 1 }, { world, targets: players });
  assert.ok(hitPlayer);
  assert.equal(hitPlayer.kind, 'body');
  close(hitPlayer.distance, 4.6);

  assert.equal(
    raycast(origin, { x: 0, y: 0, z: 1 }, { world, targets: players, maxDist: 4 }),
    null,
  );

  // A wall between the shooter and the player wins instead.
  const walled = createWorld([
    box(-1, -1, -3, 1, 3, -2.5),
    box(-1, -1, 8, 1, 3, 9),
  ]);
  const hitWall = raycast(origin, { x: 0, y: 0, z: 1 }, { world: walled, targets: players });
  assert.ok(hitWall);
  assert.equal(hitWall.kind, 'world');
  close(hitWall.distance, 2);

  // The shooter ignores their own hitbox.
  const ignored = raycast(origin, { x: 0, y: 0, z: 1 }, {
    world, targets: players, ignoreId: 'p1',
  });
  assert.ok(ignored);
  assert.equal(ignored.kind, 'world');
  close(ignored.distance, 13);
});

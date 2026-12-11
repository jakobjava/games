import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/engine/world3d.js';
import {
  buildNavGraph, getNavGraph, findPath, nearestNode, lineOfSight,
} from '../src/engine/nav3d.js';

function box(minX, minY, minZ, maxX, maxY, maxZ) {
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

// Two-level test world: floor at y=0, a plateau with top y=2 in the
// north-west, and a ramp climbing the plateau's south face.
function twoLevelWorld() {
  return createWorld([
    box(-6, -1, -6, 6, 0, 6),
    box(-6, 0, -6, 2, 2, 0),
    { ...box(-2, 0, 0, 2, 2, 4), ramp: 'north' },
  ]);
}

test('nav graph is built on both levels and stays JSON-safe', () => {
  const graph = buildNavGraph(twoLevelWorld());
  assert.ok(graph.nodes.length > 10, `nodes=${graph.nodes.length}`);
  assert.ok(
    graph.nodes.some((n) => Math.abs(n.pos.y) < 1e-9),
    'has floor waypoints',
  );
  assert.ok(
    graph.nodes.some((n) => Math.abs(n.pos.y - 2) < 1e-9),
    'has plateau waypoints',
  );
  assert.ok(
    graph.nodes.some((n) => n.pos.y > 0.2 && n.pos.y < 1.9),
    'has ramp waypoints between the levels',
  );
  assert.deepEqual(JSON.parse(JSON.stringify(graph)), graph);
  // Every node has an adjacency list (possibly empty).
  assert.equal(graph.adjacency.length, graph.nodes.length);
});

test('edges go up the ramp and drop down off the plateau', () => {
  const graph = buildNavGraph(twoLevelWorld());
  const hasClimb = graph.adjacency.some((edges, i) => edges.some((edge) => (
    graph.nodes[edge.to].pos.y - graph.nodes[i].pos.y > 0.2
  )));
  assert.ok(hasClimb, 'some edge climbs toward the plateau');
  const hasDrop = graph.adjacency.some((edges, i) => edges.some((edge) => (
    graph.nodes[i].pos.y - graph.nodes[edge.to].pos.y > 1.5
  )));
  assert.ok(hasDrop, 'some edge drops off the plateau');
});

test('findPath walks from the floor up onto the plateau', () => {
  const graph = buildNavGraph(twoLevelWorld());
  const path = findPath(graph, { x: 5, y: 0, z: 5 }, { x: -4, y: 2, z: -4 });
  assert.ok(path, 'path found');
  assert.ok(path.length >= 3, `multi-leg path, legs=${path.length}`);
  const top = Math.max(...path.map((p) => p.y));
  assert.ok(top >= 2 - 1e-9, `path reaches the plateau, top=${top}`);
  const end = path[path.length - 1];
  assert.ok(
    Math.hypot(end.x + 4, end.z + 4) < 3,
    `ends near the target, end=${JSON.stringify(end)}`,
  );
  // Positions come back as fresh copies, not graph references.
  assert.notEqual(path[0], graph.nodes[nearestNode(graph, path[0])].pos);
});

test('findPath also works node-to-node and back down', () => {
  const graph = getNavGraph(twoLevelWorld());
  const start = nearestNode(graph, { x: -4, y: 2, z: -4 });
  const goal = nearestNode(graph, { x: 5, y: 0, z: 5 });
  const path = findPath(graph, start, goal);
  assert.ok(path, 'path back down found');
  assert.ok(path.some((p) => p.y > 1.5), 'starts high');
  closeFlat(path[path.length - 1].y, 0);
  assert.equal(findPath(graph, start, start).length, 1);
});

function closeFlat(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `y: expected ${expected}, got ${actual}`);
}

test('no path through a wall that divides the world', () => {
  const world = createWorld([
    box(-6, -1, -6, 6, 0, 6),
    box(-0.5, 0, -6, 0.5, 3, 6),
  ]);
  const graph = buildNavGraph(world);
  const west = { x: -4, y: 0, z: 0 };
  const east = { x: 4, y: 0, z: 0 };
  assert.equal(findPath(graph, west, east), null);
  // Same-side trips still work.
  assert.ok(findPath(graph, west, { x: -4, y: 0, z: 4 }));
});

test('getNavGraph caches per world', () => {
  const world = twoLevelWorld();
  const first = getNavGraph(world);
  assert.equal(getNavGraph(world), first);
  assert.notEqual(getNavGraph(twoLevelWorld()), first);
});

test('buildNavGraph is deterministic', () => {
  const world = twoLevelWorld();
  assert.deepEqual(buildNavGraph(world), buildNavGraph(world));
});

test('lineOfSight is clear in the open and blocked by walls', () => {
  const world = createWorld([
    box(-6, -1, -6, 6, 0, 6),
    box(-0.5, 0, -6, 0.5, 3, 6),
  ]);
  // Eye-height points on the same side see each other.
  assert.equal(
    lineOfSight(world, { x: -4, y: 1.6, z: 0 }, { x: -2, y: 1.6, z: 2 }),
    true,
  );
  // The wall blocks the view across.
  assert.equal(
    lineOfSight(world, { x: -4, y: 1.6, z: 0 }, { x: 4, y: 1.6, z: 0 }),
    false,
  );
  // Looking over the wall (height 3) from above is clear again.
  assert.equal(
    lineOfSight(world, { x: -4, y: 4, z: 0 }, { x: 4, y: 4, z: 0 }),
    true,
  );
  // Points standing on the floor looking along it are not blocked by it.
  assert.equal(
    lineOfSight(world, { x: -4, y: 0, z: 3 }, { x: -1, y: 0, z: 3 }),
    true,
  );
});

test('degenerate graphs and points fail soft', () => {
  const empty = buildNavGraph(createWorld([]));
  assert.deepEqual(empty.nodes, []);
  assert.equal(findPath(empty, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), null);
  assert.equal(nearestNode(empty, { x: 0, y: 0, z: 0 }), -1);
  const graph = buildNavGraph(twoLevelWorld());
  assert.equal(findPath(graph, null, { x: 0, y: 0, z: 0 }), null);
  assert.equal(
    lineOfSight(createWorld([]), { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
    true,
  );
});

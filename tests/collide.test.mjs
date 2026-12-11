import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  closestPointOnSegment, circleCircle, circleSegment, circleRect,
  pointInPolygon, segmentIntersect, sweepCircleSegment,
} from '../src/engine/collide.js';

function close(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message || 'value'}: expected ${expected}, got ${actual}`,
  );
}

test('closestPointOnSegment finds interior and clamped points', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };
  const middle = closestPointOnSegment({ x: 4, y: 3 }, a, b);
  close(middle.x, 4);
  close(middle.y, 0);
  close(middle.t, 0.4);

  const beyond = closestPointOnSegment({ x: 20, y: 3 }, a, b);
  close(beyond.x, 10);
  close(beyond.t, 1);

  const before = closestPointOnSegment({ x: -5, y: 3 }, a, b);
  close(before.x, 0);
  close(before.t, 0);

  const degenerate = closestPointOnSegment({ x: 5, y: 5 }, { x: 2, y: 2 }, { x: 2, y: 2 });
  close(degenerate.x, 2);
  close(degenerate.y, 2);
  close(degenerate.t, 0);
});

test('circleCircle hit reports normal from second toward first and depth', () => {
  const hit = circleCircle({ x: 0, y: 0 }, 2, { x: 3, y: 0 }, 2);
  assert.ok(hit);
  close(hit.nx, -1);
  close(hit.ny, 0);
  close(hit.depth, 1);
});

test('circleCircle miss returns null', () => {
  assert.equal(circleCircle({ x: 0, y: 0 }, 1, { x: 10, y: 0 }, 1), null);
});

test('circleCircle with identical centers uses the normal {1, 0}', () => {
  const hit = circleCircle({ x: 2, y: 2 }, 1, { x: 2, y: 2 }, 3);
  assert.ok(hit);
  close(hit.nx, 1);
  close(hit.ny, 0);
  close(hit.depth, 4);
});

test('circleCircle diagonal hit is normalized', () => {
  const hit = circleCircle({ x: 0, y: 0 }, 2, { x: 1, y: 1 }, 2);
  assert.ok(hit);
  close(hit.nx, -Math.SQRT1_2);
  close(hit.ny, -Math.SQRT1_2);
  close(hit.depth, 4 - Math.SQRT2);
});

test('circleSegment hit reports normal, depth and contact point', () => {
  const hit = circleSegment({ x: 5, y: 1 }, 2, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.ok(hit);
  close(hit.nx, 0);
  close(hit.ny, 1);
  close(hit.depth, 1);
  close(hit.px, 5);
  close(hit.py, 0);
});

test('circleSegment miss returns null', () => {
  assert.equal(circleSegment({ x: 5, y: 5 }, 2, { x: 0, y: 0 }, { x: 10, y: 0 }), null);
});

test('circleSegment hits an end cap', () => {
  const hit = circleSegment({ x: 11, y: 0 }, 2, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.ok(hit);
  close(hit.nx, 1);
  close(hit.ny, 0);
  close(hit.depth, 1);
  close(hit.px, 10);
  close(hit.py, 0);
});

test('circleSegment with the center on the segment pushes out sideways', () => {
  const hit = circleSegment({ x: 5, y: 0 }, 2, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.ok(hit);
  close(hit.nx, 0);
  close(hit.ny, 1);
  close(hit.depth, 2);
  close(hit.px, 5);
  close(hit.py, 0);
});

test('circleRect hit on an edge reports normal from rect toward circle', () => {
  const rect = { x: 0, y: 0, w: 10, h: 10 };
  const hit = circleRect({ x: -1, y: 5 }, 2, rect);
  assert.ok(hit);
  close(hit.nx, -1);
  close(hit.ny, 0);
  close(hit.depth, 1);
});

test('circleRect hit on a corner is diagonal', () => {
  const rect = { x: 0, y: 0, w: 10, h: 10 };
  const hit = circleRect({ x: -1, y: -1 }, 2, rect);
  assert.ok(hit);
  close(hit.nx, -Math.SQRT1_2);
  close(hit.ny, -Math.SQRT1_2);
  close(hit.depth, 2 - Math.SQRT2);
});

test('circleRect miss returns null', () => {
  const rect = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(circleRect({ x: 20, y: 5 }, 2, rect), null);
});

test('circleRect with the center inside pushes out along the shortest axis', () => {
  const rect = { x: 0, y: 0, w: 10, h: 10 };
  const nearLeft = circleRect({ x: 3, y: 5 }, 1, rect);
  assert.ok(nearLeft);
  close(nearLeft.nx, -1);
  close(nearLeft.ny, 0);
  close(nearLeft.depth, 4);

  const nearTop = circleRect({ x: 5, y: 2 }, 1, rect);
  assert.ok(nearTop);
  close(nearTop.nx, 0);
  close(nearTop.ny, -1);
  close(nearTop.depth, 3);
});

test('pointInPolygon inside and outside a square', () => {
  const square = [
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 },
  ];
  assert.equal(pointInPolygon({ x: 5, y: 5 }, square), true);
  assert.equal(pointInPolygon({ x: 15, y: 5 }, square), false);
  assert.equal(pointInPolygon({ x: 5, y: -1 }, square), false);
});

test('pointInPolygon handles a concave polygon', () => {
  const notch = [
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 },
    { x: 5, y: 5 }, { x: 0, y: 10 },
  ];
  assert.equal(pointInPolygon({ x: 5, y: 2 }, notch), true);
  assert.equal(pointInPolygon({ x: 5, y: 8 }, notch), false);
});

test('segmentIntersect crossing reports point and parameters', () => {
  const hit = segmentIntersect(
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 },
  );
  assert.ok(hit);
  close(hit.x, 5);
  close(hit.y, 0);
  close(hit.t, 0.5);
  close(hit.u, 0.5);
});

test('segmentIntersect miss returns null', () => {
  const miss = segmentIntersect(
    { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 },
  );
  assert.equal(miss, null);
});

test('segmentIntersect parallel segments return null', () => {
  const parallel = segmentIntersect(
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 },
  );
  assert.equal(parallel, null);
  const collinear = segmentIntersect(
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 15, y: 0 },
  );
  assert.equal(collinear, null);
});

test('sweepCircleSegment hits the middle of a segment at t about 0.5', () => {
  const t = sweepCircleSegment(
    { x: 5, y: 3 }, { x: 0, y: -4 }, 1, { x: 0, y: 0 }, { x: 10, y: 0 },
  );
  assert.ok(t !== null);
  close(t, 0.5);
});

test('sweepCircleSegment hits an end cap', () => {
  const t = sweepCircleSegment(
    { x: 15, y: 0 }, { x: -8, y: 0 }, 1, { x: 0, y: 0 }, { x: 10, y: 0 },
  );
  assert.ok(t !== null);
  close(t, 0.5);
});

test('sweepCircleSegment misses when the path never gets close', () => {
  const t = sweepCircleSegment(
    { x: 5, y: 3 }, { x: 0, y: -1 }, 1, { x: 0, y: 0 }, { x: 10, y: 0 },
  );
  assert.equal(t, null);
});

test('sweepCircleSegment returns 0 when already touching', () => {
  const t = sweepCircleSegment(
    { x: 5, y: 0.5 }, { x: 0, y: -4 }, 1, { x: 0, y: 0 }, { x: 10, y: 0 },
  );
  assert.equal(t, 0);
});

test('sweepCircleSegment against a degenerate segment (a point)', () => {
  const t = sweepCircleSegment(
    { x: 0, y: 0 }, { x: 10, y: 0 }, 1, { x: 5, y: 0 }, { x: 5, y: 0 },
  );
  assert.ok(t !== null);
  close(t, 0.4);
});

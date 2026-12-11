import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  interpolateEntity, interpolateSnapshots, interpolateViews, isAngleField,
} from '../src/net/interp.js';

const ENTITIES = ['players', 'coins'];

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
}

test('isAngleField recognizes angle, facing and *Angle fields', () => {
  assert.equal(isAngleField('angle'), true);
  assert.equal(isAngleField('facing'), true);
  assert.equal(isAngleField('aimAngle'), true);
  assert.equal(isAngleField('Angle'), true);
  assert.equal(isAngleField('x'), false);
  assert.equal(isAngleField('angleX'), false);
  assert.equal(isAngleField('angles'), false);
  assert.equal(isAngleField(''), false);
  assert.equal(isAngleField(null), false);
});

test('entity positions and other numeric fields are interpolated', () => {
  const older = { players: [{ id: 'p1', x: 0, y: 100, hp: 10, speed: 2 }] };
  const newer = { players: [{ id: 'p1', x: 200, y: 300, hp: 20, speed: 6 }] };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES);
  near(mid.players[0].x, 100);
  near(mid.players[0].y, 200);
  near(mid.players[0].hp, 15);
  near(mid.players[0].speed, 4);
  assert.equal(mid.players[0].id, 'p1');
  near(interpolateViews(older, newer, 0, ENTITIES).players[0].x, 0);
  near(interpolateViews(older, newer, 1, ENTITIES).players[0].x, 200);
});

test('the fraction is clamped to [0, 1]', () => {
  const older = { players: [{ id: 'p1', x: 0 }] };
  const newer = { players: [{ id: 'p1', x: 100 }] };
  near(interpolateViews(older, newer, -1, ENTITIES).players[0].x, 0);
  near(interpolateViews(older, newer, 2, ENTITIES).players[0].x, 100);
  near(interpolateViews(older, newer, NaN, ENTITIES).players[0].x, 0);
});

test('angles interpolate the shortest way across the +/-PI seam', () => {
  const older = { players: [{ id: 'p1', angle: 3.0, facing: -3.0, aimAngle: 3.1 }] };
  const newer = { players: [{ id: 'p1', angle: -3.0, facing: 3.0, aimAngle: -3.1 }] };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES).players[0];
  near(mid.angle, Math.PI);
  near(mid.facing, -Math.PI);
  near(mid.aimAngle, Math.PI);
  // A plain small turn stays a plain small turn.
  const small = interpolateEntity({ angle: 0.2 }, { angle: 0.4 }, 0.25);
  near(small.angle, 0.25);
});

test('non-numeric and newer-only fields come from the newer view', () => {
  const older = { timeLeft: 9, players: [{ id: 'p1', x: 0, label: 'old', gone: true }] };
  const newer = {
    timeLeft: 8,
    players: [{ id: 'p1', x: 10, label: 'new', fresh: [1, 2] }],
  };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES);
  assert.equal(mid.timeLeft, 8);
  assert.equal(mid.players[0].label, 'new');
  assert.deepEqual(mid.players[0].fresh, [1, 2]);
  assert.equal('gone' in mid.players[0], false);
  // Mixed types on a field: the newer value wins wholesale.
  const mixed = interpolateEntity({ x: 5 }, { x: '5' }, 0.5);
  assert.equal(mixed.x, '5');
});

test('entities are matched by id, in the newer order', () => {
  const older = { players: [{ id: 'a', x: 0 }, { id: 'b', x: 100 }] };
  const newer = { players: [{ id: 'b', x: 300 }, { id: 'a', x: 50 }] };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES);
  assert.deepEqual(mid.players.map((p) => p.id), ['b', 'a']);
  near(mid.players[0].x, 200);
  near(mid.players[1].x, 25);
});

test('entities appearing and disappearing are not interpolated', () => {
  const older = { coins: [{ id: 'c1', x: 0 }, { id: 'c2', x: 50 }] };
  const newer = { coins: [{ id: 'c2', x: 150 }, { id: 'c3', x: 900 }] };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES);
  assert.deepEqual(mid.coins.map((c) => c.id), ['c2', 'c3']);
  near(mid.coins[0].x, 100);
  assert.equal(mid.coins[1].x, 900);
});

test('arrays not named as entities come from the newer view untouched', () => {
  const older = { feed: ['a'], players: [] };
  const newer = { feed: ['a', 'b'], players: [] };
  assert.deepEqual(interpolateViews(older, newer, 0.5, ENTITIES).feed, ['a', 'b']);
  assert.deepEqual(interpolateViews(older, newer, 0.5, []).feed, ['a', 'b']);
});

test('missing sides fall back to the view that exists', () => {
  const view = { players: [{ id: 'p1', x: 1 }] };
  assert.deepEqual(interpolateViews(null, view, 0.5, ENTITIES), view);
  assert.deepEqual(interpolateViews(view, null, 0.5, ENTITIES), view);
  assert.equal(interpolateViews(null, null, 0.5, ENTITIES), null);
  // An entity array missing from the older view is taken from the newer one.
  const mid = interpolateViews({}, view, 0.5, ENTITIES);
  assert.deepEqual(mid.players, view.players);
});

test('results are fresh objects: inputs are never mutated or aliased', () => {
  const older = { players: [{ id: 'p1', x: 0, meta: { n: 1 } }] };
  const newer = { players: [{ id: 'p1', x: 10, meta: { n: 2 } }] };
  const mid = interpolateViews(older, newer, 0.5, ENTITIES);
  mid.players[0].x = 999;
  mid.players[0].meta.n = 999;
  assert.equal(newer.players[0].x, 10);
  assert.equal(newer.players[0].meta.n, 2);
  assert.equal(older.players[0].x, 0);
});

function snap(sentAt, x) {
  return { sentAt, view: { players: [{ id: 'p1', x, y: 0 }] } };
}

test('interpolateSnapshots blends between the surrounding snapshots', () => {
  const buffer = [snap(1000, 0), snap(1100, 100), snap(1200, 300)];
  near(interpolateSnapshots(buffer, 1050, ENTITIES).players[0].x, 50);
  near(interpolateSnapshots(buffer, 1150, ENTITIES).players[0].x, 200);
  near(interpolateSnapshots(buffer, 1100, ENTITIES).players[0].x, 100);
});

test('interpolateSnapshots holds the first and last views outside the buffer', () => {
  const buffer = [snap(1000, 0), snap(1100, 100)];
  near(interpolateSnapshots(buffer, 900, ENTITIES).players[0].x, 0);
  near(interpolateSnapshots(buffer, 1000, ENTITIES).players[0].x, 0);
  near(interpolateSnapshots(buffer, 5000, ENTITIES).players[0].x, 100);
  near(interpolateSnapshots(buffer, 1100, ENTITIES).players[0].x, 100);
});

test('interpolateSnapshots uses the latest view before two exist', () => {
  assert.equal(interpolateSnapshots([], 1000, ENTITIES), null);
  // One snapshot whose time is still ahead of the render time: used as-is.
  near(interpolateSnapshots([snap(2000, 77)], 1000, ENTITIES).players[0].x, 77);
  near(interpolateSnapshots([snap(2000, 77)], 3000, ENTITIES).players[0].x, 77);
});

test('interpolateSnapshots sorts an unordered buffer and returns fresh views', () => {
  const buffer = [snap(1100, 100), snap(1000, 0)];
  const view = interpolateSnapshots(buffer, 1050, ENTITIES);
  near(view.players[0].x, 50);
  view.players[0].x = -1;
  assert.equal(buffer[0].view.players[0].x, 100);
});

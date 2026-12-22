import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../games/bottomless/game.js';
import { createSimulation } from '../src/engine/sim.js';
import { packBits, unpackBits } from '../games/bottomless/bits.js';
import { buildTown, itemPosition, itemsNear } from '../games/bottomless/town.js';
import * as R from '../games/bottomless/rules.js';
import { fillLevel, WINNER_AT } from '../games/bottomless/render/finale.js';

/**
 * A match where the given players are humans fed by the test.
 * @param {number} count - Players.
 * @param {object} [opts] - mode, bots, seed.
 * @returns {object} The simulation.
 */
function match(count, { mode = 'ffa', bots = false, seed = 5 } = {}) {
  const players = Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    slot: i,
    team: mode === 'teams' ? `t${i % 2}` : null,
    isBot: bots,
    difficulty: bots ? ['easy', 'normal', 'hard'][i % 3] : null,
  }));
  const teams = mode === 'teams' ? ['t0', 't1'].map((id, i) => ({
    id, name: id, colorIndex: i, members: players.filter((p) => p.team === id).map((p) => p.id),
  })) : [];
  return createSimulation(game, {
    players, teams, mode, seed, settings: {},
  });
}

const townOf = (sim) => buildTown(sim.state.seed, sim.state.size);

/** Put two holes on an empty bit of road, far from food and each other's menu. */
function duel(sim, sizeA, sizeB) {
  const [a, b] = sim.state.holes;
  sim.state.eaten.fill(-1);
  for (const [hole, z, x] of [[a, sizeA, 0], [b, sizeB, 1]]) {
    Object.assign(hole, {
      x, y: 0, z, r: R.radiusFor(z), points: R.SIZE_POINTS[z - 1], shield: 0,
    });
  }
  return [a, b];
}

test('the menu covers the town and everything fits the hole that may eat it', () => {
  for (const [type, [size, points]] of Object.entries(R.MENU)) {
    assert.ok(R.itemRadius(type) < R.radiusFor(size), `${type} fits size ${size}`);
    assert.ok(points > 0 || type === 'barrel');
  }
  for (let size = 1; size <= R.MAX_SIZE; size += 1) {
    assert.ok(Object.values(R.MENU).some(([needed]) => needed === size), `size ${size} unlocks something`);
  }
});

test('towns are deterministic, grow with the players and start with plenty to eat', () => {
  const town = buildTown(42, 4);
  assert.deepEqual(town.items.slice(0, 40), buildTown(42, 4).items.slice(0, 40));
  assert.ok(buildTown(42, 6).items.length > town.items.length * 1.8);
  for (const item of town.items) {
    const place = itemPosition(item, 33.3);
    assert.ok(Math.abs(place.x) <= town.edge && Math.abs(place.y) <= town.edge, `${item.type} is on the island`);
  }
  const sim = match(8);
  const big = townOf(sim);
  for (const hole of sim.state.holes) {
    const snacks = itemsNear(big, hole.x, hole.y, 16).map((index) => big.items[index])
      .filter((item) => item.size === 1 && !item.path && Math.hypot(item.x - hole.x, item.y - hole.y) < 20);
    assert.ok(snacks.length >= 6, `spawn has ${snacks.length} snacks nearby`);
  }
});

test('a hole eats what fits, not what is too big, and grows by its points', () => {
  const sim = match(2);
  const town = townOf(sim);
  const hole = sim.state.holes[0];
  const flower = town.items.find((item) => item.type === 'flower');
  const house = town.items.find((item) => item.type === 'house');
  Object.assign(hole, { x: flower.x, y: flower.y });
  sim.step({});
  assert.notEqual(sim.state.eaten[flower.i], 0);
  assert.ok(hole.points >= 1);
  Object.assign(hole, { x: house.x, y: house.y });
  sim.step({});
  assert.equal(sim.state.eaten[house.i], 0, 'a small hole cannot eat a house');
  Object.assign(hole, { points: R.SIZE_POINTS[7], z: 8, r: R.radiusFor(8) });
  sim.step({});
  assert.notEqual(sim.state.eaten[house.i], 0, 'a big one can');
});

test('small food grows back once nobody is near', () => {
  const sim = match(2);
  const town = townOf(sim);
  const flower = town.items.find((item) => item.type === 'flower' && Math.hypot(item.x, item.y) > 30);
  const hole = sim.state.holes[0];
  Object.assign(hole, { x: flower.x, y: flower.y });
  sim.step({});
  Object.assign(hole, { x: -flower.x, y: -flower.y });
  for (let i = 0; i < (R.REGROW_SECONDS + 1) * 60; i += 1) sim.step({});
  assert.equal(sim.state.eaten[flower.i], 0);
});

test('only a bigger hole swallows, shields protect, and the victim comes back', () => {
  let sim = match(2);
  let [a, b] = duel(sim, 5, 5);
  sim.step({});
  assert.equal(b.out, 0, 'equal sizes pass');
  [a, b] = duel(sim, 5, 3);
  b.shield = 1;
  sim.step({});
  assert.equal(b.out, 0, 'a fresh hole is safe');
  [a, b] = duel(sim, 5, 3);
  sim.step({});
  assert.ok(b.out > 0);
  assert.equal(b.by, 'p0');
  assert.ok(b.points < R.SIZE_POINTS[2] && b.points > R.SIZE_POINTS[2] * 0.6, 'most points stay');
  assert.ok(a.points > R.SIZE_POINTS[4]);
  for (let i = 0; i < (R.OUT_SECONDS + 0.1) * 60; i += 1) sim.step({});
  assert.equal(b.out, 0);
  assert.ok(b.shield > 0 && Math.hypot(a.x - b.x, a.y - b.y) > 20, 'returns shielded and far away');

  sim = match(4, { mode: 'teams' });
  const [first, rival, mate] = sim.state.holes;
  duel(sim, 6, 6);
  Object.assign(rival, { x: 40, y: 40 });
  Object.assign(mate, { x: first.x, y: first.y, z: 2, r: R.radiusFor(2), shield: 0 });
  sim.step({});
  assert.equal(mate.out, 0, 'teammates never swallow each other');
});

test('barrels cost points, the golden duck feeds any size', () => {
  const sim = match(2);
  const town = townOf(sim);
  const barrel = town.items.find((item) => item.type === 'barrel');
  const hole = sim.state.holes[0];
  sim.state.eaten.fill(-1);
  sim.state.eaten[barrel.i] = 0;
  Object.assign(hole, {
    x: barrel.x, y: barrel.y, points: 100, z: 3, r: R.radiusFor(3),
  });
  sim.step({});
  assert.equal(hole.points, 100 - Math.round(100 * R.BARREL_SHARE));
  assert.ok(hole.sick > 0);
  sim.state.duck = { x: hole.x, y: hole.y };
  const before = hole.points;
  sim.step({});
  assert.equal(sim.state.duck, null);
  assert.ok(hole.points >= before + R.DUCK_MIN);
});

test('steering works by keys and by holding the mouse; a lunge is a burst with a cooldown', () => {
  const sim = match(2);
  const hole = sim.state.holes[0];
  Object.assign(hole, { x: 0, y: 0 });
  sim.state.eaten.fill(-1);
  for (let i = 0; i < 30; i += 1) sim.step({ p0: { aim: { x: 1700, y: 540 }, down: { primary: true } } });
  assert.ok(hole.vx > 6 && Math.abs(hole.vy) < 0.1);
  sim.step({ p0: { move: { x: 0, y: 1 }, pressed: { dash: true } } });
  assert.ok(Math.hypot(hole.vx, hole.vy) > R.BASE_SPEED * 1.8);
  assert.ok(hole.cool > 3);
  for (let i = 0; i < 40; i += 1) sim.step({ p0: { move: { x: 0, y: 1 }, pressed: { dash: true } } });
  assert.ok(hole.vy < R.BASE_SPEED * 1.2, 'no second lunge during the cooldown');
});

test('prediction from a snapshot follows the simulation', () => {
  const sim = match(2);
  sim.state.eaten.fill(-1);
  const input = { move: { x: 0.6, y: -0.8 }, pressed: {}, down: {} };
  for (let i = 0; i < 20; i += 1) sim.step({ p0: input });
  const view = JSON.parse(JSON.stringify(sim.view()));
  const me = view.holes[0];
  for (let i = 0; i < 12; i += 1) {
    sim.step({ p0: input });
    game.predictSelf(me, input, 1 / 60, view);
  }
  const hole = sim.state.holes[0];
  assert.ok(Math.hypot(me.x - hole.x, me.y - hole.y) < 0.03);
});

test('eaten flags survive packing', () => {
  const values = Array.from({ length: 133 }, (_, i) => (i % 7 === 0 || i % 5 === 2 ? -1 : 0));
  const packed = packBits(values);
  assert.equal(packed.length, Math.ceil(133 / 6));
  assert.deepEqual([...unpackBits(packed, new Uint8Array(133))], values.map((v) => (v ? 1 : 0)));
});

test('a bot match has a good arc: growth, hunting, a finale in time', () => {
  const sim = match(6, { bots: true, seed: 11 });
  const sizes = {};
  let largest = 0;
  while (!sim.isOver() && sim.time < 140) {
    sim.step({});
    if (sim.tick % 60 === 0) largest = Math.max(largest, JSON.stringify(sim.view()).length);
    if (sim.tick === 25 * 60 || sim.tick === 110 * 60) {
      sizes[sim.tick / 60] = Math.max(...sim.state.holes.map((hole) => hole.z));
    }
  }
  assert.ok(sizes[25] >= 4 && sizes[25] <= 7, `size ${sizes[25]} after 25 s`);
  assert.ok(sizes[110] >= 9, `size ${sizes[110]} after 110 s`);
  assert.ok(sim.state.holes.reduce((sum, hole) => sum + hole.meals, 0) >= 2, 'bots hunt');
  assert.ok(largest < 2400, `largest snapshot ${largest} bytes`);
  assert.ok(sim.time <= R.PLAY_SECONDS + 8.1);
  const results = sim.results();
  assert.equal(results.ranking.flat().length, 6);
  assert.equal(results.ranking[0][0], sim.state.holes.slice().sort((a, b) => b.points - a.points)[0].id);
});

test('the weigh-in fills up completely before the winner is crowned', () => {
  assert.equal(fillLevel(0), 0);
  assert.ok(fillLevel(3) > 0.4 && fillLevel(3) < 1);
  assert.equal(fillLevel(WINNER_AT), 1);
  assert.ok(WINNER_AT < R.FINALE_SECONDS - 1.5, 'the winner gets a moment');
});

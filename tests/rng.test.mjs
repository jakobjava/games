import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/engine/rng.js';

function sequence(rng, count) {
  const values = [];
  for (let i = 0; i < count; i++) {
    values.push(rng.next());
  }
  return values;
}

test('same numeric seed gives the same sequence', () => {
  const first = sequence(createRng(42), 20);
  const second = sequence(createRng(42), 20);
  assert.deepEqual(first, second);
});

test('same string seed gives the same sequence', () => {
  const first = sequence(createRng('brawl-ring'), 20);
  const second = sequence(createRng('brawl-ring'), 20);
  assert.deepEqual(first, second);
});

test('different seeds give different sequences', () => {
  const first = sequence(createRng(1), 20);
  const second = sequence(createRng(2), 20);
  assert.notDeepEqual(first, second);
  const third = sequence(createRng('one'), 20);
  const fourth = sequence(createRng('two'), 20);
  assert.notDeepEqual(third, fourth);
});

test('next stays in [0, 1)', () => {
  const rng = createRng(1234);
  for (let i = 0; i < 10000; i++) {
    const value = rng.next();
    assert.ok(value >= 0 && value < 1, `next() out of range: ${value}`);
  }
});

test('int stays within bounds and hits both ends over 10000 draws', () => {
  const rng = createRng(99);
  let sawLow = false;
  let sawHigh = false;
  for (let i = 0; i < 10000; i++) {
    const value = rng.int(1, 6);
    assert.ok(Number.isInteger(value));
    assert.ok(value >= 1 && value <= 6, `int() out of bounds: ${value}`);
    if (value === 1) sawLow = true;
    if (value === 6) sawHigh = true;
  }
  assert.ok(sawLow, 'int() never hit the lower end');
  assert.ok(sawHigh, 'int() never hit the upper end');
});

test('range stays in [min, max)', () => {
  const rng = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const value = rng.range(-3, 5);
    assert.ok(value >= -3 && value < 5, `range() out of bounds: ${value}`);
  }
});

test('pick returns array elements and undefined for an empty array', () => {
  const rng = createRng(5);
  const items = ['a', 'b', 'c'];
  for (let i = 0; i < 100; i++) {
    assert.ok(items.includes(rng.pick(items)));
  }
  assert.equal(rng.pick([]), undefined);
});

test('shuffle is a permutation and does not mutate its input', () => {
  const rng = createRng(2024);
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const shuffled = rng.shuffle(input);
  assert.notEqual(shuffled, input);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...shuffled].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('shuffle is deterministic for the same seed', () => {
  const input = [1, 2, 3, 4, 5];
  assert.deepEqual(createRng(3).shuffle(input), createRng(3).shuffle(input));
});

test('chance(0) is always false and chance(1) is always true', () => {
  const rng = createRng(11);
  for (let i = 0; i < 100; i++) {
    assert.equal(rng.chance(0), false);
    assert.equal(rng.chance(1), true);
  }
});

test('fork streams are deterministic', () => {
  const first = sequence(createRng(42).fork('bot-1'), 10);
  const second = sequence(createRng(42).fork('bot-1'), 10);
  assert.deepEqual(first, second);
});

test('fork streams differ from the parent and from other labels', () => {
  const parent = sequence(createRng(42), 10);
  const forked = sequence(createRng(42).fork('bot-1'), 10);
  const other = sequence(createRng(42).fork('bot-2'), 10);
  assert.notDeepEqual(forked, parent);
  assert.notDeepEqual(forked, other);
});

test('advancing the parent does not change a forked stream', () => {
  const parent = createRng(42);
  const forked = parent.fork('bot-1');
  parent.next();
  parent.next();
  const expected = sequence(createRng(42).fork('bot-1'), 10);
  assert.deepEqual(sequence(forked, 10), expected);
});

test('a fork can itself be forked deterministically', () => {
  const first = sequence(createRng('seed').fork('bot').fork('aim'), 10);
  const second = sequence(createRng('seed').fork('bot').fork('aim'), 10);
  assert.deepEqual(first, second);
});

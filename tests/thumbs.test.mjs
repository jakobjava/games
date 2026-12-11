import { test } from 'node:test';
import assert from 'node:assert/strict';
import { games as registryGames } from '../games/registry.js';
import {
  createThumbRenderer,
  drawFallbackThumb,
  gameSections,
  loadThumbCanvas,
  resolveThumbEntry,
} from '../src/lobby/thumbs.js';

/**
 * Make a stub 2D context that records how often drawing methods run.
 * @returns {{ctx: object, calls: () => number}} The stub context and counter.
 */
function stubContext() {
  let calls = 0;
  const target = {
    canvas: { width: 480, height: 270, ownerDocument: null },
    measureText: (text) => ({ width: String(text).length * 10 }),
    getTransform: () => ({
      a: 1, b: 0, c: 0, d: 1, e: 0, f: 0,
    }),
  };
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (typeof prop !== 'string') return undefined;
      return () => { calls += 1; };
    },
    set(obj, prop, value) {
      obj[prop] = value;
      return true;
    },
  });
  return { ctx, calls: () => calls };
}

/**
 * Draw a thumbnail function twice on fresh stub renderers.
 * @param {Function} drawThumb - The thumbnail draw function.
 * @returns {[number, number]} The drawing call counts of both runs.
 */
function drawTwice(drawThumb) {
  const counts = [];
  for (let run = 0; run < 2; run += 1) {
    const stub = stubContext();
    drawThumb(createThumbRenderer(stub.ctx));
    counts.push(stub.calls());
  }
  return counts;
}

test('every registry entry has a thumb loader that draws without errors', async () => {
  assert.ok(registryGames.length > 0);
  for (const entry of registryGames) {
    assert.equal(typeof entry.thumb, 'function', `${entry.id} needs a thumb loader`);
    const loaded = await entry.thumb();
    const drawThumb = loaded.drawThumb || (loaded.default && loaded.default.drawThumb);
    assert.equal(typeof drawThumb, 'function', `${entry.id} thumb module needs drawThumb`);
    const [first, second] = drawTwice(drawThumb);
    assert.ok(first > 20, `${entry.id} thumb should draw a real scene`);
    assert.equal(first, second, `${entry.id} thumb must be deterministic`);
  }
});

test('the dummy games have plain working thumbnails', async () => {
  for (const id of ['dummy', 'dummy3d']) {
    const loaded = await import(`../games/${id}/thumb.js`);
    assert.equal(typeof loaded.drawThumb, 'function');
    const [first, second] = drawTwice(loaded.drawThumb);
    assert.ok(first > 10);
    assert.equal(first, second);
  }
});

test('game sections split entries by dimension, 2D first', () => {
  const fake = [
    { id: 'three-a', dimension: '3d' },
    { id: 'two-a', dimension: '2d' },
    { id: 'three-b', dimension: '3d' },
    { id: 'two-b', dimension: '2d' },
    { id: 'mystery' },
  ];
  const sections = gameSections(fake);
  assert.deepEqual(sections.map((section) => section.label), ['2D games', '3D games']);
  assert.deepEqual(sections[0].games.map((game) => game.id), ['two-a', 'two-b', 'mystery']);
  assert.deepEqual(sections[1].games.map((game) => game.id), ['three-a', 'three-b']);
  assert.deepEqual(gameSections([]), []);
  assert.deepEqual(gameSections(null), []);
  const only3d = gameSections([{ id: 'three', dimension: '3d' }]);
  assert.deepEqual(only3d.map((section) => section.id), ['3d']);
});

test('registry sections split every entry by its dimension', () => {
  const sections = gameSections(registryGames);
  const byId = Object.fromEntries(sections.map((section) => [
    section.id, section.games.map((game) => game.id),
  ]));
  // Whatever games the registry holds today, each section must contain
  // exactly the entries of its dimension, in registry order.
  const expected3d = registryGames
    .filter((game) => game.dimension === '3d')
    .map((game) => game.id);
  const expected2d = registryGames
    .filter((game) => game.dimension !== '3d')
    .map((game) => game.id);
  assert.deepEqual(byId['3d'] || [], expected3d);
  assert.deepEqual(byId['2d'] || [], expected2d);
});

test('plain vote options resolve back to a registry thumb loader', () => {
  const resolved = resolveThumbEntry({ id: 'golf', title: 'Chaos Golf' });
  assert.equal(typeof resolved.thumb, 'function');
  const unknown = resolveThumbEntry({ id: 'no-such-game' });
  assert.equal(unknown.thumb, undefined);
});

test('the fallback thumbnail draws without errors', () => {
  const stub = stubContext();
  drawFallbackThumb(createThumbRenderer(stub.ctx), { id: 'whatever-game' });
  assert.ok(stub.calls() > 20);
});

test('loading a thumbnail without a document resolves to null', async () => {
  assert.equal(await loadThumbCanvas({ id: 'golf' }), null);
});

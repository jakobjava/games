import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProps, SCENERY, SCENERY_MODELS } from '../src/props/index.js';
import { drawSceneryModel, sceneryVariants } from '../src/gfx/props/index.js';
import { sceneryMesh } from '../src/gfx/scenery/index.js';
import { createProp3d, sceneryGeometry, sceneryOutlineGeometry } from '../src/gfx3d/props/index.js';
import { sceneryVariantCount } from '../games/bottomless/variants.js';

test('every scenery model stands on the ground and matches its catalog size', () => {
  for (const model of SCENERY_MODELS) {
    const info = SCENERY[model];
    let [height, radius, low] = [0, 0, 9];
    for (const face of sceneryMesh(model)) {
      assert.match(face.color, /^#[0-9a-f]{6}$/, `${model} uses palette colors`);
      for (const [x, y, z] of face.pts) {
        assert.ok([x, y, z].every(Number.isFinite), `${model} has finite points`);
        height = Math.max(height, y);
        low = Math.min(low, y);
        radius = Math.max(radius, Math.hypot(x, z));
      }
    }
    assert.ok(Math.abs(height - info.h) < info.h * 0.2, `${model} height ${height} vs ${info.h}`);
    assert.ok(radius < info.r * 1.4 && radius > info.r * 0.6, `${model} radius ${radius} vs ${info.r}`);
    assert.ok(low > -0.06 && low < 0.15, `${model} stands on the ground`);
  }
});

test('all variants build in 3D and draw in 2D from the same faces', () => {
  let fills = 0;
  const ctx = new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : () => { if (key === 'fill') fills += 1; }),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  for (const model of SCENERY_MODELS) {
    assert.equal(sceneryVariantCount(model), sceneryVariants(model), `${model} variant count`);
    for (let variant = 0; variant < sceneryVariants(model); variant += 1) {
      const solid = sceneryGeometry(model, variant);
      const hull = sceneryOutlineGeometry(model, variant);
      assert.ok(hull.attributes.position.count > 0);
      assert.ok(hull.attributes.position.count <= solid.attributes.position.count);
      assert.ok(solid.attributes.normal.array.every(Number.isFinite));
      const before = fills;
      drawSceneryModel({ ctx }, model, 100, 100, { size: 80, variant });
      assert.ok(fills > before + 4, `${model} draws in 2D`);
    }
  }
});

test('scenery is an ordinary prop: sized by its model, unknown models are refused', () => {
  const [tree] = createProps([{ type: 'scenery', model: 'tree', x: 1, z: 2 }], { dimension: '3d' });
  assert.equal(tree.r, SCENERY.tree.r);
  const kit = createProp3d(tree);
  kit.update(tree, 0, 1 / 60);
  assert.equal(kit.object.position.z, 2);
  kit.dispose();
  assert.throws(() => createProps([{ type: 'scenery', model: 'dragon' }]), /unknown scenery model/);
});

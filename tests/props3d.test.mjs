import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProps, PROP_TYPES } from '../src/props/index.js';
import { PROP_DRAWERS_2D } from '../src/gfx/props/index.js';
import { PROP_BUILDERS_3D, createProp3d, createProps3d } from '../src/gfx3d/props/index.js';

test('2D and 3D registries cover exactly the catalog, both ways', () => {
  const catalog = [...PROP_TYPES].sort();
  assert.deepEqual(Object.keys(PROP_DRAWERS_2D).sort(), catalog, 'every prop has a 2D drawer');
  assert.deepEqual(Object.keys(PROP_BUILDERS_3D).sort(), catalog, 'every prop has a 3D builder');
});

test('every 3D builder constructs, updates and disposes without a DOM', () => {
  const defs = PROP_TYPES.map((type, i) => ({
    type,
    x: (i % 5) * 3,
    z: Math.floor(i / 5) * 3,
    link: 'g1',
    item: 'shield',
  }));
  const props = createProps(defs, { dimension: '3d' });
  for (const prop of props) {
    const kit = createProp3d(prop);
    assert.ok(kit.object, `${prop.type} built an object`);
    assert.ok(kit.object.children.length > 0, `${prop.type} built a non-empty prop`);
    assert.equal(typeof kit.update, 'function');
    for (let frame = 0; frame < 20; frame++) {
      prop.flash = frame % 5 === 0 ? 1 : 0;
      kit.update(prop, frame / 60, 1 / 60);
    }
    kit.dispose();
    kit.update(prop, 1, 1 / 60);
  }
});

test('the props3d manager hides broken props and builds the mirror wall', () => {
  const props = createProps([
    { type: 'crate', id: 'c1', x: 0, z: 0 },
    { type: 'barrel', id: 'b1', x: 3, z: 0 },
    { type: 'gate', id: 'g1', x: 0, z: 3, link: 'g1' },
    { type: 'mirror', id: 'm1', x: 3, z: 3 },
  ], { dimension: '3d' });
  const kit = createProps3d(props);
  assert.equal(kit.object.children.length, 4);
  const crate = props[0];
  crate.hidden = true;
  kit.update(props, 0, 1 / 60);
  const crateKit = kit.object.children[0];
  assert.equal(crateKit.visible, false, 'broken crate hides');
  crate.hidden = false;
  kit.update(props, 0.1, 1 / 60);
  assert.equal(crateKit.visible, true, 'respawned crate shows');
  const mirror = createProp3d(props[3]);
  assert.ok(mirror.object.children.length > 2, 'mirror wall builds panel, faces and posts in 3D');
  mirror.update(props[3], 1.5, 1 / 60);
  mirror.dispose();
  kit.dispose();
  kit.update(props, 1, 1 / 60);
});

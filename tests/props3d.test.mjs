import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProps, PROP_TYPES } from '../src/props/index.js';
import { createProp3d, createProps3d } from '../src/gfx3d/props/index.js';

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
    assert.equal(typeof kit.update, 'function');
    for (let frame = 0; frame < 20; frame++) {
      prop.flash = frame % 5 === 0 ? 1 : 0;
      kit.update(prop, frame / 60, 1 / 60);
    }
    kit.dispose();
    kit.update(prop, 1, 1 / 60);
  }
});

test('the props3d manager hides broken props and mirrors are empty in 3D', () => {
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
  assert.equal(mirror.object.children.length, 0, 'mirror walls are 2D only');
  kit.dispose();
  kit.update(props, 1, 1 / 60);
});

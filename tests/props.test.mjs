import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/engine/rng.js';
import {
  PROP_TYPES, applyPropsView, createProps, damageProp, dangerAt,
  explodeAt, gateIsPassable, isPassableAt, mirrorReflect, mirrorReflect3d, movingBlockPosition,
  pedestalReady, propsView, spinnerAngleAt, stepProps, surfaceAt,
  takePedestal, teleporterExit, travelLinks,
} from '../src/props/index.js';
import { wrapAngle } from '../src/engine/math.js';

const DT = 1 / 60;

/**
 * A fake simulation context recording emitted events.
 * @param {string} seed - Rng seed.
 * @returns {object} The context.
 */
function makeCtx(seed = 'props-test') {
  const ctx = {
    time: 0,
    tick: 0,
    dt: DT,
    rng: createRng(seed),
    events: [],
  };
  ctx.emit = (type, data) => ctx.events.push({ type, ...data });
  return ctx;
}

/**
 * Advance a context by n ticks and step the props each tick.
 * @param {Array<object>} props - The props.
 * @param {Array<object>} bodies - The bodies.
 * @param {object} ctx - The context.
 * @param {number} n - Ticks to run.
 * @param {object} [opts] - stepProps options.
 * @returns {Array<object>} Events from the last step.
 */
function runSteps(props, bodies, ctx, n, opts) {
  let events = [];
  for (let i = 0; i < n; i++) {
    ctx.time = ctx.tick * DT;
    events = stepProps(props, ctx, bodies, opts);
    ctx.tick += 1;
  }
  return events;
}

/**
 * Integrate flat 2D bodies one tick (the game-side movement stepProps
 * expects to have happened before it runs).
 * @param {Array<object>} bodies - Flat bodies.
 * @param {number} dt - Tick length.
 * @returns {void}
 */
function integrate2d(bodies, dt) {
  for (const body of bodies) {
    body.x += (body.vx || 0) * dt;
    body.y += (body.vy || 0) * dt;
  }
}

test('createProps builds every catalog type with JSON-safe state', () => {
  const defs = PROP_TYPES.map((type, i) => ({ type, x: i * 10, y: i * 5, link: 'g' }));
  const props = createProps(defs);
  assert.equal(props.length, PROP_TYPES.length);
  for (const prop of props) {
    assert.ok(PROP_TYPES.includes(prop.type), prop.type);
    assert.equal(typeof prop.id, 'string');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(props)), props);
  const aliased = createProps([
    { type: 'jump-pad', x: 0, y: 0 },
    { type: 'pressurePlate', x: 10, y: 0 },
    { type: 'mirrorWall', x: 20, y: 0 },
  ]);
  assert.deepEqual(aliased.map((p) => p.type), ['jumpPad', 'plate', 'mirror']);
  assert.throws(() => createProps([{ type: 'nope', x: 0, y: 0 }]), /unknown prop type/);
});

test('jump pad launches along its arrow and damps sideways motion', () => {
  const props = createProps([{ type: 'jumpPad', x: 200, y: 200, angle: -Math.PI / 2 }]);
  const body = { id: 'p1', x: 200, y: 210, vx: 200, vy: 0, r: 30 };
  const ctx = makeCtx();
  stepProps(props, ctx, [body]);
  assert.equal(body.vy, -950);
  assert.ok(Math.abs(body.vx - 50) < 1e-9);
  assert.ok(ctx.events.some((e) => e.type === 'propHit' && e.kind === 'jump'));
});

test('boost accelerates to its cap and conveyor drifts at belt speed', () => {
  const props = createProps([
    { type: 'boost', id: 'bst', x: 0, y: 0 },
    { type: 'conveyor', id: 'cv', x: 500, y: 0 },
  ]);
  const boosted = { id: 'a', x: 0, y: 0, vx: 0, vy: 0, r: 20 };
  const carried = { id: 'b', x: 500, y: 0, vx: 0, vy: 0, r: 20 };
  const ctx = makeCtx();
  runSteps(props, [boosted, carried], ctx, 90);
  assert.equal(boosted.vx, 1050);
  assert.ok(carried.vx > 200 && carried.vx <= 230, `conveyor vx ${carried.vx}`);
});

test('teleporter keeps speed, cools down, and needs a fresh entry', () => {
  const props = createProps([
    { type: 'teleporter', id: 'ta', x: 200, y: 500, link: 'pair1' },
    { type: 'teleporter', id: 'tb', x: 800, y: 500, link: 'pair1' },
  ]);
  const body = { id: 'p1', x: 200, y: 510, vx: 300, vy: -120, r: 24 };
  const ctx = makeCtx();
  stepProps(props, ctx, [body]);
  assert.equal(body.x, 800);
  assert.equal(body.y, 500);
  assert.equal(body.vx, 300);
  assert.equal(body.vy, -120);
  assert.ok(ctx.events.some((e) => e.type === 'teleport' && e.toPropId === 'tb'));
  // Standing in the exit does not ping-pong back.
  ctx.time = 5;
  stepProps(props, ctx, [body]);
  assert.equal(body.x, 800);
  // Step out and back in: teleports again, still keeping speed.
  body.x = 1000;
  stepProps(props, ctx, [body]);
  body.x = 805;
  body.y = 505;
  stepProps(props, ctx, [body]);
  assert.equal(body.x, 200);
  assert.equal(body.vx, 300);
});

test('teleporter cooldown is per tank: no bounce-back, others unaffected', () => {
  const props = createProps([
    { type: 'teleporter', id: 'ta', x: 200, y: 500, link: 'pair1' },
    { type: 'teleporter', id: 'tb', x: 800, y: 500, link: 'pair1' },
  ]);
  const first = { id: 'p1', x: 200, y: 510, vx: 300, vy: 0, r: 24 };
  const second = { id: 'p2', x: 5000, y: 500, vx: 0, vy: 0, r: 24 };
  const bodies = [first, second];
  const ctx = makeCtx();
  stepProps(props, ctx, bodies);
  assert.equal(first.x, 800, 'first tank teleports');
  // Halfway through the cooldown the pad reports itself recharging.
  ctx.time = 0.5;
  stepProps(props, ctx, bodies);
  assert.ok(props[0].coolFrac < 1 && props[0].coolFrac > 0,
    `coolFrac ${props[0].coolFrac} while recharging`);
  const rows = propsView(props);
  assert.equal(rows[0][5], props[0].coolFrac, 'the view carries the recharge fraction');
  assert.equal(applyPropsView(propsView(props, { full: true }), rows)[0].coolFrac, props[0].coolFrac);
  // Step out of the exit and straight back in during the cooldown:
  // no bounce back and forth.
  ctx.time = 0.6;
  first.x = 1000;
  stepProps(props, ctx, bodies);
  first.x = 805;
  first.y = 505;
  stepProps(props, ctx, bodies);
  assert.equal(first.x, 805, 'still cooling down: no teleport back');
  // The cooldown is per tank: a different tank jumps right away.
  second.x = 200;
  second.y = 505;
  stepProps(props, ctx, bodies);
  assert.equal(second.x, 800, 'another tank is unaffected by the first cooldown');
  // After the cooldown expires, a fresh entry works again.
  ctx.time = 1.2;
  first.x = 1000;
  stepProps(props, ctx, bodies);
  first.x = 805;
  stepProps(props, ctx, bodies);
  assert.equal(first.x, 200, 'teleports again once recharged');
});

test('a crate breaks after N hits, drops its item and respawns', () => {
  const ctx = makeCtx();
  const props = createProps([{ type: 'crate', id: 'c1', x: 500, y: 200, drop: 'shield' }]);
  const [crate] = props;
  damageProp(props, ctx, 'c1', 1, { kind: 'hit' });
  assert.equal(crate.hp, 2);
  assert.equal(crate.hidden, false);
  damageProp(props, ctx, crate, 1);
  damageProp(props, ctx, 'c1', 1);
  assert.equal(crate.hidden, true);
  const breakEvent = ctx.events.find((e) => e.type === 'break');
  assert.equal(breakEvent.drop, 'shield');
  // Respawn after the delay (6 s of sim time).
  runSteps(props, [], ctx, 60 * 6 + 30);
  assert.equal(crate.hidden, false);
  assert.equal(crate.hp, 3);
  assert.ok(ctx.events.some((e) => e.type === 'respawn'));
});

test('glass breaks on one hit and blocks bodies until then', () => {
  const ctx = makeCtx();
  const props = createProps([{ type: 'glass', id: 'gl', x: 500, y: 400, angle: Math.PI / 2 }]);
  const body = { id: 'p1', x: 470, y: 400, vx: 120, vy: 0, r: 24 };
  stepProps(props, ctx, [body]);
  assert.equal(props[0].hidden, false);
  assert.ok(body.x < 500 - 24, 'body pushed out of the glass');
  damageProp(props, ctx, 'gl', 1);
  assert.equal(props[0].hidden, true);
});

test('a barrel fuse blows, chains to its neighbour and respawns', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'barrel', id: 'ba', x: 500, y: 500 },
    { type: 'barrel', id: 'bb', x: 650, y: 500 },
  ]);
  const body = { id: 'p1', x: 430, y: 500, vx: 0, vy: 0, r: 24 };
  damageProp(props, ctx, 'ba', 1, { kind: 'hit' });
  assert.equal(props[0].fusing, true);
  assert.equal(props[1].fusing, false);
  runSteps(props, [body], ctx, 40);
  assert.equal(props[0].hidden, true, 'first barrel exploded');
  assert.equal(props[1].fusing, true, 'chain lit the second barrel');
  assert.ok(Math.hypot(body.vx, body.vy) > 100, 'blast pushed the body');
  assert.ok(body.vx < 0, 'push direction is away from the blast');
  runSteps(props, [body], ctx, 60);
  assert.equal(props[1].hidden, true, 'second barrel exploded');
  const explosions = ctx.events.filter((e) => e.type === 'explode').map((e) => e.propId);
  assert.deepEqual(explosions.slice(0, 2), ['ba', 'bb']);
  assert.ok(ctx.events.some((e) => e.type === 'propHit' && e.kind === 'chain'));
});

test('explodeAt breaks crates outright and pushes bodies radially', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'crate', id: 'c1', x: 300, y: 300 },
    { type: 'barrel', id: 'b1', x: 700, y: 300 },
  ]);
  const body = { id: 'p1', x: 200, y: 300, vx: 0, vy: 0, r: 20 };
  explodeAt(props, ctx, 300, 300, { bodies: [body], radius: 250, push: 600 });
  assert.equal(props[0].hidden, true);
  assert.ok(body.vx < 0, 'pushed away from the centre');
  void props;
  const far = createProps([{ type: 'barrel', id: 'bf', x: 900, y: 900 }]);
  explodeAt(far, ctx, 300, 300, { radius: 100 });
  assert.equal(far[0].fusing, false);
});

test('a switch touch opens its gate and the switch resets after a delay', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'switch', id: 'sw', x: 200, y: 800, link: 'gate1' },
    { type: 'gate', id: 'gt', x: 600, y: 800, link: 'gate1' },
  ]);
  const gate = props[1];
  const body = { id: 'p1', x: 200, y: 810, vx: 0, vy: 0, r: 24 };
  stepProps(props, ctx, [body]);
  assert.equal(props[0].on, true);
  assert.ok(ctx.events.some((e) => e.type === 'switch' && e.on === true));
  runSteps(props, [body], ctx, 40);
  assert.ok(gate.open01 >= 0.8, `gate open01 ${gate.open01}`);
  assert.equal(gateIsPassable(gate), true);
  assert.ok(ctx.events.some((e) => e.type === 'gate' && e.open === true));
  // Walk away; after the reset delay the gate closes again.
  body.x = 2000;
  runSteps(props, [], ctx, 60 * 5);
  assert.equal(props[0].on, false);
  assert.ok(gate.open01 < 0.05, `gate closed again ${gate.open01}`);
});

test('a pressure plate drives its gate only while occupied', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'plate', id: 'pl', x: 200, y: 300, link: 'gate2' },
    { type: 'gate', id: 'gt', x: 600, y: 300, link: 'gate2' },
  ]);
  const body = { id: 'p1', x: 200, y: 300, vx: 0, vy: 0, r: 24 };
  runSteps(props, [body], ctx, 40);
  assert.equal(props[0].active, true);
  assert.ok(props[1].open01 >= 0.8);
  body.x = 2000;
  runSteps(props, [body], ctx, 60);
  assert.equal(props[0].active, false);
  assert.ok(props[1].open01 < 0.05);
});

test('a timer gate follows its duty cycle without any driver', () => {
  const ctx = makeCtx();
  const props = createProps([{ type: 'gate', id: 'gt', x: 0, y: 0, period: 2, duty: 0.5 }]);
  ctx.time = 0.2;
  stepProps(props, ctx, []);
  assert.equal(props[0].targetOpen, true);
  ctx.time = 1.4;
  stepProps(props, ctx, []);
  assert.equal(props[0].targetOpen, false);
});

test('a bumper reflects and boosts an incoming body', () => {
  const props = createProps([{ type: 'bumper', x: 500, y: 500 }]);
  const body = { id: 'p1', x: 430, y: 500, vx: 400, vy: 0, r: 30 };
  const ctx = makeCtx();
  stepProps(props, ctx, [body]);
  assert.ok(body.x <= 500 - 56 - 30 + 1, `pushed out to ${body.x}`);
  assert.equal(body.vx, -560);
});

test('a mirror wall reflects projectiles perfectly and slides bodies', () => {
  const reflected = mirrorReflect({ type: 'mirror', angle: Math.PI / 2 }, 300, 120);
  assert.ok(Math.abs(reflected.x + 300) < 1e-9 && Math.abs(reflected.y - 120) < 1e-9);
  const props = createProps([{ type: 'mirror', x: 600, y: 500, angle: Math.PI / 2 }]);
  const shell = { id: 's1', x: 590, y: 500, vx: 300, vy: 120, r: 10, projectile: true };
  const walker = { id: 'p1', x: 578, y: 560, vx: 300, vy: 0, r: 24 };
  const ctx = makeCtx();
  stepProps(props, ctx, [shell, walker]);
  assert.equal(shell.vx, -300);
  assert.equal(shell.vy, 120);
  assert.equal(walker.vx, 0, 'non-projectile slides along the wall');
});

test('a 3D mirror wall reflects projectiles and balls perfectly', () => {
  const east = mirrorReflect3d({ type: 'mirror', angle: 0 }, 3, 4);
  assert.ok(Math.abs(east.x - 3) < 1e-9 && Math.abs(east.z + 4) < 1e-9);
  const north = mirrorReflect3d({ type: 'mirror', angle: Math.PI / 2 }, 3, 4);
  assert.ok(Math.abs(north.x + 3) < 1e-9 && Math.abs(north.z - 4) < 1e-9);
  assert.equal(mirrorReflect3d({ type: 'crate' }, 1, 1), null);
  const props = createProps([{ type: 'mirror', x: 6, z: 0, angle: Math.PI / 2 }], { dimension: '3d' });
  const shell = {
    id: 's1', pos: { x: 5.85, y: 1, z: 0 }, vel: { x: 8, y: 0, z: 2 }, radius: 0.18, projectile: true,
  };
  const ctx = makeCtx();
  stepProps(props, ctx, [shell], { dimension: '3d' });
  assert.ok(shell.vel.x < 0, `shell reflected in 3D, vx=${shell.vel.x}`);
  assert.ok(Math.abs(shell.vel.z - 2) < 1e-9, 'tangential component preserved');
  assert.ok(ctx.events.some((e) => e.type === 'propHit' && e.kind === 'mirror'));
});

test('projectiles damage crates on hard hits', () => {
  const props = createProps([{ type: 'crate', id: 'c1', x: 600, y: 200 }]);
  const shell = { id: 's1', x: 520, y: 200, vx: 500, vy: 0, r: 12, projectile: true };
  const ctx = makeCtx();
  const bodies = [shell];
  for (let i = 0; i < 12; i++) {
    integrate2d(bodies, DT);
    ctx.time = ctx.tick * DT;
    stepProps(props, ctx, bodies);
    ctx.tick += 1;
  }
  assert.equal(props[0].hp, 2);
  assert.ok(shell.vx < 0, 'shell bounced off');
});

test('spinner angle is a pure function of time and it shoves bodies', () => {
  const props = createProps([{ type: 'spinner', x: 500, y: 500, speed: 2 }]);
  const ctx = makeCtx();
  ctx.time = 10;
  stepProps(props, ctx, []);
  assert.equal(props[0].angle, spinnerAngleAt(props[0], 10));
  const fresh = createProps([{ type: 'spinner', x: 500, y: 500, speed: 2 }]);
  const ctx2 = makeCtx();
  ctx2.time = 10;
  stepProps(fresh, ctx2, []);
  assert.equal(fresh[0].angle, props[0].angle);
  const body = { id: 'p1', x: 600, y: 500, vx: 0, vy: 0, r: 20 };
  const pushProps = createProps([{ type: 'spinner', x: 500, y: 500, speed: 1.4 }]);
  const pushCtx = makeCtx();
  pushCtx.time = 0;
  stepProps(pushProps, pushCtx, [body]);
  assert.ok(body.vy > 80, `tangential shove vy=${body.vy}`);
  assert.equal(spinnerAngleAt(pushProps[0], 3), wrapAngle(1.4 * 3));
});

test('moving blocks are pure functions of time and carry riders (2D)', () => {
  const fresh = createProps([{ type: 'movingBlock', x: 200, y: 900, x2: 600, y2: 900, period: 4 }]);
  assert.equal(movingBlockPosition(fresh[0], 1).x, 400);
  assert.equal(movingBlockPosition(fresh[0], 0).x, 200);
  assert.equal(movingBlockPosition(fresh[0], 2).x, 600);
  assert.equal(movingBlockPosition(fresh[0], 4).x, 200);
  const props = createProps([{ type: 'movingBlock', x: 200, y: 900, x2: 600, y2: 900, period: 4 }]);
  const body = { id: 'p1', x: 200, y: 900, vx: 0, vy: 0, r: 30 };
  const ctx = makeCtx();
  ctx.time = 0;
  stepProps(props, ctx, [body]);
  ctx.time = 1;
  stepProps(props, ctx, [body]);
  const blockX = movingBlockPosition(props[0], 1).x;
  assert.ok(Math.abs(body.x - blockX) < 0.6, `rider carried to ${body.x}, block at ${blockX}`);
});

test('moving blocks carry riders in 3D, including vertically', () => {
  const props = createProps([
    { type: 'movingBlock', x: 0, y: 0, z: 0, x2: 0, y2: 2, z2: 4, period: 4 },
  ], { dimension: '3d' });
  const body = { id: 'p1', pos: { x: 0, y: 0.9, z: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 0.4 };
  const ctx = makeCtx();
  ctx.time = 0;
  stepProps(props, ctx, [body], { dimension: '3d' });
  ctx.time = 1;
  stepProps(props, ctx, [body], { dimension: '3d' });
  const at = movingBlockPosition(props[0], 1);
  assert.ok(Math.abs(body.pos.z - at.z) < 0.01, `z carried to ${body.pos.z}`);
  assert.ok(Math.abs(body.pos.y - (at.y + 0.9)) < 0.01, `y carried to ${body.pos.y}`);
});

test('surfaces report grip and speed rules; mud and water drag', () => {
  const props = createProps([
    { type: 'ice', id: 'ice1', x: 0, y: 0 },
    { type: 'mud', id: 'mud1', x: 500, y: 0 },
    { type: 'water', id: 'wat1', x: 1000, y: 0 },
  ]);
  assert.deepEqual(surfaceAt(props, 0, 0).type, 'ice');
  assert.equal(surfaceAt(props, 0, 0).canFire, true);
  assert.equal(surfaceAt(props, 500, 0).speedMul, 0.55);
  assert.equal(surfaceAt(props, 1000, 0).canFire, false);
  assert.equal(surfaceAt(props, 5000, 5000), null);
  const ctx = makeCtx();
  const mudBody = { id: 'm', x: 500, y: 0, vx: 300, vy: 0, r: 20 };
  const iceBody = { id: 'i', x: 0, y: 0, vx: 300, vy: 0, r: 20 };
  runSteps(props, [mudBody, iceBody], ctx, 60);
  assert.ok(mudBody.vx < 60, `mud dragged vx to ${mudBody.vx}`);
  assert.equal(iceBody.vx, 300, 'ice itself does not drag (grip is game-side)');
});

test('a pedestal gives its item, recharges, and comes back', () => {
  const ctx = makeCtx();
  const props = createProps([{ type: 'pedestal', id: 'pd', x: 300, y: 300, item: 'shield' }]);
  assert.equal(pedestalReady(props[0]), true);
  assert.equal(takePedestal(props, ctx, 'pd', { bodyId: 'p1' }), 'shield');
  assert.equal(pedestalReady(props[0]), false);
  assert.equal(takePedestal(props, ctx, 'pd'), null);
  runSteps(props, [], ctx, 60 * 8 + 10);
  assert.equal(pedestalReady(props[0]), true);
  assert.ok(ctx.events.some((e) => e.type === 'pickupReady' && e.item === 'shield'));
});

test('a capture zone tracks sole holder and contested states', () => {
  const ctx = makeCtx();
  const props = createProps([{ type: 'capture', id: 'cap', x: 500, y: 500 }]);
  const a = { id: 'pa', x: 500, y: 500, vx: 0, vy: 0, r: 20 };
  const b = { id: 'pb', x: 2000, y: 500, vx: 0, vy: 0, r: 20 };
  stepProps(props, ctx, [a, b]);
  assert.equal(props[0].holder, 'pa');
  b.x = 520;
  stepProps(props, ctx, [a, b]);
  assert.equal(props[0].holder, null);
  assert.ok(ctx.events.some((e) => e.type === 'capture' && e.bodyId === null));
  a.x = 2000;
  stepProps(props, ctx, [a, b]);
  assert.equal(props[0].holder, 'pb');
});

test('spikes and pits fire once per entry', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'spikes', id: 'sp', x: 300, y: 300 },
    { type: 'pit', id: 'pt', x: 800, y: 300 },
  ]);
  const body = { id: 'p1', x: 300, y: 300, vx: 0, vy: 0, r: 20 };
  stepProps(props, ctx, [body]);
  stepProps(props, ctx, [body]);
  assert.equal(ctx.events.filter((e) => e.type === 'spikeHit').length, 1);
  body.x = 2000;
  stepProps(props, ctx, [body]);
  body.x = 310;
  stepProps(props, ctx, [body]);
  assert.equal(ctx.events.filter((e) => e.type === 'spikeHit').length, 2);
  body.x = 800;
  stepProps(props, ctx, [body]);
  assert.equal(ctx.events.filter((e) => e.type === 'pitFall').length, 1);
});

test('solids push bodies out instead of letting them through', () => {
  const props = createProps([{ type: 'crate', x: 600, y: 200 }]);
  const body = { id: 'p1', x: 540, y: 200, vx: 150, vy: 0, r: 30 };
  const ctx = makeCtx();
  stepProps(props, ctx, [body]);
  assert.ok(body.x <= 600 - 56 - 30 + 1, `stopped at the crate face, x=${body.x}`);
  assert.equal(body.vx, 0);
});

test('propsView is compact, and applyPropsView rebuilds draw state', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'ice', id: 'ice1', x: 100, y: 100 },
    { type: 'crate', id: 'c1', x: 500, y: 200 },
    { type: 'gate', id: 'g1', x: 700, y: 400, open: true },
    { type: 'movingBlock', id: 'mb', x: 200, y: 900, x2: 600, y2: 900, period: 4 },
    { type: 'pedestal', id: 'pd', x: 300, y: 300 },
  ]);
  damageProp(props, ctx, 'c1', 2);
  ctx.time = 1;
  stepProps(props, ctx, []);
  const full = propsView(props, { full: true });
  const compact = propsView(props);
  assert.equal(compact[0], null, 'static surfaces send no rows');
  assert.ok(JSON.stringify(compact).length < 400, 'compact view stays small');
  const rebuilt = applyPropsView(full, compact);
  const crate = rebuilt.find((p) => p.id === 'c1');
  const gate = rebuilt.find((p) => p.id === 'g1');
  const block = rebuilt.find((p) => p.id === 'mb');
  assert.equal(crate.hp, 1);
  assert.ok(Math.abs(gate.open01 - props[2].open01) < 0.02);
  assert.ok(Math.abs(block.x - props[3].x) < 0.2);
});

test('bot helpers: passability, danger and travel links', () => {
  const props = createProps([
    { type: 'crate', id: 'c1', x: 300, y: 300 },
    { type: 'barrel', id: 'b1', x: 800, y: 300 },
    { type: 'gate', id: 'g1', x: 300, y: 800 },
    { type: 'teleporter', id: 'ta', x: 100, y: 100, link: 'pair' },
    { type: 'teleporter', id: 'tb', x: 900, y: 900, link: 'pair' },
    { type: 'spikes', id: 'sp', x: 600, y: 800 },
  ]);
  assert.equal(isPassableAt(props, 300, 300), false);
  assert.equal(isPassableAt(props, 300, 800), false, 'closed gate blocks');
  assert.equal(isPassableAt(props, 0, 0), true);
  props.find((p) => p.id === 'g1').open01 = 1;
  assert.equal(isPassableAt(props, 300, 800), true, 'open gate passes');
  assert.equal(dangerAt(props, 800, 300).level, 1);
  assert.equal(dangerAt(props, 800, 300).propId, 'b1');
  assert.equal(dangerAt(props, 0, 0).level, 0);
  assert.ok(dangerAt(props, 1050, 300).level > 0, 'blast falloff still warns');
  const links = travelLinks(props);
  assert.equal(links.length, 2);
  assert.equal(teleporterExit(props, 'ta').id, 'tb');
  assert.equal(teleporterExit(props, 'tb').id, 'ta');
});

test('3D bodies: jump pad launches up, teleporter keeps velocity', () => {
  const ctx = makeCtx();
  const props = createProps([
    { type: 'jumpPad', id: 'jp', x: 0, y: 0, z: 0, angle: 0 },
    { type: 'teleporter', id: 'ta', x: 10, y: 0, z: 10, link: 'p3d' },
    { type: 'teleporter', id: 'tb', x: -10, y: 0, z: -10, link: 'p3d' },
  ], { dimension: '3d' });
  const jumper = { id: 'a', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 0.4 };
  const traveller = { id: 'b', pos: { x: 10, y: 1, z: 10 }, vel: { x: 3, y: -2, z: 4 }, radius: 0.4 };
  stepProps(props, ctx, [jumper, traveller], { dimension: '3d' });
  assert.equal(jumper.vel.y, 10);
  assert.equal(jumper.vel.x, 7);
  assert.equal(traveller.pos.x, -10);
  assert.equal(traveller.pos.z, -10);
  assert.equal(traveller.pos.y, 1, 'height preserved through the jump');
  assert.deepEqual(traveller.vel, { x: 3, y: -2, z: 4 });
});

test('3D segment props (gate, spinner) only touch bodies near the bar', () => {
  const props = createProps([
    { type: 'spinner', id: 'sp', x: 6, z: -3 },
    { type: 'gate', id: 'gt', x: 0, z: 3, angle: Math.PI / 2 },
  ], { dimension: '3d' });
  const far = { id: 'far', pos: { x: 3.5, y: 0, z: 11 }, vel: { x: 0, y: 0, z: 0 }, radius: 0.4 };
  const ctx = makeCtx();
  ctx.time = 2.5;
  stepProps(props, ctx, [far], { dimension: '3d' });
  assert.deepEqual(far.pos, { x: 3.5, y: 0, z: 11 }, 'far body untouched, never NaN');
  assert.deepEqual(far.vel, { x: 0, y: 0, z: 0 });
  const barAngle = spinnerAngleAt(props[0], 2.5);
  const atBar = {
    id: 'near',
    pos: { x: 6 + Math.cos(barAngle) * 1.4, y: 0, z: -3 + Math.sin(barAngle) * 1.4 },
    vel: { x: 0, y: 0, z: 0 },
    radius: 0.4,
  };
  stepProps(props, ctx, [atBar], { dimension: '3d' });
  assert.ok(Number.isFinite(atBar.pos.x) && Number.isFinite(atBar.pos.z));
  assert.ok(Math.hypot(atBar.vel.x, atBar.vel.z) > 0.01, 'spinner shoves a body on the bar');
  const walker = { id: 'w', pos: { x: 0, y: 0, z: 3 }, vel: { x: 2, y: 0, z: 0 }, radius: 0.4 };
  stepProps(props, ctx, [walker], { dimension: '3d' });
  assert.ok(walker.pos.x < 0, 'closed 3D gate pushes the body back');
  assert.equal(ctx.events.filter((e) => e.bodyId === 'far').length, 0);
});

test('simulation is deterministic and state stays JSON-safe', () => {
  const run = () => {
    const ctx = makeCtx('det');
    const props = createProps([
      { type: 'barrel', id: 'b1', x: 500, y: 500 },
      { type: 'barrel', id: 'b2', x: 640, y: 500 },
      { type: 'crate', id: 'c1', x: 300, y: 300 },
      { type: 'movingBlock', id: 'mb', x: 200, y: 900, x2: 500, y2: 700, period: 3 },
      { type: 'spinner', id: 'sp', x: 900, y: 300, speed: 2 },
    ]);
    const bodies = [
      { id: 'p1', x: 200, y: 900, vx: 10, vy: 0, r: 24 },
      { id: 's1', x: 260, y: 300, vx: 400, vy: 0, r: 10, projectile: true },
    ];
    damageProp(props, ctx, 'b1', 1);
    for (let i = 0; i < 240; i++) {
      integrate2d(bodies, DT);
      ctx.time = ctx.tick * DT;
      stepProps(props, ctx, bodies);
      ctx.tick += 1;
    }
    return { props, bodies, events: ctx.events };
  };
  const first = run();
  const second = run();
  assert.deepEqual(second.props, first.props);
  assert.deepEqual(second.bodies, first.bodies);
  assert.deepEqual(JSON.parse(JSON.stringify(first.props)), first.props);
});

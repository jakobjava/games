import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { aabbOverlapsBlock, groundHeightAt, queryBox } from '../src/engine/world3d.js';
import { PLAYER_HEIGHT, PLAYER_RADIUS } from '../src/engine/mover3d.js';
import blaster from '../games/blaster/game.js';
import {
  BOOMER_PATTERN, damageForShot, recoilOffset, shotOffsetFor,
} from '../games/blaster/weapons.js';
import { CROUCH_HEIGHT } from '../games/blaster/movement.js';
import {
  MAPS, getMapNav, getMapWorld, mapById, pickMap,
} from '../games/blaster/maps/index.js';
import { findPath } from '../src/engine/nav3d.js';
import { gateIsPassable } from '../src/props/index.js';
import { createRng } from '../src/engine/rng.js';
import { palette } from '../src/gfx/palette.js';
import { handleBlasterEvent } from '../games/blaster/render/events.js';
import { drawBlasterFinale } from '../games/blaster/render/finale.js';
import { createHudState } from '../games/blaster/render/hud.js';
import { processGameEvents } from '../src/scenes/match-helpers.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, look, down buttons and viewTick.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  const down = {
    primary: false,
    secondary: false,
    jump: false,
    dash: false,
    ability: false,
    alt: false,
    crouch: false,
    reload: false,
  };
  for (const key of Object.keys(over)) {
    if (key in down) down[key] = Boolean(over[key]);
  }
  const pressed = { ...down };
  if (over.pressed) {
    for (const key of Object.keys(over.pressed)) {
      pressed[key] = Boolean(over.pressed[key]);
    }
  }
  const input = {
    move: over.move || { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: over.look || { yaw: 0, pitch: 0 },
    down,
    pressed,
  };
  if (typeof over.viewTick === 'number') input.viewTick = over.viewTick;
  return input;
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {object} [settings] - Lobby settings such as the map.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, settings = { map: 'rooftops' }) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot: false,
    difficulty: null,
  }));
  return createSimulation(blaster, { players, teams: [], mode: 'ffa', seed: 42, settings });
}

/**
 * Place a player at a spot with a heading, ready for a clean test.
 * @param {object} sim - The simulation.
 * @param {number} index - Player index.
 * @param {object} pos - Feet position.
 * @param {object} [look] - Yaw and pitch.
 * @returns {object} The player state.
 */
function place(sim, index, pos, look = { yaw: 0, pitch: 0 }) {
  const player = sim.state.players[index];
  player.pos = { ...pos };
  player.vel = { x: 0, y: 0, z: 0 };
  player.grounded = true;
  player.yaw = look.yaw;
  player.pitch = look.pitch;
  player.hp = 100;
  player.alive = true;
  player.protection = 0;
  player.crouch = false;
  player.slideTime = 0;
  player.slideJump = false;
  player.reloadTimer = 0;
  player.fireTimer = 0;
  player.overcharge = 0;
  player.chargeTime = 0;
  player.charging = false;
  return player;
}

/**
 * Step a few idle ticks so the simulation's lag-compensation history
 * records the placed positions. The sim snapshots history after each step
 * (tick 0 is the setup state at the spawn points), so a shot fired on the
 * very first tick would test against spawn positions, not placed ones.
 * Idle inputs keep each player's current heading.
 * @param {object} sim - The simulation.
 * @param {number} [ticks=2] - How many idle ticks to run.
 * @returns {void}
 */
function settle(sim, ticks = 2) {
  for (let tick = 0; tick < ticks; tick += 1) {
    const inputs = {};
    for (const player of sim.state.players) {
      inputs[player.id] = makeInput({
        look: { yaw: player.yaw || 0, pitch: player.pitch || 0 },
      });
    }
    sim.step(inputs);
    sim.drainEvents();
  }
}

/**
 * Yaw and pitch needed to aim from one point at another.
 * @param {object} from - Origin point.
 * @param {object} to - Target point.
 * @returns {{yaw: number, pitch: number}} The look angles.
 */
function lookAt(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(to.y - from.y, Math.hypot(dx, dz)),
  };
}

/**
 * Step a simulation N ticks with the same inputs each tick.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks.
 * @param {Function} inputsForTick - Builds inputs for a tick index.
 * @returns {Array<object>} All events drained along the way.
 */
function runTicks(sim, ticks, inputsForTick) {
  const events = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step(inputsForTick(tick));
    events.push(...sim.drainEvents());
  }
  return events;
}

/**
 * Horizontal speed of a player.
 * @param {object} player - The player.
 * @returns {number} Speed in m/s.
 */
function speedOf(player) {
  return Math.hypot(player.vel.x, player.vel.z);
}

/**
 * Blocks a player body (crouch-aware capsule) overlaps right now.
 * @param {object} world - The collision world.
 * @param {object} player - The player state.
 * @returns {Array<object>} Overlapping blocks.
 */
function bodyOverlaps(world, player) {
  const height = player.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT;
  const aabb = {
    min: { x: player.pos.x - PLAYER_RADIUS, y: player.pos.y, z: player.pos.z - PLAYER_RADIUS },
    max: { x: player.pos.x + PLAYER_RADIUS, y: player.pos.y + height, z: player.pos.z + PLAYER_RADIUS },
  };
  return queryBox(world, aabb).filter((block) => aabbOverlapsBlock(aabb, block));
}

test('maps have spawns, pedestals, jump pads and standable points', () => {
  assert.equal(MAPS.length, 4);
  const expectedSpawns = {
    rooftops: 12, 'toy-factory': 12, 'frost-yard': 12, 'pocket-yard': 8,
  };
  for (const map of MAPS) {
    assert.equal(map.spawns.length, expectedSpawns[map.id], map.id);
    const defs = map.propDefs || [];
    const byType = (type) => defs.filter((def) => def.type === type);
    assert.equal(byType('pedestal').filter((def) => def.item === 'health').length, 3, map.id);
    assert.equal(byType('pedestal').filter((def) => def.item === 'overcharge').length, 1, map.id);
    assert.ok(byType('jumpPad').length >= 1, map.id);
    assert.equal(byType('teleporter').length, 2, map.id);
    assert.ok(byType('barrel').length >= 2, map.id);
    assert.ok(byType('gate').length >= 1, map.id);
    assert.ok(byType('switch').length >= 1, map.id);
    assert.equal(byType('movingBlock').length, 1, map.id);
    const world = getMapWorld(map);
    const stands = (point, label) => {
      const ground = groundHeightAt(world, point.x, point.z, point.y + 0.01);
      assert.ok(Math.abs(ground - point.y) < 1e-6, `${map.id} ${label} ${point.x},${point.z}`);
    };
    for (const spawn of map.spawns) stands(spawn, 'spawn');
    for (const pedestal of byType('pedestal')) stands(pedestal, 'pedestal');
    for (const pad of byType('jumpPad')) stands(pad, 'jump pad');
    for (const portal of byType('teleporter')) stands(portal, 'teleporter');
    for (const switchProp of byType('switch')) stands(switchProp, 'switch');
  }
});

test('the compact map only joins the random pool for 2 to 4 players', () => {
  for (let seed = 1; seed <= 120; seed += 1) {
    assert.notEqual(pickMap({}, createRng(seed), 8).id, 'pocket-yard');
    assert.notEqual(pickMap({}, createRng(seed), 5).id, 'pocket-yard');
  }
  const smallPool = new Set();
  for (let seed = 1; seed <= 120; seed += 1) {
    smallPool.add(pickMap({}, createRng(seed), 3).id);
  }
  assert.ok(smallPool.has('pocket-yard'), 'pocket yard dealt to small rounds');
  assert.equal(pickMap({ map: 'pocket-yard' }, createRng(1), 8).id, 'pocket-yard');
});

test('maps have lane structure, ramps, theme props and bot paths', () => {
  const expectedProps = {
    rooftops: ['vent', 'ac', 'tank', 'railing'],
    'toy-factory': ['conveyor', 'press', 'crate', 'pipeRack', 'toyBlock', 'pipeRun', 'gear'],
    'frost-yard': ['fountain', 'snowdrift', 'hedgeCap', 'iceWall', 'pine', 'pond'],
    'pocket-yard': [],
  };
  for (const map of MAPS) {
    const minBlocks = map.id === 'pocket-yard' ? 20 : 36;
    const minNodes = map.id === 'pocket-yard' ? 120 : 300;
    assert.ok(map.blocks.length >= minBlocks, `${map.id} block count ${map.blocks.length}`);
    assert.ok(map.blocks.filter((block) => block.ramp).length >= 5, `${map.id} ramps`);
    const kinds = new Set((map.props || []).map((prop) => prop.kind));
    for (const kind of expectedProps[map.id]) {
      assert.ok(kinds.has(kind), `${map.id} missing prop kind ${kind}`);
    }
    // Bots navigate by the graph: every spawn must reach every health
    // pedestal, the overcharge and the first spawn, or those spots sit
    // off the lanes. Jump pads and teleporters are graph edges too.
    const graph = getMapNav(map);
    assert.ok(graph.nodes.length >= minNodes, `${map.id} nav nodes ${graph.nodes.length}`);
    const pedestals = (map.propDefs || []).filter((def) => def.type === 'pedestal');
    for (const spawn of map.spawns) {
      assert.ok(findPath(graph, spawn, map.spawns[0]), `${map.id} spawn path ${spawn.x},${spawn.z}`);
      for (const pedestal of pedestals) {
        assert.ok(
          findPath(graph, spawn, pedestal),
          `${map.id} pedestal path ${spawn.x},${spawn.z} -> ${pedestal.x},${pedestal.z}`,
        );
      }
    }
    for (const def of map.propDefs || []) {
      if (def.type === 'jumpPad') {
        assert.ok(findPath(graph, def, def.land), `${map.id} pad path ${def.id}`);
      }
      if (def.type === 'teleporter') {
        assert.ok(findPath(graph, map.spawns[0], def), `${map.id} portal path ${def.id}`);
      }
    }
  }
});

test('walk, sprint and crouch speeds settle at their design values', () => {
  const cases = [
    { input: { move: { x: 0, y: -1 } }, expected: 6.5 },
    { input: { move: { x: 0, y: -1 }, dash: true }, expected: 9 },
    { input: { move: { x: 0, y: -1 }, crouch: true }, expected: 3.5 },
  ];
  for (const entry of cases) {
    const sim = makeSim();
    const player = place(sim, 0, { x: 2, y: 0, z: -8 });
    runTicks(sim, 60, () => ({
      p1: makeInput(entry.input),
      p2: makeInput({}),
    }));
    assert.ok(
      Math.abs(speedOf(player) - entry.expected) < 0.15,
      `speed ${speedOf(player)} vs ${entry.expected}`,
    );
    sim.drainEvents();
  }
});

test('Longshot zoom halves move speed while held and releases after', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 2, y: 0, z: -8 });
  player.currentWeapon = 'longshot';
  player.weaponMain = 'longshot';
  runTicks(sim, 60, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, secondary: true }),
    p2: makeInput({}),
  }));
  assert.equal(player.zooming, true);
  assert.ok(Math.abs(speedOf(player) - 3.25) < 0.15, `zoom speed ${speedOf(player)}`);
  runTicks(sim, 30, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({}),
  }));
  assert.equal(player.zooming, false);
  assert.ok(Math.abs(speedOf(player) - 6.5) < 0.15, `walk speed ${speedOf(player)}`);
  sim.drainEvents();
});

test('sprinting needs the forward key and a slide boosts then decays', () => {
  // Sprint + crouch tap starts a slide at 11 m/s.
  const sim = makeSim();
  const player = place(sim, 0, { x: 2, y: 0, z: 14 });
  runTicks(sim, 20, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true }),
    p2: makeInput({}),
  }));
  assert.ok(Math.abs(speedOf(player) - 9) < 0.2);
  runTicks(sim, 1, () => ({
    p1: makeInput({
      move: { x: 0, y: -1 }, dash: true, crouch: true, pressed: { crouch: true },
    }),
    p2: makeInput({}),
  }));
  assert.ok(speedOf(player) > 10.2, `slide speed ${speedOf(player)}`);
  assert.ok(player.slideCooldown > 0);
  // Holding crouch through the slide decays toward crouch speed.
  runTicks(sim, 48, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true, crouch: true }),
    p2: makeInput({}),
  }));
  assert.ok(player.pos.z < 14, 'slide travelled forward');
  assert.ok(speedOf(player) < 7, `decayed speed ${speedOf(player)}`);
  sim.drainEvents();
});

test('jumping out of a slide keeps the slide speed', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 2, y: 0, z: 14 });
  runTicks(sim, 20, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true }),
    p2: makeInput({}),
  }));
  runTicks(sim, 1, () => ({
    p1: makeInput({
      move: { x: 0, y: -1 }, dash: true, crouch: true, pressed: { crouch: true },
    }),
    p2: makeInput({}),
  }));
  assert.ok(speedOf(player) > 10.2);
  runTicks(sim, 1, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true, jump: true }),
    p2: makeInput({}),
  }));
  assert.ok(player.vel.y > 3, `rising ${player.vel.y}`);
  assert.ok(speedOf(player) > 9.5, `kept speed ${speedOf(player)}`);
  runTicks(sim, 6, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true }),
    p2: makeInput({}),
  }));
  assert.equal(player.grounded, false);
  assert.ok(speedOf(player) > 9, `still fast in air ${speedOf(player)}`);
  sim.drainEvents();
});

test('damage falls off with range as designed', () => {
  const close = (a, b) => Math.abs(a - b) < 1e-9;
  assert.ok(close(damageForShot('zapper', false, 10), 12));
  assert.ok(close(damageForShot('zapper', false, 45), 7.2));
  assert.ok(close(damageForShot('zapper', false, 35), 9.6));
  assert.ok(close(damageForShot('boomer', false, 5), 9));
  assert.ok(close(damageForShot('boomer', false, 20), 1.8));
  assert.ok(close(damageForShot('boomer', false, 14), 5.4));
  assert.ok(close(damageForShot('zapper', true, 10), 18));
  assert.ok(close(damageForShot('longshot', false, 30, 0), 40));
  assert.ok(close(damageForShot('longshot', true, 30, 1), 180));
});

test('first shots are exact and sustained fire follows a fixed pattern', () => {
  // First shot of every weapon lands on the crosshair, even while moving.
  for (const weapon of ['zapper', 'boomer', 'longshot', 'pop']) {
    assert.deepEqual(shotOffsetFor(weapon, 0, 1.3, 0, 1), { x: 0, y: 0 }, weapon);
  }
  assert.deepEqual(recoilOffset('longshot', 0, 0, 1), { x: 0, y: 0 });
  // Boomer pellets form one fixed, repeatable pattern (centre pellet exact).
  const again = BOOMER_PATTERN.map((entry) => ({ ...entry }));
  assert.deepEqual(BOOMER_PATTERN, again);
  assert.equal(new Set(BOOMER_PATTERN.map((o) => `${o.x},${o.y}`)).size, 8);
  // Zapper sustained fire climbs deterministically and grows while moving.
  const standing = recoilOffset('zapper', 4, 0);
  const moving = recoilOffset('zapper', 4, 1);
  assert.deepEqual(recoilOffset('zapper', 4, 0), standing);
  assert.ok(standing.y > recoilOffset('zapper', 1, 0).y, 'pattern climbs');
  assert.ok(moving.y > standing.y, 'moving spray climbs more');
  assert.ok(recoilOffset('pop', 1, 0).y > 0, 'pop clicks climb a little');
  // A partly charged Longshot stays exact only at full charge.
  assert.ok(recoilOffset('longshot', 0, 0, 0.5).y > 0);
});

test('a held Zapper burst lands fixed shots and recovers after a pause', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const target = place(sim, 1, { x: 0, y: 0, z: -20 });
  settle(sim);
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: 0.9, z: -20 });
  const burst = runTicks(sim, 30, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(burst.filter((e) => e.type === 'hit').length, 5);
  assert.equal(target.hp, 40);
  assert.equal(shooter.recoilIndex, 5);
  runTicks(sim, 30, () => ({
    p1: makeInput({ look }),
    p2: makeInput({}),
  }));
  assert.equal(shooter.recoilIndex, 0);
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(target.hp, 28);
  assert.equal(shooter.recoilIndex, 1);
});

test('a body shot and a headshot deal their different damage', () => {
  for (const head of [false, true]) {
    const sim = makeSim();
    const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
    const target = place(sim, 1, { x: 0, y: 0, z: -20 });
    settle(sim);
    const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
    const aimY = target.pos.y + (head ? 1.48 : 0.9);
    const look = lookAt(eye, { x: target.pos.x, y: aimY, z: target.pos.z });
    shooter.yaw = look.yaw;
    shooter.pitch = look.pitch;
    const events = runTicks(sim, 1, () => ({
      p1: makeInput({ primary: true, look }),
      p2: makeInput({}),
    }));
    assert.equal(target.hp, head ? 82 : 88);
    assert.ok(events.some((event) => event.type === (head ? 'headshot' : 'hit')));
    assert.ok(events.some((event) => event.type === 'shot'));
  }
});

test('spawn protection blocks damage and ends when the owner shoots', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const target = place(sim, 1, { x: 0, y: 0, z: -20 });
  settle(sim);
  target.protection = 1.5;
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: 0.9, z: -20 });
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(target.hp, 100);
  // The protected player's own shot drops the protection.
  target.protection = 1.5;
  runTicks(sim, 7, () => ({
    p1: makeInput({}),
    p2: makeInput({ primary: true, look: { yaw: 0, pitch: 1 } }),
  }));
  assert.equal(target.protection, 0);
  sim.drainEvents();
});

test('a full-charge Longshot headshot knocks out a full-health player', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const target = place(sim, 1, { x: 0, y: 0, z: -20 });
  settle(sim);
  shooter.currentWeapon = 'longshot';
  shooter.weaponMain = 'longshot';
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: target.pos.y + 1.48, z: -20 });
  runTicks(sim, 48, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(target.alive, true);
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ look }),
    p2: makeInput({}),
  }));
  assert.equal(target.alive, false);
  assert.equal(shooter.kos, 1);
  const ko = events.find((event) => event.type === 'ko');
  assert.ok(ko);
  assert.equal(ko.data.weapon, 'longshot');
  assert.equal(ko.data.headshot, true);
  assert.equal(ko.data.byId, 'p1');
  assert.ok(events.some((event) => event.type === 'feed'
    && event.data.text.includes('Longshot headshot')));
});

test('an empty magazine reloads back to full over the reload time', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  shooter.ammo.zapper = 1;
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look: { yaw: 0, pitch: 1 } }),
    p2: makeInput({}),
  }));
  assert.equal(shooter.ammo.zapper, 0);
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ reload: true, pressed: { reload: true } }),
    p2: makeInput({}),
  }));
  assert.ok(shooter.reloadTimer > 0);
  assert.ok(events.some((event) => event.type === 'reload' && event.data.done === false));
  runTicks(sim, 120, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(shooter.reloadTimer, 0);
  assert.equal(shooter.ammo.zapper, 30);
});

test('firing an empty blaster clicks once and auto-reloads', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  shooter.ammo.zapper = 0;
  const first = runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look: { yaw: 0, pitch: 1 } }),
    p2: makeInput({}),
  }));
  assert.ok(first.some((e) => e.type === 'emptyClick'), 'empty click emitted');
  assert.ok(shooter.reloadTimer > 0, 'reload started');
  const held = runTicks(sim, 30, () => ({
    p1: makeInput({ primary: true, look: { yaw: 0, pitch: 1 } }),
    p2: makeInput({}),
  }));
  assert.equal(held.filter((e) => e.type === 'emptyClick').length, 0);
  runTicks(sim, 120, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(shooter.ammo.zapper, 30);
});

test('health regenerates only after 4 seconds without damage', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 2, y: 0, z: -8 });
  player.hp = 50;
  player.lastDamageAt = sim.time;
  runTicks(sim, 180, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(player.hp, 50);
  runTicks(sim, 90, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(player.hp > 57, `regenerated to ${player.hp}`);
  assert.ok(player.hp <= 100);
  sim.drainEvents();
});

test('a health pedestal heals 50 and comes back after its respawn', () => {
  const sim = makeSim();
  const pedestal = sim.state.props.find(
    (prop) => prop.type === 'pedestal' && prop.item === 'health' && prop.x === 0,
  );
  assert.ok(pedestal, 'south health pedestal exists');
  const player = place(sim, 0, { x: pedestal.x, y: pedestal.y, z: pedestal.z });
  player.hp = 50;
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(player.hp, 100);
  assert.equal(pedestal.ready, false);
  assert.ok(events.some((event) => event.type === 'pickup' && event.data.item === 'health'));
  runTicks(sim, 60 * 12 + 5, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(pedestal.ready, true);
});

test('overcharge empowers shots for a few seconds', () => {
  const sim = makeSim();
  const pedestal = sim.state.props.find(
    (prop) => prop.type === 'pedestal' && prop.item === 'overcharge',
  );
  const player = place(sim, 0, { x: pedestal.x, y: pedestal.y, z: pedestal.z });
  const events = runTicks(sim, 2, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(player.overcharge > 7, `overcharge ${player.overcharge}`);
  assert.ok(events.some((event) => event.type === 'pickup' && event.data.item === 'overcharge'));
  assert.equal(sim.view().players[0].over > 0, true);
  // A Zapper body hit deals 12 x 1.5 while overcharged.
  const shooter = place(sim, 0, { x: 2, y: 0, z: -8 });
  shooter.overcharge = 5;
  const target = place(sim, 1, { x: 2, y: 0, z: -18 });
  settle(sim);
  shooter.overcharge = 5;
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 2, y: 0.9, z: -18 });
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(target.hp, 82);
  runTicks(sim, 60 * 9, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(player.overcharge, 0);
});

test('a jump pad flights a player onto the skybridge', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 19, y: 0, z: 0 }, { yaw: Math.PI / 2, pitch: 0 });
  let landed = false;
  for (let tick = 0; tick < 150 && !landed; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: Math.PI / 2, pitch: 0 } }),
      p2: makeInput({}),
    });
    sim.drainEvents();
    if (tick > 10 && player.grounded) landed = true;
  }
  assert.ok(landed, 'landed after the pad flight');
  assert.equal(player.pos.y, 3);
  assert.ok(player.pos.x < 13, `on the skybridge at x=${player.pos.x}`);
});

test('a teleporter keeps velocity and exits at its pair', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: -21, y: 0, z: -2 });
  player.vel = { x: 4, y: 0, z: 0 };
  const events = runTicks(sim, 3, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'teleport'));
  assert.ok(Math.abs(player.pos.x - 21) < 1.5, `exit x ${player.pos.x}`);
  assert.ok(Math.abs(player.pos.z - 10) < 1.5, `exit z ${player.pos.z}`);
});

test('shooting a barrel explodes it and credits the shooter', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: -2.5, y: 0, z: -10 });
  const victim = place(sim, 1, { x: -1.5, y: 0, z: -16 });
  victim.hp = 30;
  settle(sim);
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: -2.5, y: 0.6, z: -16 });
  const events = runTicks(sim, 70, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'explode'), 'barrel exploded');
  assert.equal(victim.alive, false);
  assert.equal(shooter.kos, 1);
  assert.ok(events.some(
    (event) => event.type === 'feed' && event.data.text.includes('explosive barrel'),
  ));
});

test('a shot crate breaks and respawns', () => {
  const sim = makeSim();
  const crate = sim.state.props.find((prop) => prop.type === 'crate' && prop.id === 'crateCenter');
  assert.ok(crate);
  const shooter = place(sim, 0, { x: -6, y: 0, z: -8 });
  settle(sim);
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: -6, y: 0.6, z: -14 });
  const events = runTicks(sim, 20, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'break'), 'crate broke');
  assert.equal(crate.hidden, true);
  runTicks(sim, 60 * 8 + 10, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(crate.hidden, false);
  assert.equal(crate.hp, crate.maxHp);
});

test('a switch opens its gate and the gate closes again after the reset', () => {
  const sim = makeSim(2, { map: 'pocket-yard' });
  const gate = sim.state.props.find((prop) => prop.type === 'gate');
  const switchProp = sim.state.props.find((prop) => prop.type === 'switch');
  assert.equal(gateIsPassable(gate), false);
  place(sim, 0, { x: switchProp.x, y: switchProp.y, z: switchProp.z });
  runTicks(sim, 60, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(switchProp.on, true);
  assert.equal(gateIsPassable(gate), true);
  runTicks(sim, 60 * 8, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(switchProp.on, false);
  assert.equal(gateIsPassable(gate), false);
});

test('a moving platform carries a standing player', () => {
  const sim = makeSim(2, { map: 'pocket-yard' });
  const ferry = sim.state.props.find((prop) => prop.type === 'movingBlock');
  const player = place(sim, 0, { x: ferry.x, y: ferry.y + ferry.h, z: ferry.z });
  const startX = player.pos.x;
  runTicks(sim, 60 * 4, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(player.grounded, 'still standing on the ferry');
  assert.ok(Math.abs(player.pos.x - startX) > 3, `carried to x=${player.pos.x}`);
  assert.ok(Math.abs(player.pos.y - (ferry.y + ferry.h)) < 0.2);
});

test('reaching the score limit starts a finale with a kill cam, then the reveal', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const victim = place(sim, 1, { x: 0, y: 0, z: -20 });
  settle(sim);
  victim.hp = 12;
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: 0.9, z: -20 });
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(victim.alive, false);
  assert.equal(shooter.kos, 1);
  shooter.kos = sim.state.scoreLimit;
  runTicks(sim, 1, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(sim.state.finale, 'finale started');
  assert.equal(sim.state.finale.phase, 'killcam');
  assert.equal(sim.state.finale.variant, 'knockout');
  assert.equal(sim.state.finale.ko.victimId, 'p2');
  assert.equal(sim.state.finale.ko.attackerId, 'p1');
  assert.equal(sim.isOver(), false);
  assert.equal(sim.view().finale.phase, 'killcam');

  // Inputs are ignored during the finale: no walking, no shooting,
  // and the dead stay dead instead of respawning.
  const beforeX = shooter.pos.x;
  const beforeZ = shooter.pos.z;
  runTicks(sim, 200, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, primary: true, look: { yaw: 3, pitch: 0 } }),
    p2: makeInput({}),
  }));
  assert.ok(Math.hypot(shooter.pos.x - beforeX, shooter.pos.z - beforeZ) < 0.01);
  assert.equal(victim.alive, false);
  assert.equal(sim.view().finale.phase, 'reveal');
  assert.deepEqual(sim.view().finale.ranking, [['p1'], ['p2']]);
  assert.equal(sim.isOver(), false);

  runTicks(sim, 60 * 6, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results().ranking[0], ['p1']);
});

test('time up starts the finale with the Time banner variant', () => {
  const sim = makeSim();
  sim.state.timeLimit = 0.5;
  runTicks(sim, 40, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.ok(sim.state.finale, 'finale started');
  assert.equal(sim.state.finale.phase, 'killcam');
  assert.equal(sim.state.finale.variant, 'time');
  assert.equal(sim.view().finale.variant, 'time');
  assert.equal(sim.isOver(), false);
});

test('the finale overlay draws the banner, caption and winner reveal', () => {
  const texts = [];
  const fakeCtx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    fillRect() {},
  };
  const r = {
    width: 1920,
    height: 1080,
    view: { x: 0, y: 0, w: 1920, h: 1080 },
    palette,
    shape: {
      roundRect() {},
      circle() {},
      line() {},
      rect() {},
      polygon() {},
    },
    text(str) {
      texts.push(String(str));
    },
    avatar() {},
    shadow() {},
    ctx: fakeCtx,
  };
  r.text.measure = (str) => String(str).length * 30;
  const ctx = {
    myId: 'p1',
    mode: 'ffa',
    teams: [],
    players: [
      { id: 'p1', name: 'Maya', slot: 0, team: null },
      { id: 'p2', name: 'Leo', slot: 1, team: null },
    ],
  };
  const hud = createHudState();
  const base = {
    scores: { p1: 7, p2: 3 },
    finale: {
      phase: 'killcam',
      t: 0.5,
      start: 100,
      variant: 'knockout',
      ko: {
        victim: 'p2', attacker: 'p1', weapon: 'zapper', head: false, x: 0, y: 0, z: -20,
      },
      ranking: null,
      teamRanking: null,
    },
  };
  drawBlasterFinale(r, base, ctx, hud);
  assert.ok(texts.includes('Knockout!'), 'banner shown');
  assert.ok(texts.some((text) => text.includes('Maya popped Leo')), 'kill caption shown');
  const reveal = {
    ...base,
    finale: { ...base.finale, phase: 'reveal', t: 3.2, ranking: [['p1'], ['p2']] },
  };
  drawBlasterFinale(r, reveal, ctx, hud);
  assert.ok(texts.includes('Maya'), 'winner name shown');
  assert.ok(texts.includes('Winner'), 'winner banner shown');
  assert.ok(texts.includes('7'), 'winner count-up shown');
});

test('the dead pick a loadout with A/D and it locks in on respawn', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const victim = place(sim, 1, { x: 0, y: 0, z: -20 });
  settle(sim);
  victim.hp = 12;
  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: 0.9, z: -20 });
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(victim.alive, false);
  assert.equal(victim.loadout, 'zapper');

  const deadInput = (x) => ({
    p1: makeInput({}),
    p2: makeInput({ move: { x, y: 0 } }),
  });
  runTicks(sim, 1, () => deadInput(1));
  assert.equal(victim.loadout, 'boomer');
  runTicks(sim, 1, () => deadInput(0));
  runTicks(sim, 1, () => deadInput(1));
  assert.equal(victim.loadout, 'longshot');
  runTicks(sim, 1, () => deadInput(0));
  runTicks(sim, 1, () => deadInput(-1));
  assert.equal(victim.loadout, 'boomer');

  runTicks(sim, 160, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(victim.alive, true);
  assert.equal(victim.weaponMain, 'boomer');
  assert.equal(victim.currentWeapon, 'boomer');
  assert.equal(victim.hp, 100);
  assert.ok(victim.protection > 0);
  const results = sim.results();
  assert.deepEqual(results.ranking[0], ['p1']);
  assert.equal(results.bonus.p1, 2);
});

test('standing up under the rooftops water tank stays crouched until clear', () => {
  const sim = makeSim();
  const world = getMapWorld(mapById('rooftops'));
  const player = place(sim, 0, { x: 23, y: 2.5, z: 23 });
  // No crouch input: the tank body (bottom at y 3.8, only 1.3 m above the
  // roof) must keep the player crouched instead of growing into it.
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: 1 } }),
      p2: makeInput({}),
    });
    sim.drainEvents();
    assert.equal(bodyOverlaps(world, player).length, 0, `overlap at tick ${tick}`);
    if (tick === 0) {
      assert.equal(player.crouch, true, 'forced to stay crouched under the tank');
    }
  }
  assert.equal(player.crouch, false, 'stands once clear of the tank');
});

test('lag compensation hits where the target was, not where it is now', () => {
  const sim = makeSim();
  const shooter = place(sim, 0, { x: 0, y: 0, z: -10 });
  const target = place(sim, 1, { x: 0, y: 0, z: -20 });
  // Record a few ticks with the target standing at the old spot. The sim
  // snapshots the history after each step, so historyAt(oldTick) below is
  // the target at x=0, even though it will have walked away by then.
  settle(sim);
  const oldTick = sim.tick;
  runTicks(sim, 30, () => ({
    p1: makeInput({}),
    p2: makeInput({ move: { x: 1, y: 0 }, look: { yaw: 0, pitch: 0 } }),
  }));
  assert.ok(target.pos.x > 1.5, `target walked east to ${target.pos.x}`);

  const eye = { x: shooter.pos.x, y: shooter.pos.y + 1.55, z: shooter.pos.z };
  const look = lookAt(eye, { x: 0, y: 0.9, z: -20 });
  // Control shot at the current tick: aims north, target is east, so a miss.
  runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look }),
    p2: makeInput({}),
  }));
  assert.equal(target.hp, 100);
  // Let the fire cooldown clear, still recording the new position.
  runTicks(sim, 6, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  // The same aim with an old viewTick hits the recorded past position.
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ primary: true, look, viewTick: oldTick }),
    p2: makeInput({}),
  }));
  assert.equal(target.hp, 88);
  assert.ok(events.some((event) => event.type === 'hit'));
});

test('predictSelf follows step movement for the same inputs', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 2, y: 0, z: 24 });
  place(sim, 1, { x: -20, y: 0, z: -20 });
  const clone = JSON.parse(JSON.stringify(sim.view().players[0]));

  const phases = [
    { ticks: 30, input: { move: { x: 0, y: -1 } } },
    { ticks: 30, input: { move: { x: 0, y: -1 }, dash: true } },
    { ticks: 1, input: { move: { x: 0, y: -1 }, dash: true, crouch: true, pressed: { crouch: true } } },
    { ticks: 1, input: { move: { x: 0, y: -1 }, jump: true } },
    { ticks: 20, input: { move: { x: 0, y: -1 } } },
    { ticks: 20, input: { move: { x: 1, y: 0 } } },
    { ticks: 20, input: {} },
  ];
  for (const phase of phases) {
    for (let i = 0; i < phase.ticks; i += 1) {
      const viewBefore = sim.view();
      const live = makeInput(phase.input);
      sim.step({ p1: live, p2: makeInput({}) });
      sim.drainEvents();
      blaster.predictSelf(clone, makeInput(phase.input), DT, viewBefore);
      assert.ok(Math.abs(clone.x - player.pos.x) < 0.3, `x ${clone.x} vs ${player.pos.x}`);
      assert.ok(Math.abs(clone.y - player.pos.y) < 0.3, `y ${clone.y} vs ${player.pos.y}`);
      assert.ok(Math.abs(clone.z - player.pos.z) < 0.3, `z ${clone.z} vs ${player.pos.z}`);
    }
  }
});

/**
 * Build a fake 3D rig that records effect calls, for event handler tests.
 * @returns {object} The rig plus the recorded calls and avatar record.
 */
function fakeRig() {
  const calls = { tracers: [], bursts: 0, rings: 0, triggers: [], swaps: 0 };
  const record = { hurtUntil: -1, recoil: 0 };
  const rig = {
    time: 10,
    shake: 0,
    camX: 0,
    camZ: 0,
    localX: 0,
    localZ: 0,
    localYaw: 0,
    hasLocalPose: true,
    hasMuzzle: true,
    muzzleVector: { x: 1, y: 2, z: 3 },
    lastPlayers: new Map([
      ['p1', { id: 'p1', x: 0, y: 0, z: 0, yawAngle: 0, alive: true }],
      ['p2', { id: 'p2', x: 5, y: 0, z: -5, yawAngle: 0, alive: true }],
    ]),
    avatars: new Map([['p2', record]]),
    effects: {
      spawnTracer(from, to) {
        calls.tracers.push({ from, to });
      },
      spawnBurst() {
        calls.bursts += 1;
      },
      spawnRing() {
        calls.rings += 1;
      },
    },
    viewmodel: {
      trigger(weapon) {
        calls.triggers.push(weapon);
      },
      triggerSwap() {
        calls.swaps += 1;
      },
    },
  };
  return { rig, calls, record };
}

test('shot events spawn tracers and kick the shooter blaster (freeze regression)', () => {
  const { rig, calls, record } = fakeRig();
  const hudState = { hitmarkT: 0, hitmarkHead: false, damageT: 0, damageAngle: 0, hurtT: 0 };
  const r = { palette };
  const ctx = {
    myId: 'p1',
    mode: 'ffa',
    players: [
      { id: 'p1', slot: 0, team: null },
      { id: 'p2', slot: 1, team: null },
    ],
  };
  // Another player shooting: tracer from their pose, avatar recoil kick.
  handleBlasterEvent(rig, hudState, r, {
    type: 'shot',
    data: {
      playerId: 'p2', weapon: 'zapper', from: { x: 5, y: 1, z: -5 }, to: { x: 0, y: 1, z: 0 },
    },
  }, ctx);
  assert.equal(calls.tracers.length, 1);
  assert.ok(record.recoil > 0, 'shooter avatar blaster kicked');
  assert.deepEqual(calls.triggers, []);
  // The local player shooting: tracer starts at the viewmodel muzzle and
  // the viewmodel recoils.
  handleBlasterEvent(rig, hudState, r, {
    type: 'shot',
    data: {
      playerId: 'p1', weapon: 'boomer', from: { x: 0, y: 1, z: 0 }, to: { x: 0, y: 1, z: -9 },
    },
  }, ctx);
  assert.equal(calls.tracers.length, 2);
  assert.deepEqual(calls.tracers[1].from, { x: 1, y: 2, z: 3 });
  assert.deepEqual(calls.triggers, ['boomer']);
});

test('every blaster event type is handled with and without a rig', () => {
  const { rig, calls, record } = fakeRig();
  const hudState = { hitmarkT: 0, hitmarkHead: false, damageT: 0, damageAngle: 0, hurtT: 0 };
  const r = { palette };
  const ctx = {
    myId: 'p1',
    mode: 'ffa',
    players: [
      { id: 'p1', slot: 0, team: null },
      { id: 'p2', slot: 1, team: null },
    ],
  };
  const events = [
    { type: 'hit', data: { playerId: 'p2', byId: 'p1', damage: 12, x: 5, y: 1, z: -5 } },
    { type: 'headshot', data: { playerId: 'p1', byId: 'p2', damage: 18, x: 0, y: 1, z: 0 } },
    { type: 'ko', data: { playerId: 'p2', byId: 'p1', weapon: 'zapper', x: 5, y: 0, z: -5 } },
    { type: 'pickup', data: { playerId: 'p1', x: 1, y: 0, z: 1 } },
    { type: 'respawn', data: { playerId: 'p1', x: 0, y: 0, z: 0 } },
    { type: 'reload', data: { playerId: 'p1', weapon: 'zapper', done: true } },
    { type: 'swap', data: { playerId: 'p1', weapon: 'boomer' } },
    { type: 'throwPad', data: { playerId: 'p1', x: 0, y: 1, z: 0 } },
    { type: 'padLaunch', data: { playerId: 'p1', x: 0, y: 0, z: 0, yaw: 0 } },
    { type: 'explode', data: { propId: 'barrelA', x: 5, y: 0, z: -5, radius: 4.4 } },
    { type: 'teleport', data: { propId: 'tpA', toPropId: 'tpB', bodyId: 'p1', x: 5, y: -5, z: -5 } },
    { type: 'propHit', data: { propId: 'padA', kind: 'jump', bodyId: 'p1', x: 0, y: 0, z: 0 } },
    { type: 'propHit', data: { propId: 'barrelA', kind: 'fuse', bodyId: 'p2', x: 5, y: 0 } },
    { type: 'propHit', data: { propId: 'crateA', kind: 'crate', bodyId: 'p1', x: 0, y: 0 } },
    { type: 'break', data: { propId: 'crateA', propType: 'crate', x: 0, y: 0, z: 0 } },
    { type: 'switch', data: { propId: 'swA', link: 'gateA', on: true, bodyId: 'p1', x: 0, y: 0 } },
    { type: 'gate', data: { propId: 'gateA', link: 'gateA', open: true, x: 0, y: 0 } },
    { type: 'pedestalTaken', data: { propId: 'pedA', item: 'overcharge', bodyId: 'p1', x: 0, y: 0, z: 0 } },
    { type: 'pickupReady', data: { propId: 'pedA', item: 'health', x: 0, y: 0, z: 0 } },
    { type: 'respawn', data: { propId: 'crateA', propType: 'crate', x: 0, y: 0, z: 0 } },
  ];
  for (const event of events) {
    handleBlasterEvent(rig, hudState, r, event, ctx);
    handleBlasterEvent(null, hudState, r, event, ctx);
  }
  assert.ok(hudState.hitmarkT > 0, 'my hit shows a hitmarker');
  assert.ok(hudState.damageT > 0, 'damage I take is recorded');
  assert.ok(record.hurtUntil > rig.time, 'victim avatar flashes hurt');
  assert.ok(calls.bursts > 0 && calls.rings > 0, 'bursts and rings spawned');
  assert.equal(calls.swaps, 1, 'my swap animates the viewmodel');
});

test('own hits stack damage numbers and a knockout fills the eliminated card', () => {
  const { rig } = fakeRig();
  const hudState = { hitmarkT: 0, hitmarkHead: false, damageT: 0, damageAngle: 0, hurtT: 0 };
  const r = { palette };
  const ctx = {
    myId: 'p1',
    mode: 'ffa',
    players: [
      { id: 'p1', slot: 0, team: null, name: 'You' },
      { id: 'p2', slot: 1, team: null, name: 'Pickles' },
    ],
  };
  handleBlasterEvent(rig, hudState, r, {
    type: 'hit', data: { playerId: 'p2', byId: 'p1', damage: 12, x: 5, y: 1, z: -5 },
  }, ctx);
  handleBlasterEvent(rig, hudState, r, {
    type: 'headshot', data: { playerId: 'p2', byId: 'p1', damage: 18, x: 5, y: 1.5, z: -5 },
  }, ctx);
  assert.deepEqual(hudState.dmgNumbers.map((n) => n.value), [12, 18]);
  assert.equal(hudState.dmgNumbers[1].head, true);
  handleBlasterEvent(rig, hudState, r, {
    type: 'ko', data: { playerId: 'p2', byId: 'p1', weapon: 'zapper', x: 5, y: 0, z: -5 },
  }, ctx);
  assert.equal(hudState.hitmarkKo, true, 'knockout hitmarker is the big one');
  handleBlasterEvent(rig, hudState, r, {
    type: 'ko',
    data: {
      playerId: 'p1', byId: 'p2', byName: 'Pickles', remainingHp: 42,
      weapon: 'longshot', headshot: true, x: 0, y: 0, z: 0,
    },
  }, ctx);
  assert.equal(hudState.eliminated.name, 'Pickles');
  assert.equal(hudState.eliminated.label, 'Longshot');
  assert.equal(hudState.eliminated.hp, 42);
  assert.equal(hudState.eliminated.headshot, true);
  handleBlasterEvent(rig, hudState, r, {
    type: 'emptyClick', data: { playerId: 'p1', weapon: 'zapper' },
  }, ctx);
  handleBlasterEvent(rig, hudState, r, {
    type: 'respawn', data: { playerId: 'p1', x: 0, y: 0, z: 0 },
  }, ctx);
  assert.equal(hudState.eliminated, null, 'respawn clears the card');
});

test('a throwing onEvent handler cannot break the match loop', () => {
  const session = {
    game: {
      onEvent(renderer, event) {
        if (event.type === 'shot') {
          throw new Error('boom');
        }
      },
    },
    simulation: { time: 0, tick: 0 },
    participants: [],
    teams: [],
    mode: 'ffa',
    myId: 'p1',
    isParticipant: false,
    currentInput: null,
    lastFrameSeconds: 0,
    hud: {
      lines: [],
      push(text) {
        this.lines.push(text);
      },
    },
  };
  const originalWarn = console.warn;
  let warnings = 0;
  console.warn = () => {
    warnings += 1;
  };
  try {
    processGameEvents(session, {}, [
      { type: 'shot', data: {} },
      { type: 'feed', data: { text: 'Hello.' } },
    ]);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings, 1);
  assert.deepEqual(session.hud.lines, ['Hello.']);
});

test('bots never overlap a solid block on any map over a long run', () => {
  const difficulties = ['easy', 'normal', 'hard', 'normal', 'hard', 'easy', 'hard', 'normal'];
  for (const map of MAPS) {
    const players = difficulties.map((difficulty, index) => ({
      id: `p${index + 1}`,
      name: `Bot ${index + 1}`,
      slot: index,
      team: null,
      isBot: true,
      difficulty,
    }));
    const sim = createSimulation(blaster, {
      players, teams: [], mode: 'ffa', seed: 99, settings: { map: map.id },
    });
    const world = getMapWorld(map);
    // Four minutes of eight-bot combat per map: roam, fight, strafe, slide,
    // crouch and respawn, checking every body capsule after every tick.
    for (let tick = 0; tick < 60 * 240; tick += 1) {
      sim.step();
      sim.drainEvents();
      for (const player of sim.state.players) {
        if (!player.alive) continue;
        const hits = bodyOverlaps(world, player);
        assert.equal(
          hits.length, 0,
          `${map.id} tick ${sim.tick} ${player.id} overlaps at `
          + `${player.pos.x.toFixed(2)},${player.pos.y.toFixed(2)},${player.pos.z.toFixed(2)}`
          + ` crouch=${player.crouch}`,
        );
      }
    }
    const kos = sim.state.players.reduce((sum, player) => sum + player.kos, 0);
    assert.ok(kos > 0, `${map.id} bots actually fought (kos=${kos})`);
  }
});

test('the view for 8 players stays inside the size budget', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.players.length, 8);
  assert.equal(view.map, 'rooftops');
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view is ${bytes} bytes`);
  assert.ok(JSON.stringify(sim.state).length > 0);
});

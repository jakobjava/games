import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { groundHeightAt } from '../src/engine/world3d.js';
import blaster from '../games/blaster/game.js';
import { damageForShot } from '../games/blaster/weapons.js';
import { MAPS, getMapWorld, getMapNav } from '../games/blaster/maps/index.js';
import { findPath } from '../src/engine/nav3d.js';
import { palette } from '../src/gfx/palette.js';
import { handleBlasterEvent } from '../games/blaster/render/events.js';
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

test('maps have 12 spawns, 4 packs, jump pads and standable points', () => {
  assert.equal(MAPS.length, 3);
  for (const map of MAPS) {
    assert.equal(map.spawns.length, 12, map.id);
    assert.equal(map.healthPacks.length, 4, map.id);
    assert.ok(map.jumpPads.length >= 2 && map.jumpPads.length <= 3, map.id);
    const world = getMapWorld(map);
    for (const spawn of map.spawns) {
      const ground = groundHeightAt(world, spawn.x, spawn.z, spawn.y + 0.01);
      assert.ok(Math.abs(ground - spawn.y) < 1e-6, `${map.id} spawn ${spawn.x},${spawn.z}`);
    }
    for (const pack of map.healthPacks) {
      const ground = groundHeightAt(world, pack.x, pack.z, pack.y + 0.01);
      assert.ok(Math.abs(ground - pack.y) < 1e-6, `${map.id} pack ${pack.x},${pack.z}`);
    }
  }
});

test('maps have lane structure, ramps, theme props and bot paths', () => {
  const expectedProps = {
    rooftops: ['vent', 'ac', 'tank', 'railing'],
    'toy-factory': ['conveyor', 'press', 'crate', 'pipeRack', 'toyBlock', 'pipeRun', 'gear'],
    'frost-yard': ['fountain', 'snowdrift', 'hedgeCap', 'iceWall', 'pine', 'pond'],
  };
  for (const map of MAPS) {
    assert.ok(map.blocks.length >= 36, `${map.id} block count ${map.blocks.length}`);
    assert.ok(map.blocks.filter((block) => block.ramp).length >= 5, `${map.id} ramps`);
    const kinds = new Set((map.props || []).map((prop) => prop.kind));
    for (const kind of expectedProps[map.id]) {
      assert.ok(kinds.has(kind), `${map.id} missing prop kind ${kind}`);
    }
    // Bots navigate by the graph: every spawn must reach every health
    // pack and the first spawn, or packs and spawns sit off the lanes.
    const graph = getMapNav(map);
    assert.ok(graph.nodes.length >= 300, `${map.id} nav nodes ${graph.nodes.length}`);
    for (const spawn of map.spawns) {
      assert.ok(findPath(graph, spawn, map.spawns[0]), `${map.id} spawn path ${spawn.x},${spawn.z}`);
      for (const pack of map.healthPacks) {
        assert.ok(findPath(graph, spawn, pack), `${map.id} pack path ${spawn.x},${spawn.z} -> ${pack.x},${pack.z}`);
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

test('a health pack heals 50 and comes back after 20 seconds', () => {
  const sim = makeSim();
  const packPos = sim.state.packs[3];
  const player = place(sim, 0, { x: packPos.x, y: packPos.y, z: packPos.z });
  player.hp = 50;
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(player.hp, 100);
  assert.equal(sim.state.packs[3].active, false);
  assert.ok(events.some((event) => event.type === 'pickup'));
  runTicks(sim, 60 * 20 + 5, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }));
  assert.equal(sim.state.packs[3].active, true);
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

test('the view for 8 players stays inside the size budget', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.players.length, 8);
  assert.equal(view.map, 'rooftops');
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view is ${bytes} bytes`);
  assert.ok(JSON.stringify(sim.state).length > 0);
});

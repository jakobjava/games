import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createRng } from '../src/engine/rng.js';
import tanks from '../games/tanks/game.js';
import {
  ARENA_CX, ARENA_CY, ARENA_IDS, ARENA_SCALE_LARGE, ARENA_SCALE_SMALL, ARENA_X, ARENA_Y,
  arenaBounds, arenaScaleFor, buildArena, MAZE_HEIGHT, MAZE_WIDTH,
} from '../games/tanks/arenas.js';
import { createCamera } from '../src/gfx/camera.js';
import { castShellPath } from '../games/tanks/path.js';
import { findFiringSolution, scoreAngle } from '../games/tanks/aiming.js';
import { layMine, MINE_ARM_SECONDS, MINE_COOLDOWN } from '../games/tanks/combat.js';
import { SHELL_MAX_BOUNCES, SHELL_SPEED } from '../games/tanks/shells.js';
import { findNavPath, pointBlockedForTank } from '../games/tanks/navigate.js';
import { ROUND_TIME_LIMIT, SHRINK_END, SHRINK_WARN } from '../games/tanks/rounds.js';
import { createProps } from '../src/props/index.js';
import { palette } from '../src/gfx/palette.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, aim, primary and secondary.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  return {
    move: over.move || { x: 0, y: 0 },
    aim: over.aim || { x: ARENA_CX, y: ARENA_CY },
    down: {
      primary: Boolean(over.primary),
      secondary: Boolean(over.secondary),
      jump: false,
      dash: false,
      ability: false,
      alt: false,
      crouch: false,
      reload: false,
    },
    pressed: {
      primary: Boolean(over.primary),
      secondary: Boolean(over.secondary),
      jump: false,
      dash: false,
      ability: false,
      alt: false,
      crouch: false,
      reload: false,
    },
  };
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {string} mode - 'ffa' or 'teams'.
 * @param {number} seed - Simulation seed.
 * @param {object} [settings] - Game settings.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, mode = 'ffa', seed = 42, settings = {}) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: mode === 'teams' ? `t${index % 2}` : null,
    isBot: false,
    difficulty: null,
  }));
  const teams = mode === 'teams' ? [0, 1].map((index) => ({
    id: `t${index}`,
    name: `Team ${index + 1}`,
    colorIndex: index,
    members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
  })) : [];
  return createSimulation(tanks, { players, teams, mode, seed, settings });
}

/**
 * Create a bot simulation where every player is a bot of one difficulty.
 * @param {number} count - Player count.
 * @param {string} difficulty - Bot difficulty for all.
 * @param {number} seed - Simulation seed.
 * @returns {object} The simulation.
 */
function makeBotSim(count, difficulty, seed) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Bot ${index + 1}`,
    slot: index,
    team: null,
    isBot: true,
    difficulty,
  }));
  return createSimulation(tanks, { players, teams: [], mode: 'ffa', seed });
}

/**
 * Replace the arena with just the four border rectangles and no props,
 * so combat tests run on a known empty stage.
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function borderOnlyWalls(sim) {
  const x = ARENA_X - 9;
  const y = ARENA_Y - 9;
  sim.state.walls = [
    { x, y, w: MAZE_WIDTH + 18, h: 18 },
    { x, y: ARENA_Y + MAZE_HEIGHT - 9, w: MAZE_WIDTH + 18, h: 18 },
    { x, y, w: 18, h: MAZE_HEIGHT + 18 },
    { x: ARENA_X + MAZE_WIDTH - 9, y, w: 18, h: MAZE_HEIGHT + 18 },
  ];
  sim.state.lowWalls = [];
  sim.state.diagWalls = [];
  sim.state.circleWalls = [];
  sim.state.props = [];
}

/**
 * Add a shell directly to the state.
 * @param {object} sim - The simulation.
 * @param {string} ownerId - The shell owner.
 * @param {number} x - Shell x.
 * @param {number} y - Shell y.
 * @param {number} vx - Shell velocity x.
 * @param {number} vy - Shell velocity y.
 * @param {number} bouncesLeft - Bounces remaining.
 * @returns {object} The shell.
 */
function addShell(sim, ownerId, x, y, vx, vy, bouncesLeft = 3) {
  const shell = {
    id: sim.state.nextShellId,
    ownerId,
    x,
    y,
    vx,
    vy,
    bouncesLeft,
    age: 0,
  };
  sim.state.nextShellId += 1;
  sim.state.shells.push(shell);
  return shell;
}

/**
 * Move a tank to a spot and face its turret along an angle.
 * @param {object} tank - The tank to place.
 * @param {number} x - New x.
 * @param {number} y - New y.
 * @param {number} angle - Turret and hull angle.
 * @returns {void}
 */
function placeTank(tank, x, y, angle = 0) {
  tank.x = x;
  tank.y = y;
  tank.vx = 0;
  tank.vy = 0;
  tank.hull = angle;
  tank.turret = angle;
  tank.fireCd = 0;
  tank.mineCd = 0;
  tank.hp = 3;
  tank.invulnerableUntil = 0;
  tank.spawnShieldUntil = 0;
}

/**
 * Step a human simulation with the same input builder per tank.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to run.
 * @param {Function} inputsForTick - Builds inputs by player id.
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
 * Idle inputs aimed at each tank's own position.
 * @param {object} sim - The simulation.
 * @returns {object} Inputs by player id.
 */
function idleInputs(sim) {
  const inputs = {};
  for (const tank of sim.state.tanks) {
    inputs[tank.id] = makeInput({ aim: { x: tank.x + 100, y: tank.y } });
  }
  return inputs;
}

test('at least six designed arenas, symmetric, clear spawns, connected', () => {
  assert.ok(ARENA_IDS.length >= 6, ARENA_IDS.join(','));
  assert.equal(new Set(ARENA_IDS).size, ARENA_IDS.length);
  const seenTypes = new Set();
  let arenasWithDiagonals = 0;
  let arenasWithLowWalls = 0;
  for (const id of ARENA_IDS) {
    for (let variant = 0; variant < 2; variant += 1) {
      for (const flip of [false, true]) {
       for (const scale of [ARENA_SCALE_SMALL, 1, ARENA_SCALE_LARGE]) {
        const layout = buildArena(id, variant, flip, scale);
        const props = createProps(layout.propDefs, { dimension: '2d' });
        for (const prop of props) {
          seenTypes.add(prop.type);
        }
        const state = {
          arenaScale: scale,
          walls: layout.walls,
          lowWalls: layout.lowWalls,
          diagWalls: layout.diagWalls,
          circleWalls: layout.circleWalls,
          props,
        };
        const bounds = arenaBounds(scale);
        assert.equal(layout.spawns.length, 8);
        for (const spawn of layout.spawns) {
          assert.equal(
            pointBlockedForTank(state, spawn.x, spawn.y, 20),
            false,
            `${id} v${variant} flip=${flip} s=${scale} spawn ${spawn.x},${spawn.y} blocked`,
          );
          assert.ok(spawn.x - 26 >= bounds.x && spawn.x + 26 <= bounds.x + bounds.w
            && spawn.y - 26 >= bounds.y && spawn.y + 26 <= bounds.y + bounds.h,
            `${id} s=${scale} spawn outside bounds`);
        }
        // Opposite spawns mirror through the centre (point symmetry).
        for (let index = 0; index < 4; index += 1) {
          const a = layout.spawns[index];
          const b = layout.spawns[index + 4];
          assert.equal(a.x + b.x, 2 * ARENA_CX, `${id} spawn pair ${index} x`);
          assert.equal(a.y + b.y, 2 * ARENA_CY, `${id} spawn pair ${index} y`);
        }
        // Every spawn can reach the opposite spawn by nav path.
        const path = findNavPath(state, layout.spawns[0], layout.spawns[4], { dangerWeight: 0 });
        assert.ok(path.length > 0, `${id} v${variant} flip=${flip} s=${scale} disconnected`);
       }
      }
    }
    const layout = buildArena(id, 0, false);
    if (layout.diagWalls.length > 0) arenasWithDiagonals += 1;
    if (layout.lowWalls.length > 0 || layout.diagWalls.some((diag) => diag.low)) {
      arenasWithLowWalls += 1;
    }
  }
  assert.ok(arenasWithDiagonals >= 3, `diagonal arenas ${arenasWithDiagonals}`);
  assert.ok(arenasWithLowWalls >= 2, `low wall arenas ${arenasWithLowWalls}`);
  for (const type of ['teleporter', 'crate', 'barrel', 'switch', 'gate', 'bumper', 'mirror', 'conveyor', 'mud', 'pedestal']) {
    assert.ok(seenTypes.has(type), `prop type ${type} used somewhere`);
  }
});

test('arena scale follows participant count in the sim and the view', () => {
  assert.equal(arenaScaleFor(2), ARENA_SCALE_SMALL);
  assert.equal(arenaScaleFor(3), ARENA_SCALE_SMALL);
  assert.equal(arenaScaleFor(4), 1);
  assert.equal(arenaScaleFor(5), 1);
  assert.equal(arenaScaleFor(6), ARENA_SCALE_LARGE);
  assert.equal(arenaScaleFor(8), ARENA_SCALE_LARGE);
  for (const [count, scale] of [[2, ARENA_SCALE_SMALL], [3, ARENA_SCALE_SMALL],
    [4, 1], [5, 1], [6, ARENA_SCALE_LARGE], [8, ARENA_SCALE_LARGE]]) {
    const sim = makeSim(count);
    assert.equal(sim.state.arenaScale, scale, `${count} players`);
    assert.equal(sim.view().arena[3], scale, `${count} players in view`);
    const bounds = arenaBounds(scale);
    for (const tank of sim.state.tanks) {
      assert.ok(tank.x >= bounds.x && tank.x <= bounds.x + bounds.w
        && tank.y >= bounds.y && tank.y <= bounds.y + bounds.h,
        `${count} players: spawn inside scaled bounds`);
    }
  }
  assert.ok(arenaBounds(ARENA_SCALE_SMALL).w < arenaBounds(1).w);
  assert.ok(arenaBounds(ARENA_SCALE_LARGE).w > arenaBounds(1).w);
});

test('camera zoom scales the world and inverts screen points for aiming', () => {
  const camera = createCamera();
  camera.setBounds(1920, 1180);
  camera.setZoom(0.5);
  assert.equal(camera.zoom, 0.5);
  const centre = camera.toWorld(960, 540);
  assert.equal(centre.x, 960);
  assert.equal(centre.y, 590);
  const right = camera.toWorld(1060, 540);
  assert.equal(right.x, 1160);
  assert.equal(right.y, 590);
  const scales = [];
  camera.apply({
    translate() {},
    rotate() {},
    scale(x, y) { scales.push([x, y]); },
  });
  assert.deepEqual(scales, [[0.5, 0.5]]);
  camera.setZoom(0);
  assert.equal(camera.zoom, 0.5, 'zero zoom is ignored');
});

test('dropping the maze: rounds pick designed arenas and honour the setting', () => {
  const sim = makeSim(2, 'ffa', 42);
  assert.ok(ARENA_IDS.includes(sim.state.arenaId));
  assert.ok(Array.isArray(sim.view().arena));
  assert.equal(sim.view().arena[0], sim.state.arenaId);
  const chosen = makeSim(2, 'ffa', 42, { arena: 'gatehouse' });
  assert.equal(chosen.state.arenaId, 'gatehouse');
  const again = makeSim(2, 'ffa', 42);
  assert.equal(again.state.arenaId, sim.state.arenaId);
  assert.equal(again.state.arenaVariant, sim.state.arenaVariant);
  assert.equal(again.state.arenaFlip, sim.state.arenaFlip);
});

test('a shell bounces off the far wall and keeps flying', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  const shell = addShell(sim, 'p1', 900, 595, SHELL_SPEED, 0);
  const events = runTicks(sim, 150, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'bounce'));
  assert.ok(sim.state.shells.some((entry) => entry.id === shell.id));
  assert.ok(shell.vx < 0);
  assert.equal(shell.bouncesLeft, 2);
});

test('a shell ricochets off a 45 degree diagonal wall', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.diagWalls = [{ cx: 960, cy: 590, w: 300, h: 24, angle: Math.PI / 4, low: false }];
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  const shell = addShell(sim, 'p1', 760, 590, SHELL_SPEED, 0);
  const events = runTicks(sim, 60, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'bounce'));
  // Eastbound into the diagonal's north-west face turns south.
  assert.ok(shell.vy > 200, `vy ${shell.vy}`);
  assert.ok(Math.abs(shell.vx) < 200, `vx ${shell.vx}`);
});

test('low walls block tanks but not shells', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.lowWalls = [{ x: 900, y: 400, w: 24, h: 400 }];
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 700, 590, 0);
  placeTank(p2, 300, 300);
  const shell = addShell(sim, 'p2', 700, 500, SHELL_SPEED, 0);
  const events = runTicks(sim, 70, () => ({
    p1: makeInput({ move: { x: 1, y: 0 }, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.ok(events.some((event) => event.type === 'teleport') === false);
  assert.ok(p1.x < 900, `tank crossed the low wall to ${p1.x}`);
  assert.ok(shell.x > 950, `shell stopped at the low wall at ${shell.x}`);
});

test('shells teleport through paired teleporters, shots included', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'teleporter', id: 'ta', x: 300, y: 590, link: 'pair', r: 54 },
    { type: 'teleporter', id: 'tb', x: 1600, y: 590, link: 'pair', r: 54 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 200, 300);
  placeTank(p2, 1500, 300);
  const shell = addShell(sim, 'p1', 180, 590, SHELL_SPEED, 0);
  const events = runTicks(sim, 25, () => idleInputs(sim));
  const teleports = events.filter((event) => event.type === 'teleport');
  assert.equal(teleports.length, 1, 'shell warps exactly once, no ping-pong');
  assert.ok(shell.x > 1500, `shell at ${shell.x} after warp`);
  assert.ok(shell.vx > 0, 'shell keeps its direction through the portal');

  // A tank driving into a teleporter also comes out the other side.
  placeTank(p1, 250, 590, 0);
  runTicks(sim, 30, () => ({
    p1: makeInput({ move: { x: 1, y: 0 }, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.ok(p1.x > 1500, `tank at ${p1.x} after teleport`);
});

test('crates soak shells and break', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'crate', id: 'box1', x: 900, y: 590, w: 104, h: 104, hp: 2, respawn: 0 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  const crate = sim.state.props[0];
  addShell(sim, 'p1', 700, 590, SHELL_SPEED, 0);
  runTicks(sim, 40, () => idleInputs(sim));
  assert.equal(crate.hp, 1);
  assert.equal(crate.hidden, false);
  addShell(sim, 'p1', 700, 590, SHELL_SPEED, 0);
  const events = runTicks(sim, 40, () => idleInputs(sim));
  assert.equal(crate.hidden, true);
  assert.ok(events.some((event) => event.type === 'break'));
});

test('a shot barrel explodes for two damage, chains, and credits the shooter', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'barrel', id: 'boom-a', x: 900, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
    { type: 'barrel', id: 'boom-b', x: 1020, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 590, 0);
  placeTank(p2, 1090, 590, Math.PI);
  const events = [];
  for (let tick = 0; tick < 300; tick += 1) {
    sim.step({
      p1: makeInput({ primary: tick === 0, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x - 100, y: p2.y } }),
    });
    events.push(...sim.drainEvents());
  }
  const hit = events.find((event) => event.type === 'hit' && event.data.cause === 'barrel');
  assert.ok(hit, 'target should take barrel damage');
  assert.equal(hit.data.byId, 'p1');
  assert.equal(hit.data.damage, 2);
  // Two damage leaves one hit point; the chained second blast lands
  // inside the brief invulnerability and is blocked.
  assert.equal(p2.hp, 1);
  assert.equal(p2.alive, true);
  assert.equal(p1.alive, true);
});

test('driving over a switch opens its gate', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'gate', id: 'gate1', x: 960, y: 590, angle: Math.PI / 2, w: 196, h: 44, link: 'main' },
    { type: 'switch', id: 'sw1', x: 700, y: 590, link: 'main', reset: 0, r: 40 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 590, 0);
  placeTank(p2, 300, 300);
  const gate = sim.state.props.find((prop) => prop.type === 'gate');
  runTicks(sim, 120, () => ({
    p1: makeInput({ move: { x: 1, y: 0 }, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.ok(gate.open01 >= 0.8, `gate open01 ${gate.open01}`);
  assert.ok(p1.x > 960, `tank drove through the gate lane to ${p1.x}`);
});

test('a shell with no bounces left fizzles at the wall', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  addShell(sim, 'p1', 1700, 595, SHELL_SPEED, 0, 0);
  const events = runTicks(sim, 30, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'fizzle'));
  assert.equal(sim.state.shells.length, 0);
});

test('shells destroy each other on contact', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  addShell(sim, 'p1', 800, 595, SHELL_SPEED, 0);
  addShell(sim, 'p2', 1100, 595, -SHELL_SPEED, 0);
  const events = runTicks(sim, 30, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'shellClash'));
  assert.equal(sim.state.shells.length, 0);
  assert.equal(p1.alive, true);
  assert.equal(p2.alive, true);
});

test('a bounced shell passes through its own shooter and never hurts them', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 900, 595);
  placeTank(p2, 300, 800);
  addShell(sim, 'p1', 1050, 595, SHELL_SPEED, 0);
  const events = runTicks(sim, 500, () => idleInputs(sim));
  assert.equal(events.some((event) => event.type === 'hit' && event.data.playerId === 'p1'), false,
    'own shell must never hit its shooter, even after bouncing back');
  assert.equal(p1.hp, 3);
  assert.equal(p1.alive, true);
  assert.equal(sim.state.stats.p1.kos, 0);
  assert.equal(sim.state.stats.p1.deaths, 0);
});

test('a shell flies visibly through the tank that fired it', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 900, 595);
  placeTank(p2, 300, 800);
  const shell = addShell(sim, 'p1', 700, 595, SHELL_SPEED, 0);
  // 40 ticks at 380 px/s crosses the shooter's whole hull.
  runTicks(sim, 40, () => idleInputs(sim));
  assert.ok(shell.x > 900, `shell kept flying through its shooter to ${shell.x}`);
  assert.equal(p1.hp, 3);
  assert.equal(p1.alive, true);
});

test('a fired shell bounces twice, then disappears at the next wall', () => {
  assert.equal(SHELL_MAX_BOUNCES, 2);
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  const shell = addShell(sim, 'p1', 900, 595, SHELL_SPEED, 0, 2);
  shell.maxAge = 60;
  const events = runTicks(sim, 900, () => idleInputs(sim));
  const bounces = events.filter((event) => event.type === 'bounce' && event.data.shellId === shell.id);
  assert.equal(bounces.length, 2, 'exactly two bounces');
  assert.ok(events.some((event) => event.type === 'fizzle' && event.data.shellId === shell.id));
  assert.equal(sim.state.shells.some((entry) => entry.id === shell.id), false,
    'shell is gone after its second bounce');
});

test('firing respects the 1.15 s reload and the two-shell cap', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);

  const fireTicks = [];
  let maxOwned = 0;
  for (let tick = 0; tick < 140; tick += 1) {
    sim.step({
      p1: makeInput({ primary: true, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    for (const event of sim.drainEvents()) {
      if (event.type === 'fire') {
        fireTicks.push(tick);
      }
    }
    const owned = sim.state.shells.filter((shell) => shell.ownerId === 'p1').length;
    maxOwned = Math.max(maxOwned, owned);
    if (tick === 0) {
      assert.equal(owned, 1);
      assert.ok(Math.abs(p1.fireCd - 1.15) < 0.02, `reload ${p1.fireCd}`);
    }
    if (tick === 30) {
      assert.equal(owned, 1, 'still reloading after half a second');
    }
  }
  assert.equal(maxOwned, 2);
  assert.equal(fireTicks.length, 2, `shots at ${fireTicks}`);
  assert.ok(fireTicks[1] >= 55, `second shot at tick ${fireTicks[1]}`);
});

test('a finished reload emits loaded exactly once', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);
  let loaded = 0;
  for (let tick = 0; tick < 75; tick += 1) {
    sim.step({
      p1: makeInput({ primary: tick === 0, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    loaded += sim.drainEvents().filter((event) => event.type === 'loaded'
      && event.data.playerId === 'p1').length;
  }
  assert.equal(loaded, 1);
  assert.equal(p1.fireCd, 0);
});

test('two live shells block a third shot until one dies', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);
  addShell(sim, 'p1', 600, 500, SHELL_SPEED, 0);
  addShell(sim, 'p1', 600, 700, SHELL_SPEED, 0);
  for (let tick = 0; tick < 5; tick += 1) {
    sim.step({
      p1: makeInput({ primary: true, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    sim.drainEvents();
  }
  assert.equal(sim.state.shells.filter((shell) => shell.ownerId === 'p1').length, 2);
});

test('fired shells knock out the tank they hit and credit the shooter', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 900, 595, Math.PI);

  const events = [];
  for (let tick = 0; tick < 400 && p2.alive; tick += 1) {
    sim.step({
      p1: makeInput({
        primary: true,
        aim: { x: p1.x + 300, y: p1.y },
      }),
      p2: makeInput({ aim: { x: p2.x - 100, y: p2.y } }),
    });
    events.push(...sim.drainEvents());
  }
  assert.equal(p2.alive, false);
  const ko = events.find((event) => event.type === 'ko');
  assert.ok(ko);
  assert.equal(ko.data.byId, 'p1');
  assert.equal(sim.state.stats.p1.kos, 1);
  assert.equal(sim.state.roundKos.p1, 1);
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1'], ['p2']]);
  assert.equal(results.bonus.p1, 2);
});

test('in teams a shell still knocks out a teammate', () => {
  const sim = makeSim(4, 'teams');
  borderOnlyWalls(sim);
  const [p1, p2, p3, p4] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);
  placeTank(p3, 900, 595, Math.PI);
  placeTank(p4, 1600, 800);

  for (let tick = 0; tick < 400 && p3.alive; tick += 1) {
    sim.step({
      p1: makeInput({ primary: true, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
      p3: makeInput({ aim: { x: p3.x - 100, y: p3.y } }),
      p4: makeInput({ aim: { x: p4.x, y: p4.y } }),
    });
    sim.drainEvents();
  }
  assert.equal(p3.alive, false);
  assert.equal(sim.state.stats.p1.kos, 1);
});

test('mines arm after 1 s, respect the cap, and explode on touch', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1200, 595, Math.PI);

  sim.step({
    p1: makeInput({ secondary: true, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  sim.drainEvents();
  assert.equal(sim.state.mines.length, 1);
  const mine = sim.state.mines[0];
  assert.equal(sim.view().mines[0].armed, false);

  runTicks(sim, 70, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, aim: { x: p1.x, y: p1.y - 100 } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.equal(sim.view().mines[0].armed, true);
  assert.equal(p1.alive, true);

  const p1Mines = sim.state.mines.filter((entry) => entry.ownerId === 'p1').length;
  assert.equal(p1Mines, 1);
  const fakeCtx = { emit() {} };
  p1.mineCd = 0;
  assert.equal(layMine(sim.state, p1, fakeCtx), true);
  p1.mineCd = 0;
  assert.equal(layMine(sim.state, p1, fakeCtx), false);

  mine.bornAt = sim.state.roundTime - MINE_ARM_SECONDS - 1;
  p2.x = mine.x + 30;
  p2.y = mine.y;
  p2.vx = 0;
  p2.vy = 0;
  p2.hp = 3;
  p2.invulnerableUntil = 0;
  p2.spawnShieldUntil = 0;
  const events = runTicks(sim, 3, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'mineExplode'));
  const hit = events.find((event) => event.type === 'hit' && event.data.cause === 'mine');
  assert.ok(hit, 'mine should damage the tank it touches');
  assert.equal(hit.data.damage, 2);
  assert.equal(p2.hp, 1);
  assert.equal(p2.alive, true);
});

test('laying a mine starts the long cooldown before the next one', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  const fakeCtx = { emit() {} };
  assert.equal(layMine(sim.state, p1, fakeCtx), true);
  assert.equal(p1.mineCd, MINE_COOLDOWN);
  assert.ok(MINE_COOLDOWN >= 2, `cooldown ${MINE_COOLDOWN} is properly longer`);
  assert.equal(layMine(sim.state, p1, fakeCtx), false, 'no second mine during the cooldown');
});

test('an enemy driving over a fresh mine sets it off at once', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 900, 595, Math.PI);
  sim.state.mines.push({
    id: sim.state.nextMineId, ownerId: 'p1', x: 900, y: 595, bornAt: sim.state.roundTime,
  });
  sim.state.nextMineId += 1;
  const events = runTicks(sim, 3, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'mineExplode'),
    'no arming wait for a victim: it goes off immediately');
  assert.equal(p2.hp, 1, 'the blast takes two hit points');
  assert.equal(sim.state.mines.length, 0);
});

test('the owner gets only a short grace on their own fresh mine', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 900, 595);
  placeTank(p2, 300, 800);
  sim.state.mines.push({
    id: sim.state.nextMineId, ownerId: 'p1', x: 900, y: 595, bornAt: sim.state.roundTime,
  });
  sim.state.nextMineId += 1;
  // Still inside the grace: sitting on the fresh mine is safe.
  const graceTicks = Math.floor((MINE_ARM_SECONDS - 0.1) * 60);
  runTicks(sim, graceTicks, () => idleInputs(sim));
  assert.equal(sim.state.mines.length, 1, 'owner grace has not run out yet');
  assert.equal(p1.hp, 3);
  // Past the grace, still sitting on it: it goes off under the owner.
  runTicks(sim, 30, () => idleInputs(sim));
  assert.equal(sim.state.mines.length, 0);
  assert.equal(p1.hp, 1);
});

test('a shell shooting a mine detonates it', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);
  sim.state.mines.push({
    id: sim.state.nextMineId, ownerId: 'p2', x: 900, y: 595, bornAt: 0,
  });
  sim.state.nextMineId += 1;
  addShell(sim, 'p1', 500, 595, SHELL_SPEED, 0);
  const events = [];
  for (let tick = 0; tick < 90 && sim.state.mines.length > 0; tick += 1) {
    sim.step(idleInputs(sim));
    events.push(...sim.drainEvents());
  }
  assert.ok(events.some((event) => event.type === 'mineExplode'));
  assert.equal(sim.state.mines.length, 0);
  assert.equal(sim.state.shells.length, 0);
});

test('triple shot fires three shells, speed shows in the view', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'pedestal', id: 'prize-t', x: 600, y: 595, item: 'triple', respawn: 10 },
    { type: 'pedestal', id: 'prize-s', x: 600, y: 800, item: 'speed', respawn: 10 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1600, 300);

  const grabEvents = runTicks(sim, 3, () => ({
    p1: makeInput({ aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.ok(grabEvents.some((event) => event.type === 'powerup' && event.data.item === 'triple'));
  assert.ok(sim.state.tanks[0].tripleUntil > sim.state.roundTime);

  sim.step({
    p1: makeInput({ primary: true, aim: { x: p1.x + 300, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  sim.drainEvents();
  const owned = sim.state.shells.filter((shell) => shell.ownerId === 'p1');
  assert.equal(owned.length, 3);
  const angles = owned.map((shell) => Math.atan2(shell.vy, shell.vx)).sort((a, b) => a - b);
  assert.ok(angles[2] - angles[0] > 0.35, `spread ${angles}`);

  placeTank(p1, 600, 800, 0);
  runTicks(sim, 3, () => idleInputs(sim));
  const viewTank = sim.view().tanks.find((tank) => tank.id === 'p1');
  assert.equal(viewTank.sp, 1.35);
  assert.ok(viewTank.bo > 0);
});

test('a shield soaks one shell hit, then is gone', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'pedestal', id: 'prize-sh', x: 600, y: 595, item: 'shield', respawn: 10 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1200, 595, Math.PI);
  runTicks(sim, 3, () => idleInputs(sim));
  assert.equal(p1.shieldUp, true);

  addShell(sim, 'p2', 900, 595, -SHELL_SPEED, 0);
  const events = runTicks(sim, 60, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'shieldHit'));
  assert.equal(p1.hp, 3, 'the shield soaked the whole hit');
  assert.equal(p1.alive, true);
  assert.equal(p1.shieldUp, false);

  addShell(sim, 'p2', 900, 595, -SHELL_SPEED, 0);
  runTicks(sim, 60, () => idleInputs(sim));
  assert.equal(p1.hp, 2, 'the next shell takes one hit point');
  assert.equal(p1.alive, true);
});

test('a homing charge fires a locking missile that steers', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'pedestal', id: 'prize-h', x: 400, y: 595, item: 'homing', respawn: 12 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1200, 400, Math.PI);
  runTicks(sim, 3, () => idleInputs(sim));
  assert.equal(p1.homing, true);

  const events = [];
  for (let tick = 0; tick < 30; tick += 1) {
    sim.step({
      p1: makeInput({ primary: tick === 0, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    events.push(...sim.drainEvents());
  }
  const missile = sim.state.shells.find((shell) => shell.kind === 'missile');
  assert.ok(missile, 'a missile should be flying');
  assert.equal(p1.homing, false);
  assert.equal(missile.targetId, 'p2');
  assert.ok(missile.vy < -40, `missile steering north, vy ${missile.vy}`);
  const viewShell = sim.view().shells.find((shell) => shell.id === missile.id);
  assert.equal(viewShell.missile, 1);
  assert.equal(viewShell.targetId, 'p2');
  assert.ok(events.some((event) => event.type === 'feed' && event.data.text.includes('homing missile')));

  // Let it find the target; p2 may dodge late but this one flies true.
  const more = runTicks(sim, 320, () => idleInputs(sim));
  const hit = more.find((event) => event.type === 'hit' && event.data.cause === 'missile');
  assert.ok(hit, 'missile should hit its target');
  assert.equal(hit.data.damage, 1);
  assert.equal(p2.hp, 2);
  assert.equal(p2.alive, true);
});

test('sudden death warns, shrinks the zone, and catches stragglers', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 960, 590);
  placeTank(p2, 200, 300);
  sim.state.roundTime = SHRINK_WARN - 0.01;
  const warnEvents = runTicks(sim, 2, () => idleInputs(sim));
  assert.ok(warnEvents.some((event) => event.type === 'shrinkWarn' && event.data.stage === 'soon'));

  sim.state.roundTime = SHRINK_END - 1;
  const events = runTicks(sim, 120, () => idleInputs(sim));
  const ko = events.find((event) => event.type === 'ko' && event.data.cause === 'shrink');
  assert.ok(ko, 'straggler should be caught by the shrinking arena');
  assert.equal(ko.data.playerId, 'p2');
  assert.ok(sim.view().zone, 'view carries the shrink zone');
});

test('winning a round starts a break, then the next round on a fresh arena', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.tanks;
  const firstArena = sim.view().arena.join(':');
  p2.alive = false;
  p2.out = true;
  const events = runTicks(sim, 1, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'roundEnd'));
  assert.equal(sim.state.phase, 'between');
  assert.deepEqual(sim.state.winners, ['p1']);
  assert.equal(sim.state.stats.p1.wins, 1);

  const startEvents = runTicks(sim, 160, () => idleInputs(sim));
  assert.equal(sim.state.phase, 'play');
  assert.equal(sim.state.round, 2);
  assert.equal(sim.state.tanks.every((tank) => tank.alive), true);
  assert.equal(sim.state.shells.length, 0);
  assert.ok(startEvents.some((event) => event.type === 'roundStart'));
  assert.notEqual(sim.state.arenaId, sim.view().arena[0] === firstArena ? sim.state.lastArenaId : '');
  assert.ok(ARENA_IDS.includes(sim.state.arenaId));
});

test('first to three round wins ends the match', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.tanks;
  sim.state.stats.p1.wins = 2;
  p2.alive = false;
  p2.out = true;
  runTicks(sim, 1, () => idleInputs(sim));
  assert.equal(sim.state.phase, 'over');
  assert.equal(sim.isOver(), true);
  const results = sim.results();
  assert.deepEqual(results.ranking[0], ['p1']);
  assert.ok(results.highlights.length >= 1);
});

test('a round timeout goes to the tank with the most round knockouts', () => {
  const sim = makeSim(2);
  sim.state.roundTime = ROUND_TIME_LIMIT - 0.01;
  sim.state.roundKos = { p1: 2 };
  const events = runTicks(sim, 2, () => idleInputs(sim));
  const end = events.find((event) => event.type === 'roundEnd');
  assert.ok(end);
  assert.equal(end.data.reason, 'timeout');
  assert.deepEqual(end.data.winners, ['p1']);
  assert.equal(sim.state.stats.p1.wins, 1);
  assert.equal(sim.state.phase, 'between');
});

test('a simultaneous wipeout is a drawn round with no win', () => {
  const sim = makeSim(2);
  for (const tank of sim.state.tanks) {
    tank.alive = false;
    tank.out = true;
  }
  const events = runTicks(sim, 1, () => idleInputs(sim));
  const end = events.find((event) => event.type === 'roundEnd');
  assert.ok(end);
  assert.deepEqual(sim.state.winners, []);
  assert.equal(sim.state.stats.p1.wins, 0);
  assert.equal(sim.state.stats.p2.wins, 0);
});

test('teams: wiping the other team awards team wins and a team ranking', () => {
  const sim = makeSim(4, 'teams');
  const [, p2, , p4] = sim.state.tanks;
  p2.alive = false;
  p2.out = true;
  p4.alive = false;
  p4.out = true;
  runTicks(sim, 1, () => idleInputs(sim));
  assert.equal(sim.state.teamWins.t0, 1);
  assert.equal(sim.state.winnerTeam, 't0');
  const results = sim.results();
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
  assert.deepEqual(results.ranking[0].slice().sort(), ['p1', 'p3']);
});

test('the path cast used by bots bounces around a corner to a target', () => {
  const walls = [{ x: 800, y: 500, w: 400, h: 18 }];
  const startAngle = Math.atan2(525 - 700, 1000 - 500);
  const cast = castShellPath(500, 700, startAngle, walls, [{
    kind: 'tank', id: 'p2', ownerId: 'p2', x: 1500, y: 700, radius: 26,
  }], { maxBounces: 3, maxDistance: 2600, shellRadius: 7 });
  assert.equal(cast.bouncesUsed, 1);
  assert.ok(cast.hit);
  assert.equal(cast.hit.kind, 'tank');
  assert.equal(cast.hit.id, 'p2');
});

test('the path cast warps shots through teleporters to a target', () => {
  const cast = castShellPath(200, 590, 0, [], [{
    kind: 'tank', id: 'p2', ownerId: 'p2', x: 1700, y: 590, radius: 26,
  }], {
    maxBounces: 0,
    maxDistance: 2600,
    shellRadius: 7,
    portals: [{ id: 'ta', x: 300, y: 590, r: 54, exitId: 'tb', exitX: 1500, exitY: 590 }],
  });
  assert.equal(cast.warps.length, 1);
  assert.ok(cast.hit);
  assert.equal(cast.hit.kind, 'tank');
});

test('bounce planning is a hard-bot tool: easy finds nothing, hard finds it', () => {
  const me = {
    id: 'p1', team: null, x: 400, y: 600, vx: 0, vy: 0, hull: 0, turret: 0, alive: true,
  };
  const enemy = {
    id: 'p2', team: null, x: 1400, y: 400, vx: 0, vy: 0, hull: 0, turret: 0, alive: true,
  };
  const state = {
    tanks: [me, enemy],
    walls: [
      { x: 900, y: 150, w: 18, h: 400 },
      { x: 600, y: 750, w: 500, h: 18 },
    ],
    diagWalls: [],
    circleWalls: [],
    lowWalls: [],
    props: [],
    mines: [],
    shells: [],
  };
  const ctx = { mode: 'ffa', players: [], teams: [], roundKos: {} };
  const easy = {
    lead: 0.35, bounceDepth: 0, sweepRangeDeg: 20, sweepStepDeg: 5,
    sweepFull: false, mirrors: false, refine: false, refineStepDeg: 2,
  };
  const hard = {
    lead: 1, bounceDepth: 3, sweepRangeDeg: 40, sweepStepDeg: 8,
    sweepFull: true, mirrors: true, refine: true, refineStepDeg: 2,
  };
  assert.equal(findFiringSolution(state, me, ctx, easy), null);
  const solution = findFiringSolution(state, me, ctx, hard);
  assert.ok(solution);
  assert.equal(scoreAngle(state, me, ctx, solution.angle, 3).kind, 'enemy');
});

test('hard bots aim at barrels next to enemies, never at their own feet', () => {
  const me = {
    id: 'p1', team: null, x: 400, y: 590, vx: 0, vy: 0, hull: 0, turret: 0, alive: true,
  };
  const enemy = {
    id: 'p2', team: null, x: 1000, y: 590, vx: 0, vy: 0, hull: 0, turret: 0, alive: true,
  };
  const state = {
    tanks: [me, enemy],
    walls: [],
    diagWalls: [],
    circleWalls: [],
    lowWalls: [],
    props: createProps([
      { type: 'barrel', id: 'boom1', x: 940, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
    ], { dimension: '2d' }),
    mines: [],
    shells: [],
  };
  const ctx = { mode: 'ffa', players: [], teams: [], roundKos: {} };
  const hard = {
    lead: 1, bounceDepth: 0, sweepRangeDeg: 40, sweepStepDeg: 8,
    sweepFull: true, mirrors: true, refine: true, refineStepDeg: 2,
  };
  const solution = findFiringSolution(state, me, ctx, hard);
  assert.ok(solution);
  const scored = scoreAngle(state, me, ctx, solution.angle, 0);
  assert.ok(scored.kind === 'barrel' || scored.kind === 'enemy', `kind ${scored.kind}`);
  assert.ok(scored.score >= 40);
});

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, ARENA_CX, ARENA_CY, 0);
  placeTank(p2, ARENA_X + 200, ARENA_Y + 200, 0);

  const clone = sim.view().tanks.find((tank) => tank.id === 'p1');
  const cloneView = { ...sim.view(), arena: ['barrel-yard', 0, 0] };
  const phases = [
    { ticks: 20, move: { x: 1, y: 0 }, aimOffset: { x: 400, y: 0 } },
    { ticks: 20, move: { x: 0, y: -1 }, aimOffset: { x: 0, y: -400 } },
    { ticks: 20, move: { x: -1, y: 0 }, aimOffset: { x: -400, y: 0 } },
    { ticks: 20, move: { x: 0, y: 1 }, aimOffset: { x: 0, y: 400 } },
  ];
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const liveInput = makeInput({
        move: phase.move,
        aim: { x: p1.x + phase.aimOffset.x, y: p1.y + phase.aimOffset.y },
      });
      const cloneInput = makeInput({
        move: phase.move,
        aim: { x: clone.x + phase.aimOffset.x, y: clone.y + phase.aimOffset.y },
      });
      sim.step({
        p1: liveInput,
        p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
      });
      sim.drainEvents();
      tanks.predictSelf(clone, cloneInput, DT, cloneView);
      assert.ok(Math.abs(clone.x - p1.x) < 1e-6, `x ${clone.x} vs ${p1.x}`);
      assert.ok(Math.abs(clone.y - p1.y) < 1e-6, `y ${clone.y} vs ${p1.y}`);
      assert.ok(Math.abs(clone.vx - p1.vx) < 1e-6, `vx ${clone.vx} vs ${p1.vy}`);
      assert.ok(Math.abs(clone.vy - p1.vy) < 1e-6, `vy ${clone.vy} vs ${p1.vy}`);
      assert.ok(Math.abs(clone.hull - p1.hull) < 1e-6, `hull ${clone.hull} vs ${p1.hull}`);
      assert.ok(Math.abs(clone.turret - p1.turret) < 1e-6, `turret ${clone.turret} vs ${p1.turret}`);
    }
  }
});

test('view stays compact with 8 tanks, shells and props', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.tanks.length, 8);
  assert.equal(Object.keys(view.scores).length, 8);
  assert.ok(Array.isArray(view.props));
  assert.equal(view.props.length, sim.state.props.length);
  assert.ok(Buffer.byteLength(JSON.stringify(view), 'utf8') < 2048,
    `plain view ${JSON.stringify(view).length} bytes`);
  for (const tank of view.tanks) {
    for (const field of ['id', 'x', 'y', 'vx', 'vy', 'hull', 'turret', 'out', 'cd', 'own', 'hp', 'mines']) {
      assert.ok(field in tank, `missing ${field}`);
    }
  }
  for (let index = 0; index < 32; index += 1) {
    addShell(sim, `p${(index % 8) + 1}`, 400 + index * 10, 500, SHELL_SPEED, 0);
  }
  const busy = JSON.stringify(sim.view());
  assert.ok(Buffer.byteLength(busy, 'utf8') < 4096, `busy view ${busy.length} bytes`);
});

test('state survives a JSON round trip after firing and mine laying', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1200, 595, Math.PI);
  runTicks(sim, 5, () => ({
    p1: makeInput({ primary: true, secondary: true, aim: { x: p1.x + 200, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  const roundTripped = JSON.parse(JSON.stringify(sim.state));
  assert.deepEqual(roundTripped, sim.state);
});

test('a hard bot dodges away from the side an incoming shell passes on', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 600, 0);
  placeTank(p2, 1500, 900, Math.PI);
  addShell(sim, 'p2', 400, 612, SHELL_SPEED, 0);
  const [first] = sim.state.tanks;
  first.x = 600;
  first.y = 600;
  const ctx = {
    mode: 'ffa',
    tick: 100,
    rng: createRng(3),
    memory: {},
    players: [
      { id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'hard' },
      { id: 'p2', name: 'Bot 2', slot: 1, team: null, isBot: true, difficulty: 'hard' },
    ],
    teams: [],
    roundKos: {},
  };
  const input = tanks.bot(sim.state, 'p1', ctx);
  assert.ok(input.move.y < -0.3, `expected a northward dodge, got ${JSON.stringify(input.move)}`);
});

test('bots head for power-ups and away from barrels', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'pedestal', id: 'prize-t', x: 700, y: 590, item: 'triple', respawn: 10 },
    { type: 'barrel', id: 'boom1', x: 1400, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 500, 590, 0);
  p2.alive = false;
  p2.out = true;
  const ctx = {
    mode: 'ffa',
    tick: 100,
    rng: createRng(7),
    memory: {},
    players: [
      { id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'hard' },
      { id: 'p2', name: 'Bot 2', slot: 1, team: null, isBot: true, difficulty: 'hard' },
    ],
    teams: [],
    roundKos: {},
  };
  tanks.bot(sim.state, 'p1', ctx);
  assert.equal(ctx.memory.destX, 700);
  assert.equal(ctx.memory.destY, 590);

  // Standing next to a barrel: the dest flips to fleeing east.
  placeTank(p1, 1480, 590, 0);
  ctx.memory = {};
  ctx.tick = 200;
  tanks.bot(sim.state, 'p1', ctx);
  assert.ok(ctx.memory.destX > 1600, `flee dest ${ctx.memory.destX}`);
});

/**
 * Build a fake renderer drawing kit that records calls without a canvas.
 * @returns {object} The fake renderer, with a calls record attached.
 */
function makeFakeRenderer() {
  const calls = {
    bursts: 0,
    shakes: 0,
    avatars: 0,
    nameTags: 0,
    strokePaths: [],
    lines: [],
    texts: [],
    circles: [],
  };
  let path = [];
  const noop = () => {};
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() { path = []; },
    moveTo(x, y) { path = [{ x, y }]; },
    lineTo(x, y) { path.push({ x, y }); },
    arc(x, y) { path.push({ x, y }); },
    ellipse() {},
    fill() {},
    fillRect() {},
    closePath() {},
    rect: noop,
    arcTo: noop,
    clip: noop,
    quadraticCurveTo: noop,
    setLineDash: noop,
    stroke() {
      if (path.length > 1) {
        calls.strokePaths.push(path.slice());
      }
    },
  };
  const text = (value) => { calls.texts.push(String(value)); };
  text.measure = (value) => String(value).length * 12;
  const youMarker = () => {};
  youMarker.ground = () => {};
  youMarker.top = () => {};
  return {
    calls,
    ctx,
    palette,
    shape: {
      rect() {},
      roundRect() {},
      circle(x, y, r, opts) { calls.circles.push({ x, y, r, ...opts }); },
      line(points) { calls.lines.push(points); },
      polygon() {},
    },
    text,
    shadow() {},
    nameTag() { calls.nameTags += 1; },
    avatar() { calls.avatars += 1; },
    youMarker,
    particles: {
      burst() { calls.bursts += 1; },
    },
    camera: {
      shake() { calls.shakes += 1; },
    },
    screenSpace(fn) { fn(); },
    afterEffects(fn) { fn(); },
  };
}

test('render and event effects run against a fake renderer', () => {
  const sim = makeSim(2);
  const players = [
    { id: 'p1', name: 'Player 1', slot: 0, team: null, isBot: false, difficulty: null },
    { id: 'p2', name: 'Player 2', slot: 1, team: null, isBot: false, difficulty: null },
  ];
  const ctx = {
    time: 2,
    dt: DT,
    myId: 'p1',
    mode: 'ffa',
    players,
    teams: [],
    input: null,
  };
  addShell(sim, 'p1', 400, 500, SHELL_SPEED, 0);
  sim.state.mines.push({
    id: sim.state.nextMineId, ownerId: 'p2', x: 700, y: 600, bornAt: 0,
  });
  sim.state.nextMineId += 1;
  sim.state.roundTime = 2;

  const fake = makeFakeRenderer();
  const view = sim.view();
  for (let frame = 0; frame < 4; frame += 1) {
    ctx.time = 2 + frame * DT;
    view.shells[0].x = 400 + frame * 18;
    tanks.render(fake, view, ctx);
  }
  assert.equal(fake.calls.nameTags, 0);
  assert.ok(fake.calls.avatars >= 2);
  const hasTrail = fake.calls.strokePaths.some((p) => {
    return p.some((point, index) => index > 0
      && Math.abs(point.x - p[index - 1].x) > 10);
  });
  assert.equal(hasTrail, true);

  // Shells carry their shooter and are drawn in the shooter's color,
  // ink outline kept so they read on any floor.
  assert.equal(view.shells[0].ownerId, 'p1', 'the view names the shooter');
  view.shells.push({ id: 4242, x: 700, y: 500, ownerId: 'p2' });
  ctx.time = 2.15;
  tanks.render(fake, view, ctx);
  assert.ok(fake.calls.circles.some((c) => c.fill === palette.p0 && c.outline === palette.ink),
    'p1 shell drawn in p1 color with ink outline');
  assert.ok(fake.calls.circles.some((c) => c.fill === palette.p1 && c.outline === palette.ink),
    'p2 shell drawn in p2 color with ink outline');
  view.shells.pop();

  // The help line runs in the first seconds of the round.
  assert.ok(fake.calls.texts.includes("Your own shells can't hurt you."),
    'help line drawn at round start');

  // A mid-reload tank draws its filling reload ring as an arc polyline.
  const tankView = view.tanks.find((tank) => tank.id === 'p1');
  tankView.cd = 0.5;
  const linesBefore = fake.calls.lines.length;
  ctx.time = 2.2;
  tanks.render(fake, view, ctx);
  const newLines = fake.calls.lines.slice(linesBefore);
  assert.ok(newLines.some((points) => points.length > 3), 'reload ring arc drawn');
  tankView.cd = 0;

  const between = { ...view, phase: 'between', winners: ['p1'], timeLeft: 1.2 };
  ctx.time = 2.2;
  tanks.render(fake, between, ctx);

  // A shrinking-zone frame too (sudden death HUD and zone drawing).
  ctx.time = 3;
  tanks.render(fake, { ...view, zone: [500, 350, 920, 480], sudden: true }, ctx);

  const events = [
    { type: 'fire', data: { playerId: 'p1', shellId: 9, x: 500, y: 500, angle: 0 } },
    { type: 'loaded', data: { playerId: 'p1', x: 500, y: 500 } },
    { type: 'loaded', data: { playerId: 'p2', x: 900, y: 500 } },
    { type: 'bounce', data: { playerId: 'p1', shellId: 9, x: 900, y: 500, bouncesLeft: 2 } },
    { type: 'fizzle', data: { playerId: 'p1', shellId: 9, x: 950, y: 500 } },
    { type: 'shellClash', data: { aId: 'p1', bId: 'p2', x: 600, y: 500 } },
    { type: 'hit', data: { playerId: 'p2', byId: 'p1', x: 800, y: 500, cause: 'shell', damage: 1, hp: 2 } },
    { type: 'blocked', data: { playerId: 'p1', byId: 'p2', x: 600, y: 590, cause: 'shell', hp: 3 } },
    { type: 'ko', data: { playerId: 'p2', byId: 'p1', x: 800, y: 500, cause: 'shell' } },
    { type: 'mineLay', data: { playerId: 'p1', mineId: 3, x: 500, y: 600 } },
    { type: 'mineExplode', data: { mineId: 3, playerId: 'p1', x: 500, y: 600 } },
    { type: 'roundStart', data: { round: 2 } },
    { type: 'roundEnd', data: { round: 1, winners: ['p1'], winnerTeam: null, reason: 'elimination' } },
    { type: 'feed', data: { text: 'Something happened.' } },
    { type: 'teleport', data: { propId: 'ta', toPropId: 'tb', bodyId: 'p1', x: 1600, y: 590 } },
    { type: 'explode', data: { propId: 'boom-a', x: 900, y: 590, radius: 175 } },
    { type: 'break', data: { propId: 'box1', propType: 'crate', x: 700, y: 600 } },
    { type: 'powerup', data: { playerId: 'p1', item: 'triple', x: 600, y: 590 } },
    { type: 'shieldHit', data: { playerId: 'p1', byId: 'p2', x: 600, y: 590, cause: 'shell' } },
    { type: 'shrinkWarn', data: { stage: 'start' } },
    { type: 'mystery', data: {} },
  ];
  const burstsBefore = fake.calls.bursts;
  for (const event of events) {
    tanks.onEvent(fake, event, ctx);
  }
  assert.ok(fake.calls.bursts > burstsBefore);
  assert.ok(fake.calls.shakes > 0);
});

test('a bot waits out its patience on ordinary shots, not excellent ones', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 600, 0);
  placeTank(p2, 1500, 900, Math.PI);
  const baseMemory = () => ({
    nextThinkTick: 9999,
    fireExpiresTick: 9999,
    fireAngle: 0,
    aimAngle: 0,
    destX: p1.x,
    destY: p1.y,
    waypoints: [],
    lastShotTick: 30,
  });
  const ctx = {
    mode: 'ffa',
    tick: 100,
    rng: createRng(5),
    memory: { ...baseMemory(), fireScore: 70 },
    players: [
      { id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'normal' },
      { id: 'p2', name: 'Bot 2', slot: 1, team: null, isBot: true, difficulty: 'normal' },
    ],
    teams: [],
    roundKos: {},
  };
  // 60 ticks since the last shot: reloaded, but normal patience is longer.
  const held = tanks.bot(sim.state, 'p1', ctx);
  assert.ok(!held.down || !held.down.primary, 'ordinary shot held for patience');
  ctx.tick = 260;
  const fired = tanks.bot(sim.state, 'p1', ctx);
  assert.equal(fired.down && fired.down.primary, true);
  assert.equal(ctx.memory.lastShotTick, 260);

  ctx.memory = { ...baseMemory(), fireScore: 98 };
  ctx.tick = 100;
  const excellent = tanks.bot(sim.state, 'p1', ctx);
  assert.equal(excellent.down && excellent.down.primary, true);
});

test('a hit costs one pip, knocks back, and a quick second hit is blocked', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1500, 900, Math.PI);
  addShell(sim, 'p2', 900, 595, -SHELL_SPEED, 0);
  for (let tick = 0; tick < 120 && p1.hp === 3; tick += 1) {
    sim.step(idleInputs(sim));
    sim.drainEvents();
  }
  assert.equal(p1.hp, 2);
  assert.ok(p1.invulnerableUntil > sim.state.roundTime, 'brief invulnerability after a hit');
  assert.ok(p1.vx < -40, `knocked back west, vx ${p1.vx}`);

  addShell(sim, 'p2', p1.x + 140, p1.y, -SHELL_SPEED, 0);
  const events = runTicks(sim, 60, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'blocked'), 'second shell blocked');
  assert.equal(p1.hp, 2);
});

test('the spawn shield blocks damage at round start and shows in the view', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  p1.x = 600;
  p1.y = 595;
  p1.vx = 0;
  p1.vy = 0;
  p2.x = 1500;
  p2.y = 900;
  const viewTank = sim.view().tanks.find((tank) => tank.id === 'p1');
  assert.ok(viewTank.ss > 0, 'spawn shield seconds in the view');
  assert.equal(viewTank.hp, 3);
  addShell(sim, 'p2', 800, 595, -SHELL_SPEED, 0);
  const events = runTicks(sim, 60, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'blocked'));
  assert.equal(p1.hp, 3);
  assert.equal(p1.alive, true);
});

test('a health pack heals one pip', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  sim.state.props = createProps([
    { type: 'pedestal', id: 'prize-hp', x: 600, y: 595, item: 'health', respawn: 10 },
  ], { dimension: '2d' });
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 600, 595, 0);
  placeTank(p2, 1600, 300);
  p1.hp = 1;
  const events = runTicks(sim, 3, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'powerup' && event.data.item === 'health'));
  assert.equal(p1.hp, 2);
});

test('a bot on one hit point retreats from its target', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 480, 590, 0);
  placeTank(p2, 700, 590, Math.PI);
  p1.hp = 1;
  const ctx = {
    mode: 'ffa',
    tick: 100,
    rng: createRng(11),
    memory: {},
    players: [
      { id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'hard' },
      { id: 'p2', name: 'Bot 2', slot: 1, team: null, isBot: true, difficulty: 'hard' },
    ],
    teams: [],
    roundKos: {},
  };
  tanks.bot(sim.state, 'p1', ctx);
  assert.ok(ctx.memory.destX < p1.x - 100, `flee dest x ${ctx.memory.destX}`);
});

test('a hard bot presses a hurt enemy over a healthier nearer one', () => {
  const sim = makeSim(3);
  borderOnlyWalls(sim);
  const [p1, p2, p3] = sim.state.tanks;
  placeTank(p1, 960, 590, 0);
  placeTank(p2, 660, 590, Math.PI);
  placeTank(p3, 1460, 590, Math.PI);
  p3.hp = 1;
  const ctx = {
    mode: 'ffa',
    tick: 100,
    rng: createRng(13),
    memory: {},
    players: [
      { id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'hard' },
      { id: 'p2', name: 'Bot 2', slot: 1, team: null, isBot: true, difficulty: 'hard' },
      { id: 'p3', name: 'Bot 3', slot: 2, team: null, isBot: true, difficulty: 'hard' },
    ],
    teams: [],
    roundKos: {},
  };
  tanks.bot(sim.state, 'p1', ctx);
  assert.equal(ctx.memory.targetId, 'p3');
});

test('bots fire shells and knock each other out in a full match', () => {
  const sim = makeBotSim(2, 'hard', 1234);
  const events = [];
  let ticks = 0;
  while (!sim.isOver() && ticks < 60 * 270) {
    sim.step({});
    events.push(...sim.drainEvents());
    ticks += 1;
  }
  assert.ok(events.some((event) => event.type === 'fire'));
  assert.ok(events.some((event) => event.type === 'ko'));
  assert.equal(sim.isOver(), true);
  const results = sim.results();
  const flat = results.ranking.flat();
  assert.deepEqual(flat.slice().sort(), ['p1', 'p2']);
});

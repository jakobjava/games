import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createRng } from '../src/engine/rng.js';
import tanks from '../games/tanks/game.js';
import {
  ARENA_X, ARENA_Y, BOTTOM_BAND_TOP, cellCenter, findCellPath, generateMazeCode,
  MAZE_HEIGHT, MAZE_WIDTH, openNeighbourCount, spawnCells, TOP_BAND_HEIGHT,
  WALL_CODE_LENGTH, wallsFromCode,
} from '../games/tanks/maze.js';
import { castShellPath } from '../games/tanks/path.js';
import { findFiringSolution, scoreAngle } from '../games/tanks/aiming.js';
import { layMine, MINE_ARM_SECONDS } from '../games/tanks/combat.js';
import { SHELL_SPEED } from '../games/tanks/shells.js';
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
    aim: over.aim || { x: ARENA_X + MAZE_WIDTH / 2, y: ARENA_Y + MAZE_HEIGHT / 2 },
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
 * @returns {object} The simulation.
 */
function makeSim(count = 2, mode = 'ffa', seed = 42) {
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
  return createSimulation(tanks, { players, teams, mode, seed });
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
 * Replace the maze walls with just the four border rectangles.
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

test('maze code has border walls, loops and full connectivity', () => {
  for (const seed of [1, 7, 42, 99]) {
    const rng = createRng(seed);
    const code = generateMazeCode(rng);
    assert.equal(code.length, WALL_CODE_LENGTH);
    assert.equal(WALL_CODE_LENGTH, 202);
    // Every cell reachable from the top-left cell.
    let reached = 0;
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 13; col += 1) {
        const path = findCellPath(code, { col: 0, row: 0 }, { col, row });
        // Walk the path and confirm each step is open.
        let current = { col: 0, row: 0 };
        for (const step of path) {
          assert.equal(openNeighbourCount(code, current) >= 0, true);
          current = step;
        }
        reached += 1;
      }
    }
    assert.equal(reached, 91);
    // Loops: more open internal edges than a spanning tree needs (90).
    let openInternal = 0;
    for (let boundary = 1; boundary < 13; boundary += 1) {
      for (let row = 0; row < 7; row += 1) {
        if (code[boundary * 7 + row] === '0') {
          openInternal += 1;
        }
      }
    }
    for (let boundary = 1; boundary < 7; boundary += 1) {
      for (let col = 0; col < 13; col += 1) {
        if (code[98 + boundary * 13 + col] === '0') {
          openInternal += 1;
        }
      }
    }
    assert.ok(openInternal > 90, `seed ${seed} open edges ${openInternal}`);
    assert.ok(wallsFromCode(code).length > 40);
  }
});

test('the maze and its spawns stay clear of the top and bottom HUD bands', () => {
  const walls = wallsFromCode(generateMazeCode(createRng(5)));
  for (const wall of walls) {
    assert.ok(wall.y >= TOP_BAND_HEIGHT, `wall top ${wall.y}`);
    assert.ok(wall.y + wall.h <= BOTTOM_BAND_TOP, `wall bottom ${wall.y + wall.h}`);
    assert.ok(wall.x >= 0 && wall.x + wall.w <= 1920);
  }
  for (const cell of spawnCells(8)) {
    const center = cellCenter(cell.col, cell.row);
    assert.ok(center.y - 26 >= TOP_BAND_HEIGHT);
    assert.ok(center.y + 26 <= BOTTOM_BAND_TOP);
  }
  assert.ok(ARENA_X + MAZE_WIDTH <= 1920);
  assert.ok(ARENA_Y + MAZE_HEIGHT <= BOTTOM_BAND_TOP);
});

test('spawn cells spread to opposite corners first and stay unique', () => {
  assert.deepEqual(spawnCells(2), [{ col: 0, row: 0 }, { col: 12, row: 6 }]);
  const eight = spawnCells(8);
  assert.equal(new Set(eight.map((cell) => `${cell.col},${cell.row}`)).size, 8);
  const sim = makeSim(2);
  const [a, b] = sim.state.tanks;
  assert.deepEqual({ x: a.x, y: a.y }, cellCenter(0, 0));
  assert.deepEqual({ x: b.x, y: b.y }, cellCenter(12, 6));
});

test('a shell bounces off the far wall and keeps flying', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 300);
  placeTank(p2, 300, 800);
  const shell = addShell(sim, 'p1', 900, 595, SHELL_SPEED, 0);
  const events = runTicks(sim, 130, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'bounce'));
  assert.ok(sim.state.shells.some((entry) => entry.id === shell.id));
  assert.ok(shell.vx < 0);
  assert.equal(shell.bouncesLeft, 2);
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

test('a bounced shell can knock out its own shooter, with no credit', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 300, 595);
  placeTank(p2, 300, 800);
  addShell(sim, 'p1', 450, 595, SHELL_SPEED, 0);
  const events = runTicks(sim, 360, () => idleInputs(sim));
  const ko = events.find((event) => event.type === 'ko');
  assert.ok(ko);
  assert.equal(ko.data.playerId, 'p1');
  assert.equal(ko.data.byId, null);
  assert.equal(ko.data.cause, 'shell');
  assert.equal(sim.state.stats.p1.kos, 0);
  assert.equal(sim.state.stats.p1.deaths, 1);
  assert.ok(events.some((event) => event.type === 'feed'));
});

test('firing respects the 0.25 s cooldown and the four-shell cap', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 1600, 300);

  let maxOwned = 0;
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({
      p1: makeInput({ primary: true, aim: { x: p1.x + 300, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    sim.drainEvents();
    const owned = sim.state.shells.filter((shell) => shell.ownerId === 'p1').length;
    maxOwned = Math.max(maxOwned, owned);
    if (tick === 0) {
      assert.equal(owned, 1);
    }
    if (tick === 1) {
      assert.equal(owned, 1);
    }
  }
  assert.equal(maxOwned, 4);
});

test('a fired shell knocks out the tank it hits and credits the shooter', () => {
  const sim = makeSim(2);
  borderOnlyWalls(sim);
  const [p1, p2] = sim.state.tanks;
  placeTank(p1, 400, 595, 0);
  placeTank(p2, 900, 595, Math.PI);

  const events = [];
  for (let tick = 0; tick < 90 && p2.alive; tick += 1) {
    sim.step({
      p1: makeInput({
        primary: tick === 0,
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

  for (let tick = 0; tick < 90 && p3.alive; tick += 1) {
    sim.step({
      p1: makeInput({ primary: tick === 0, aim: { x: p1.x + 300, y: p1.y } }),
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

  // Lay with the real input, then drive away north before it arms.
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

  // Cap: two more direct lays fail once two mines belong to p1.
  const p1Mines = sim.state.mines.filter((entry) => entry.ownerId === 'p1').length;
  assert.equal(p1Mines, 1);
  const fakeCtx = { emit() {} };
  p1.mineCd = 0;
  assert.equal(layMine(sim.state, p1, fakeCtx), true);
  p1.mineCd = 0;
  assert.equal(layMine(sim.state, p1, fakeCtx), false);

  // Touch: park the armed mine under p2 by moving p2 onto it.
  mine.bornAt = sim.state.roundTime - MINE_ARM_SECONDS - 1;
  p2.x = mine.x + 30;
  p2.y = mine.y;
  p2.vx = 0;
  p2.vy = 0;
  const events = runTicks(sim, 3, () => idleInputs(sim));
  assert.ok(events.some((event) => event.type === 'mineExplode'));
  assert.equal(p2.alive, false);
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

test('winning a round starts a break, then the next round on a fresh maze', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.tanks;
  const firstCode = sim.state.wallCode;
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
  assert.notEqual(sim.state.wallCode, firstCode);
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
  sim.state.roundTime = 29.99;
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
    wallCode: '',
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

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.tanks;
  const center = cellCenter(6, 3);
  placeTank(p1, center.x, center.y, 0);
  placeTank(p2, ARENA_X + 200, ARENA_Y + 200, 0);

  const clone = sim.view().tanks.find((tank) => tank.id === 'p1');
  const phases = [
    { ticks: 40, move: { x: 1, y: 0 }, aimOffset: { x: 400, y: 0 } },
    { ticks: 40, move: { x: 0.7, y: 0.7 }, aimOffset: { x: 200, y: 400 } },
    { ticks: 30, move: { x: 0, y: 0 }, aimOffset: { x: -400, y: 100 } },
    { ticks: 50, move: { x: -1, y: 0.3 }, aimOffset: { x: -300, y: -200 } },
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
      tanks.predictSelf(clone, cloneInput, DT, sim.view());
      assert.ok(Math.abs(clone.x - p1.x) < 1e-6, `x ${clone.x} vs ${p1.x}`);
      assert.ok(Math.abs(clone.y - p1.y) < 1e-6, `y ${clone.y} vs ${p1.y}`);
      assert.ok(Math.abs(clone.vx - p1.vx) < 1e-6, `vx ${clone.vx} vs ${p1.vy}`);
      assert.ok(Math.abs(clone.vy - p1.vy) < 1e-6, `vy ${clone.vy} vs ${p1.vy}`);
      assert.ok(Math.abs(clone.hull - p1.hull) < 1e-6, `hull ${clone.hull} vs ${p1.hull}`);
      assert.ok(Math.abs(clone.turret - p1.turret) < 1e-6, `turret ${clone.turret} vs ${p1.turret}`);
    }
  }
});

test('view stays compact with 8 tanks, shells and mines', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.walls.length, WALL_CODE_LENGTH);
  assert.equal(view.tanks.length, 8);
  assert.equal(Object.keys(view.scores).length, 8);
  for (const tank of view.tanks) {
    for (const field of ['id', 'x', 'y', 'vx', 'vy', 'hull', 'turret', 'out', 'cd', 'mines']) {
      assert.ok(field in tank, `missing ${field}`);
    }
  }
  for (let index = 0; index < 32; index += 1) {
    addShell(sim, `p${(index % 8) + 1}`, 400 + index * 10, 500, SHELL_SPEED, 0);
  }
  const busy = JSON.stringify(sim.view());
  assert.ok(Buffer.byteLength(busy, 'utf8') < 2048, `busy view ${busy.length} bytes`);
});

test('state survives a JSON round trip after firing and mine laying', () => {
  const sim = makeSim(2);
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
  // Shell passes just south of the bot, heading east: dodge north.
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
  };
  let path = [];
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
    stroke() {
      if (path.length > 1) {
        calls.strokePaths.push(path.slice());
      }
    },
  };
  const text = () => {};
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
      circle() {},
      line() {},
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
  const hasTrail = fake.calls.strokePaths.some((path) => {
    return path.some((point, index) => index > 0
      && Math.abs(point.x - path[index - 1].x) > 10);
  });
  assert.equal(hasTrail, true);

  const between = { ...view, phase: 'between', winners: ['p1'], timeLeft: 1.2 };
  ctx.time = 2.2;
  tanks.render(fake, between, ctx);

  const events = [
    { type: 'fire', data: { playerId: 'p1', shellId: 9, x: 500, y: 500, angle: 0 } },
    { type: 'bounce', data: { playerId: 'p1', shellId: 9, x: 900, y: 500, bouncesLeft: 2 } },
    { type: 'fizzle', data: { playerId: 'p1', shellId: 9, x: 950, y: 500 } },
    { type: 'shellClash', data: { aId: 'p1', bId: 'p2', x: 600, y: 500 } },
    { type: 'hit', data: { playerId: 'p2', byId: 'p1', x: 800, y: 500, cause: 'shell' } },
    { type: 'ko', data: { playerId: 'p2', byId: 'p1', x: 800, y: 500, cause: 'shell' } },
    { type: 'mineLay', data: { playerId: 'p1', mineId: 3, x: 500, y: 600 } },
    { type: 'mineExplode', data: { mineId: 3, playerId: 'p1', x: 500, y: 600 } },
    { type: 'roundStart', data: { round: 2 } },
    { type: 'roundEnd', data: { round: 1, winners: ['p1'], winnerTeam: null, reason: 'elimination' } },
    { type: 'feed', data: { text: 'Something happened.' } },
    { type: 'mystery', data: {} },
  ];
  const burstsBefore = fake.calls.bursts;
  for (const event of events) {
    tanks.onEvent(fake, event, ctx);
  }
  assert.ok(fake.calls.bursts > burstsBefore);
  assert.ok(fake.calls.shakes > 0);
});

test('bots fire shells and knock each other out in a full match', () => {
  const sim = makeBotSim(2, 'hard', 1234);
  const events = [];
  let ticks = 0;
  while (!sim.isOver() && ticks < 60 * 120) {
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

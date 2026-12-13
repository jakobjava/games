import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createProps } from '../src/props/index.js';
import thruster from '../games/thruster/game.js';
import {
  cameraMinSpeed, CRUISE_SPEED, GRAVITY, START_GRACE_SECONDS, THRUST_CD, THRUST_VX, THRUST_VY,
} from '../games/thruster/flight.js';
import { buildResults, rankShips } from '../games/thruster/results.js';
import {
  drawDangerEdge, drawHud, drawThrusterIntroHint, thrusterInstruction,
} from '../games/thruster/render/hud.js';
import { resetRenderState, shipFx } from '../games/thruster/render/state.js';

const DT = 1 / 60;

/**
 * Build a full tick input with a few overrides.
 * @param {object} over - move, primary, jump overrides.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  return {
    move: over.move || { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
    down: {
      primary: Boolean(over.primary), secondary: false,
      jump: Boolean(over.jump), dash: false, ability: false,
      alt: false, crouch: false, reload: false,
    },
    pressed: {
      primary: Boolean(over.primaryPressed), secondary: false,
      jump: Boolean(over.jumpPressed), dash: false, ability: false,
      alt: false, crouch: false, reload: false,
    },
  };
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {string} mode - 'ffa' or 'teams'.
 * @param {number} seed - The round seed.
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
  return createSimulation(thruster, { players, teams, mode, seed });
}

/**
 * Step a simulation for a number of ticks.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to run.
 * @param {Function} inputsForTick - Builds the inputs object per tick.
 * @returns {Array<object>} All drained events along the way.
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
 * Step until the simulation reports the round over, with a tick cap.
 * @param {object} sim - The simulation.
 * @param {Function} inputsForTick - Builds the inputs object per tick.
 * @param {number} maxTicks - The cap.
 * @returns {number} Ticks stepped.
 */
function runUntilOver(sim, inputsForTick, maxTicks = 60 * 12) {
  let ticks = 0;
  while (!sim.isOver() && ticks < maxTicks) {
    sim.step(inputsForTick(ticks));
    sim.drainEvents();
    ticks += 1;
  }
  return ticks;
}

test('a thrust tap gives an up and forward burst with a cooldown', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 400;
  ship.y = 500;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  ship.thrustCd = 0;

  sim.step({ p1: makeInput({ primaryPressed: true, primary: true }), p2: makeInput() });
  sim.drainEvents();
  const afterTapVy = ship.vy;
  assert.ok(Math.abs(afterTapVy - (THRUST_VY + GRAVITY * DT)) < 1e-9);
  assert.ok(ship.vx > CRUISE_SPEED);
  assert.ok(ship.thrustCd > 0);

  // A second tap inside the cooldown does not fire again.
  sim.step({ p1: makeInput({ primaryPressed: true, primary: true }), p2: makeInput() });
  sim.drainEvents();
  assert.ok(Math.abs(ship.vy - (afterTapVy + GRAVITY * DT)) < 1e-9);

  // After the cooldown, a fresh tap (space works too) fires.
  const coolTicks = Math.ceil(THRUST_CD / DT) + 2;
  for (let tick = 0; tick < coolTicks; tick += 1) {
    sim.step({ p1: makeInput(), p2: makeInput() });
    sim.drainEvents();
  }
  const beforeVy = ship.vy;
  sim.step({ p1: makeInput({ jumpPressed: true, jump: true }), p2: makeInput() });
  const jumpEvents = sim.drainEvents();
  assert.ok(ship.vy < beforeVy + GRAVITY * DT - 100);
  assert.ok(jumpEvents.some((event) => event.type === 'thrust'));
  assert.ok(ship.vx >= CRUISE_SPEED);
  void THRUST_VX;
});

test('the start grace scrolls gently and eliminates nobody early', () => {
  assert.ok(cameraMinSpeed(0) < 315, `grace speed ${cameraMinSpeed(0)} below the normal floor`);
  assert.ok(cameraMinSpeed(START_GRACE_SECONDS) >= 315, 'normal speed by the end of the grace');
  const sim = makeSim(2);
  const [p1, p2] = sim.state.ships;
  sim.state.camX = 800;
  p1.x = 900;
  p1.y = 500;
  p2.x = 300;
  p2.y = 300;
  p2.vx = 0;
  runTicks(sim, 30, () => ({ p1: makeInput(), p2: makeInput() }));
  assert.equal(p2.out, false, 'behind the edge during the grace is not fatal yet');
});

test('the danger edge is always drawn, and the hint only at the start', () => {
  const rects = [];
  const polygons = [];
  const r = {
    view: { x: 0, y: 0, w: 1920, h: 1080 },
    shape: {
      rect(x, y, w, h, opts) { rects.push(opts); },
      polygon(points, opts) { polygons.push(opts); },
      roundRect() {},
      circle() {},
      line() {},
    },
    text() {},
  };
  drawDangerEdge(r, null, 1);
  assert.ok(rects.length > 0, 'baseline danger line drawn with no ship near it');
  assert.ok(polygons.length > 0, 'edge teeth drawn with no ship near it');

  const texts = [];
  const hudR = {
    view: { x: 0, y: 0, w: 1920, h: 1080 },
    shape: { rect() {}, polygon() {}, roundRect() {}, circle() {}, line() {} },
    text(value) { texts.push(String(value)); },
  };
  const baseView = {
    alive: 2, dist: 10, timeLeft: 100, phase: 'play',
    ships: [{ id: 'p1', out: 0 }],
  };
  drawHud(hudR, { ...baseView, time: 1 }, { players: [], mode: 'ffa', myId: 'p1' }, null, 1);
  assert.ok(texts.includes(thrusterInstruction()), 'one-line hint in the first seconds');
  texts.length = 0;
  drawHud(hudR, { ...baseView, time: 10 }, { players: [], mode: 'ffa', myId: 'p1' }, null, 10);
  assert.equal(texts.includes(thrusterInstruction()), false, 'hint gone once the round settles');
  texts.length = 0;
  drawThrusterIntroHint(hudR);
  assert.deepEqual(texts, [thrusterInstruction()], 'the same line is drawn on the start screen');
});

test('a thrust event lights the flame at once', () => {
  resetRenderState({ seed: 777 });
  const r = {
    particles: { burst() {} },
    camera: { shake() {} },
  };
  thruster.onEvent(r, {
    type: 'thrust',
    data: { playerId: 'p1', x: 300, y: 400 },
  }, { myId: 'p1' });
  assert.equal(shipFx('p1').flame, 1);
});

test('gravity accelerates a ship that never taps, and trim changes cruise speed', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 300;
  ship.y = 400;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  runTicks(sim, 30, () => ({ p1: makeInput(), p2: makeInput({ move: { x: 1, y: 0 } }) }));
  assert.ok(ship.vy > GRAVITY * 0.45, `vy ${ship.vy}`);

  // Keep course props and the other ship out of the trim measurements.
  sim.state.props = [];
  sim.state.wells = [];
  sim.state.ships[1].y = 180;
  ship.y = 400;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  runTicks(sim, 45, () => ({ p1: makeInput({ move: { x: 1, y: 0 } }), p2: makeInput() }));
  assert.ok(ship.vx > CRUISE_SPEED + 100, `leaning forward vx ${ship.vx}`);

  ship.vx = CRUISE_SPEED + 100;
  ship.y = 400;
  ship.vy = 0;
  sim.state.ships[1].y = 180;
  runTicks(sim, 45, () => ({ p1: makeInput({ move: { x: -1, y: 0 } }), p2: makeInput() }));
  assert.ok(ship.vx < CRUISE_SPEED - 100, `leaning back vx ${ship.vx}`);
});

test('the soft force fields push a ship back without killing it', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 400;
  ship.y = 90;
  ship.vx = CRUISE_SPEED;
  ship.vy = -700;
  const other = sim.state.ships[1];
  other.x = 400;
  other.y = 500;

  for (let tick = 0; tick < 45; tick += 1) {
    sim.step({ p1: makeInput(), p2: makeInput() });
    sim.drainEvents();
    assert.ok(ship.y >= 40, `y ${ship.y} left the field`);
    assert.equal(ship.out, false);
  }
  assert.ok(ship.vy > -700, 'the field slowed the climb');
});

test('leaving the left edge explodes the ship and ends the round after the finale', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.ships;
  p1.x = 600;
  p1.y = 500;
  p2.x = 120;
  p2.y = 500;
  p2.vx = 60;

  const events = [];
  for (let tick = 0; tick < 240 && !p2.out; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 1, y: 0 } }),
      p2: makeInput({ move: { x: -1, y: 0 } }),
    });
    events.push(...sim.drainEvents());
  }
  assert.equal(p2.out, true);
  assert.ok(events.some((event) => event.type === 'explode' && event.data.playerId === 'p2'));
  assert.ok(events.some((event) => event.type === 'feed'));

  runUntilOver(sim, () => ({ p1: makeInput(), p2: makeInput() }));
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results().ranking, [['p1'], ['p2']]);
});

test('bumping a rock costs speed but does not kill', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  const rock = sim.state.rocks[0];
  assert.ok(rock, 'course has rocks');
  ship.x = rock.x - rock.r - 21 + 6;
  ship.y = rock.y;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  ship.bumpCd = 0;
  sim.state.ships[1].x = rock.x + 900;
  sim.state.ships[1].y = 500;

  const events = runTicks(sim, 3, (tick) => ({
    p1: tick === 0 ? makeInput({ primaryPressed: false }) : makeInput(),
    p2: makeInput(),
  }));
  assert.ok(events.some((event) => event.type === 'bump' && event.data.kind === 'rock'));
  assert.equal(ship.out, false);
  assert.equal(ship.stats.bumps, 1);
  assert.ok(ship.vx < CRUISE_SPEED, `vx after bump ${ship.vx}`);
});

test('a shield bubble soaks one bump for free', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 400;
  ship.y = 500;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  sim.state.pickups.push({ id: 999001, x: ship.x, y: ship.y, kind: 'shield' });

  let events = runTicks(sim, 2, () => ({ p1: makeInput(), p2: makeInput() }));
  assert.equal(ship.shield, true);
  assert.ok(events.some((event) => event.type === 'pickup' && event.data.kind === 'shield'));

  events = [];
  const rock = sim.state.rocks[0];
  ship.x = rock.x - rock.r - 21 + 6;
  ship.y = rock.y;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  ship.bumpCd = 0;
  events.push(...runTicks(sim, 3, () => ({ p1: makeInput(), p2: makeInput() })));
  assert.equal(ship.shield, false);
  const bump = events.find((event) => event.type === 'bump');
  assert.ok(bump);
  assert.equal(bump.data.free, true);
  assert.ok(events.some((event) => event.type === 'shieldPop'));
  assert.equal(ship.out, false);
});

test('a boost strip prop bursts the ship forward', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 400;
  ship.y = 500;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  const boost = createProps([{
    type: 'boost', x: 480, y: 500, w: 120, h: 340, angle: 0, accel: 2800, maxSpeed: 980,
  }], { dimension: '2d' })[0];
  sim.state.props.push(boost);

  const events = runTicks(sim, 18, () => ({ p1: makeInput(), p2: makeInput() }));
  assert.ok(events.some((event) => event.type === 'boost' && event.data.playerId === 'p1'));
  assert.ok(ship.vx > CRUISE_SPEED + 160, `vx on boost ${ship.vx}`);
  assert.equal(ship.out, false);
});

test('a wormhole teleporter pair carries the ship ahead keeping speed', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 400;
  ship.y = 500;
  ship.vx = CRUISE_SPEED;
  ship.vy = 120;
  const pair = createProps([
    { type: 'teleporter', id: 'test-in', x: 400, y: 500, r: 60, link: 'testworm', cooldown: 0.8 },
    { type: 'teleporter', id: 'test-out', x: 1600, y: 500, r: 60, link: 'testworm', cooldown: 0.8 },
  ], { dimension: '2d' });
  sim.state.props.push(...pair);

  const events = runTicks(sim, 3, () => ({ p1: makeInput(), p2: makeInput() }));
  assert.ok(events.some((event) => event.type === 'teleport'));
  assert.ok(ship.x > 1500, `ship exited ahead at ${ship.x}`);
  assert.equal(ship.stats.teleports, 1);
  assert.equal(ship.out, false);
});

test('a gravity well bends the flight path toward it', () => {
  const plain = makeSim(2, 'ffa', 7);
  const pulled = makeSim(2, 'ffa', 7);
  for (const sim of [plain, pulled]) {
    const ship = sim.state.ships[0];
    ship.x = 400;
    ship.y = 420;
    ship.vx = CRUISE_SPEED;
    ship.vy = 0;
    sim.state.ships[1].x = 310;
    sim.state.ships[1].y = 150;
  }
  pulled.state.wells.push({
    id: 999002, x: 400, y: 600, r: 250, strength: 640,
  });

  runTicks(plain, 30, () => ({ p1: makeInput(), p2: makeInput() }));
  runTicks(pulled, 30, () => ({ p1: makeInput(), p2: makeInput() }));
  const plainVy = plain.state.ships[0].vy;
  const pulledVy = pulled.state.ships[0].vy;
  assert.ok(pulledVy > plainVy + 35, `well vy ${pulledVy} vs plain ${plainVy}`);
});

test('timeout ranking puts the farthest survivor first', () => {
  const fakeShip = (id, over) => ({
    id, team: null, x: 0, y: 0, vx: 0, vy: 0, angle: 0,
    thrustCd: 0, wasDown: false, bumpCd: 0, shield: false, boosting: false,
    out: false, outTick: -1, outTime: -1, lastHitBy: null, lastHitAt: -100,
    maxX: 0, loopX: 0, loopY: 0,
    stats: { bumps: 0, pickups: 0, boosts: 0, teleports: 0 },
    ...over,
  });
  const state = {
    ships: [
      fakeShip('p1', { x: 9000 }),
      fakeShip('p2', { x: 12000 }),
      fakeShip('p3', { x: 3000, out: true, outTick: 5000, outTime: 90 }),
      fakeShip('p4', { x: 3000, out: true, outTick: 5000, outTime: 90 }),
      fakeShip('p5', { x: 4000, out: true, outTick: 7000, outTime: 120 }),
    ],
    time: 150,
    finaleAt: 150,
    halfOutAt: 60,
    endReason: 'time',
    phase: 'done',
  };
  const ctx = {
    mode: 'ffa',
    players: state.ships.map((ship) => ({
      id: ship.id, name: ship.id.toUpperCase(), slot: 0, team: null,
    })),
    teams: [],
  };
  assert.deepEqual(rankShips(state.ships), [['p2'], ['p1'], ['p5'], ['p3', 'p4']]);
  const results = buildResults(state, ctx);
  assert.deepEqual(results.ranking, [['p2'], ['p1'], ['p5'], ['p3', 'p4']]);
  // p5 survived 60 s past the halfway point: +6 bonus, capped rules apply.
  assert.equal(results.bonus.p5, 6);
  assert.equal(results.bonus.p2, 9);
  assert.ok(results.highlights.length >= 1 && results.highlights.length <= 3);
});

test('teams ranking follows the last team flying', () => {
  const sim = makeSim(4, 'teams', 11);
  const [p1, p2, p3, p4] = sim.state.ships;
  // Team t0 keeps p1 flying; team t1 (p2, p4) loses everyone.
  p2.out = true;
  p2.outTick = 100;
  p2.outTime = 2;
  p4.out = true;
  p4.outTick = 300;
  p4.outTime = 5;
  p1.x = 5000;
  p3.x = 4000;
  const results = sim.results();
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
  assert.equal(results.ranking[0][0], 'p1');
  assert.ok(p3);
});

test('predictSelf matches step flight for the same inputs', () => {
  const sim = makeSim(2);
  const ship = sim.state.ships[0];
  ship.x = 300;
  ship.y = 500;
  ship.vx = CRUISE_SPEED;
  ship.vy = 0;
  ship.thrustCd = 0;
  sim.state.ships[1].x = 300;
  sim.state.ships[1].y = 760;

  const clone = JSON.parse(JSON.stringify(ship));
  const phases = [
    { ticks: 20, input: () => makeInput() },
    { ticks: 1, input: () => makeInput({ primaryPressed: true, primary: true }) },
    { ticks: 20, input: () => makeInput({ move: { x: 1, y: 0 } }) },
    { ticks: 1, input: () => makeInput({ jumpPressed: true, jump: true }) },
    { ticks: 18, input: () => makeInput({ move: { x: -1, y: 0 } }) },
  ];
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const live = phase.input();
      sim.step({ p1: live, p2: makeInput() });
      sim.drainEvents();
      thruster.predictSelf(clone, phase.input(), DT, sim.view());
      assert.ok(Math.abs(clone.x - ship.x) < 1e-6, `x ${clone.x} vs ${ship.x}`);
      assert.ok(Math.abs(clone.y - ship.y) < 1e-6, `y ${clone.y} vs ${ship.y}`);
      assert.ok(Math.abs(clone.vx - ship.vx) < 1e-6, `vx ${clone.vx} vs ${ship.vx}`);
      assert.ok(Math.abs(clone.vy - ship.vy) < 1e-6, `vy ${clone.vy} vs ${ship.vy}`);
    }
  }
});

test('course generation is seeded and the view stays in budget with 8 ships', () => {
  const first = makeSim(8, 'ffa', 1234);
  const second = makeSim(8, 'ffa', 1234);
  assert.deepEqual(
    first.state.rocks.map((rock) => [rock.x, rock.y, rock.r]),
    second.state.rocks.map((rock) => [rock.x, rock.y, rock.r]),
  );
  assert.ok(first.state.rocks.length > 10);
  assert.ok(first.state.walls.length > 0 || first.state.props.length > 0);

  let maxView = 0;
  for (let tick = 0; tick < 600; tick += 1) {
    first.step({});
    first.drainEvents();
    if (tick % 60 === 0) {
      maxView = Math.max(maxView, JSON.stringify(first.view()).length);
    }
  }
  const finalView = JSON.stringify(first.view()).length;
  assert.ok(Math.max(maxView, finalView) < 2048, `view bytes ${Math.max(maxView, finalView)}`);
  const roundTrip = JSON.parse(JSON.stringify(first.state));
  assert.deepEqual(roundTrip.ships.length, 8);
});

test('a full bot round ends by itself with a complete ranking', () => {
  const players = Array.from({ length: 4 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Bot ${index + 1}`,
    slot: index,
    team: null,
    isBot: true,
    difficulty: ['easy', 'normal', 'hard', 'normal'][index],
  }));
  const sim = createSimulation(thruster, {
    players, teams: [], mode: 'ffa', seed: 99,
  });
  const maxTicks = 60 * 200;
  let ticks = 0;
  while (!sim.isOver() && ticks < maxTicks) {
    sim.step({});
    sim.drainEvents();
    ticks += 1;
  }
  assert.equal(sim.isOver(), true, `round over within ${maxTicks} ticks (at ${ticks})`);
  const results = sim.results();
  const flat = results.ranking.flat();
  assert.equal(flat.length, 4);
  assert.equal(new Set(flat).size, 4);
});

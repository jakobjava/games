import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { groundHeightAt } from '../src/engine/world3d.js';
import marble from '../games/marble/game.js';
import { COURSES, courseById, getCourseWorld } from '../games/marble/courses/index.js';
import { closestOnPath } from '../games/marble/courses/build.js';
import { createWorld } from '../src/engine/world3d.js';
import { RADIUS, moveMarble } from '../games/marble/movement.js';
import { ferryBlockAt, ferryCenterAt, ferryOffsetAt } from '../games/marble/elements.js';
import { respawnPoint } from '../games/marble/race.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, look and buttons.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  const down = {
    primary: false, secondary: false, jump: false, dash: false,
    ability: false, alt: false, crouch: false, reload: false,
  };
  for (const key of Object.keys(down)) {
    if (over[key]) down[key] = true;
  }
  const pressed = { ...down };
  if (over.pressed) {
    for (const key of Object.keys(over.pressed)) pressed[key] = Boolean(over.pressed[key]);
  }
  return {
    move: over.move || { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: over.look || { yaw: 0, pitch: 0 },
    down,
    pressed,
  };
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {object} [settings] - Lobby settings such as the course.
 * @param {string} [mode] - 'ffa' or 'teams'.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, settings = { course: 'candy-cliffs' }, mode = 'ffa') {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: mode === 'teams' ? `t${index % 2}` : null,
    isBot: false,
    difficulty: null,
  }));
  const teams = mode === 'teams'
    ? [0, 1].map((index) => ({
      id: `t${index}`,
      name: `Team ${index + 1}`,
      colorIndex: index,
      members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
    }))
    : [];
  return createSimulation(marble, { players, teams, mode, seed: 42, settings });
}

/**
 * Place a marble at a spot with a velocity, ready for a clean test.
 * @param {object} sim - The simulation.
 * @param {number} index - Player index.
 * @param {object} pos - Centre position.
 * @param {object} [over] - Extra fields {vel, grounded, yaw}.
 * @returns {object} The marble state.
 */
function place(sim, index, pos, over = {}) {
  const course = courseById(sim.state.courseId);
  const player = sim.state.players[index];
  player.pos = { ...pos };
  player.vel = over.vel ? { ...over.vel } : { x: 0, y: 0, z: 0 };
  player.grounded = over.grounded !== undefined ? over.grounded : true;
  player.yaw = over.yaw || 0;
  player.dashCd = 0;
  player.boostCd = 0;
  player.respawnTimer = 0;
  player.finished = false;
  player.place = 0;
  const near = closestOnPath(course.path, course.cum, player.pos);
  player.pathIndex = near.index;
  player.progress = near.progress;
  return player;
}

/**
 * Step N ticks with the same inputs each tick, collecting events.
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
 * Horizontal speed of a marble.
 * @param {object} player - The marble.
 * @returns {number} Speed in m/s.
 */
function speedOf(player) {
  return Math.hypot(player.vel.x, player.vel.z);
}

/**
 * Whether a path point sits over a gap or ferry span (no ground expected).
 * @param {object} course - The course definition.
 * @param {object} point - Path point.
 * @returns {boolean} True when the point is over open space by design.
 */
function overOpenSpan(course, point) {
  const inGap = course.gaps.some(
    (gap) => point.z < gap.z && point.z > gap.z - gap.len,
  );
  const inFerry = course.movers.some(
    (mover) => point.z < mover.nearZ && point.z > mover.farZ,
  );
  return inGap || inFerry;
}

test('courses have seven sections, checkpoints with ground, and their elements', () => {
  assert.equal(COURSES.length, 3);
  const expected = {
    'candy-cliffs': { spinners: 0, movers: 0, shortcuts: 1 },
    clockwork: { spinners: 2, movers: 1, shortcuts: 0 },
    'sky-rails': { spinners: 0, movers: 1, shortcuts: 1 },
  };
  for (const course of COURSES) {
    assert.equal(course.checkpoints.length, 7, course.id);
    assert.ok(course.totalLength > 380, `${course.id} length ${course.totalLength}`);
    assert.ok(course.finishProgress < course.totalLength, course.id);
    assert.equal(course.spinners.length, expected[course.id].spinners, course.id);
    assert.equal(course.movers.length, expected[course.id].movers, course.id);
    assert.equal(course.shortcuts.length, expected[course.id].shortcuts, course.id);
    assert.ok(course.gaps.length >= 2, course.id);
    const world = getCourseWorld(course);
    // Every checkpoint respawn lane has ground at checkpoint height.
    course.checkpoints.forEach((point, index) => {
      for (const laneX of [-2.55, -0.85, 0.85, 2.55]) {
        const ground = groundHeightAt(world, point.x + laneX, point.z - 1.2);
        assert.ok(ground !== null && Math.abs(ground - point.y) < 0.6,
          `${course.id} cp${index} lane ${laneX} ground ${ground} vs ${point.y}`);
      }
    });
    // Spline points (outside gaps and ferry spans) sit over ground.
    for (const point of course.path) {
      if (overOpenSpan(course, point)) continue;
      const ground = groundHeightAt(world, point.x, point.z, point.y + 1);
      assert.ok(ground !== null && Math.abs(ground - point.y) < 0.9,
        `${course.id} spline ${point.x},${point.z} ground ${ground} vs ${point.y}`);
    }
  }
});

test('rolling accelerates to speed and coasts to a stop', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 0, y: RADIUS, z: 0 });
  place(sim, 1, { x: 20, y: RADIUS, z: 0 });
  runTicks(sim, 180, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({}),
  }));
  assert.ok(speedOf(player) > 8, `speed ${speedOf(player)}`);
  assert.ok(player.pos.z < -15, `travelled to ${player.pos.z}`);
  runTicks(sim, 180, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.ok(speedOf(player) < 0.4, `coast speed ${speedOf(player)}`);
  sim.drainEvents();
});

test('the hop only works while touching the ground', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 0, y: RADIUS, z: 0 });
  place(sim, 1, { x: 20, y: RADIUS, z: 0 });
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ jump: true }),
    p2: makeInput({}),
  }));
  assert.ok(player.vel.y > 4, `hop velocity ${player.vel.y}`);
  assert.equal(player.grounded, false);
  assert.ok(events.some((event) => event.type === 'jump'));
  // Airborne: another hop press does nothing.
  const vy = player.vel.y;
  runTicks(sim, 1, () => ({ p1: makeInput({ jump: true }), p2: makeInput({}) }));
  assert.ok(player.vel.y < vy, 'no second hop in the air');
  sim.drainEvents();
});

test('the dash bursts once and then cools down for 3 seconds', () => {
  const sim = makeSim();
  const player = place(sim, 0, { x: 0, y: RADIUS, z: 0 }, { vel: { x: 0, y: 0, z: -4 } });
  place(sim, 1, { x: 20, y: RADIUS, z: 0 });
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true }),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'dash'));
  assert.ok(player.dashCd > 2.5, `cooldown ${player.dashCd}`);
  const afterDash = speedOf(player);
  assert.ok(afterDash > 9, `dash speed ${afterDash}`);
  runTicks(sim, 1, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, dash: true }),
    p2: makeInput({}),
  }));
  assert.ok(speedOf(player) < afterDash + 1.5, 'no second dash during cooldown');
  sim.drainEvents();
});

test('a marble bounces off a wall instead of passing through', () => {
  const world = createWorld([
    { min: { x: -10, y: -1, z: -30 }, max: { x: 10, y: 0, z: 10 } },
    { min: { x: -10, y: 0, z: -21 }, max: { x: 10, y: 3, z: -20 } },
  ]);
  const marbleState = {
    pos: { x: 0, y: RADIUS, z: -12 },
    vel: { x: 0, y: 0, z: -8 },
    grounded: true,
    onMover: -1,
  };
  let maxBack = -Infinity;
  let bounce = 0;
  for (let tick = 0; tick < 120; tick += 1) {
    const info = moveMarble(marbleState, { x: 0, z: -1 }, { world }, DT);
    bounce = Math.max(bounce, info.bounce);
    maxBack = Math.max(maxBack, marbleState.vel.z);
    assert.ok(marbleState.pos.z > -20.4, `passed the wall at ${marbleState.pos.z}`);
  }
  assert.ok(bounce > 5, `wall impact ${bounce}`);
  assert.ok(maxBack > 2, `bounced back at ${maxBack}`);
});

test('marbles bump each other elastically', () => {
  const sim = makeSim();
  place(sim, 0, { x: 0, y: RADIUS, z: 3 }, { vel: { x: 0, y: 0, z: -8 } });
  const front = place(sim, 1, { x: 0, y: RADIUS, z: 1.4 });
  const events = [];
  let minFrontVel = 0;
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    events.push(...sim.drainEvents());
    minFrontVel = Math.min(minFrontVel, front.vel.z);
  }
  assert.ok(events.some((event) => event.type === 'bump'));
  assert.ok(minFrontVel < -2.5, `front knocked to ${minFrontVel}`);
  assert.ok(front.pos.z < 1.4, 'front marble was shoved forward');
});

test('checkpoints record splits and falls respawn at the last checkpoint', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const cp1 = course.checkpoints[1];
  const player = place(sim, 0, {
    x: cp1.x, y: cp1.y + RADIUS, z: cp1.z + 2,
  }, { vel: { x: 0, y: 0, z: -7 } });
  place(sim, 1, { x: 25, y: RADIUS, z: 0 });
  const events = runTicks(sim, 40, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({}),
  }));
  assert.equal(player.checkpoint, 1);
  assert.equal(player.sectionTimes.length, 1);
  assert.ok(events.some((event) => event.type === 'checkpoint'));
  assert.ok(events.some((event) => event.type === 'feed'
    && event.data.text.includes('checkpoint 1')));

  // Drop below the course: one fall, a 1 second wait, then respawn at cp1.
  player.pos = { x: cp1.x, y: cp1.y - 9, z: cp1.z - 2 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.grounded = false;
  const fallEvents = runTicks(sim, 1, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.equal(player.falls, 1);
  assert.ok(player.respawnTimer > 0);
  assert.ok(fallEvents.some((event) => event.type === 'fall'));
  const expected = respawnPoint(sim.state, player, course);
  const respawnEvents = runTicks(sim, 80, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.equal(player.respawnTimer, 0);
  assert.ok(respawnEvents.some((event) => event.type === 'respawn'));
  assert.ok(Math.abs(player.pos.x - expected.x) < 0.01);
  assert.ok(Math.abs(player.pos.z - expected.z) < 1.5, `respawn z ${player.pos.z} vs ${expected.z}`);
  assert.ok(Math.abs(player.pos.y - (cp1.y + RADIUS)) < 0.8);
});

test('the first finisher ends the race 25 seconds later', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const finish = course.finish;
  const player = place(sim, 0, {
    x: finish.x, y: finish.y + RADIUS, z: finish.z + 4,
  }, { vel: { x: 0, y: 0, z: -8 } });
  place(sim, 1, { x: 25, y: RADIUS, z: 0 });
  const events = runTicks(sim, 60, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({}),
  }));
  assert.equal(player.finished, true);
  assert.equal(player.place, 1);
  assert.ok(events.some((event) => event.type === 'finish'));
  assert.ok(Math.abs(sim.state.finishAt - (player.finishTime + 25)) < 0.02);
  assert.equal(marble.isOver(sim.state, { time: sim.state.finishAt - 1 }), false);
  assert.equal(marble.isOver(sim.state, { time: sim.state.finishAt }), true);
  assert.deepEqual(sim.results().ranking[0], ['p1']);
});

test('boost strips launch a marble and respect their cooldown', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const strip = course.boosts[0];
  const player = place(sim, 0, {
    x: strip.x, y: strip.topY + RADIUS, z: strip.z + strip.hd - 1,
  }, { vel: { x: 0, y: 0, z: -2 } });
  place(sim, 1, { x: 30, y: strip.topY + RADIUS, z: strip.z });
  let maxSpeed = 0;
  const events = [];
  for (let tick = 0; tick < 45; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: -1 } }),
      p2: makeInput({}),
    });
    events.push(...sim.drainEvents());
    maxSpeed = Math.max(maxSpeed, speedOf(player));
  }
  assert.ok(events.some((event) => event.type === 'boost'));
  assert.ok(maxSpeed > 10, `boosted to ${maxSpeed}`);
});

test('spinning bars knock marbles off their line', () => {
  const sim = makeSim(2, { course: 'clockwork' });
  const course = courseById('clockwork');
  const spinner = course.spinners[0];
  const baseY = spinner.y - 0.78;
  place(sim, 0, {
    x: spinner.x, y: baseY + RADIUS, z: spinner.z + 5,
  }, { vel: { x: 0, y: 0, z: -7 } });
  place(sim, 1, { x: 30, y: baseY + RADIUS, z: spinner.z + 5 });
  const events = runTicks(sim, 75, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'spinnerHit'));
});

test('ferries are pure functions of time and carry a resting marble', () => {
  const course = courseById('clockwork');
  const mover = course.movers[0];
  for (let step = 0; step <= 40; step += 1) {
    const offset = ferryOffsetAt(mover, step * 0.5);
    assert.ok(offset >= -1e-9 && offset <= mover.travelX + 1e-9);
  }
  const block = ferryBlockAt(mover, 3);
  const centre = ferryCenterAt(mover, 3);
  assert.ok(Math.abs((block.min.x + block.max.x) / 2 - centre.x) < 1e-9);
  assert.equal(block.max.y, mover.topY);

  const sim = makeSim(2, { course: 'clockwork' });
  const startCentre = ferryCenterAt(mover, 0);
  const player = place(sim, 0, {
    x: startCentre.x, y: mover.topY + RADIUS, z: startCentre.z,
  });
  player.onMover = mover.id;
  place(sim, 1, { x: 30, y: mover.topY + RADIUS, z: startCentre.z });
  runTicks(sim, 150, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  const expectedX = startCentre.x
    + (ferryOffsetAt(mover, sim.time) - ferryOffsetAt(mover, 0));
  assert.ok(Math.abs(player.pos.x - expectedX) < 0.8,
    `carried to ${player.pos.x}, expected ${expectedX}`);
  assert.equal(player.falls, 0);
});

test('results rank teams by placement points and cap the section bonus', () => {
  const sim = makeSim(4, { course: 'candy-cliffs' }, 'teams');
  const [a, b, c, d] = sim.state.players;
  a.finished = true;
  a.finishTime = 60;
  a.place = 1;
  a.sectionTimes = [5, 5, 5, 5, 5, 5, 5];
  b.sectionTimes = [6, 6, 6, 6, 6, 6, 6];
  b.progress = 300;
  c.progress = 250;
  d.progress = 250;
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1'], ['p2'], ['p3', 'p4']]);
  assert.ok(Array.isArray(results.teamRanking));
  assert.equal(results.teamRanking.length, 2);
  // p1 holds every fastest section: 7 * 3 capped at 20.
  assert.equal(results.bonus.p1, 20);
});

test('predictSelf follows step movement for the same inputs', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const player = place(sim, 0, { x: 0, y: RADIUS, z: 2 });
  place(sim, 1, { x: 25, y: RADIUS, z: 2 });
  const clone = JSON.parse(JSON.stringify(sim.view().marbles[0]));
  const phases = [
    { ticks: 30, input: { move: { x: 0, y: -1 } } },
    { ticks: 1, input: { move: { x: 0, y: -1 }, dash: true } },
    { ticks: 29, input: { move: { x: 0, y: -1 } } },
    { ticks: 1, input: { move: { x: 0, y: -1 }, jump: true } },
    { ticks: 29, input: { move: { x: 0, y: -1 } } },
    { ticks: 20, input: { move: { x: 1, y: 0 } } },
    { ticks: 20, input: {} },
  ];
  for (const phase of phases) {
    for (let i = 0; i < phase.ticks; i += 1) {
      const viewBefore = sim.view();
      sim.step({ p1: makeInput(phase.input), p2: makeInput({}) });
      sim.drainEvents();
      marble.predictSelf(clone, makeInput(phase.input), DT, viewBefore);
      assert.ok(Math.abs(clone.x - player.pos.x) < 0.4, `x ${clone.x} vs ${player.pos.x}`);
      assert.ok(Math.abs(clone.y - player.pos.y) < 0.4, `y ${clone.y} vs ${player.pos.y}`);
      assert.ok(Math.abs(clone.z - player.pos.z) < 0.4, `z ${clone.z} vs ${player.pos.z}`);
    }
  }
});

test('a hard bot completes the course', () => {
  const players = [{
    id: 'p1', name: 'Solo', slot: 0, team: null, isBot: true, difficulty: 'hard',
  }];
  const sim = createSimulation(marble, {
    players, teams: [], mode: 'ffa', seed: 11, settings: { course: 'candy-cliffs' },
  });
  let guard = 0;
  while (!sim.isOver() && guard < 60 * 150) {
    sim.step({});
    sim.drainEvents();
    guard += 1;
  }
  const player = sim.state.players[0];
  assert.equal(player.finished, true, `progress ${player.progress}`);
  assert.ok(player.finishTime < 90, `finish time ${player.finishTime}`);
});

test('the view for 8 marbles stays inside the size budget', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.marbles.length, 8);
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view is ${bytes} bytes`);
});

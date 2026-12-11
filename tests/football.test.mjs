import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createRng } from '../src/engine/rng.js';
import football from '../games/football/game.js';
import { pitchGeomOf } from '../games/football/pitch.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, aim, primary, secondary and dash.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  return {
    move: over.move || { x: 0, y: 0 },
    aim: over.aim || { x: 960, y: 540 },
    down: {
      primary: Boolean(over.primary),
      secondary: Boolean(over.secondary),
      jump: false,
      dash: Boolean(over.dash),
      ability: false,
      alt: false,
    },
    pressed: {
      primary: Boolean(over.primaryPressed),
      secondary: Boolean(over.secondaryPressed),
      jump: false,
      dash: Boolean(over.dash),
      ability: false,
      alt: false,
    },
  };
}

/**
 * Create a simulation with human players in two teams.
 * @param {number} count - Player count.
 * @param {object} [settings] - Lobby settings (for example the pitch).
 * @returns {object} The simulation.
 */
function makeSim(count = 2, settings = {}) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: `t${index % 2}`,
    isBot: false,
    difficulty: null,
  }));
  const teams = [0, 1].map((index) => ({
    id: `t${index}`,
    name: `Team ${index + 1}`,
    colorIndex: index,
    members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
  }));
  return createSimulation(football, {
    players, teams, mode: 'teams', seed: 42, settings,
  });
}

/**
 * Create an all-bot simulation with a difficulty per player.
 * @param {Array<string>} difficulties - One difficulty per player.
 * @returns {object} The simulation.
 */
function makeBotSim(difficulties) {
  const players = difficulties.map((difficulty, index) => ({
    id: `p${index + 1}`,
    name: `Bot ${index + 1}`,
    slot: index,
    team: `t${index % 2}`,
    isBot: true,
    difficulty,
  }));
  const teams = [0, 1].map((index) => ({
    id: `t${index}`,
    name: `Team ${index + 1}`,
    colorIndex: index,
    members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
  }));
  return createSimulation(football, {
    players, teams, mode: 'teams', seed: 7, settings: { pitch: 'classic' },
  });
}

/**
 * Step a simulation for a number of ticks.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to run.
 * @param {Function} inputsForTick - Builds inputs for a tick index.
 * @returns {Array<object>} All events drained along the way.
 */
function runTicks(sim, ticks, inputsForTick) {
  const events = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step(inputsForTick(tick, sim));
    events.push(...sim.drainEvents());
  }
  return events;
}

/**
 * Step until a predicate over the drained events holds.
 * @param {object} sim - The simulation.
 * @param {number} maxTicks - Tick budget.
 * @param {Function} inputsForTick - Builds inputs for a tick index.
 * @param {Function} predicate - Tests the events seen so far.
 * @returns {{events: Array<object>, ticks: number}} The events and ticks used.
 */
function runUntil(sim, maxTicks, inputsForTick, predicate) {
  const events = [];
  for (let tick = 0; tick < maxTicks; tick += 1) {
    sim.step(inputsForTick(tick, sim));
    events.push(...sim.drainEvents());
    if (predicate(events)) {
      return { events, ticks: tick + 1 };
    }
  }
  return { events, ticks: maxTicks };
}

/**
 * Park every player far from the ball's lane.
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function parkPlayers(sim) {
  const spots = [
    { x: 300, y: 240 },
    { x: 1600, y: 240 },
    { x: 300, y: 840 },
    { x: 1600, y: 840 },
    { x: 520, y: 200 },
    { x: 1400, y: 880 },
  ];
  sim.state.players.forEach((player, index) => {
    const spot = spots[index % spots.length];
    player.x = spot.x;
    player.y = spot.y;
    player.vx = 0;
    player.vy = 0;
  });
}

test('setup places mirrored formations and picks the honest pitch', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  assert.equal(sim.state.pitchId, 'classic');
  assert.deepEqual(sim.state.props, []);
  // Two players are 1v1 on the compact pitch: the formation spot is the
  // original (875, 540) scaled from the centre into 1420x780.
  assert.equal(sim.state.pitchGeom.tier, 'compact');
  assert.equal(sim.state.pitchGeom.width, 1420);
  assert.equal(sim.state.pitchGeom.height, 780);
  assert.equal(sim.state.pitchGeom.goalWidth, 210);
  // The view omits posts (snapshot budget); pitchGeomOf rebuilds them.
  assert.equal(sim.view().pitchGeom.posts, undefined);
  assert.deepEqual(pitchGeomOf(sim.view().pitchGeom), sim.state.pitchGeom);
  const [p1, p2] = sim.state.players;
  assert.equal(p1.role, 'forward');
  assert.ok(Math.abs(p1.x - 889) < 1e-6, `p1 x ${p1.x}`);
  assert.equal(p1.attackDir, 1);
  assert.ok(Math.abs(p2.x - (960 * 2 - 889)) < 1e-6, `p2 x ${p2.x}`);
  assert.equal(p2.attackDir, -1);
  assert.equal(sim.state.ball.x, 960);

  const bumper = makeSim(2, { pitch: 'bumper' });
  const types = bumper.state.props.map((prop) => prop.type);
  assert.equal(types.filter((type) => type === 'bumper').length, 6);
  assert.equal(types.filter((type) => type === 'boost').length, 4);
  const geom = bumper.state.pitchGeom;
  for (const prop of bumper.state.props) {
    assert.ok(prop.x >= geom.left && prop.x <= geom.right, 'prop inside the pitch width');
    assert.ok(prop.y >= geom.top && prop.y <= geom.bottom, 'prop inside the pitch height');
  }

  const ice = makeSim(2, { pitch: 'ice' });
  assert.equal(ice.state.props[0].type, 'ice');
  assert.equal(ice.state.props[0].w, geom.width);
  assert.equal(ice.state.props[0].h, geom.height);
});

test('the pitch grows with the team size and goals scale with it', () => {
  const tiers = new Map([
    [4, ['compact', 1420, 780, 210]],
    [6, ['medium', 1760, 940, 262]],
    [8, ['large', 2200, 1120, 312]],
  ]);
  for (const [count, [tier, width, height, goalWidth]] of tiers) {
    const sim = makeSim(count, { pitch: 'classic' });
    const geom = sim.state.pitchGeom;
    assert.equal(geom.tier, tier, `${count} players tier`);
    assert.equal(geom.width, width, `${count} players width`);
    assert.equal(geom.height, height, `${count} players height`);
    assert.equal(geom.goalWidth, goalWidth, `${count} players goal width`);
    assert.equal(geom.left, 960 - width / 2, 'pitch stays centred');
    assert.equal(geom.top, 540 - height / 2, 'pitch stays centred');
    assert.equal(geom.posts.length, 4);
    assert.equal(geom.posts[0].x, geom.left);
    assert.equal(geom.posts[2].x, geom.right);
    for (const player of sim.state.players) {
      assert.ok(player.homeX >= geom.left && player.homeX <= geom.right, 'formation inside');
      assert.ok(player.homeY >= geom.top && player.homeY <= geom.bottom, 'formation inside');
      assert.ok(player.x >= geom.left && player.y >= geom.top, 'spawn inside');
    }
    // Area per player stays in a narrow band across the sizes.
    const perPlayer = (width * height) / count;
    assert.ok(perPlayer > 260000 && perPlayer < 320000, `${count} players area per player ${perPlayer}`);
  }
});

test('running into the ball dribbles it ahead', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  p1.x = 700;
  p1.y = 540;
  p2.x = 1500;
  p2.y = 300;
  sim.state.ball.x = 758;
  sim.state.ball.y = 540;

  const { events } = runUntil(sim, 30, () => ({
    p1: makeInput({ move: { x: 1, y: 0 }, aim: { x: 1200, y: 540 } }),
    p2: makeInput({}),
  }), (seen) => sim.state.ball.lastTouchId === 'p1');
  assert.equal(sim.state.ball.lastTouchId, 'p1');
  assert.ok(sim.state.ball.vx > 200, `ball vx ${sim.state.ball.vx}`);
  assert.ok(sim.state.ball.x > p1.x);
  assert.ok(events.some((event) => event.type === 'touch'));
});

test('a pass goes to the teammate nearest the aim line and banks the assist', () => {
  const sim = makeSim(6, { pitch: 'classic' });
  const byId = Object.fromEntries(sim.state.players.map((player) => [player.id, player]));
  byId.p1.x = 500;
  byId.p1.y = 540;
  byId.p3.x = 1100;
  byId.p3.y = 540;
  byId.p5.x = 760;
  byId.p5.y = 430;
  byId.p2.x = 900;
  byId.p2.y = 220;
  byId.p4.x = 1500;
  byId.p4.y = 220;
  byId.p6.x = 1300;
  byId.p6.y = 850;
  sim.state.ball.x = 558;
  sim.state.ball.y = 540;

  sim.step({
    p1: makeInput({
      secondaryPressed: true,
      aim: { x: 1800, y: 540 },
    }),
    p2: makeInput({}),
    p3: makeInput({ aim: { x: 1800, y: 540 } }),
    p4: makeInput({}),
    p5: makeInput({}),
    p6: makeInput({}),
  });
  const kicked = sim.drainEvents().find((event) => event.type === 'kick');
  assert.ok(kicked);
  assert.equal(kicked.data.kind, 'pass');
  assert.equal(kicked.data.toId, 'p3');
  assert.ok(sim.state.ball.vx > 500);
  assert.ok(Math.abs(sim.state.ball.vy) < 80);
  assert.equal(sim.state.ball.passFromId, 'p1');

  runTicks(sim, 140, () => sim.state.players
    .map((player) => player.id)
    .reduce((inputs, id) => ({ ...inputs, [id]: makeInput({}) }), {}));
  assert.equal(sim.state.ball.pendingAssistId, 'p1');
});

test('a charged shot is much faster than a tap, and needs the ball close', () => {
  const shootSpeed = (holdTicks) => {
    const sim = makeSim(2, { pitch: 'classic' });
    const [p1, p2] = sim.state.players;
    p1.x = 800;
    p1.y = 540;
    p2.x = 1600;
    p2.y = 250;
    sim.state.ball.x = 858;
    sim.state.ball.y = 540;
    const aim = { x: 1800, y: 540 };
    runTicks(sim, holdTicks, () => ({
      p1: makeInput({ primary: true, aim }),
      p2: makeInput({}),
    }));
    sim.step({ p1: makeInput({ aim }), p2: makeInput({}) });
    sim.drainEvents();
    return Math.hypot(sim.state.ball.vx, sim.state.ball.vy);
  };

  const tap = shootSpeed(1);
  const full = shootSpeed(60);
  assert.ok(tap > 500 && tap < 640, `tap speed ${tap}`);
  assert.ok(full > 1050, `full speed ${full}`);

  const far = makeSim(2, { pitch: 'classic' });
  const [fp1, fp2] = far.state.players;
  fp1.x = 300;
  fp1.y = 540;
  fp2.x = 1600;
  fp2.y = 250;
  far.state.ball.x = 1100;
  far.state.ball.y = 540;
  runTicks(far, 40, () => ({
    p1: makeInput({ primary: true, aim: { x: 1800, y: 540 } }),
    p2: makeInput({}),
  }));
  far.step({
    p1: makeInput({ aim: { x: 1800, y: 540 } }),
    p2: makeInput({}),
  });
  assert.equal(Math.hypot(far.state.ball.vx, far.state.ball.vy), 0);
});

test('moving sideways after a charged shot bends the ball', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  const [p1, p2] = sim.state.players;
  p1.x = 900;
  p1.y = 540;
  p2.x = 1500;
  p2.y = 250;
  sim.state.ball.x = 958;
  sim.state.ball.y = 540;
  const aim = { x: 1800, y: 540 };
  runTicks(sim, 45, () => ({
    p1: makeInput({ primary: true, aim }),
    p2: makeInput({}),
  }));
  sim.step({ p1: makeInput({ aim }), p2: makeInput({}) });
  sim.drainEvents();
  assert.ok(sim.state.ball.vx > 800);
  assert.equal(sim.state.ball.vy, 0);

  runTicks(sim, 18, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, aim }),
    p2: makeInput({}),
  }));
  assert.ok(sim.state.ball.vy < -60, `ball vy ${sim.state.ball.vy}`);
  assert.ok(sim.state.ball.vx > 500);
});

test('a dash into the ball carrier stuns them and wins the ball', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  const [p1, p2] = sim.state.players;
  p1.x = 760;
  p1.y = 540;
  p2.x = 900;
  p2.y = 540;
  sim.state.ball.x = 950;
  sim.state.ball.y = 540;
  sim.state.ball.lastTouchId = 'p2';
  sim.state.ball.lastTouchTeam = 't1';

  runUntil(sim, 30, (tick) => ({
    p1: makeInput({
      move: { x: 1, y: 0 },
      aim: { x: 1200, y: 540 },
      dash: tick === 0,
    }),
    p2: makeInput({ aim: { x: 1300, y: 540 } }),
  }), (seen) => seen.some((event) => event.type === 'tackle'));

  assert.equal(p1.tackles, 1);
  assert.ok(p2.stunTime > 0.25, `victim stun ${p2.stunTime}`);
  assert.ok(p1.dashCooldown > 1.5);
  assert.equal(sim.state.ball.lastTouchId, 'p1');
  assert.ok(sim.state.ball.vx > 200, `ball vx ${sim.state.ball.vx}`);
});

test('a dash into a player without the ball stuns the tackler', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  const [p1, p2] = sim.state.players;
  p1.x = 760;
  p1.y = 540;
  p2.x = 900;
  p2.y = 540;
  sim.state.ball.x = 400;
  sim.state.ball.y = 250;

  const { events } = runUntil(sim, 30, (tick) => ({
    p1: makeInput({
      move: { x: 1, y: 0 },
      aim: { x: 1200, y: 540 },
      dash: tick === 0,
    }),
    p2: makeInput({ aim: { x: 1300, y: 540 } }),
  }), (seen) => seen.some((event) => event.type === 'tackle'));
  const tackle = events.find((event) => event.type === 'tackle');
  assert.equal(tackle.data.success, false);
  assert.ok(p1.stunTime > 0.4, `tackler stun ${p1.stunTime}`);
  assert.equal(p2.stunTime, 0);
  assert.equal(p1.tackles, 0);
});

test('a dash that whiffs stuns the tackler when it ends', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  const [p1, p2] = sim.state.players;
  p1.x = 600;
  p1.y = 540;
  p2.x = 1600;
  p2.y = 250;
  sim.state.ball.x = 1500;
  sim.state.ball.y = 250;

  const { events } = runUntil(sim, 30, (tick) => ({
    p1: makeInput({
      move: { x: 1, y: 0 },
      aim: { x: 1200, y: 540 },
      dash: tick === 0,
    }),
    p2: makeInput({}),
  }), (seen) => seen.some((event) => event.type === 'tackleMiss'));
  assert.ok(events.some((event) => event.type === 'tackleMiss'));
  assert.ok(p1.stunTime > 0.45, `whiff stun ${p1.stunTime}`);
  assert.ok(p1.dashCooldown > 1.5);
});

test('a goal credits scorer and assist, then kickoff resets', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  const byId = Object.fromEntries(sim.state.players.map((player) => [player.id, player]));
  parkPlayers(sim);
  byId.p3.x = 1620;
  byId.p3.y = 540;
  sim.state.ball.x = 1700;
  sim.state.ball.y = 540;
  sim.state.ball.vx = 650;
  sim.state.ball.vy = 0;
  sim.state.ball.lastTouchId = 'p3';
  sim.state.ball.lastTouchTeam = 't0';
  sim.state.ball.pendingAssistId = 'p1';

  const { events } = runUntil(sim, 40, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), (seen) => seen.some((event) => event.type === 'goal'));
  const goal = events.find((event) => event.type === 'goal');
  assert.equal(sim.state.score.t0, 1);
  assert.equal(goal.data.scorerId, 'p3');
  assert.equal(goal.data.assistId, 'p1');
  assert.equal(byId.p3.goals, 1);
  assert.equal(byId.p1.assists, 1);
  assert.equal(sim.state.phase, 'goal');

  runTicks(sim, 130, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ));
  assert.equal(sim.state.phase, 'play');
  assert.equal(sim.state.ball.x, 960);
  assert.equal(sim.state.ball.y, 540);
  assert.equal(byId.p3.x, byId.p3.homeX);
  assert.equal(byId.p3.y, byId.p3.homeY);
});

test('an own goal scores for the other team and credits nobody', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  parkPlayers(sim);
  sim.state.ball.x = 220;
  sim.state.ball.y = 540;
  sim.state.ball.vx = -650;
  sim.state.ball.vy = 0;
  sim.state.ball.lastTouchId = 'p1';
  sim.state.ball.lastTouchTeam = 't0';
  sim.state.ball.lastKickId = 'p1';
  sim.state.ball.lastKickTeam = 't0';
  sim.state.ball.lastKickKind = 'dribble';
  sim.state.ball.lastKickAt = 0;

  const { events } = runUntil(sim, 40, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), (seen) => seen.some((event) => event.type === 'goal'));
  const goal = events.find((event) => event.type === 'goal');
  assert.equal(sim.state.score.t1, 1);
  assert.equal(goal.data.teamId, 't1');
  assert.equal(goal.data.scorerId, null);
  assert.equal(goal.data.ownGoal, true);
  assert.ok(sim.state.players.every((player) => player.goals === 0));
});

test('the ball bounces spin-free off a post', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  parkPlayers(sim);
  const post = sim.state.pitchGeom.posts[2];
  sim.state.ball.x = post.x - 120;
  sim.state.ball.y = post.y + 58;
  sim.state.ball.vx = 520;
  sim.state.ball.vy = -250;

  const { events } = runUntil(sim, 40, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }), (seen) => seen.some((event) => event.type === 'post'));
  assert.ok(events.some((event) => event.type === 'post'));
  assert.ok(sim.state.ball.vx < 0, `ball vx after post ${sim.state.ball.vx}`);
  assert.deepEqual(sim.state.score, { t0: 0, t1: 0 });
});

test('a settle goal at the whistle counts and levels into golden goal', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  sim.state.score = { t0: 0, t1: 1 };
  sim.state.matchTime = 179.95;
  sim.state.players.forEach((player, index) => {
    player.x = 300 + index * 300;
    player.y = 260;
    player.vx = 0;
    player.vy = 0;
  });
  sim.state.ball.x = 1320;
  sim.state.ball.y = 540;
  sim.state.ball.vx = 880;
  sim.state.ball.vy = 0;

  const events = runTicks(sim, 130, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ));
  assert.ok(events.some((event) => event.type === 'whistle'));
  assert.ok(events.some((event) => event.type === 'goal'));
  assert.equal(sim.state.score.t0, 1);
  assert.equal(sim.state.score.t1, 1);
  assert.equal(sim.state.golden, true);
  assert.equal(sim.state.phase, 'play');
});

test('the whistle settle with no goal goes to the finale', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  sim.state.score = { t0: 2, t1: 1 };
  sim.state.matchTime = 179.99;

  runUntil(sim, 400, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), () => sim.isOver());
  assert.equal(sim.isOver(), true);
  assert.equal(sim.state.winnerTeam, 't0');
  const results = sim.results();
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
});

test('golden goal ends the match at the next goal', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  sim.state.score = { t0: 1, t1: 1 };
  sim.state.matchTime = 179.99;
  runTicks(sim, 4, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ));
  assert.equal(sim.state.golden, true);
  assert.equal(sim.state.phase, 'play');

  const byId = Object.fromEntries(sim.state.players.map((player) => [player.id, player]));
  parkPlayers(sim);
  byId.p3.x = 1650;
  byId.p3.y = 540;
  sim.state.ball.x = 1720;
  sim.state.ball.y = 540;
  sim.state.ball.vx = 650;
  sim.state.ball.vy = 0;
  sim.state.ball.lastTouchId = 'p3';
  sim.state.ball.lastTouchTeam = 't0';

  runUntil(sim, 40, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), (seen) => seen.some((event) => event.type === 'goal'));
  assert.equal(sim.state.score.t0, 2);
  assert.equal(sim.state.phase, 'finale');

  runUntil(sim, 300, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), () => sim.isOver());
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results().teamRanking, [['t0'], ['t1']]);
});

test('golden goal expiry stays a draw', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  sim.state.score = { t0: 0, t1: 0 };
  sim.state.matchTime = 179.99;
  runTicks(sim, 4, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ));
  assert.equal(sim.state.golden, true);

  sim.state.overtimeTime = 59.99;
  runUntil(sim, 400, () => Object.fromEntries(
    sim.state.players.map((player) => [player.id, makeInput({})]),
  ), () => sim.isOver());
  assert.equal(sim.isOver(), true);
  assert.equal(sim.state.winnerTeam, null);
  assert.deepEqual(sim.results().teamRanking, [['t0', 't1']]);
});

test('ranking puts the winning team first, then goals, assists, tackles', () => {
  const sim = makeSim(4, { pitch: 'classic' });
  sim.state.score = { t0: 2, t1: 1 };
  const byId = Object.fromEntries(sim.state.players.map((player) => [player.id, player]));
  byId.p1.goals = 2;
  byId.p1.assists = 1;
  byId.p3.goals = 1;
  byId.p3.assists = 2;
  byId.p3.tackles = 5;
  byId.p2.goals = 1;
  byId.p2.tackles = 9;

  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1'], ['p3'], ['p2'], ['p4']]);
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
  assert.equal(results.bonus.p1, 7);
  assert.equal(results.bonus.p3, 5);
  assert.equal(results.bonus.p2, 3);
  assert.equal(results.bonus.p4, undefined);
  assert.ok(results.highlights.length <= 3);
  assert.ok(results.highlights.some((line) => line.includes('won 2-1')));
});

test('the view fits the budget with 8 players', () => {
  const sim = makeSim(8, { pitch: 'classic' });
  const view = sim.view();
  assert.ok(JSON.stringify(view).length < 2048, `view ${JSON.stringify(view).length} bytes`);
  assert.equal(view.players.length, 8);
  assert.equal(view.ball.length, 1);
  assert.equal(view.ball[0].id, 'ball');
  assert.deepEqual(view.score, { t0: 0, t1: 0 });
  for (const field of ['id', 'x', 'y', 'vx', 'vy', 'facing', 'charge', 'charging', 'stun', 'dash', 'dashCd']) {
    assert.ok(field in view.players[0], `missing ${field}`);
  }
});

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2, { pitch: 'classic' });
  const [p1, p2] = sim.state.players;
  p1.x = 700;
  p1.y = 540;
  p2.x = 1700;
  p2.y = 250;
  sim.state.ball.x = 300;
  sim.state.ball.y = 250;
  const clone = JSON.parse(JSON.stringify(
    sim.view().players.find((player) => player.id === 'p1'),
  ));

  const phases = [
    { ticks: 25, move: { x: 1, y: 0 }, offset: { x: 400, y: 0 } },
    { ticks: 35, move: { x: 1, y: 0 }, offset: { x: 400, y: 0 }, dash: true },
    { ticks: 20, move: { x: 0, y: -1 }, offset: { x: 0, y: -400 } },
  ];
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const dash = Boolean(phase.dash) && tick === 0;
      const liveInput = makeInput({
        move: phase.move,
        dash,
        aim: { x: p1.x + phase.offset.x, y: p1.y + phase.offset.y },
      });
      const cloneInput = makeInput({
        move: phase.move,
        dash,
        aim: { x: clone.x + phase.offset.x, y: clone.y + phase.offset.y },
      });
      sim.step({ p1: liveInput, p2: makeInput({}) });
      sim.drainEvents();
      football.predictSelf(clone, cloneInput, DT, sim.view());
      assert.ok(Math.abs(clone.x - p1.x) < 1e-6, `x ${clone.x} vs ${p1.x}`);
      assert.ok(Math.abs(clone.y - p1.y) < 1e-6, `y ${clone.y} vs ${p1.y}`);
      assert.ok(Math.abs(clone.vx - p1.vx) < 1e-6, `vx ${clone.vx} vs ${p1.vx}`);
      assert.ok(Math.abs(clone.vy - p1.vy) < 1e-6, `vy ${clone.vy} vs ${p1.vy}`);
    }
  }
});

test('bots of every difficulty play finite ticks on the pitch', () => {
  const sim = makeBotSim(['easy', 'normal', 'hard', 'normal', 'easy', 'hard']);
  const events = [];
  for (let tick = 0; tick < 600; tick += 1) {
    sim.step({});
    events.push(...sim.drainEvents());
  }
  const geom = sim.state.pitchGeom;
  for (const player of sim.state.players) {
    assert.ok(Number.isFinite(player.x) && Number.isFinite(player.y));
    assert.ok(player.x >= geom.left && player.x <= geom.right, `x ${player.x}`);
    assert.ok(player.y >= geom.top && player.y <= geom.bottom, `y ${player.y}`);
  }
  assert.ok(Number.isFinite(sim.state.ball.x));
  assert.ok(events.some((event) => event.type === 'touch' || event.type === 'kick'));
});

test('bot inputs are well formed for each difficulty', () => {
  const sim = makeBotSim(['easy', 'normal', 'hard', 'normal']);
  const rng = createRng(99);
  for (const player of sim.state.players) {
    const info = sim.state.players.length
      ? { id: player.id, difficulty: player.id === 'p1' ? 'easy' : player.id === 'p3' ? 'hard' : 'normal' }
      : null;
    const input = football.bot(sim.state, player.id, {
      players: [info],
      memory: {},
      rng,
      tick: 0,
    });
    assert.ok(Number.isFinite(input.move.x));
    assert.ok(Number.isFinite(input.move.y));
    assert.ok(Number.isFinite(input.aim.x));
  }
});

test('ice lets the ball run much farther than classic grass', () => {
  const roll = (pitch) => {
    const sim = makeSim(2, { pitch });
    parkPlayers(sim);
    sim.state.ball.x = 900;
    sim.state.ball.y = 540;
    sim.state.ball.vx = 600;
    sim.state.ball.vy = 0;
    runTicks(sim, 60, () => ({
      p1: makeInput({}),
      p2: makeInput({}),
    }));
    return {
      x: sim.state.ball.x,
      speed: Math.hypot(sim.state.ball.vx, sim.state.ball.vy),
    };
  };
  const classic = roll('classic');
  const ice = roll('ice');
  assert.ok(ice.x > classic.x + 100, `ice ${ice.x} classic ${classic.x}`);
  assert.ok(ice.speed > classic.speed + 100);
});

test('a bumper prop bounces the ball back', () => {
  const sim = makeSim(2, { pitch: 'bumper' });
  parkPlayers(sim);
  const bumper = sim.state.props.find((prop) => prop.type === 'bumper'
    && Math.abs(prop.x - 960) < 1 && prop.y < 540);
  assert.ok(bumper, 'expected the centre-top bumper');
  sim.state.ball.x = bumper.x - bumper.r - 200;
  sim.state.ball.y = bumper.y;
  sim.state.ball.vx = 520;
  sim.state.ball.vy = 0;

  const { events } = runUntil(sim, 80, () => ({
    p1: makeInput({}),
    p2: makeInput({}),
  }), (seen) => seen.some(
    (event) => event.type === 'propHit' && event.data.bodyId === 'ball',
  ));
  assert.ok(events.some((event) => event.type === 'propHit'));
  assert.ok(sim.state.ball.vx < 0, `ball vx ${sim.state.ball.vx}`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../games/golf/game.js';
import { holes, getHole } from '../games/golf/holes/index.js';
import {
  MAX_SPEED, collideBalls, moverCenterAt, stepBall, surfaceAt, windmillAngle,
} from '../games/golf/physics.js';
import { prepareHole, teeDirection, teePositions } from '../games/golf/geometry.js';
import { closestPointOnSegment, pointInPolygon } from '../src/engine/collide.js';
import { interpolateSnapshots } from '../src/net/interp.js';
import { createClientSync } from '../src/net/client-sync.js';
import { createSimulation } from '../src/engine/sim.js';

const HUMAN = { id: 'p1', name: 'Human', slot: 0, team: null, isBot: false, difficulty: null };

/**
 * Make a plain flat test hole with a rectangular outline.
 * @param {Array} [elements] - Extra hole elements.
 * @returns {object} The test hole.
 */
function flatHole(elements = []) {
  return {
    id: 'test-flat',
    course: 'meadow',
    name: 'Test flat',
    par: 2,
    tee: { x: 200, y: 300 },
    cup: { x: 1800, y: 300 },
    outline: [
      { x: 0, y: 0 }, { x: 1900, y: 0 }, { x: 1900, y: 1000 }, { x: 0, y: 1000 },
    ],
    elements,
  };
}

/**
 * Make a plain ball object for the physics functions.
 * @param {object} [overrides] - Fields to override.
 * @returns {object} The ball.
 */
function makeBall(overrides = {}) {
  return {
    id: 'p1', x: 200, y: 300, vx: 0, vy: 0,
    sunk: false, splashed: false, ghost: false, teleCooldown: 0, cupInside: false,
    ...overrides,
  };
}

/**
 * Step a ball with the physics until it rests, sinks or splashes.
 * @param {object} ball - The ball.
 * @param {object} hole - The hole.
 * @param {number} [maxTicks] - The tick budget.
 * @returns {Array} The physics events from the whole run.
 */
function runBall(ball, hole, maxTicks = 900) {
  const events = [];
  for (let tick = 0; tick < maxTicks; tick += 1) {
    stepBall(ball, hole, tick / 60, 1 / 60, events);
    if (ball.sunk || ball.splashed) break;
    if (Math.hypot(ball.vx, ball.vy) < 6) break;
  }
  return events;
}

/**
 * Make a one-human simulation, optionally pinned to a course.
 * @param {string} [course] - The course setting.
 * @returns {object} The simulation.
 */
function makeSim(course) {
  return createSimulation(game, {
    players: [HUMAN],
    mode: 'ffa',
    seed: 7,
    settings: course ? { course, holes: 3 } : {},
  });
}

/**
 * Shoot a human ball by pressing, holding and releasing at a pull point.
 * @param {object} sim - The simulation.
 * @param {object} aim - The pull-back point.
 * @returns {void}
 */
function shoot(sim, aim) {
  sim.step({ p1: { aim, down: { primary: true }, pressed: { primary: true } } });
  sim.step({ p1: { aim, down: { primary: true } } });
  sim.step({ p1: { aim, down: { primary: false } } });
}

test('a straight shot rolls and stops', () => {
  const ball = makeBall({ vx: 700, vy: 0 });
  runBall(ball, flatHole());
  const speed = Math.hypot(ball.vx, ball.vy);
  assert.ok(speed < 6, `ball should rest, speed was ${speed}`);
  assert.ok(ball.x > 610 && ball.x < 665, `ball should stop near x=638, was ${ball.x}`);
  assert.equal(ball.y, 300);
  assert.equal(ball.sunk, false);
  assert.equal(ball.splashed, false);
});

test('a fast ball cannot tunnel through a wall', () => {
  const hole = getHole('meadow-1');
  const ball = makeBall({ x: 700, y: 400, vx: 1400, vy: 0 });
  let maxX = -Infinity;
  for (let tick = 0; tick < 300; tick += 1) {
    stepBall(ball, hole, tick / 60, 1 / 60);
    maxX = Math.max(maxX, ball.x);
    if (Math.hypot(ball.vx, ball.vy) < 6) break;
  }
  // The wall sits at x=900 and the ball radius is 12.
  assert.ok(maxX <= 889, `ball crossed the wall line, max x was ${maxX}`);
});

test('a slow ball sinks and a fast ball lips out', () => {
  const hole = { ...flatHole(), cup: { x: 600, y: 300 } };

  const slow = makeBall({ x: 460, vx: 460, vy: 0 });
  runBall(slow, hole);
  assert.equal(slow.sunk, true, 'a slow ball reaching the cup should sink');

  const fastEvents = [];
  const fast = makeBall({ x: 460, vx: 900, vy: 0 });
  for (let tick = 0; tick < 900; tick += 1) {
    stepBall(fast, hole, tick / 60, 1 / 60, fastEvents);
    if (fast.sunk || fast.splashed) break;
    if (Math.hypot(fast.vx, fast.vy) < 6) break;
  }
  assert.equal(fast.sunk, false, 'a fast ball should not sink');
  assert.ok(fastEvents.some((event) => event.type === 'lipOut'), 'a fast ball should lip out');
  assert.ok(fast.x < 580, `a lipped-out ball should bounce away, x was ${fast.x}`);
});

test('a slow ball sinks from all four directions', () => {
  const hole = { ...flatHole(), cup: { x: 900, y: 500 } };
  const approaches = [
    [740, 500, 430, 0],
    [1060, 500, -430, 0],
    [900, 340, 0, 430],
    [900, 660, 0, -430],
  ];
  for (const [x, y, vx, vy] of approaches) {
    const ball = makeBall({ x, y, vx, vy });
    runBall(ball, hole);
    assert.equal(ball.sunk, true, `ball knocked in from ${x},${y} should sink`);
  }
});

test('a full power shot rolls comfortably across a hole', () => {
  const hole = {
    ...flatHole(),
    cup: { x: 1800, y: 900 },
    outline: [
      { x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 1000 }, { x: 0, y: 1000 },
    ],
  };
  const ball = makeBall({ vx: MAX_SPEED, vy: 0 });
  runBall(ball, hole, 1200);
  const travelled = ball.x - 200;
  assert.ok(travelled > 2400, `full power should travel over 2400px on grass, went ${travelled}`);
});

test('a brisk ball rolls over the cup without sinking or lipping out', () => {
  const hole = { ...flatHole(), cup: { x: 600, y: 300 } };
  // 500 px/s from 140 px out crosses the rim at about 340 px/s and the
  // centre at about 305 px/s: above the sink speed, below lip-out.
  const ball = makeBall({ x: 460, vx: 500, vy: 0 });
  const events = runBall(ball, hole);
  assert.equal(ball.sunk, false, 'a brisk ball should roll over the cup');
  assert.equal(events.some((event) => event.type === 'lipOut'), false,
    'a brisk ball should not lip out');
  assert.ok(ball.x > 620, `a brisk ball should continue past the cup, stopped at ${ball.x}`);
});

test('moving obstacles ride in the snapshot at the host positions', () => {
  const sim = makeSim('glacier');
  sim.state.holeId = 'glacier-3';
  for (let tick = 0; tick < 90; tick += 1) sim.step({});
  sim.drainEvents();
  const hole = getHole('glacier-3');
  const prep = prepareHole(hole);
  const view = sim.view();
  // The snapshot time is the last stepped tick's start time, within a
  // tick of the simulation clock.
  assert.ok(Math.abs(view.time - sim.time) < 0.03,
    `view time ${view.time} should match the host time ${sim.time}`);
  assert.equal(view.movers.length, prep.movers.length);
  prep.movers.forEach((mover, index) => {
    const expected = moverCenterAt(mover, view.time);
    const row = view.movers[index];
    // Within the snapshot time's 0.01 s rounding (a mover covers about
    // 1 px in that long at its fastest).
    assert.ok(Math.abs(row.x - expected.x) < 0.6 && Math.abs(row.y - expected.y) < 0.6,
      `mover ${index} snapshot ${row.x},${row.y} vs host ${expected.x},${expected.y}`);
  });

  const windmillSim = makeSim('meadow');
  windmillSim.state.holeId = 'meadow-3';
  for (let tick = 0; tick < 75; tick += 1) windmillSim.step({});
  const windmillHole = getHole('meadow-3');
  const windmillView = windmillSim.view();
  assert.equal(windmillView.windmills.length, 1);
  const expectedAngle = windmillAngle(
    prepareHole(windmillHole).windmills[0],
    windmillView.time,
  );
  let diff = Math.abs(windmillView.windmills[0].angle - expectedAngle) % (Math.PI * 2);
  if (diff > Math.PI) diff = Math.PI * 2 - diff;
  assert.ok(diff < 0.011, `windmill snapshot angle off by ${diff}`);
});

test('a client interpolates snapshot movers instead of freezing them', () => {
  const sim = makeSim('glacier');
  sim.state.holeId = 'glacier-3';
  for (let tick = 0; tick < 60; tick += 1) sim.step({});
  const first = sim.view();
  for (let tick = 0; tick < 90; tick += 1) sim.step({});
  const second = sim.view();
  const firstMover = first.movers[0];
  const secondMover = second.movers[0];
  assert.ok(Math.abs(secondMover.y - firstMover.y) > 20,
    'the mover should actually move between the two snapshots');

  const interpolated = interpolateSnapshots(
    [{ sentAt: 1000, view: first }, { sentAt: 1900, view: second }],
    1450,
    game.entities,
  );
  const mid = interpolated.movers[0];
  assert.ok(mid.y > Math.min(firstMover.y, secondMover.y)
    && mid.y < Math.max(firstMover.y, secondMover.y),
    `interpolated mover y ${mid.y} should lie between ${firstMover.y} and ${secondMover.y}`);

  // The same pair of snapshots through a real client sync: the view a
  // client renders halfway between them carries the mover halfway too.
  const handlers = new Map();
  const room = {
    on(type, handler) {
      handlers.set(type, handler);
      return () => handlers.delete(type);
    },
    send() {},
    sendToHost() {},
  };
  let nowMs = 1000;
  const client = createClientSync({ room, game, myId: 'p1', now: () => nowMs });
  handlers.get('snap')({ tick: 60, sentAt: 1000, ack: {}, view: first, events: [] });
  handlers.get('snap')({ tick: 150, sentAt: 1900, ack: {}, view: second, events: [] });
  nowMs = 1550; // renders 100 ms behind: exactly the snapshots' midpoint
  const clientView = client.getView();
  assert.ok(Math.abs(clientView.movers[0].y - mid.y) < 1,
    `client mover y ${clientView.movers[0].y} vs interpolated ${mid.y}`);
  assert.ok(Math.abs(clientView.time - second.time) < 0.011,
    'client sees the snapshot clock');
  client.destroy();
});

test('a slow ball already over the cup drops in', () => {
  const hole = { ...flatHole(), cup: { x: 900, y: 500 } };
  const ball = makeBall({ x: 905, y: 500, vx: 100, vy: 0, cupInside: true });
  runBall(ball, hole);
  assert.equal(ball.sunk, true, 'a slow ball inside the cup should sink');
});

test('ghost balls let other balls pass through until solid balls bump', () => {
  const solid = makeBall({ id: 'p1', x: 100, y: 100, vx: 200, vy: 0 });
  const ghost = makeBall({ id: 'p2', x: 115, y: 100, vx: 0, vy: 0, ghost: true });
  const events = [];
  collideBalls([solid, ghost], events);
  assert.equal(events.length, 0, 'a ghost ball must not bump');
  assert.equal(solid.vx, 200);
  assert.equal(ghost.vx, 0);
  assert.equal(solid.x, 100);
  assert.equal(ghost.x, 115);

  ghost.ghost = false;
  collideBalls([solid, ghost], events);
  assert.ok(events.some((event) => event.type === 'bump'), 'solid balls should bump');
  assert.ok(ghost.vx > 0, 'the knocked ball should be kicked away');
});

test('balls start as ghosts on the tee and turn solid after their first shot', () => {
  const players = Array.from({ length: 8 }, (_, index) => ({
    id: `p${index + 1}`, name: `Player ${index + 1}`, slot: index,
    team: null, isBot: false, difficulty: null,
  }));
  const sim = createSimulation(game, {
    players, mode: 'ffa', seed: 7, settings: { course: 'meadow', holes: 3 },
  });
  assert.ok(sim.state.balls.every((ball) => ball.ghost === true), 'every tee ball is a ghost');
  assert.ok(sim.view().balls.every((ball) => ball.ghost === true), 'the view carries the ghost flag');
  assert.equal(sim.view().wideTee, true, 'eight balls use the wide tee');

  // Shoot p1 east from wherever it stands on the wide tee.
  const firstBall = sim.state.balls[0];
  shoot(sim, { x: firstBall.x - 200, y: firstBall.y });
  const first = sim.state.balls[0];
  assert.equal(first.strokes, 1);
  assert.equal(first.ghost, false, 'a shot ball becomes solid');
  assert.ok(sim.state.balls.slice(1).every((ball) => ball.ghost === true),
    'the others are still waiting ghosts');
});

test('water sends the ball back to the shot start with a penalty stroke', () => {
  const sim = makeSim('desert');
  const state = sim.state;
  state.holeId = 'desert-2';
  const ball = state.balls[0];
  Object.assign(ball, {
    x: 800, y: 235, vx: 0, vy: 0, strokes: 0,
    sunk: false, capped: false, ghost: false, aiming: false,
    lastX: 800, lastY: 235, sunkAt: null, teleCooldown: 0, cupInside: false,
  });
  state.holeTime = 0;
  state.timeLeft = 60;
  state.phase = 'play';

  shoot(sim, { x: 600, y: 235 });
  for (let tick = 0; tick < 300; tick += 1) {
    if (ball.strokes >= 2 && ball.x === 800 && ball.y === 235) break;
    sim.step({});
  }
  assert.equal(ball.strokes, 2, 'one shot plus one penalty stroke');
  assert.equal(ball.x, 800);
  assert.equal(ball.y, 235);
  assert.equal(ball.vx, 0);
  assert.equal(ball.sunk, false);
});

test('a teleporter exits at the paired portal with the exit heading', () => {
  const hole = getHole('desert-3');
  const portal = hole.elements.find((element) => element.type === 'teleporter');
  const ball = makeBall({ x: portal.a.x - 320, y: portal.a.y, vx: 620, vy: 0 });
  const events = [];
  let teleported = false;
  for (let tick = 0; tick < 600; tick += 1) {
    stepBall(ball, hole, tick / 60, 1 / 60, events);
    if (events.some((event) => event.type === 'teleport')) {
      teleported = true;
      break;
    }
    if (ball.sunk || ball.splashed) break;
  }
  assert.equal(teleported, true, 'the ball should enter the teleporter');
  const exit = portal.b;
  assert.ok(Math.hypot(ball.x - exit.x, ball.y - exit.y) < 60, 'ball should leave near portal b');
  const angle = Math.atan2(ball.vy, ball.vx);
  assert.ok(Math.abs(angle - exit.angle) < 0.01, `exit heading was ${angle}`);
  assert.ok(Math.hypot(ball.vx, ball.vy) > 40, 'the ball should keep its speed');
});

test('a pull under 15 px is a cancel, not a shot', () => {
  const sim = makeSim('meadow');
  const ball = sim.state.balls[0];
  shoot(sim, { x: ball.x - 10, y: ball.y });
  assert.equal(ball.strokes, 0);
  assert.equal(ball.aiming, false);
  assert.equal(ball.vx, 0);
});

test('the eighth stroke without sinking scores the cap', () => {
  const sim = makeSim('meadow');
  const state = sim.state;
  const ball = state.balls[0];
  ball.strokes = 7;
  shoot(sim, { x: ball.x - 60, y: ball.y });
  for (let tick = 0; tick < 600; tick += 1) {
    if (ball.capped) break;
    sim.step({});
  }
  assert.equal(ball.strokes, 8);
  assert.equal(ball.capped, true);
  assert.equal(state.holeScores.p1[0], 10);
});

test('every hole has its tee and cup inside the outline and out of hazards', () => {
  for (const hole of holes) {
    assert.equal(hole.outline[0].y >= 120, true, `${hole.id} leaves room for the HUD`);
    for (const point of [hole.tee, hole.cup]) {
      assert.equal(pointInPolygon(point, hole.outline), true, `${hole.id} point inside outline`);
      assert.equal(surfaceAt(hole, point).water, false, `${hole.id} point not in water`);
    }

    // The eight-ball tee row: centred on the tee, at least 96 px between
    // neighbours (three ball diameters of clear gap), inside the outline
    // and out of the water.
    const positions = teePositions(hole, 8);
    assert.deepEqual(positions[0] && teePositions(hole, 1)[0], hole.tee,
      `${hole.id} a lone ball starts on the tee mark`);
    for (let index = 0; index < positions.length; index += 1) {
      const point = positions[index];
      assert.equal(pointInPolygon(point, hole.outline), true, `${hole.id} tee row inside`);
      assert.equal(surfaceAt(hole, point).water, false, `${hole.id} tee row not in water`);
      for (let other = index + 1; other < positions.length; other += 1) {
        const apart = Math.hypot(point.x - positions[other].x, point.y - positions[other].y);
        assert.ok(apart >= 96, `${hole.id} tee balls ${index} and ${other} only ${apart}px apart`);
      }
    }

    // The cup stands clear of every wall, so it can be approached (and
    // sunk) from any side.
    for (const segment of prepareHole(hole).segments) {
      const closest = closestPointOnSegment(hole.cup, segment.a, segment.b);
      const apart = Math.hypot(hole.cup.x - closest.x, hole.cup.y - closest.y);
      assert.ok(apart >= 100, `${hole.id} cup only ${apart}px from a wall`);
    }

    // The HUD band above the outline stays empty.
    for (const point of hole.outline) {
      assert.ok(point.y >= 110, `${hole.id} outline point y=${point.y} is in the HUD band`);
    }
  }
});

test('five or more balls spread over a wide two-column tee', () => {
  for (const hole of holes) {
    const dir = teeDirection(hole);
    for (const count of [5, 6, 7, 8]) {
      const positions = teePositions(hole, count);
      assert.equal(positions.length, count);
      // Along-row span stays short: at most 3 pitches of four per column.
      const along = positions.map((point) => (point.x - hole.tee.x) * dir.x + (point.y - hole.tee.y) * dir.y);
      assert.ok(Math.max(...along) - Math.min(...along) <= 288,
        `${hole.id} ${count} balls along span ${Math.max(...along) - Math.min(...along)}`);
      for (const point of positions) {
        assert.equal(pointInPolygon(point, hole.outline), true, `${hole.id} wide tee inside`);
        assert.equal(surfaceAt(hole, point).water, false, `${hole.id} wide tee not in water`);
      }
      for (let index = 0; index < positions.length; index += 1) {
        for (let other = index + 1; other < positions.length; other += 1) {
          const apart = Math.hypot(
            positions[index].x - positions[other].x,
            positions[index].y - positions[other].y,
          );
          assert.ok(apart >= 96, `${hole.id} ${count} balls only ${apart}px apart`);
        }
      }
    }
    // Below five balls the single row is unchanged.
    const four = teePositions(hole, 4);
    const along4 = four.map((point) => (point.x - hole.tee.x) * dir.x + (point.y - hole.tee.y) * dir.y);
    assert.equal(Math.max(...along4) - Math.min(...along4), 288);
  }
});

test('a normal bot finishes every hole in at most par + 3 on average', () => {
  // Six seeds per course: a 3-hole round now draws 3 of the course's 4
  // holes, so this also covers every hole (asserted below).
  const seeds = [11, 22, 33, 44, 55, 66];
  const strokesByHole = new Map(holes.map((hole) => [hole.id, []]));
  const bot = [{
    id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty: 'normal',
  }];

  for (const course of ['meadow', 'desert', 'glacier']) {
    for (const seed of seeds) {
      const sim = createSimulation(game, {
        players: bot, mode: 'ffa', seed, settings: { course, holes: 3 },
      });
      let guard = 0;
      while (!sim.isOver() && guard < 225 * 60) {
        sim.step({});
        guard += 1;
      }
      assert.equal(sim.isOver(), true, `${course} seed ${seed} should finish`);
      const scores = sim.state.holeScores.p1;
      assert.equal(scores.length, 3);
      sim.state.holeIds.forEach((holeId, index) => {
        strokesByHole.get(holeId).push(scores[index]);
      });
    }
  }

  for (const hole of holes) {
    const strokes = strokesByHole.get(hole.id);
    assert.ok(strokes.length > 0, `${hole.id} was never played in the bot rounds`);
    const average = strokes.reduce((total, value) => total + value, 0) / strokes.length;
    assert.ok(
      average <= hole.par + 3,
      `${hole.id}: normal bot averaged ${average} strokes, par is ${hole.par}`,
    );
  }
});

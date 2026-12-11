import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../games/tower/game.js';
import {
  CRANE_CLEARANCE_METRES, CRANE_MIN_CLEARANCE_METRES, objectBottomOffset, objectById,
  rotatedPoints,
} from '../games/tower/objects.js';
import {
  placeObject, hasPhysicsWorld, cleanupPhysics, craneFrequencyAt, craneMaxSpeedAt,
  destroyObject,
} from '../games/tower/physics.js';
import { finaleSchedule } from '../games/tower/finale-timeline.js';
import {
  GROUND_Y, RAIL_Y, finaleScaleFor, finaleTallest, laneGeometry,
} from '../games/tower/render/layout.js';
import { buildSecondsFromSettings, settledHeight } from '../games/tower/rules.js';
import { createSimulation } from '../src/engine/sim.js';

/**
 * Make a participant for a test simulation.
 * @param {number} index - The player index.
 * @param {string} difficulty - Bot difficulty, or 'human'.
 * @returns {object} The participant.
 */
function participant(index, difficulty) {
  const isBot = difficulty !== 'human';
  return {
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot,
    difficulty: isBot ? difficulty : null,
  };
}

/**
 * Make a simulation and remember to release its physics worlds.
 * @param {Array<object>} players - The participants.
 * @param {number} seed - The round seed.
 * @returns {object} The simulation.
 */
function makeSim(players, seed) {
  return createSimulation(game, { players, mode: 'ffa', seed, settings: {} });
}

/**
 * Step a simulation for a number of ticks, collecting event types.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to step.
 * @param {Array} [events] - Optional array to collect events into.
 * @returns {void}
 */
function stepTicks(sim, ticks, events) {
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step({});
    if (events) events.push(...sim.drainEvents());
  }
}

/**
 * World-space polygon points for an object at a centre and angle.
 * @param {object} def - The object definition.
 * @param {number} x - The centre x in metres.
 * @param {number} y - The centre y in metres.
 * @param {number} angle - The rotation in radians.
 * @returns {Array<Array<number>>} The polygon points.
 */
function polygonPoints(def, x, y, angle) {
  return rotatedPoints(def, angle).map(([pointX, pointY]) => [x + pointX, y + pointY]);
}

/**
 * Whether two convex polygons overlap, by the separating axis test.
 * @param {Array<Array<number>>} first - The first polygon points.
 * @param {Array<Array<number>>} second - The second polygon points.
 * @returns {boolean} True when the polygons overlap with area to spare.
 */
function polygonsOverlap(first, second) {
  const axes = [];
  for (const polygon of [first, second]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const [x1, y1] = polygon[index];
      const [x2, y2] = polygon[(index + 1) % polygon.length];
      axes.push([-(y2 - y1), x2 - x1]);
    }
  }
  for (const [axisX, axisY] of axes) {
    let firstMin = Infinity;
    let firstMax = -Infinity;
    let secondMin = Infinity;
    let secondMax = -Infinity;
    for (const [x, y] of first) {
      const projected = x * axisX + y * axisY;
      firstMin = Math.min(firstMin, projected);
      firstMax = Math.max(firstMax, projected);
    }
    for (const [x, y] of second) {
      const projected = x * axisX + y * axisY;
      secondMin = Math.min(secondMin, projected);
      secondMax = Math.max(secondMax, projected);
    }
    if (firstMax < secondMin + 1e-7 || secondMax < firstMin + 1e-7) return false;
  }
  return true;
}

/**
 * Release a simulation's physics worlds when a test is done with it.
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function release(sim) {
  cleanupPhysics(sim.state);
}

test('a crate placed on a crate stays put', () => {
  const sim = makeSim([participant(0, 'human')], 3);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 0.75, 0);
  const upper = placeObject(sim.state, lane, 'crate', 0, 2.27, 0);
  stepTicks(sim, 240);
  assert.ok(Math.abs(upper.x) < 0.2, `upper crate drifted to x=${upper.x}`);
  assert.ok(Math.abs(upper.angle) < 0.05, `upper crate tilted to ${upper.angle}`);
  assert.ok(upper.y > 2.1 && upper.y < 2.4, `upper crate settled at y=${upper.y}`);
  assert.equal(upper.resting, true, 'upper crate should be resting');
  assert.ok(lane.height > 2.9, `height should count the stack, was ${lane.height}`);
  release(sim);
});

test('an object dropped off-centre on a round object topples', () => {
  const sim = makeSim([participant(0, 'human')], 4);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'watermelon', 0, 0.8, 0);
  const crate = placeObject(sim.state, lane, 'crate', 0.95, 2.32, 0);
  stepTicks(sim, 240);
  const toppled = Math.abs(crate.angle) > 0.3 || crate.x > 1.6 || crate.y < 1.9;
  assert.equal(toppled, true,
    `off-centre crate should topple, was x=${crate.x} y=${crate.y} angle=${crate.angle}`);
  release(sim);
});

test('a lost object is removed from the lane', () => {
  const sim = makeSim([participant(0, 'human')], 5);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', -6, 3, 0);
  const events = [];
  stepTicks(sim, 180, events);
  assert.equal(lane.objects.length, 0, 'lost crate should be removed');
  assert.equal(lane.lost, 1, 'lane should count the lost object');
  assert.ok(events.some((event) => event.type === 'lost'), 'a lost event should fire');
  release(sim);
});

test('height only counts objects resting for a full second', () => {
  const sim = makeSim([participant(0, 'human')], 6);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 1.6, 0);
  stepTicks(sim, 30);
  assert.equal(lane.height, 0, 'a just-landed crate must not count yet');
  stepTicks(sim, 150);
  assert.ok(lane.height > 1.4, `resting crate should count, height was ${lane.height}`);
  release(sim);
});

test('every player gets the same object order', () => {
  const sim = makeSim([participant(0, 'human'), participant(1, 'human')], 7);
  const [first, second] = sim.state.lanes;
  assert.equal(first.heldType, second.heldType, 'lanes should hold the same first object');
  sim.step({
    p1: { pressed: { jump: true } },
    p2: { pressed: { jump: true } },
  });
  const events = sim.drainEvents();
  assert.equal(events.filter((event) => event.type === 'drop').length, 2);
  stepTicks(sim, 40);
  assert.equal(first.heldType, sim.state.order[1]);
  assert.equal(second.heldType, sim.state.order[1]);
  const more = [];
  stepTicks(sim, 90, more);
  assert.ok(more.some((event) => event.type === 'land' && event.data.strength > 0),
    'a landing event with impact strength should fire');
  release(sim);
});

test('the same seed gives the same result twice', () => {
  const players = [participant(0, 'easy'), participant(1, 'hard')];
  const first = makeSim(players, 99);
  stepTicks(first, 600);
  const firstState = JSON.stringify(first.state);
  release(first);
  const second = makeSim(players, 99);
  stepTicks(second, 600);
  assert.equal(JSON.stringify(second.state), firstState);
  release(second);
});

test('the view packs at most twenty objects per lane', () => {
  const players = Array.from({ length: 8 }, (_, index) => participant(index, 'human'));
  const sim = makeSim(players, 11);
  for (const lane of sim.state.lanes) {
    for (let index = 0; index < 25; index += 1) {
      placeObject(sim.state, lane, 'crate', 0, 0.75 + index * 1.6, 0);
    }
  }
  const view = sim.view();
  for (const lane of view.lanes) {
    const packed = lane.objs ? lane.objs.split(';').filter(Boolean) : [];
    assert.ok(packed.length <= 20, `lane packed ${packed.length} objects`);
    assert.equal(lane.n, 25, 'lane should report its full object count');
  }
  const bytes = Buffer.byteLength(JSON.stringify(view), 'utf8');
  assert.ok(bytes < 4096, `view was ${bytes} bytes`);
  release(sim);
});

test('the physics world is cleaned up when the round ends', () => {
  const sim = makeSim([participant(0, 'hard')], 5);
  const physicsId = sim.state.physicsId;
  assert.equal(hasPhysicsWorld(physicsId), true);
  let guard = 0;
  while (!sim.isOver() && guard < 135 * 60) {
    sim.step({});
    guard += 1;
  }
  assert.equal(sim.isOver(), true, 'the round should end by itself');
  assert.equal(hasPhysicsWorld(physicsId), false, 'worlds should be deleted at the end');
});

test('the crane eases up, then rushes through the last 15 seconds', () => {
  // Default 60 s round: 0.20 swings/s at the start, 0.30 at 45 s,
  // and 0.48 at the buzzer after the last-15-seconds rush.
  assert.ok(Math.abs(craneFrequencyAt(0) - 0.2) < 1e-9);
  assert.ok(Math.abs(craneFrequencyAt(45) - 0.3) < 1e-9);
  assert.ok(Math.abs(craneFrequencyAt(60) - 0.48) < 1e-9);
  const earlyGain = craneMaxSpeedAt(45) - craneMaxSpeedAt(0);
  const rushGain = craneMaxSpeedAt(60) - craneMaxSpeedAt(45);
  assert.ok(rushGain > earlyGain, `rush gain ${rushGain} should beat early gain ${earlyGain}`);
  // A longer round rushes over its own last 15 seconds.
  assert.ok(Math.abs(craneFrequencyAt(75, 90) - 0.3) < 1e-9);
  assert.ok(Math.abs(craneFrequencyAt(90, 90) - 0.48) < 1e-9);
});

test('a drop press falls on the same tick and the next object is quick', () => {
  const sim = makeSim([participant(0, 'human')], 12);
  const lane = sim.state.lanes[0];
  sim.step({ p1: { pressed: { jump: true } } });
  assert.equal(lane.objects.length, 1, 'the object should exist in the press tick');
  assert.ok(lane.objects[0].vy < -0.1, `it should already be falling, vy=${lane.objects[0].vy}`);
  let ticks = 0;
  while (!lane.heldType && ticks < 120) {
    sim.step({});
    ticks += 1;
  }
  assert.ok(ticks <= 22, `next object took ${ticks} ticks, want about 21 (0.35 s)`);
  release(sim);
});

test('junk falls briskly from a tall drop', () => {
  const sim = makeSim([participant(0, 'human')], 13);
  const lane = sim.state.lanes[0];
  const crate = placeObject(sim.state, lane, 'crate', 0, 5, 0);
  let slowTick = -1;
  for (let tick = 1; tick <= 120; tick += 1) {
    sim.step({});
    if (Math.abs(crate.vy) < 0.2 && crate.y < 2) {
      slowTick = tick;
      break;
    }
  }
  assert.ok(slowTick > 0 && slowTick <= 48,
    `5 m drop should settle within 0.8 s, took ${slowTick} ticks`);
  release(sim);
});

test('local prediction rotates and drops on the press frame', () => {
  const lane = { id: 'p1', held: 'C0' };
  game.predictSelf(lane, { pressed: { ability: true } }, 1 / 60, { phase: 'build' });
  assert.equal(lane.held, 'C1', 'rotate should apply at once');
  game.predictSelf(lane, { pressed: { jump: true } }, 1 / 60, { phase: 'build' });
  assert.equal(lane.held, null, 'drop should empty the claw at once');
});

test('the held object never overlaps a body in a bouncing stress scene', () => {
  const sim = makeSim([participant(0, 'human')], 21);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 0.75, 0);
  placeObject(sim.state, lane, 'crate', 0, 2.27, 0);
  // Junk dropped from a height onto the stack: it lands, bounces,
  // rolls and knocks pieces flying, none of it counting as resting
  // height while it moves.
  placeObject(sim.state, lane, 'watermelon', 0.9, 6.5, 0.4);
  placeObject(sim.state, lane, 'anvil', -0.6, 9, 0.2);
  placeObject(sim.state, lane, 'duck', 1.4, 11, 1.1);
  placeObject(sim.state, lane, 'cone', -1.2, 12.5, 0.7);
  placeObject(sim.state, lane, 'plank', 0.3, 14, 0.3);
  let maxAboveResting = 0;
  for (let tick = 0; tick < 900; tick += 1) {
    // Rotate now and then, so the held reach changes under the crane.
    if (tick % 45 === 44) sim.step({ p1: { pressed: { ability: true } } });
    else sim.step({});
    maxAboveResting = Math.max(maxAboveResting, lane.topY - lane.height);
    assert.ok(lane.heldType, 'the held object should stay up for the whole scene');
    const heldDef = objectById(lane.heldType);
    const heldAngle = (lane.heldSteps * Math.PI) / 4;
    const heldPolygon = polygonPoints(heldDef, lane.craneX, lane.craneY, heldAngle);
    const heldBottom = lane.craneY - objectBottomOffset(heldDef, heldAngle);
    assert.ok(
      heldBottom >= lane.topY + CRANE_MIN_CLEARANCE_METRES - 1e-6,
      `tick ${tick}: held bottom ${heldBottom} not clear of top ${lane.topY}`,
    );
    for (const entry of lane.objects) {
      const bodyPolygon = polygonPoints(objectById(entry.type), entry.x, entry.y, entry.angle);
      assert.equal(
        polygonsOverlap(heldPolygon, bodyPolygon),
        false,
        `tick ${tick}: held ${lane.heldType} overlaps object ${entry.id} (${entry.type})`,
      );
    }
  }
  assert.ok(
    maxAboveResting > 1,
    `scene should have had bodies well above the resting height, saw ${maxAboveResting}`,
  );
  release(sim);
});

test('the crane height never decreases abruptly when the top is knocked away', () => {
  const sim = makeSim([participant(0, 'human')], 31);
  const lane = sim.state.lanes[0];
  for (let index = 0; index < 6; index += 1) {
    placeObject(sim.state, lane, 'crate', 0, 0.75 + index * 1.52, 0);
  }
  stepTicks(sim, 240);
  const settledCraneY = lane.craneY;
  assert.ok(lane.height > 8, `stack should be tall and resting, height was ${lane.height}`);
  assert.ok(settledCraneY > lane.height, 'crane should sit above the settled stack');
  // Knock the top half away in one go, as a topple would.
  const topIds = lane.objects.slice().sort((first, second) => second.y - first.y)
    .slice(0, 3).map((entry) => entry.id);
  for (const id of topIds) destroyObject(sim.state, lane, id);
  let previousCraneY = lane.craneY;
  let maxDropPerTick = 0;
  for (let tick = 0; tick < 240; tick += 1) {
    sim.step({});
    maxDropPerTick = Math.max(maxDropPerTick, previousCraneY - lane.craneY);
    previousCraneY = lane.craneY;
  }
  assert.ok(
    maxDropPerTick <= 0.02,
    `crane dropped ${maxDropPerTick} m in one tick`,
  );
  const totalDrop = settledCraneY - lane.craneY;
  assert.ok(totalDrop > 1, `crane should ease down after the topple, dropped ${totalDrop}`);
  assert.ok(
    lane.craneY >= lane.topY + CRANE_CLEARANCE_METRES,
    'crane should still be clear of what remains',
  );
  release(sim);
});

/**
 * Jump a simulation to just before time up.
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function jumpToBuzzer(sim) {
  sim.state.elapsed = sim.state.buildSeconds;
}

/**
 * Step until the simulation leaves a phase.
 * @param {object} sim - The simulation.
 * @param {string} phase - The phase to wait out.
 * @param {number} maxTicks - The tick budget.
 * @returns {number} How many ticks it took.
 */
function stepOutOfPhase(sim, phase, maxTicks) {
  // Enter the phase first when jumped straight to the buzzer.
  let guard = 0;
  while (sim.state.phase === 'build' && guard < 120) {
    sim.step({});
    guard += 1;
  }
  let ticks = 0;
  while (sim.state.phase === phase && ticks < maxTicks) {
    sim.step({});
    ticks += 1;
  }
  return ticks;
}

test('no input is accepted once the finale starts', () => {
  const sim = makeSim([participant(0, 'human'), participant(1, 'human')], 41);
  jumpToBuzzer(sim);
  sim.step({}); // crosses into settle, held objects taken back
  assert.equal(sim.state.phase, 'settle');
  const heldAfterSettle = sim.state.lanes.map((lane) => lane.heldType);
  const dropsAfterSettle = sim.state.lanes.map((lane) => lane.drops);
  assert.deepEqual(heldAfterSettle, [null, null], 'cranes should take their objects back');
  // Mash every control through settle and reveal.
  for (let tick = 0; tick < 60 * 6 && sim.state.phase !== 'finished'; tick += 1) {
    sim.step({
      p1: { pressed: { jump: true, ability: true, secondary: true } },
      p2: { pressed: { primary: true, alt: true } },
    });
  }
  assert.equal(sim.state.phase, 'finished');
  assert.deepEqual(sim.state.lanes.map((lane) => lane.drops), dropsAfterSettle,
    'no drop should land in the finale');
  assert.ok(sim.state.lanes.every((lane) => lane.heldType === null), 'nothing new is picked up');
  assert.ok(sim.state.lanes.every((lane) => lane.heldSteps === 0), 'nothing rotates in the finale');
  release(sim);
});

test('the measured height is taken after the settle, not at the buzzer', () => {
  const players = [participant(0, 'human'), participant(1, 'human')];
  const sim = makeSim(players, 42);
  const [falling, stacked] = sim.state.lanes;
  // Player 1: a crate still falling at the buzzer. It lands during
  // the settle and must count in the measured height.
  placeObject(sim.state, falling, 'crate', 0, 2.2, 0);
  // Player 2: a resting leaning stack, then a heavy anvil dropped
  // on its top edge right at the buzzer so the tower comes down
  // during the settle; the measured height must lose the top.
  for (let index = 0; index < 4; index += 1) {
    placeObject(sim.state, stacked, 'crate', index * 0.35, 0.75 + index * 1.52, 0);
  }
  stepTicks(sim, 240);
  assert.ok(stacked.height > 5.5, `stack should rest before the buzzer, was ${stacked.height}`);
  placeObject(sim.state, stacked, 'anvil', 1.6, 8, 0);
  jumpToBuzzer(sim);
  stepOutOfPhase(sim, 'settle', 60 * 4);
  assert.equal(sim.state.phase, 'reveal');
  assert.ok(falling.finalHeight > 1.4,
    `landed crate should count after settling, final=${falling.finalHeight}`);
  assert.ok(Math.abs(falling.finalHeight - settledHeight(falling)) < 1e-9,
    'final height should be the settled height at measurement');
  assert.ok(stacked.finalHeight < 3,
    `toppled stack should measure lower after settling, final=${stacked.finalHeight}`);
  const results = sim.results();
  const byId = new Map(sim.state.lanes.map((lane) => [lane.playerId, lane.finalHeight]));
  assert.ok(results.ranking.flat().every((id) => byId.has(id)));
  // The winner of the measured heights ranks first.
  const expectedWinner = falling.finalHeight >= stacked.finalHeight
    ? falling.playerId : stacked.playerId;
  assert.deepEqual(results.ranking[0], [expectedWinner]);
  release(sim);
});

test('the settle ends early when everything rests', () => {
  const sim = makeSim([participant(0, 'human')], 43);
  const lane = sim.state.lanes[0];
  placeObject(sim.state, lane, 'crate', 0, 0.75, 0);
  stepTicks(sim, 180); // fully resting before the buzzer
  jumpToBuzzer(sim);
  const settleTicks = stepOutOfPhase(sim, 'settle', 60 * 4);
  assert.equal(sim.state.phase, 'reveal');
  assert.ok(settleTicks <= 60 * 2, `calm settle should end early, took ${settleTicks} ticks`);
  assert.ok(sim.state.settleTotal < 3, `settleTotal was ${sim.state.settleTotal}`);
  release(sim);
});

test('the whole finale ends within 8 seconds for 8 players', () => {
  const players = Array.from({ length: 8 }, (_, index) => participant(index, 'human'));
  const sim = makeSim(players, 44);
  // Spread some resting towers around so measuring has work to do.
  sim.state.lanes.forEach((lane, index) => {
    const crates = 1 + (index % 3);
    for (let count = 0; count < crates; count += 1) {
      placeObject(sim.state, lane, 'crate', 0, 0.75 + count * 1.52, 0);
    }
  });
  stepTicks(sim, 120);
  jumpToBuzzer(sim);
  let finaleTicks = 0;
  while (!sim.isOver() && finaleTicks < 60 * 10) {
    sim.step({});
    finaleTicks += 1;
  }
  assert.equal(sim.isOver(), true, 'the round should end by itself');
  assert.ok(finaleTicks <= 8 * 60, `finale took ${finaleTicks} ticks (>${8 * 60})`);
  const schedule = finaleSchedule(8);
  assert.ok(schedule.totalSeconds <= 5,
    `reveal schedule ${schedule.totalSeconds}s leaves no room to settle`);
  assert.equal(sim.state.measureOrder.length, 8);
  assert.equal(sim.state.measureOrder[7],
    sim.state.lanes.reduce((best, lane) => (
      lane.finalHeight > best.finalHeight ? lane : best
    ), sim.state.lanes[0]).playerId,
    'the tallest tower is measured last');
  release(sim);
});

test('round length comes from the lobby setting', () => {
  assert.equal(buildSecondsFromSettings({ roundLength: 45 }), 45);
  assert.equal(buildSecondsFromSettings({ roundLength: '90' }), 90);
  assert.equal(buildSecondsFromSettings({}), 60);
  assert.equal(buildSecondsFromSettings({ roundLength: 30 }), 60);
  const sim = createSimulation(game, {
    players: [participant(0, 'human')], mode: 'ffa', seed: 45,
    settings: { roundLength: 45 },
  });
  assert.equal(sim.state.buildSeconds, 45);
  assert.equal(game.roundSeconds, 60, 'the lobby default is 60 seconds');
  release(sim);
});

test('finale lanes share one scale with every platform visible', () => {
  assert.equal(finaleScaleFor(27, 0), 27, 'short towers keep the normal scale');
  assert.ok(finaleScaleFor(27, 36) < 27, 'a tall tower zooms every lane out');
  const lanes = [
    { id: 'px1', h: 4, top: 4, cy: 2 },
    { id: 'px2', h: 20, top: 20, cy: 22 },
  ];
  const view = { lanes, phase: 'reveal', measure: ['px1', 'px2'], revealElapsed: 0 };
  const ctx = { time: 500, dt: 1 / 60 };
  assert.equal(finaleTallest(view), 20);
  let geometries = [];
  for (let step = 0; step < 180; step += 1) {
    geometries = lanes.map((lane, index) => laneGeometry(view, ctx, lane, index));
    ctx.time += 1 / 60;
  }
  assert.equal(geometries[0].scale, geometries[1].scale, 'one common scale');
  for (const geometry of geometries) {
    assert.ok(Math.abs(geometry.scroll) < 0.01, `scroll should settle to 0, was ${geometry.scroll}`);
    assert.ok(Math.abs(geometry.groundY - GROUND_Y) < 1, 'platform sits on the shared ground line');
  }
  const tallestTop = GROUND_Y - 20 * geometries[1].scale;
  assert.ok(tallestTop > RAIL_Y, `tallest top at ${tallestTop} should clear the rail`);
});

test('bots still order hard over normal over easy', () => {
  const meanHeight = (difficulty, seed) => {
    const players = Array.from({ length: 4 }, (_, index) => participant(index, difficulty));
    const sim = makeSim(players, seed);
    let guard = 0;
    while (!sim.isOver() && guard < 90 * 60) {
      sim.step({});
      guard += 1;
    }
    const heights = sim.state.lanes.map((lane) => lane.finalHeight ?? lane.height);
    cleanupPhysics(sim.state);
    return heights.reduce((sum, value) => sum + value, 0) / heights.length;
  };
  const average = (difficulty) => [3, 5]
    .map((seed) => meanHeight(difficulty, seed))
    .reduce((sum, value) => sum + value, 0) / 2;
  const easy = average('easy');
  const normal = average('normal');
  const hard = average('hard');
  assert.ok(hard > normal, `hard mean ${hard.toFixed(1)} should beat normal ${normal.toFixed(1)}`);
  assert.ok(normal > easy, `normal mean ${normal.toFixed(1)} should beat easy ${easy.toFixed(1)}`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import racing from '../games/racing/game.js';
import {
  ACCELERATION, BOOST_DURATIONS, BOOST_SPEED_FACTORS, TOP_SPEED,
  TRICK_TIME, driftBoostLevel, stepKart,
} from '../games/racing/kart.js';
import {
  SURFACES, forwardDistance, levelAtDistance, sampleAtDistance,
} from '../games/racing/track.js';
import {
  collideWalls, crossedGate, pointAlongShortcut, shortcutArcAtPoint, surfaceAt,
} from '../games/racing/track-query.js';
import { nearestOnTrack } from '../games/racing/track.js';
import { createRng } from '../src/engine/rng.js';
import { itemForPlace } from '../games/racing/mechanics.js';
import { getTrack, tracks } from '../games/racing/tracks/index.js';
import { getLinePack } from '../games/racing/bot-line.js';
import { getSpeedProfile } from '../games/racing/bot-plan.js';
import { BOT_OPTIMUM } from '../games/racing/bot-optimum.js';
import {
  createOtherSoundLimiter, decideOtherSound, otherSoundPlan,
} from '../games/racing/render/effects.js';
import { isUnderElevated } from '../games/racing/render/karts.js';
import { formatLapTime } from '../games/racing/render/hud.js';
import {
  engineLevelForSpeed, enginePitchForSpeed, updateEngineHum,
} from '../games/racing/render/engine-sound.js';
import { drawDecor } from '../games/racing/render/track-decor.js';
import { themeForTrack } from '../games/racing/render/track.js';
import { chaseRotation, stepChaseAngle } from '../games/racing/render/chase.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, dash and jump.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  return {
    move: over.move || { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
    down: {
      primary: false, secondary: false, jump: Boolean(over.jump),
      dash: Boolean(over.dash), ability: Boolean(over.ability), alt: false,
      crouch: false, reload: false,
    },
    pressed: {
      primary: false, secondary: false, jump: Boolean(over.jumpPressed),
      dash: Boolean(over.dashPressed), ability: Boolean(over.abilityPressed), alt: false,
      crouch: false, reload: false,
    },
  };
}

/**
 * Create a simulation with human players on a chosen track.
 * @param {number} count - Player count.
 * @param {object} [over] - Mode and settings overrides.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, over = {}) {
  const mode = over.mode || 'ffa';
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
  return createSimulation(racing, {
    players,
    teams,
    mode,
    seed: 42,
    settings: over.settings || { track: 'backyard-rally', laps: 3 },
  });
}

/**
 * Make a bare kart for direct physics calls.
 * @param {object} over - Field overrides.
 * @returns {object} The kart.
 */
function fakeKart(over = {}) {
  return {
    id: 'p1', x: 0, y: 0, vx: 0, vy: 0, angle: 0, forwardSpeed: 0,
    drifting: false, driftTime: 0, boostTime: 0, boostLevel: 0, hopTime: 0,
    ...over,
  };
}

/**
 * Place a kart just before a gate, facing along the track at speed.
 * @param {object} sim - The simulation.
 * @param {string} kartId - The kart to place.
 * @param {number} gateIndex - The gate to sit behind.
 * @param {number} [speed] - Forward speed in px/s.
 * @returns {object} The kart state.
 */
function placeBeforeGate(sim, kartId, gateIndex, speed = 330) {
  const track = getTrack(sim.state.trackId);
  const gate = track.checkpoints[gateIndex];
  const kart = sim.state.karts.find((entry) => entry.id === kartId);
  kart.x = gate.x - gate.tx * 14;
  kart.y = gate.y - gate.ty * 14;
  kart.prevX = kart.x;
  kart.prevY = kart.y;
  kart.vx = gate.tx * speed;
  kart.vy = gate.ty * speed;
  kart.angle = Math.atan2(gate.ty, gate.tx);
  kart.sampleIndex = gate.index;
  kart.distAlong = gate.dist;
  return kart;
}

/**
 * Drive a placed kart across its gate with forward input.
 * @param {object} sim - The simulation.
 * @param {string} kartId - The kart to drive.
 * @param {number} [ticks] - Ticks to run.
 * @returns {Array<object>} All events drained along the way.
 */
function driveAcross(sim, kartId, ticks = 8) {
  const events = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    const inputs = {};
    for (const kart of sim.state.karts) {
      inputs[kart.id] = makeInput(kart.id === kartId ? { move: { x: 0, y: -1 } } : {});
    }
    sim.step(inputs);
    events.push(...sim.drainEvents());
  }
  return events;
}

test('acceleration from rest reaches near top speed and does not pass it', () => {
  const kart = fakeKart();
  const throttle = makeInput({ move: { x: 0, y: -1 } });
  let speedAtOneSecond = 0;
  for (let tick = 0; tick < 300; tick += 1) {
    stepKart(kart, throttle, DT, SURFACES.road);
    if (tick === 59) speedAtOneSecond = Math.hypot(kart.vx, kart.vy);
  }
  const finalSpeed = Math.hypot(kart.vx, kart.vy);
  assert.ok(speedAtOneSecond > 250, `speed after 1 s was ${speedAtOneSecond}`);
  assert.ok(speedAtOneSecond < ACCELERATION, 'acceleration curve should taper');
  assert.ok(finalSpeed > TOP_SPEED * 0.92, `top speed use was ${finalSpeed}`);
  assert.ok(finalSpeed <= TOP_SPEED + 2, `speed ${finalSpeed} passed the top speed`);
  assert.ok(kart.x > 1200, 'kart should have travelled forward');
});

test('full throttle reaches near top speed within a second and holds it', () => {
  const kart = fakeKart();
  const throttle = makeInput({ move: { x: 0, y: -1 } });
  let speedAtOneSecond = 0;
  for (let tick = 0; tick < 300; tick += 1) {
    stepKart(kart, throttle, DT, SURFACES.road);
    if (tick === 59) speedAtOneSecond = Math.hypot(kart.vx, kart.vy);
  }
  assert.ok(speedAtOneSecond >= TOP_SPEED * 0.88,
    `speed after 1 s was ${speedAtOneSecond}, top is ${TOP_SPEED}`);
  assert.ok(Math.hypot(kart.vx, kart.vy) <= TOP_SPEED + 2,
    'full throttle should hold at top speed, not creep past it');
});

test('steering at top speed turns calmer than at cornering speed', () => {
  const turnedIn = (speed) => {
    const kart = fakeKart({ vx: speed });
    const steer = makeInput({ move: { x: 1, y: 0 } });
    for (let tick = 0; tick < 10; tick += 1) stepKart(kart, steer, DT, SURFACES.road);
    return kart.angle;
  };
  const atTopSpeed = turnedIn(600);
  const atCornerSpeed = turnedIn(300);
  assert.ok(atCornerSpeed > 0.4, `cornering turn was ${atCornerSpeed}`);
  assert.ok(atTopSpeed < atCornerSpeed * 0.9,
    `top-speed turn ${atTopSpeed} should be calmer than cornering turn ${atCornerSpeed}`);
});

test('chase camera rotation puts the kart nose up on every heading', () => {
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7, -2.4]) {
    const rotated = heading + chaseRotation(heading);
    const dx = Math.cos(rotated);
    const dy = Math.sin(rotated);
    assert.ok(Math.abs(dx) < 1e-9 && Math.abs(dy + 1) < 1e-9,
      `heading ${heading} should point up-screen, got direction ${dx},${dy}`);
  }
});

test('chase heading eases the short way round and freezes while spinning', () => {
  assert.equal(stepChaseAngle(null, 1.25, 0), 1.25, 'first frame snaps to the kart');
  const eased = stepChaseAngle(0, 1, DT);
  assert.ok(eased > 0 && eased < 0.25, `one frame should ease a little, moved ${eased}`);
  // Crossing the +/-PI seam takes the short way, not the long spin.
  const acrossSeam = stepChaseAngle(3.0, -3.0, 0.05);
  const remaining = Math.atan2(Math.sin(-3.0 - acrossSeam), Math.cos(-3.0 - acrossSeam));
  assert.ok(Math.abs(remaining) < Math.abs(Math.atan2(Math.sin(-3.0 - 3.0), Math.cos(-3.0 - 3.0))),
    'the seam turn should close the gap');
  assert.equal(stepChaseAngle(0.5, 2.0, DT, true), 0.5, 'a spinning kart holds the view still');
  assert.equal(stepChaseAngle(0.5, 2.0, 0), 0.5, 'zero dt holds still');
});

test('brake and reverse: S slows a moving kart and reverses from rest', () => {
  const kart = fakeKart({ vx: 400 });
  const brake = makeInput({ move: { x: 0, y: 1 } });
  for (let tick = 0; tick < 30; tick += 1) stepKart(kart, brake, DT, SURFACES.road);
  assert.ok(kart.vx < 120, `braking should slow the kart, vx=${kart.vx}`);

  const rest = fakeKart();
  for (let tick = 0; tick < 90; tick += 1) stepKart(rest, brake, DT, SURFACES.road);
  assert.ok(rest.vx < -80, `reverse should build up, vx=${rest.vx}`);
  assert.ok(Math.abs(rest.vx) <= 230 + 2, 'reverse top speed should be capped');
});

test('drift boost levels pay out at 0.6, 1.2 and 1.8 seconds', () => {
  assert.equal(driftBoostLevel(0.59), 0);
  assert.equal(driftBoostLevel(0.6), 1);
  assert.equal(driftBoostLevel(1.19), 1);
  assert.equal(driftBoostLevel(1.2), 2);
  assert.equal(driftBoostLevel(1.8), 3);

  const cases = [
    { seconds: 0.4, level: 0 },
    { seconds: 0.75, level: 1 },
    { seconds: 1.4, level: 2 },
    { seconds: 1.95, level: 3 },
  ];
  for (const { seconds, level } of cases) {
    const kart = fakeKart({ vx: 560 });
    const held = makeInput({ move: { x: 0.707, y: -0.707 }, dash: true });
    let started = false;
    for (let tick = 0; tick < Math.round(seconds * 60); tick += 1) {
      const outcome = stepKart(kart, held, DT, SURFACES.road);
      if (tick === 0) started = outcome.driftStarted;
    }
    assert.equal(started, true, 'drifting should start on the first held tick');
    assert.equal(kart.drifting, true);
    const release = stepKart(kart, makeInput({ move: { x: 0.707, y: -0.707 } }), DT, SURFACES.road);
    assert.equal(release.boostLevel, level, `${seconds}s drift should pay level ${level}`);
    if (level > 0) assert.ok(kart.boostTime > 0, 'the boost timer should be running');
  }
});

test('a hop cancels a drift with no boost and can start one mid-air', () => {
  const kart = fakeKart({ vx: 520 });
  const held = makeInput({ move: { x: 0.707, y: -0.707 }, dash: true });
  for (let tick = 0; tick < 75; tick += 1) stepKart(kart, held, DT, SURFACES.road);
  assert.equal(kart.drifting, true);

  const hopInput = makeInput({ move: { x: 0.707, y: -0.707 }, dash: true, jumpPressed: true });
  const outcome = stepKart(kart, hopInput, DT, SURFACES.road);
  assert.equal(outcome.hopped, true);
  // The charged drift is cancelled (timer reset, no boost paid); holding
  // dash and steer then starts a fresh drift straight away, mid-air.
  assert.ok(kart.driftTime < DT * 2, 'the hop should cancel the charged drift');
  assert.equal(kart.boostTime, 0);
  assert.ok(kart.hopTime > 0);

  for (let tick = 0; tick < 45; tick += 1) stepKart(kart, held, DT, SURFACES.road);
  assert.equal(kart.drifting, true, 'holding dash and steer mid-air should start a drift');
  assert.ok(kart.driftTime > 0.4, 'the mid-air drift should keep charging');
});

test('walls bounce a kart back inside and shed speed', () => {
  const track = getTrack('backyard-rally');
  const at = sampleAtDistance(track, 1200);
  const radius = 26;
  const kart = fakeKart({
    x: at.x + at.nx * (at.wall + 40),
    y: at.y + at.ny * (at.wall + 40),
    vx: at.nx * 420,
    vy: at.ny * 420,
    angle: Math.atan2(at.ny, at.nx),
    sampleIndex: at.index,
  });
  const hit = collideWalls(track, kart, radius);
  assert.equal(hit.hit, true);
  assert.ok(hit.impact > 300);
  const lateralAfter = (kart.x - at.x) * at.nx + (kart.y - at.y) * at.ny;
  assert.ok(Math.abs(lateralAfter) <= at.wall - radius + 2, `kart ended at lateral ${lateralAfter}`);
  const outwardAfter = kart.vx * at.nx + kart.vy * at.ny;
  assert.ok(outwardAfter < 0, 'velocity should bounce away from the wall');
  assert.ok(Math.hypot(kart.vx, kart.vy) < 420, 'the bounce should lose speed');

  const inside = fakeKart({ x: at.x, y: at.y, sampleIndex: at.index });
  assert.equal(collideWalls(track, inside, radius).hit, false);
});

test('off-road surfaces slow the kart down', () => {
  const track = getTrack('backyard-rally');
  const at = sampleAtDistance(track, 1200);
  const roadPoint = { x: at.x, y: at.y };
  const grassPoint = { x: at.x + at.nx * (at.w + 45), y: at.y + at.ny * (at.w + 45) };
  assert.equal(surfaceAt(track, roadPoint.x, roadPoint.y).surface, track.roadSurface);
  assert.equal(surfaceAt(track, grassPoint.x, grassPoint.y).surface, track.offSurface);

  const runOn = (props) => {
    const kart = fakeKart();
    const throttle = makeInput({ move: { x: 0, y: -1 } });
    for (let tick = 0; tick < 240; tick += 1) stepKart(kart, throttle, DT, props);
    return Math.hypot(kart.vx, kart.vy);
  };
  const roadSpeed = runOn(SURFACES.road);
  const grassSpeed = runOn(SURFACES.grass);
  assert.ok(grassSpeed < roadSpeed * 0.75, `grass ${grassSpeed} vs road ${roadSpeed}`);
  assert.ok(grassSpeed > 250, 'grass should slow, not stop, the kart');
});

test('checkpoints must be passed in order and cannot be cut backwards', () => {
  const sim = makeSim(1);
  const kart = sim.state.karts[0];

  // Crossing gate 2 while gate 1 is next does nothing.
  placeBeforeGate(sim, 'p1', 2);
  driveAcross(sim, 'p1');
  assert.equal(kart.nextGate, 1);
  assert.equal(kart.lap, 0);

  // Crossing the start line first does not count a lap either.
  placeBeforeGate(sim, 'p1', 0);
  driveAcross(sim, 'p1');
  assert.equal(kart.nextGate, 1);
  assert.equal(kart.lap, 0);

  // Crossing gate 1 backwards (rolling back over it) does not advance.
  const track = getTrack('backyard-rally');
  const gate = track.checkpoints[1];
  kart.x = gate.x + gate.tx * 14;
  kart.y = gate.y + gate.ty * 14;
  kart.vx = -gate.tx * 330;
  kart.vy = -gate.ty * 330;
  kart.angle = Math.atan2(gate.ty, gate.tx);
  kart.sampleIndex = gate.index;
  kart.distAlong = gate.dist;
  for (let tick = 0; tick < 10; tick += 1) sim.step({ p1: makeInput({}) });
  sim.drainEvents();
  assert.equal(kart.nextGate, 1, 'rolling backwards over a gate must not count');
  assert.equal(kart.lap, 0);

  // Crossing gate 1 forwards advances to gate 2, still lap 0.
  placeBeforeGate(sim, 'p1', 1);
  driveAcross(sim, 'p1');
  assert.equal(kart.nextGate, 2);
  assert.equal(kart.lap, 0);
});

test('a full lap of gates sets lap time and the fastest-lap bonus', () => {
  const sim = makeSim(2, { settings: { track: 'backyard-rally', laps: 2 } });
  const kart = sim.state.karts[0];
  kart.lap = 1;
  kart.nextGate = 0;
  kart.lapStartTime = sim.time - 31;
  placeBeforeGate(sim, 'p1', 0);
  kart.lapStartTime = sim.time - 31;
  const events = driveAcross(sim, 'p1');
  assert.equal(kart.finished, true);
  assert.equal(kart.lap, 2);
  assert.ok(kart.lapTimes[0] >= 30 && kart.lapTimes[0] <= 32, `lap was ${kart.lapTimes[0]}`);
  assert.equal(sim.state.bestLapBy, 'p1');
  assert.equal(kart.bonus, 3);
  assert.ok(events.some((event) => event.type === 'finish'));
  assert.ok(events.some((event) => event.type === 'feed'
    && event.data.text.includes('fastest lap')));
});

test('finishing order is kept and the race ends 20 s after the leader', () => {
  const sim = makeSim(2, { settings: { track: 'backyard-rally', laps: 2 } });
  const [p1, p2] = sim.state.karts;
  for (const kart of [p1, p2]) {
    kart.lap = 1;
    kart.nextGate = 0;
  }
  kartLapStart(sim, p1, 28);
  placeBeforeGate(sim, 'p1', 0);
  kartLapStart(sim, p1, 28);
  driveAcross(sim, 'p1');
  assert.equal(p1.finished, true);
  assert.equal(sim.isOver(), false, 'race continues while the window is open');

  kartLapStart(sim, p2, 40);
  placeBeforeGate(sim, 'p2', 0);
  kartLapStart(sim, p2, 40);
  const events = driveAcross(sim, 'p2');
  assert.equal(p2.finished, true);
  assert.ok(events.some((event) => event.type === 'finish' && event.data.place === 2));
  assert.deepEqual(sim.results().ranking, [['p1'], ['p2']]);
  assert.equal(sim.isOver(), true, 'everyone finished, so the race is over');
});

/**
 * Set a kart's lap start time back by the given seconds.
 * @param {object} sim - The simulation.
 * @param {object} kart - The kart.
 * @param {number} secondsAgo - Seconds before the current time.
 * @returns {void}
 */
function kartLapStart(sim, kart, secondsAgo) {
  kart.lapStartTime = sim.time - secondsAgo;
}

test('unfinished karts are ranked by progress when the 20 s window closes', () => {
  const sim = makeSim(2, { settings: { track: 'backyard-rally', laps: 2 } });
  const [p1, p2] = sim.state.karts;
  p1.lap = 1;
  p1.nextGate = 0;
  kartLapStart(sim, p1, 25);
  placeBeforeGate(sim, 'p1', 0);
  kartLapStart(sim, p1, 25);
  driveAcross(sim, 'p1');
  assert.equal(p1.finished, true);

  // p2 is parked further around the track than its spawn progress.
  p2.totalProgress = 3000;
  const empty = () => {
    const inputs = {};
    for (const kart of sim.state.karts) inputs[kart.id] = makeInput({});
    return inputs;
  };
  for (let tick = 0; tick < 60 * 19; tick += 1) {
    sim.step(empty());
    sim.drainEvents();
  }
  assert.equal(sim.isOver(), false, 'still inside the 20 s window at 19 s');
  for (let tick = 0; tick < 60 * 2 && !sim.isOver(); tick += 1) {
    sim.step(empty());
    sim.drainEvents();
  }
  assert.equal(sim.isOver(), true, 'the 20 s window should have closed');
  assert.deepEqual(sim.results().ranking, [['p1'], ['p2']]);
});

test('teams score is the sum of placement points', () => {
  const sim = makeSim(4, { mode: 'teams' });
  const byId = Object.fromEntries(sim.state.karts.map((kart) => [kart.id, kart]));
  const finish = (id, time, tick) => {
    byId[id].finished = true;
    byId[id].finishTime = time;
    byId[id].finishTick = tick;
  };
  finish('p2', 50, 3000);
  finish('p1', 52, 3120);
  finish('p4', 55, 3300);
  byId.p3.totalProgress = 500;
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p2'], ['p1'], ['p4'], ['p3']]);
  // p2 first (4 pts) + p4 third (2 pts) = 6 beats p1 second (3) + p3 last (1) = 4.
  assert.deepEqual(results.teamRanking, [['t1'], ['t0']]);
});

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2);
  const track = getTrack('backyard-rally');
  const [p1, p2] = sim.state.karts;
  const at = sampleAtDistance(track, 1500);
  p1.x = at.x;
  p1.y = at.y;
  p1.vx = at.tx * 240;
  p1.vy = at.ty * 240;
  p1.angle = Math.atan2(at.ty, at.tx);
  p1.sampleIndex = at.index;
  p1.distAlong = at.distAlong;
  p2.x += 1500;
  p2.y += 900;

  const clone = JSON.parse(JSON.stringify(p1));
  const phases = [
    { ticks: 30, input: { move: { x: 0, y: -1 } } },
    { ticks: 25, input: { move: { x: 0.65, y: -0.65 } } },
    { ticks: 45, input: { move: { x: 0.75, y: -0.55 }, dash: true } },
    { ticks: 20, input: { move: { x: 0.15, y: -0.95 } } },
    { ticks: 20, input: { move: { x: -0.45, y: -0.85 } } },
  ];
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const live = makeInput(phase.input);
      const predicted = makeInput(phase.input);
      // Keep the parked second kart out of the physics (a different
      // driving level never collides); prediction covers p1 alone.
      p2.level = 9;
      sim.step({ p1: live, p2: makeInput({}) });
      sim.drainEvents();
      racing.predictSelf(clone, predicted, DT, sim.view());
      assert.ok(Math.abs(clone.x - p1.x) < 1e-6, `x ${clone.x} vs ${p1.x}`);
      assert.ok(Math.abs(clone.y - p1.y) < 1e-6, `y ${clone.y} vs ${p1.y}`);
      assert.ok(Math.abs(clone.vx - p1.vx) < 1e-6, `vx ${clone.vx} vs ${p1.vx}`);
      assert.ok(Math.abs(clone.vy - p1.vy) < 1e-6, `vy ${clone.vy} vs ${p1.vy}`);
      assert.ok(Math.abs(clone.angle - p1.angle) < 1e-9, `angle ${clone.angle} vs ${p1.angle}`);
    }
  }
  // Drift boost payouts themselves are covered by the physics unit test;
  // here the open-loop steering runs into the corner wall, which is fine
  // because prediction applies the same wall bounce as the host step.
});

test('tracks are long loops with gates outside shortcut spans', () => {
  assert.equal(tracks.length, 6);
  for (const track of tracks) {
    assert.ok(track.length > 6000, `${track.id} length ${track.length}`);
    assert.ok(track.checkpoints.length >= 8, `${track.id} needs gates`);
    assert.ok(track.pads.length >= 2, `${track.id} needs boost pads`);
    for (const shortcut of track.shortcuts) {
      const span = forwardDistance(track, shortcut.entryDist, shortcut.exitDist);
      for (const gate of track.checkpoints) {
        const intoSpan = forwardDistance(track, shortcut.entryDist, gate.dist);
        assert.ok(intoSpan >= span || intoSpan > track.length - 400,
          `${track.id} gate inside shortcut span`);
      }
    }
  }
});

test('view stays compact with 8 karts and carries live positions', () => {
  const sim = makeSim(8);
  const view = sim.view();
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view was ${bytes} bytes`);
  assert.equal(view.karts.length, 8);
  assert.equal(view.trackId, 'backyard-rally');
  assert.deepEqual(
    Object.values(view.scores).slice().sort((a, b) => a - b),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  for (const kart of view.karts) {
    for (const field of ['id', 'x', 'y', 'vx', 'vy', 'a', 'drift', 'd', 'b', 'h', 'surf', 'lap', 'cp', 'pos', 'prog', 'fin']) {
      assert.ok(field in kart, `missing ${field}`);
    }
    for (const field of ['lvl', 'lt', 'best']) {
      assert.ok(field in kart, `missing ${field}`);
    }
  }
});

test('every creative track is a long lap with gates, pads, jumps and a cut', () => {
  for (const track of tracks) {
    assert.ok(track.length > 20000, `${track.id} length ${track.length}`);
    assert.ok(track.checkpoints.length >= 12, `${track.id} needs gates`);
    assert.ok(track.pads.length >= 3, `${track.id} needs boost pads`);
    assert.ok(track.jumps.length >= 1, `${track.id} needs a jump pad`);
    assert.ok(track.shortcuts.length >= 1, `${track.id} needs a shortcut`);
    assert.ok(track.propDefs.length >= 2, `${track.id} needs props`);
  }
});

test('no checkpoint gate sits inside a teleporter span on neon-city', () => {
  const track = getTrack('neon-city');
  const portals = track.propDefs.filter((prop) => prop.type === 'teleporter');
  assert.equal(portals.length, 2, 'neon-city needs its subway portal pair');
  const entry = portals.find((prop) => prop.entry);
  const exit = portals.find((prop) => !prop.entry);
  const distOf = (prop) => {
    let best = null;
    for (const sample of track.samples) {
      const gap = Math.hypot(sample.x - prop.x, sample.y - prop.y);
      if (!best || gap < best.gap) best = { gap, dist: sample.dist };
    }
    return best.dist;
  };
  const entryDist = distOf(entry);
  const span = forwardDistance(track, entryDist, distOf(exit));
  assert.ok(span > 1500 && span < track.length * 0.25, `teleporter span was ${span}`);
  for (const gate of track.checkpoints) {
    const into = forwardDistance(track, entryDist, gate.dist);
    assert.ok(into >= span - 50 || into > track.length - 400,
      `gate at ${Math.round(gate.dist)} inside teleporter span`);
  }
});

/**
 * Run one bot solo until it finishes or the tick cap hits.
 * @param {string} trackId - The track to race.
 * @param {string} difficulty - Bot difficulty, including 'perfect'.
 * @param {number} laps - Laps to race.
 * @returns {{kart: object, boostEvents: Array<object>}} Final kart and boosts.
 */
function runSoloBot(trackId, difficulty, laps) {
  const sim = createSimulation(racing, {
    players: [{
      id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty,
    }],
    teams: [],
    mode: 'ffa',
    seed: 42,
    settings: { track: trackId, laps },
  });
  const boostEvents = [];
  while (!sim.isOver() && sim.tick < 60 * 240) {
    sim.step({});
    for (const event of sim.drainEvents()) {
      if (event.type === 'boost') boostEvents.push(event.data);
    }
  }
  return { kart: sim.state.karts[0], boostEvents };
}

test('perfect bot laps every creative track in 35 to 60 seconds', () => {
  for (const track of tracks) {
    const { kart } = runSoloBot(track.id, 'perfect', 2);
    assert.equal(kart.finished, true, `${track.id}: perfect bot did not finish`);
    assert.ok(kart.bestLapTime >= 35, `${track.id}: lap too fast ${kart.bestLapTime}`);
    assert.ok(kart.bestLapTime <= 60, `${track.id}: lap too slow ${kart.bestLapTime}`);
  }
});

test('difficulty ordering on backyard-rally: easy slowest, hard near perfect', () => {
  const times = {};
  for (const difficulty of ['easy', 'normal', 'hard', 'perfect']) {
    const { kart } = runSoloBot('backyard-rally', difficulty, 2);
    assert.equal(kart.finished, true, `${difficulty} did not finish`);
    times[difficulty] = kart.bestLapTime;
  }
  assert.ok(times.easy > times.normal, `easy ${times.easy} vs normal ${times.normal}`);
  assert.ok(times.normal > times.hard, `normal ${times.normal} vs hard ${times.hard}`);
  assert.ok(times.hard < times.perfect * 1.06, `hard ${times.hard} vs perfect ${times.perfect}`);
  assert.ok(times.easy > times.perfect * 1.12, `easy should be beatable: ${times.easy} vs ${times.perfect}`);
});

test('perfect bot earns level 2 or 3 drift boosts on backyard-rally', () => {
  const { boostEvents } = runSoloBot('backyard-rally', 'perfect', 2);
  const driftBoosts = boostEvents.filter((data) => !data.padId && data.level >= 2);
  assert.ok(driftBoosts.length >= 1, `expected a big drift boost, got ${JSON.stringify(boostEvents)}`);
});

test('racing line stays on the road and profiles stay in range', () => {
  for (const track of tracks) {
    const pack = getLinePack(track);
    track.samples.forEach((sample, index) => {
      assert.ok(
        Math.abs(pack.offsets[index]) <= sample.w * 0.75 + 1,
        `${track.id} offset ${pack.offsets[index]} at sample ${index}`,
      );
    });
    const profile = getSpeedProfile(track, pack, 'test-hard', {
      cornerScale: 1.75, topSpeed: 650, brakeDecel: 1100, accel: 640,
    });
    for (const speed of profile) {
      assert.ok(speed >= 119 && speed <= 651, `${track.id} profile speed ${speed}`);
    }
  }
});

test('elevated bands give a raised level on bridge sections only', () => {
  const track = getTrack('neon-city');
  assert.ok(track.elevatedBands.length >= 1, 'need a bridge band');
  const band = track.elevatedBands[0];
  const inside = (band.start + band.span / 2) % track.length;
  const outside = (band.start + band.span + 600) % track.length;
  assert.equal(levelAtDistance(track, inside), band.level);
  assert.equal(levelAtDistance(track, outside), 0);
  assert.equal(levelAtDistance(getTrack('backyard-rally'), 1000), 0);
});

test('karts on different levels never collide with each other', () => {
  const sim = makeSim(2);
  const [a, b] = sim.state.karts;
  for (const kart of [a, b]) {
    kart.x = 1200;
    kart.y = 1200;
    kart.vx = 0;
    kart.vy = 0;
  }
  a.level = 0;
  b.level = 1;
  sim.step({ p1: makeInput({}), p2: makeInput({}) });
  sim.drainEvents();
  assert.equal(Math.hypot(b.x - a.x, b.y - a.y), 0,
    'overlapping karts on different levels must not push each other');
  // On the same level the usual separation applies again.
  a.level = 1;
  b.level = 1;
  a.x = 1200;
  a.y = 1200;
  b.x = 1200;
  b.y = 1200;
  sim.step({ p1: makeInput({}), p2: makeInput({}) });
  sim.drainEvents();
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 1,
    'same-level overlapping karts should be pushed apart');
});

test('a gate on the raised level is not crossed from the ground level', () => {
  const track = getTrack('neon-city');
  const raisedIndex = track.checkpoints.findIndex((gate) => gate.level === 1);
  if (raisedIndex < 0) return;
  const gate = track.checkpoints[raisedIndex];
  const ax = gate.x - gate.tx * 20;
  const ay = gate.y - gate.ty * 20;
  const bx = gate.x + gate.tx * 20;
  const by = gate.y + gate.ty * 20;
  assert.equal(crossedGate(track, raisedIndex, ax, ay, bx, by, 1), true);
  assert.equal(crossedGate(track, raisedIndex, ax, ay, bx, by, 0), false);
});

test('under-bridge detection only applies to ground karts', () => {
  const extras = {
    elevatedSegments: [{ points: [{ x: 100, y: 100, w: 150 }] }],
  };
  assert.equal(isUnderElevated({ x: 110, y: 105, lvl: 0 }, extras), true);
  assert.equal(isUnderElevated({ x: 110, y: 105, lvl: 1 }, extras), false);
  assert.equal(isUnderElevated({ x: 900, y: 900, lvl: 0 }, extras), false);
});

test('view carries current and best lap times', () => {
  const sim = makeSim(1);
  const kart = sim.state.karts[0];
  kart.lapStartTime = sim.time - 12.34;
  kart.bestLapTime = 11.5;
  const view = sim.view();
  const entry = view.karts[0];
  assert.ok(Math.abs(entry.lt - 12.3) < 0.15, `current lap was ${entry.lt}`);
  assert.equal(entry.best, 11.5);
  assert.equal(typeof entry.lvl, 'number');
});

test('results carry every racer best lap', () => {
  const sim = makeSim(2);
  const [a, b] = sim.state.karts;
  a.bestLapTime = 11.234;
  b.bestLapTime = 12.5;
  const results = sim.results();
  assert.equal(results.bestLaps.p1, 11.23);
  assert.equal(results.bestLaps.p2, 12.5);
  assert.ok((results.highlights || []).some((line) => line.includes('Best laps')));
});

test('lap time formatting follows racing style', () => {
  assert.equal(formatLapTime(65.25), '1:05.3');
  assert.equal(formatLapTime(9.96), '0:10.0');
  assert.equal(formatLapTime(null), '--:--.-');
});

test('every track has optimized bot data beating its baseline', () => {
  for (const track of tracks) {
    const entry = BOT_OPTIMUM[track.id];
    assert.ok(entry, `${track.id} missing optimum data`);
    assert.ok(entry.lapTime < entry.baselineLapTime,
      `${track.id} optimum ${entry.lapTime} not faster than baseline ${entry.baselineLapTime}`);
    assert.ok(entry.driving.cornerScale > 0, `${track.id} driving missing`);
    assert.ok(entry.line.limit > 0, `${track.id} line missing`);
    assert.ok(entry.candidates >= 300, `${track.id} search was ${entry.candidates} candidates`);
    assert.ok(entry.boundLapTime > 20 && entry.boundGapPct > -30,
      `${track.id} bound gap was ${entry.boundGapPct}%`);
    assert.ok(entry.lapTime >= 35 && entry.lapTime <= 60,
      `${track.id} optimized lap ${entry.lapTime} outside the 35-60 s band`);
  }
});

test('hard bot follows the optimum and normal stays clearly slower', () => {
  const hard = runSoloBot('backyard-rally', 'hard', 2).kart;
  const normal = runSoloBot('backyard-rally', 'normal', 2).kart;
  const entry = BOT_OPTIMUM['backyard-rally'];
  assert.equal(hard.finished, true);
  assert.ok(hard.bestLapTime < entry.baselineLapTime * 1.02,
    `hard ${hard.bestLapTime} should be at the old perfect pace or better`);
  assert.ok(normal.bestLapTime > hard.bestLapTime * 1.06,
    `normal ${normal.bestLapTime} too close to hard ${hard.bestLapTime}`);
});

test('other karts routine sounds fade with distance and stay quiet', () => {
  assert.equal(otherSoundPlan(2000, 0.85, 100), null);
  assert.equal(otherSoundPlan(Infinity, 0.85, 100), null);
  const near = otherSoundPlan(60, 0.85, 60);
  const far = otherSoundPlan(900, 0.85, 900);
  assert.ok(near && far);
  assert.ok(near.volume <= 0.27, `near volume ${near.volume} too loud`);
  assert.ok(near.volume > far.volume, 'nearer should be louder');
  assert.ok(far.pan > 0.9, 'pan should point at the other kart');
});

test('engine hum pitch and level follow speed', () => {
  assert.ok(enginePitchForSpeed(600) > enginePitchForSpeed(100));
  assert.equal(engineLevelForSpeed(0), 0);
  assert.ok(engineLevelForSpeed(500) > 0);
  assert.ok(engineLevelForSpeed(500) < 0.08, 'hum must stay quiet');
  assert.equal(updateEngineHum(300), false, 'no AudioContext in Node');
});

/**
 * Record every canvas call a fake 2D context receives.
 * @returns {{ctx: object, calls: Array<Array<*>>}} The fake context.
 */
function recordingCtx() {
  const calls = [];
  const target = {};
  const ctx = new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return (...args) => { calls.push([String(prop), ...args]); };
    },
    set(obj, prop, value) {
      obj[prop] = value;
      return true;
    },
  });
  return { ctx, calls };
}

test('tile decor is identical from both neighbouring tiles (no seams)', () => {
  const track = getTrack('backyard-rally');
  const theme = themeForTrack(track);
  const collect = (tile) => {
    const { ctx, calls } = recordingCtx();
    drawDecor(ctx, track, theme, tile);
    return calls
      .filter((call) => call[0] === 'ellipse')
      .map((call) => call.slice(1).map((value) => (
        typeof value === 'number' ? Math.round(value * 100) / 100 : value
      )).join(','))
      .sort();
  };
  const left = collect({ x: 0, y: 0, w: 1024, h: 1024 });
  const right = collect({ x: 1024, y: 0, w: 1024, h: 1024 });
  const nearSeam = (list) => list.filter((entry) => {
    const x = Number.parseFloat(entry.split(',')[0]);
    return x > 880 && x < 1170;
  });
  assert.deepEqual(nearSeam(left), nearSeam(right),
    'decor crossing the tile boundary must paint identically in both tiles');
});

test('a kart in the air passes over a grounded kart', () => {
  const sim = makeSim(2);
  const [a, b] = sim.state.karts;
  for (const kart of [a, b]) {
    kart.x = 1500;
    kart.y = 1500;
    kart.vx = 0;
    kart.vy = 0;
    kart.hopTime = 0;
  }
  a.hopTime = 0.4;
  sim.step({ p1: makeInput({}), p2: makeInput({}) });
  sim.drainEvents();
  assert.equal(Math.hypot(b.x - a.x, b.y - a.y), 0,
    'airborne kart must not be pushed by the grounded kart under it');
});

test('a jump pad launches a long flight over the hazard behind it', () => {
  const sim = makeSim(1, { settings: { track: 'backyard-rally', laps: 2 } });
  const track = getTrack('backyard-rally');
  const jump = track.jumps[0];
  const kart = sim.state.karts[0];
  const nearSample = track.samples.reduce((best, sample) => {
    const gap = Math.hypot(sample.x - jump.x, sample.y - jump.y);
    return !best || gap < best.gap ? { gap, dist: sample.dist } : best;
  }, null);
  const near = sampleAtDistance(track, nearSample.dist);
  kart.x = near.x - near.tx * 60;
  kart.y = near.y - near.ty * 60;
  kart.vx = near.tx * 420;
  kart.vy = near.ty * 420;
  kart.angle = Math.atan2(near.ty, near.tx);
  kart.sampleIndex = near.index;
  kart.distAlong = near.distAlong;
  kart.jumpCd = 0;
  sim.step({ p1: makeInput({ move: { x: 0, y: -1 } }) });
  sim.drainEvents();
  assert.ok(kart.hopTime > 0.5, `jump pad hop was only ${kart.hopTime}s`);
});

test('driving into the neon-city subway portal exits at its partner', () => {
  const sim = makeSim(1, { settings: { track: 'neon-city', laps: 2 } });
  const track = getTrack('neon-city');
  const entry = track.propDefs.find((prop) => prop.type === 'teleporter' && prop.entry);
  const exit = track.propDefs.find((prop) => prop.type === 'teleporter' && !prop.entry);
  const near = sampleAtDistance(track, track.samples.reduce((best, sample) => {
    const gap = Math.hypot(sample.x - entry.x, sample.y - entry.y);
    return !best || gap < best.gap ? { gap, dist: sample.dist } : best;
  }, null).dist);
  const kart = sim.state.karts[0];
  kart.x = entry.x - near.tx * 70;
  kart.y = entry.y - near.ty * 70;
  kart.vx = near.tx * 430;
  kart.vy = near.ty * 430;
  kart.angle = Math.atan2(near.ty, near.tx);
  kart.sampleIndex = near.index;
  kart.distAlong = near.distAlong;
  let teleported = false;
  for (let tick = 0; tick < 40; tick += 1) {
    sim.step({ p1: makeInput({ move: { x: 0, y: -1 } }) });
    for (const event of sim.drainEvents()) {
      if (event.type === 'teleport') teleported = true;
    }
    if (teleported) break;
  }
  assert.equal(teleported, true, 'entry portal should teleport the kart');
  assert.ok(Math.hypot(kart.x - exit.x, kart.y - exit.y) < 260,
    `kart ended at ${Math.round(kart.x)},${Math.round(kart.y)}, exit at ${exit.x},${exit.y}`);
});

test('surface zones change the kart surface', async () => {
  const { propSurfaceAt } = await import('../games/racing/track-query.js');
  const track = getTrack('backyard-rally');
  const iceZone = track.zones.find((zone) => zone.surface === 'ice');
  assert.ok(iceZone, 'backyard-rally needs an ice patch');
  assert.equal(surfaceAt(track, iceZone.x, iceZone.y).surface, 'ice');
  assert.ok(SURFACES.ice.grip < SURFACES.road.grip, 'ice should be slipperier than road');
  // Props surface zones (mud on construction-site) resolve the same way.
  const sim = makeSim(1, { settings: { track: 'construction-site', laps: 3 } });
  const mud = sim.state.props.find((prop) => prop.type === 'mud');
  assert.ok(mud, 'construction-site needs a mud patch');
  assert.equal(propSurfaceAt(sim.state.props, mud.x, mud.y).surface, 'mud');
});

test('curb pattern follows arc length continuously around every track', async () => {
  const { curbBlockIndex } = await import('../games/racing/render/track-paint.js');
  for (const track of tracks) {
    assert.ok(track.curbBlockLen >= 50 && track.curbBlockLen <= 66,
      `${track.id} curb block ${track.curbBlockLen}`);
    const indices = track.samples.map((sample) => curbBlockIndex(track, sample));
    assert.equal(indices[0], 0, `${track.id} first curb block`);
    let transitions = 0;
    for (let i = 0; i < indices.length; i += 1) {
      const next = indices[(i + 1) % indices.length];
      if (next !== indices[i]) transitions += 1;
    }
    // One colour change per block boundary, an even number of blocks:
    // the pattern alternates all the way round and wraps seamlessly
    // at the start line instead of jumping at a section join.
    assert.equal(transitions % 2, 0, `${track.id} curb pattern does not wrap evenly (${transitions})`);
    assert.ok(transitions >= track.length / 70, `${track.id} curb blocks missing (${transitions})`);
  }
});

test('walls slide at many angles on every track without sticking', () => {
  let cases = 0;
  for (const track of tracks) {
    for (let s = 0; s < track.samples.length; s += 53) {
      for (const side of [1, -1]) {
        for (const angDeg of [0, 35, 70]) {
          cases += 1;
          const at = track.samples[s];
          const ang = (angDeg * Math.PI) / 180;
          const vn = Math.cos(ang);
          const vt = Math.sin(ang);
          const vx = (at.nx * side * vn + at.tx * vt) * 520;
          const vy = (at.ny * side * vn + at.ty * vt) * 520;
          const kart = fakeKart({
            x: at.x + at.nx * side * (at.wall - 60),
            y: at.y + at.ny * side * (at.wall - 60),
            vx, vy,
            angle: Math.atan2(vy, vx),
            sampleIndex: s,
          });
          let path = 0;
          let prevX = kart.x;
          let prevY = kart.y;
          let maxSpeedAfter = 0;
          for (let tick = 0; tick < 90; tick += 1) {
            const ahead = sampleAtDistance(track, at.dist + 450);
            let diff = Math.atan2(ahead.y - kart.y, ahead.x - kart.x) - kart.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const steer = Math.max(-1, Math.min(1, diff * 2.2));
            stepKart(kart, makeInput({ move: { x: steer, y: -1 } }), DT, SURFACES.road);
            collideWalls(track, kart, 26);
            path += Math.hypot(kart.x - prevX, kart.y - prevY);
            prevX = kart.x;
            prevY = kart.y;
            if (tick > 25) {
              maxSpeedAfter = Math.max(maxSpeedAfter, Math.hypot(kart.vx, kart.vy));
            }
            if (typeof kart.sampleIndex === 'number') {
              const nearest = nearestOnTrack(track, kart.x, kart.y, kart.sampleIndex);
              kart.sampleIndex = nearest.index;
            }
          }
          assert.ok(path >= 260,
            `${track.id} sample ${s} side ${side} ${angDeg}deg travelled only ${Math.round(path)}px`);
          assert.ok(maxSpeedAfter >= 170,
            `${track.id} sample ${s} side ${side} ${angDeg}deg reached only ${Math.round(maxSpeedAfter)}px/s`);
        }
      }
    }
  }
  assert.ok(cases > 400, `wall sweep covered ${cases} cases`);
});

test('drift boost pays the specified speed and duration per level', () => {
  assert.deepEqual(BOOST_SPEED_FACTORS, [1, 1.15, 1.25, 1.4]);
  assert.deepEqual(BOOST_DURATIONS, [0, 0.6, 0.9, 1.3]);
  const kart = fakeKart({ vx: 560 });
  const held = makeInput({ move: { x: 0.707, y: -0.707 }, dash: true });
  for (let tick = 0; tick < 84; tick += 1) stepKart(kart, held, DT, SURFACES.road);
  stepKart(kart, makeInput({ move: { x: 0, y: -1 } }), DT, SURFACES.road);
  assert.equal(kart.boostLevel, 2, 'a 1.4 s drift should pay level 2');
  let peak = 0;
  for (let tick = 0; tick < 50; tick += 1) {
    stepKart(kart, makeInput({ move: { x: 0, y: -1 } }), DT, SURFACES.road);
    peak = Math.max(peak, Math.hypot(kart.vx, kart.vy));
  }
  assert.ok(peak >= TOP_SPEED * 1.12, `level 2 boost peak ${Math.round(peak)} should clearly pass top speed`);
});

test('a drifted corner is tighter and faster than a braked one', () => {
  const corner = (mode) => {
    const kart = fakeKart({ vx: 520 });
    let path = 0;
    let prevX = 0;
    let prevY = 0;
    for (let tick = 0; tick < 300; tick += 1) {
      const turning = Math.abs(kart.angle) < Math.PI / 2;
      let input;
      if (mode === 'drift') {
        input = turning
          ? makeInput({ move: { x: 0.75, y: -0.66 }, dash: true })
          : makeInput({ move: { x: 0, y: -1 } });
      } else if (mode === 'brake') {
        input = turning
          ? makeInput({ move: { x: 0.75, y: 0.66 } })
          : makeInput({ move: { x: 0, y: -1 } });
      } else {
        input = turning
          ? makeInput({ move: { x: 0.75, y: -0.66 } })
          : makeInput({ move: { x: 0, y: -1 } });
      }
      stepKart(kart, input, DT, SURFACES.road);
      path += Math.hypot(kart.x - prevX, kart.y - prevY);
      prevX = kart.x;
      prevY = kart.y;
      if (!turning) {
        return { path, speed: Math.hypot(kart.vx, kart.vy), ticks: tick };
      }
    }
    return { path, speed: Math.hypot(kart.vx, kart.vy), ticks: 300 };
  };
  const drift = corner('drift');
  const brake = corner('brake');
  const flat = corner('flat');
  assert.ok(drift.path < flat.path * 0.8,
    `drift radius path ${Math.round(drift.path)} vs flat ${Math.round(flat.path)}`);
  assert.ok(drift.speed > brake.speed * 1.8,
    `drift exit ${Math.round(drift.speed)} vs brake ${Math.round(brake.speed)}`);
  assert.ok(drift.ticks < brake.ticks * 0.6,
    `drift turn ${drift.ticks} ticks vs brake ${brake.ticks}`);
});

test('air tricks pay on landing when completed and fail when late', () => {
  const runTrick = (pressTick) => {
    const kart = fakeKart({ vx: 500 });
    stepKart(kart, makeInput({ jumpPressed: true }), DT, SURFACES.road);
    let outcome = null;
    for (let tick = 0; tick < 60; tick += 1) {
      const result = stepKart(kart, makeInput({ jumpPressed: tick === pressTick }), DT, SURFACES.road);
      if (result.trickSuccess || result.trickFailed) outcome = result;
    }
    return { kart, outcome };
  };
  const early = runTrick(2);
  assert.equal(early.outcome && early.outcome.trickSuccess, true, 'early trick should complete');
  assert.equal(early.outcome.trickLevel, 1);
  const late = runTrick(22);
  assert.equal(late.outcome && late.outcome.trickFailed, true, 'late trick should fail on landing');
  assert.equal(late.kart.boostTime, 0, 'a failed trick pays no boost');
  assert.ok(TRICK_TIME <= 0.45, 'a trick must fit inside a hop');
});

test('8 bots for 60 s: other karts routine sounds stay near 2 per second', () => {
  const players = Array.from({ length: 8 }, (_, index) => ({
    id: `p${index + 1}`, name: `Bot ${index + 1}`, slot: index,
    team: null, isBot: true, difficulty: 'hard',
  }));
  const sim = createSimulation(racing, {
    players, teams: [], mode: 'ffa', seed: 42,
    settings: { track: 'neon-city', laps: 3 },
  });
  const routine = new Set([
    'boost', 'driftStart', 'bump', 'wallHit', 'propHit', 'teleport', 'explode',
    'slipstream', 'itemPickup', 'itemUse', 'shieldHit', 'oilHit', 'shellHit', 'boostGate',
  ]);
  const limiter = createOtherSoundLimiter();
  const localId = 'p1';
  let rawOthers = 0;
  let heard = 0;
  for (let tick = 0; tick < 60 * 60; tick += 1) {
    sim.step({});
    const local = sim.state.karts.find((kart) => kart.id === localId);
    const events = sim.drainEvents();
    for (const event of events) {
      if (!routine.has(event.type)) continue;
      const data = event.data || {};
      const owner = data.playerId || data.bodyId || data.ownerId;
      if (owner === localId || data.victimId === localId) continue;
      if (typeof data.x !== 'number' || typeof data.y !== 'number') continue;
      rawOthers += 1;
      const viewRect = {
        x: local.x - 960, y: local.y - 540, w: 1920, h: 1080,
      };
      const plan = decideOtherSound({
        x: data.x, y: data.y, baseVolume: 0.85, now: tick / 60,
        local: { x: local.x, y: local.y }, viewRect, limiter,
      });
      if (plan) {
        heard += 1;
        assert.ok(plan.volume <= 0.18, `other sound volume ${plan.volume} too loud`);
      }
    }
  }
  assert.ok(rawOthers > 80, `simulation should be noisy, raw others were ${rawOthers}`);
  assert.ok(heard <= 122, `local player would hear ${heard} other sounds in 60 s (about 2/s max)`);
  assert.ok(heard < rawOthers / 2, `policy should filter most, heard ${heard} of ${rawOthers}`);
});

test('slipstream charges behind a rival and pays a boost', () => {
  const sim = makeSim(2);
  const track = getTrack('backyard-rally');
  const at = sampleAtDistance(track, 1500);
  const [leader, follower] = sim.state.karts;
  for (const kart of [leader, follower]) {
    kart.sampleIndex = at.index;
    kart.distAlong = at.distAlong;
    kart.angle = Math.atan2(at.ty, at.tx);
  }
  leader.x = at.x + at.tx * 150;
  leader.y = at.y + at.ty * 150;
  leader.vx = at.tx * 450;
  leader.vy = at.ty * 450;
  follower.x = at.x - at.tx * 60;
  follower.y = at.y - at.ty * 60;
  follower.vx = at.tx * 450;
  follower.vy = at.ty * 450;
  let slipped = false;
  for (let tick = 0; tick < 150 && !slipped; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: -1 } }),
      p2: makeInput({ move: { x: 0, y: -1 } }),
    });
    for (const event of sim.drainEvents()) {
      if (event.type === 'slipstream' && event.data.playerId === 'p2') slipped = true;
    }
    // Keep the pair locked in formation for the test.
    leader.x = follower.x + Math.cos(follower.angle) * 210;
    leader.y = follower.y + Math.sin(follower.angle) * 210;
    leader.vx = follower.vx;
    leader.vy = follower.vy;
  }
  assert.equal(slipped, true, 'drafting for 1 s should pay a slipstream boost');
});

test('item boxes hand out place-weighted items that all work', () => {
  const rng = createRng('item-pools');
  for (let i = 0; i < 200; i += 1) {
    const leadItem = itemForPlace(rng, 1);
    assert.ok(['shield', 'oil', 'boost'].includes(leadItem), `leader drew ${leadItem}`);
    const backItem = itemForPlace(rng, 8);
    assert.ok(['boost', 'shell', 'magnet'].includes(backItem), `last drew ${backItem}`);
  }

  const sim = makeSim(2);
  const [p1, p2] = sim.state.karts;
  const box = sim.state.itemBoxes[0];
  assert.ok(box, 'track needs item boxes');
  p1.x = box.x;
  p1.y = box.y;
  p1.hopTime = 0;
  p1.item = null;
  p1.place = 5;
  sim.step({ p1: makeInput({}), p2: makeInput({}) });
  sim.drainEvents();
  assert.ok(typeof p1.item === 'string' && p1.item.length > 0, 'driving over a box should give an item');
  // Park every box on a long respawn so later steps in this test
  // only exercise the held item, not new pickups from the row.
  for (const entry of sim.state.itemBoxes) entry.readyAt = 1e9;

  // Boost item: sets a level 2 boost.
  p1.item = 'boost';
  p1.place = 4;
  sim.step({ p1: makeInput({ abilityPressed: true }), p2: makeInput({}) });
  sim.drainEvents();
  assert.equal(p1.item, null, 'using the item should spend it');
  assert.ok(p1.boostTime > 0.5, `boost item should run, boostTime ${p1.boostTime}`);

  // Oil slick: drops, then spins a victim; a shield blocks it.
  p1.item = 'oil';
  sim.step({ p1: makeInput({ abilityPressed: true }), p2: makeInput({}) });
  sim.drainEvents();
  assert.equal(sim.state.oils.length, 1, 'oil item should drop a slick');
  sim.state.oils[0].armAt = 0;
  p2.x = sim.state.oils[0].x;
  p2.y = sim.state.oils[0].y;
  p2.spinTime = 0;
  p2.shieldTime = 0;
  p2.oilCd = 0;
  p2.hopTime = 0;
  let oilEvents = [];
  for (let tick = 0; tick < 5; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    oilEvents.push(...sim.drainEvents());
  }
  assert.ok(p2.spinTime > 0, 'driving over oil should spin the kart');
  assert.ok(oilEvents.some((event) => event.type === 'oilHit'));

  // Shield: raised shield absorbs the next oil with no spin.
  p1.item = 'oil';
  sim.step({ p1: makeInput({ abilityPressed: true }), p2: makeInput({}) });
  sim.drainEvents();
  sim.state.oils[0].armAt = 0;
  p2.x = sim.state.oils[0].x;
  p2.y = sim.state.oils[0].y;
  p2.spinTime = 0;
  p2.shieldTime = 3;
  p2.oilCd = 0;
  for (let tick = 0; tick < 5; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    sim.drainEvents();
  }
  assert.equal(p2.spinTime, 0, 'a shield should block the oil spin');
  assert.equal(p2.shieldTime, 0, 'the shield should be spent blocking');

  // Shell: fires a shell that travels along the track.
  p1.item = 'shell';
  const shellDistBefore = p1.distAlong;
  sim.step({ p1: makeInput({ abilityPressed: true }), p2: makeInput({}) });
  sim.drainEvents();
  assert.equal(sim.state.shells.length, 1, 'shell item should fire a shell');
  const shellStart = sim.state.shells[0].distAlong;
  assert.ok(shellStart > shellDistBefore, 'shell should start ahead of its owner');
  for (let tick = 0; tick < 30; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    sim.drainEvents();
  }
  assert.equal(sim.state.shells.length, 1, 'shell should still be travelling');
  assert.ok(sim.state.shells[0].distAlong > shellStart + 100, 'shell should advance along the track');

  // Magnet: pulls the holder toward the kart ahead.
  p1.item = 'magnet';
  sim.step({ p1: makeInput({ abilityPressed: true }), p2: makeInput({}) });
  sim.drainEvents();
  assert.ok(p1.magnetTime > 0, 'magnet item should activate');
  const track = getTrack('backyard-rally');
  const at = sampleAtDistance(track, 2000);
  p1.x = at.x;
  p1.y = at.y;
  p1.vx = at.tx * 200;
  p1.vy = at.ty * 200;
  p1.angle = Math.atan2(at.ty, at.tx);
  p1.totalProgress = 1000;
  p1.level = 0;
  p2.x = at.x + at.tx * 420;
  p2.y = at.y + at.ty * 420;
  p2.vx = at.tx * 200;
  p2.vy = at.ty * 200;
  p2.totalProgress = 1420;
  p2.level = 0;
  p2.finished = false;
  const gapBefore = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  for (let tick = 0; tick < 40; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    sim.drainEvents();
    // Hold the leader in place so only the pull closes the gap.
    p2.vx = at.tx * 200;
    p2.vy = at.ty * 200;
  }
  const gapAfter = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  assert.ok(gapAfter < gapBefore - 30,
    `magnet should pull closer: ${Math.round(gapBefore)} -> ${Math.round(gapAfter)}`);
});

test('a boost gate bounces unboosted karts and passes boosted ones', () => {
  const run = (withBoost) => {
    const sim = makeSim(1);
    const track = getTrack('backyard-rally');
    const shortcut = track.shortcuts[0];
    assert.ok(typeof shortcut.boostGateArc === 'number', 'shortcut needs a boost gate');
    const kart = sim.state.karts[0];
    // Start 80 px before the gate: past the gate pad's reach, so
    // the unboosted run really arrives at the gate unboosted.
    const start = pointAlongShortcut(shortcut, shortcut.boostGateArc - 80);
    kart.x = start.x;
    kart.y = start.y;
    kart.vx = start.tx * 500;
    kart.vy = start.ty * 500;
    kart.angle = Math.atan2(start.ty, start.tx);
    kart.boostTime = withBoost ? 1 : 0;
    kart.boostLevel = withBoost ? 2 : 0;
    kart.inShortcut = false;
    kart.cutId = null;
    kart.cutArc = -1;
    let gated = false;
    for (let tick = 0; tick < 60; tick += 1) {
      sim.step({ p1: makeInput({ move: { x: 0, y: -1 } }) });
      for (const event of sim.drainEvents()) {
        if (event.type === 'boostGate') gated = true;
      }
      if (withBoost) kart.boostTime = Math.max(kart.boostTime, 0.5);
    }
    return { kart, gated, shortcut };
  };
  const blocked = run(false);
  assert.equal(blocked.gated, true, 'an unboosted kart should bounce off the gate');
  const arcBlocked = shortcutArcAtPoint(blocked.shortcut, blocked.kart.x, blocked.kart.y);
  assert.ok(arcBlocked < blocked.shortcut.boostGateArc,
    `blocked kart ended past the gate at arc ${Math.round(arcBlocked)}`);
  const passed = run(true);
  assert.equal(passed.gated, false, 'a boosted kart should pass the gate');
  const arcPassed = shortcutArcAtPoint(passed.shortcut, passed.kart.x, passed.kart.y);
  assert.ok(arcPassed > passed.shortcut.boostGateArc,
    `boosted kart ended before the gate at arc ${Math.round(arcPassed)}`);
});

test('every track has item box rows and a boost-gated shortcut', () => {
  for (const track of tracks) {
    assert.ok(track.itemBoxes.length >= 12, `${track.id} needs item box rows`);
    assert.ok(track.shortcuts.some((shortcut) => typeof shortcut.boostGateArc === 'number'),
      `${track.id} needs a boost-gated shortcut`);
    assert.ok(track.pads.some((pad) => pad.id.endsWith('gate-pad')),
      `${track.id} needs the gate boost pad`);
  }
});

test('shortcut entry emits the feed line', () => {
  const sim = makeSim(1);
  const track = getTrack('backyard-rally');
  const shortcut = track.shortcuts[0];
  const kart = sim.state.karts[0];
  const mid = shortcut.points[1];
  kart.x = mid.x;
  kart.y = mid.y;
  kart.vx = -200;
  kart.vy = 0;
  kart.angle = Math.PI;
  kart.sampleIndex = shortcut.entryDist > 0 ? kart.sampleIndex : 0;
  sim.step({ p1: makeInput({}) });
  const events = sim.drainEvents();
  assert.ok(events.some((event) => event.type === 'feed'
    && event.data.text.includes('took the shortcut')));
});

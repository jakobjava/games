import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import hook from '../games/hook/game.js';
import { anchorPosition, courseIds, getCourse } from '../games/hook/courses.js';
import {
  GRAVITY, MIN_ROPE, findTarget, stepFlight, stepRacerMovement, stepSwing,
} from '../games/hook/physics.js';
import { ordinal } from '../games/hook/results.js';
import { renderHook } from '../games/hook/render/draw.js';
import { onHookEvent } from '../games/hook/render/effects.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - {held, moveY, moveX} overrides.
 * @returns {object} A complete input.
 */
function makeInput(over = {}) {
  return {
    move: { x: over.moveX || 0, y: over.moveY || 0 },
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
    down: {
      primary: Boolean(over.held), secondary: false, jump: Boolean(over.jump),
      dash: false, ability: false, alt: false, crouch: false, reload: false,
    },
    pressed: {
      primary: Boolean(over.held), secondary: false, jump: false,
      dash: false, ability: false, alt: false, crouch: false, reload: false,
    },
  };
}

/**
 * Create a simulation with human players on a chosen course.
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
  return createSimulation(hook, {
    players,
    teams,
    mode,
    seed: 42,
    settings: over.settings || { course: 'jungle' },
  });
}

/**
 * Place a racer on a rope around an anchor, swinging forward.
 * @param {object} sim - The simulation.
 * @param {string} racerId - The racer id.
 * @param {number} anchorIndex - The anchor to hang from.
 * @param {number} ropeLen - Rope length to use.
 * @returns {object} The racer state.
 */
function hangOn(sim, racerId, anchorIndex, ropeLen = 460) {
  const course = getCourse(sim.state.courseId);
  const anchor = course.anchors[anchorIndex];
  const racer = sim.state.racers.find((entry) => entry.id === racerId);
  racer.x = anchor.x - ropeLen * 0.72;
  racer.y = anchor.y + ropeLen * 0.7;
  racer.vx = 420;
  racer.vy = 260;
  racer.anchor = anchorIndex;
  racer.ropeLen = ropeLen;
  racer.grounded = false;
  racer.ground = -1;
  return racer;
}

test('ordinals read 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd', () => {
  const expected = ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd'];
  const places = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23];
  assert.deepEqual(places.map((place) => ordinal(place)), expected);
});

test('rope physics: the swing keeps the fixed rope length and gains speed downhill', () => {
  const course = getCourse('jungle');
  const anchor = course.anchors[2];
  const ropeLen = 480;
  const racer = {
    x: anchor.x - ropeLen * 0.7,
    y: anchor.y + ropeLen * 0.714,
    vx: 380, vy: 180, anchor: 2, ropeLen, grounded: false, ground: -1,
  };
  let bestSpeed = 0;
  for (let tick = 0; tick < 90; tick += 1) {
    stepSwing(racer, course, tick * DT, DT, 0);
    const dist = Math.hypot(racer.x - anchor.x, racer.y - anchor.y);
    assert.ok(Math.abs(dist - ropeLen) < 0.5, `rope stretched to ${dist}`);
    bestSpeed = Math.max(bestSpeed, Math.hypot(racer.vx, racer.vy));
  }
  assert.ok(bestSpeed > 700, `swing should gain downhill speed, got ${bestSpeed}`);
  assert.ok(racer.x > anchor.x, 'racer should swing through to the front of the arc');
});

test('pumping at the bottom of the arc adds energy', () => {
  const course = getCourse('jungle');
  const anchor = course.anchors[2];
  const make = () => ({
    x: anchor.x - 320,
    y: anchor.y + 340,
    vx: 360, vy: 220, anchor: 2, ropeLen: 470, grounded: false, ground: -1,
  });
  const plain = make();
  const pumped = make();
  for (let tick = 0; tick < 55; tick += 1) {
    stepSwing(plain, course, tick * DT, DT, 0);
    stepSwing(pumped, course, tick * DT, DT, 1);
  }
  const plainSpeed = Math.hypot(plain.vx, plain.vy);
  const pumpedSpeed = Math.hypot(pumped.vx, pumped.vy);
  assert.ok(pumpedSpeed > plainSpeed + 60,
    `pumped ${pumpedSpeed.toFixed(0)} should beat plain ${plainSpeed.toFixed(0)}`);
});

test('releasing keeps the velocity and gravity takes over', () => {
  const course = getCourse('jungle');
  const anchor = course.anchors[2];
  const racer = {
    x: anchor.x + 240, y: anchor.y + 360,
    vx: 640, vy: -420, anchor: 2, ropeLen: 470, grounded: false, ground: -1, hookCd: 0,
  };
  const outcome = stepRacerMovement(racer, makeInput({}), course, 0, DT);
  assert.equal(outcome.released, true);
  assert.equal(racer.anchor, -1);
  assert.ok(racer.vx > 600, `forward speed kept, vx=${racer.vx}`);
  assert.ok(racer.vy > -420 && racer.vy < -300, `gravity bends the flight down, vy=${racer.vy}`);
  const beforeY = racer.y;
  const beforeVy = racer.vy;
  stepFlight(racer, DT);
  assert.ok(racer.vy > beforeVy, 'gravity keeps pulling the flight down');
  assert.ok(racer.y > beforeY - 40, 'still rising but slowing');
  void GRAVITY;
});

test('the highlighted anchor is the nearest ring ahead in range', () => {
  const course = {
    anchors: [
      { x: 400, y: 300, line: 'main' },
      { x: 1000, y: 300, line: 'main' },
      { x: 1500, y: 180, line: 'top' },
      { x: 1300, y: 900, line: 'main' },
    ],
  };
  // From (500, 700) the ring at (1000, 300) is nearest ahead in range.
  assert.equal(findTarget(course, 500, 700, 0), 1);
  // The top line filter picks the high ring when asked.
  assert.equal(findTarget(course, 900, 700, 0, { line: 'top' }), 2);
  // Rings behind do not count.
  assert.equal(findTarget(course, 1600, 700, 0), -1);
  // A main ring far below the point does not count.
  assert.equal(findTarget(course, 1200, 300, 0, { line: 'main' }), -1);
  // Too close to hook (below the minimum rope) does not count.
  assert.equal(findTarget(course, 1450, 300, 0, { line: 'top' }), -1);
  assert.ok(MIN_ROPE >= 200);
});

test('moving anchors follow a sine path in time', () => {
  const anchor = { x: 1000, y: 300, line: 'main', motion: { dx: 0, dy: 120, period: 4, phase: 0 } };
  assert.deepEqual(anchorPosition(anchor, 0), { x: 1000, y: 300 });
  const quarter = anchorPosition(anchor, 1);
  assert.ok(Math.abs(quarter.y - 420) < 0.01, `expected y 420 at quarter period, got ${quarter.y}`);
  const half = anchorPosition(anchor, 2);
  assert.ok(Math.abs(half.y - 300) < 0.01, `expected y 300 at half period, got ${half.y}`);
});

test('holding the hook attaches instantly, releasing lets go', () => {
  const sim = makeSim(1);
  const racer = sim.state.racers[0];
  const course = getCourse('jungle');
  const anchor = course.anchors[0];
  racer.x = anchor.x - 380;
  racer.y = anchor.y + 330;
  racer.vx = 500;
  racer.vy = 120;
  sim.step({ p1: makeInput({ held: true }) });
  sim.drainEvents();
  assert.equal(racer.anchor, 0, 'the hook should catch on the press tick');
  assert.ok(racer.ropeLen > 400 && racer.ropeLen < 560, `rope ${racer.ropeLen}`);

  sim.step({ p1: makeInput({}) });
  const events = sim.drainEvents();
  assert.equal(racer.anchor, -1, 'releasing should detach');
  assert.ok(events.some((event) => event.type === 'release'));
});

test('space also hooks, like the primary button', () => {
  const sim = makeSim(1);
  const racer = sim.state.racers[0];
  const course = getCourse('jungle');
  const anchor = course.anchors[0];
  racer.x = anchor.x - 380;
  racer.y = anchor.y + 330;
  racer.vx = 500;
  racer.vy = 120;
  sim.step({ p1: makeInput({ jump: true }) });
  sim.drainEvents();
  assert.equal(racer.anchor, 0);
});

test('the later hook steals the anchor from the first racer', () => {
  const sim = makeSim(2);
  const course = getCourse('jungle');
  const anchor = course.anchors[3];
  const victim = hangOn(sim, 'p1', 3, 420);
  const stealer = sim.state.racers.find((entry) => entry.id === 'p2');
  stealer.x = anchor.x - 360;
  stealer.y = anchor.y + 340;
  stealer.vx = 430;
  stealer.vy = 200;
  stealer.anchor = -1;

  sim.step({ p1: makeInput({ held: true }), p2: makeInput({ held: true }) });
  const events = sim.drainEvents();
  assert.equal(stealer.anchor, 3, 'the stealer hangs on the ring');
  assert.equal(victim.anchor, -1, 'the victim is bumped off');
  assert.ok(victim.hookCd > 0.3, 'the victim cannot instantly re-hook');
  assert.equal(stealer.steals, 1);
  assert.ok(events.some((event) => event.type === 'steal' && event.data.victimId === 'p1'));
  assert.ok(events.some((event) => event.type === 'feed' && event.data.text.includes('stole')));
});

test('crossing a checkpoint gate advances the respawn point', () => {
  const sim = makeSim(1);
  const course = getCourse('jungle');
  const racer = sim.state.racers[0];
  const gateX = course.gates[0];
  racer.x = gateX - 60;
  racer.y = 620;
  racer.vx = 520;
  racer.vy = -100;
  racer.anchor = -1;
  let events = [];
  for (let tick = 0; tick < 20 && racer.checkpoint === 0; tick += 1) {
    sim.step({ p1: makeInput({}) });
    events.push(...sim.drainEvents());
  }
  assert.equal(racer.checkpoint, 1);
  assert.equal(racer.nextSection, 1);
  assert.ok(events.some((event) => event.type === 'checkpoint' && event.data.checkpoint === 1));
});

test('falling into the void respawns at the last checkpoint after one second', () => {
  const sim = makeSim(1);
  const course = getCourse('jungle');
  const racer = sim.state.racers[0];
  racer.checkpoint = 2;
  racer.nextSection = 2;
  racer.x = course.checkpoints[2].spawnX + 2400;
  racer.y = course.killY + 30;
  racer.vx = 200;
  racer.vy = 600;
  racer.anchor = -1;

  sim.step({ p1: makeInput({}) });
  sim.drainEvents();
  assert.equal(racer.alive, false);
  assert.equal(racer.falls, 1);

  // Still waiting just before the second is up.
  for (let tick = 0; tick < 50; tick += 1) {
    sim.step({ p1: makeInput({}) });
    sim.drainEvents();
  }
  assert.equal(racer.alive, false, 'respawn takes about a second');

  let respawned = false;
  for (let tick = 0; tick < 30 && !racer.alive; tick += 1) {
    sim.step({ p1: makeInput({}) });
    for (const event of sim.drainEvents()) {
      if (event.type === 'respawn') respawned = true;
    }
  }
  assert.equal(racer.alive, true);
  assert.equal(respawned, true);
  assert.equal(Math.round(racer.x), course.checkpoints[2].spawnX);
  assert.equal(Math.round(racer.y), course.checkpoints[2].spawnY);
  assert.ok(racer.vx > 400, 'respawn launches forward');
});

test('racers bump in the air and push apart', () => {
  const sim = makeSim(2);
  const [a, b] = sim.state.racers;
  a.x = 2000; a.y = 600; a.vx = 420; a.vy = 0; a.anchor = -1;
  b.x = 2030; b.y = 610; b.vx = -200; b.vy = 0; b.anchor = -1;
  sim.step({ p1: makeInput({}), p2: makeInput({}) });
  sim.drainEvents();
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 20, 'overlapping racers should separate');
  assert.ok(a.bumps + b.bumps >= 1, 'the bump should be counted');
});

test('finishing records the time and opens the twenty second window', () => {
  const sim = makeSim(2);
  const course = getCourse('jungle');
  const racer = sim.state.racers[0];
  racer.x = course.finishX - 80;
  racer.y = 560;
  racer.vx = 620;
  racer.vy = -160;
  racer.anchor = -1;
  racer.nextSection = course.gates.length - 1;
  racer.checkpoint = course.checkpoints.length - 1;
  let events = [];
  for (let tick = 0; tick < 30 && !racer.finished; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    events.push(...sim.drainEvents());
  }
  assert.equal(racer.finished, true);
  assert.equal(racer.place, 1);
  assert.ok(events.some((event) => event.type === 'finish' && event.data.place === 1));
  assert.ok(sim.state.leaderFinishAt !== null);
  assert.equal(sim.isOver(), false, 'the race continues inside the window');
});

test('ranking puts finishers by time, then the rest by progress', () => {
  const sim = makeSim(4);
  const byId = Object.fromEntries(sim.state.racers.map((racer) => [racer.id, racer]));
  byId.p3.finished = true; byId.p3.finishTime = 50; byId.p3.finishTick = 3000;
  byId.p1.finished = true; byId.p1.finishTime = 52; byId.p1.finishTick = 3120;
  byId.p4.bestX = 30000; byId.p4.x = 29000;
  byId.p2.bestX = 20000; byId.p2.x = 20000;
  assert.deepEqual(sim.results().ranking, [['p3'], ['p1'], ['p4'], ['p2']]);
});

test('teams score is the sum of placement points', () => {
  const sim = makeSim(4, { mode: 'teams' });
  const byId = Object.fromEntries(sim.state.racers.map((racer) => [racer.id, racer]));
  byId.p3.finished = true; byId.p3.finishTime = 50; byId.p3.finishTick = 3000;
  byId.p1.finished = true; byId.p1.finishTime = 52; byId.p1.finishTick = 3120;
  byId.p4.bestX = 30000; byId.p4.x = 29000;
  byId.p2.bestX = 20000; byId.p2.x = 20000;
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p3'], ['p1'], ['p4'], ['p2']]);
  // p3 first (4 pts) + p1 second (3 pts) = 7 beats p4 third (2) + p2 last (1) = 3.
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
});

test('the fastest section earns a three point bonus, capped at twenty', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.racers;
  const sections = 8;
  p1.bestSections = new Array(sections).fill(null);
  p2.bestSections = new Array(sections).fill(null);
  for (let section = 0; section < sections; section += 1) {
    p1.bestSections[section] = 30;
    p2.bestSections[section] = 31 + section;
  }
  p2.bestSections[0] = 25;
  p2.bestSections[1] = 28;
  const bonus = sim.results().bonus;
  assert.equal(bonus.p1, 18, 'six section wins at three points each');
  assert.equal(bonus.p2, 6, 'two section wins');
  for (let section = 0; section < sections; section += 1) {
    p1.bestSections[section] = 10;
  }
  assert.equal(sim.results().bonus.p1, 20, 'eight wins would be 24, capped at 20');
});

test('the finale settles, still counts a late crossing, then reveals', () => {
  const sim = makeSim(2);
  const course = getCourse('jungle');
  const [p1, p2] = sim.state.racers;
  p1.finished = true;
  p1.finishTime = 0;
  p1.finishTick = 0;
  p1.place = 1;
  sim.state.leaderFinishAt = 0;
  sim.state.leaderId = 'p1';
  sim.state.finishCount = 1;
  p2.x = course.finishX - 900;
  p2.y = 500;
  p2.vx = 300;
  p2.vy = -2000;
  p2.anchor = -1;
  p2.nextSection = course.gates.length - 1;

  // Step to the end of the twenty second window.
  let guard = 0;
  while (sim.state.phase === 'race' && guard < 60 * 30) {
    sim.step({ p1: makeInput({}), p2: makeInput({ held: true }) });
    sim.drainEvents();
    guard += 1;
  }
  assert.equal(sim.state.phase, 'settle');
  assert.equal(sim.isOver(), false);

  // In the settle the late racer crosses the line and still counts,
  // and held inputs no longer hook anything.
  p2.x = course.finishX - 5;
  p2.y = 500;
  p2.vx = 500;
  p2.vy = -100;
  p2.anchor = -1;
  sim.step({ p1: makeInput({}), p2: makeInput({ held: true }) });
  sim.drainEvents();
  assert.equal(p2.finished, true, 'a settle crossing still finishes');

  let ticks = 0;
  while (!sim.isOver() && ticks < 60 * 12) {
    sim.step({ p1: makeInput({}), p2: makeInput({ held: true }) });
    sim.drainEvents();
    ticks += 1;
    if (sim.state.phase === 'reveal') {
      assert.equal(p2.anchor, -1, 'inputs are ignored during the finale');
    }
  }
  assert.equal(sim.isOver(), true, 'the finale ends within its budget');
  assert.ok(ticks < 60 * 8, `finale took ${ticks / 60}s of extra steps`);
  assert.deepEqual(sim.results().ranking, [['p1'], ['p2']]);
});

test('every course is a long line with ordered gates and checkpoints', () => {
  assert.deepEqual(courseIds(), ['jungle', 'clocktower', 'neon']);
  for (const id of courseIds()) {
    const course = getCourse(id);
    assert.ok(course.finishX > 35000, `${id} should be a long course`);
    const main = course.anchors.filter((anchor) => anchor.line === 'main');
    assert.ok(main.length >= 45, `${id} needs many rings`);
    for (let index = 1; index < main.length; index += 1) {
      assert.ok(main[index].x > main[index - 1].x, `${id} main rings must run forward`);
    }
    assert.ok(course.anchors.some((anchor) => anchor.line === 'top'), `${id} needs a top line`);
    for (let index = 1; index < course.gates.length; index += 1) {
      assert.ok(course.gates[index] > course.gates[index - 1], `${id} gates ordered`);
    }
    assert.equal(course.gates[course.gates.length - 1], course.finishX);
    assert.ok(course.checkpoints.length >= 5, `${id} needs checkpoints`);
    assert.ok(course.propDefs.some((prop) => prop.type === 'jumpPad'), `${id} needs jump pads`);
    assert.ok(course.propDefs.some((prop) => prop.type === 'boost'), `${id} needs boosts`);
  }
  const clock = getCourse('clocktower');
  assert.ok(clock.propDefs.some((prop) => prop.type === 'spinner'), 'clocktower needs spinners');
  assert.ok(clock.anchors.some((anchor) => anchor.motion), 'clocktower needs moving rings');
});

test('view stays compact with eight racers', () => {
  const sim = makeSim(8);
  hangOn(sim, 'p1', 1);
  const view = sim.view();
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view was ${bytes} bytes`);
  assert.equal(view.racers.length, 8);
  assert.equal(view.courseId, 'jungle');
  for (const racer of view.racers) {
    for (const field of ['id', 'x', 'y', 'vx', 'vy', 'facing', 'a', 'rl', 'gp', 'wait', 'tgt', 'cp', 'prog', 'pos', 'fin']) {
      assert.ok(field in racer, `missing ${field}`);
    }
  }
});

test('predictSelf matches the host step for swing, release and flight', () => {
  const sim = makeSim(2);
  const live = hangOn(sim, 'p1', 1, 430);
  const parked = sim.state.racers[1];
  parked.x += 9000;
  parked.y += 300;
  const clone = JSON.parse(JSON.stringify(sim.view().racers.find((entry) => entry.id === 'p1')));
  const phases = [
    { ticks: 45, input: makeInput({ held: true }) },
    { ticks: 10, input: makeInput({}) },
    { ticks: 25, input: makeInput({}) },
    { ticks: 45, input: makeInput({ held: true }) },
  ];
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const view = sim.view();
      sim.step({ p1: phase.input, p2: makeInput({}) });
      sim.drainEvents();
      hook.predictSelf(clone, phase.input, DT, view);
      assert.ok(Math.abs(clone.x - live.x) < 1e-6, `x ${clone.x} vs ${live.x}`);
      assert.ok(Math.abs(clone.y - live.y) < 1e-6, `y ${clone.y} vs ${live.y}`);
      assert.ok(Math.abs(clone.vx - live.vx) < 1e-6, `vx ${clone.vx} vs ${live.vx}`);
      assert.equal(Math.round(clone.anchor), live.anchor, 'anchor should predict too');
    }
  }
});

test('render and event effects run through race, settle and reveal', () => {
  const calls = { shape: 0, avatar: 0, burst: 0 };
  const ctx2d = new Proxy({}, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return () => undefined;
    },
    set(obj, prop, value) { obj[prop] = value; return true; },
  });
  const shape = new Proxy({}, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return () => { calls.shape += 1; };
    },
  });
  const youMarker = () => {};
  youMarker.ground = () => {};
  youMarker.top = () => {};
  const r = {
    ctx: ctx2d,
    view: { x: 0, y: 0, w: 1920, h: 1080 },
    shape,
    text: Object.assign(() => {}, { measure: () => ({ width: 120 }) }),
    avatar: () => { calls.avatar += 1; },
    shadow: () => {},
    youMarker,
    particles: { burst: () => { calls.burst += 1; } },
    camera: {
      setMode: () => {}, setBounds: () => {}, follow: () => {}, shake: () => {},
      x: 0, y: 0, viewWidth: 1920, viewHeight: 1080,
    },
    screenSpace: (fn) => fn(r.view),
    afterEffects: (fn) => fn(),
  };
  const players = [
    { id: 'p1', name: 'A', slot: 0, team: null, isBot: true, difficulty: 'hard' },
    { id: 'p2', name: 'B', slot: 1, team: null, isBot: true, difficulty: 'normal' },
    { id: 'p3', name: 'C', slot: 2, team: null, isBot: true, difficulty: 'easy' },
    { id: 'p4', name: 'D', slot: 3, team: null, isBot: true, difficulty: 'hard' },
  ];
  const sim = createSimulation(hook, {
    players, teams: [], mode: 'ffa', seed: 7, settings: { course: 'neon' },
  });
  const events = [];
  for (let tick = 0; tick < 60 * 20; tick += 1) {
    sim.step({});
    events.push(...sim.drainEvents());
  }
  const rctx = {
    time: sim.time, myId: 'p1', mode: 'ffa', players, dt: DT, input: null,
  };
  const view = sim.view();
  renderHook(r, view, rctx);
  for (const event of events) onHookEvent(r, event, rctx);
  view.phase = 'settle';
  view.finaleTime = 1.2;
  renderHook(r, view, rctx);
  view.phase = 'reveal';
  view.finaleTime = 3.4;
  renderHook(r, view, rctx);
  view.finaleTime = 5.2;
  renderHook(r, view, rctx);
  assert.ok(calls.shape > 100, `expected a drawn scene, got ${calls.shape} shape calls`);
  assert.ok(calls.avatar >= 4, `expected avatars drawn, got ${calls.avatar}`);
  assert.ok(calls.burst > 0, 'expected event bursts');
});

/**
 * Run one bot solo on a course until the race ends.
 * @param {string} course - The course id.
 * @param {string} difficulty - Bot difficulty.
 * @returns {object} The final racer state.
 */
function runSoloBot(course, difficulty) {
  const sim = createSimulation(hook, {
    players: [{ id: 'p1', name: 'Bot', slot: 0, team: null, isBot: true, difficulty }],
    teams: [],
    mode: 'ffa',
    seed: 42,
    settings: { course },
  });
  let hooks = 0;
  let releases = 0;
  while (!sim.isOver() && sim.tick < 60 * 240) {
    sim.step({});
    for (const event of sim.drainEvents()) {
      if (event.type === 'hook') hooks += 1;
      if (event.type === 'release') releases += 1;
    }
  }
  return { racer: sim.state.racers[0], hooks, releases };
}

test('bots of every difficulty finish the jungle course swinging', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const { racer, hooks, releases } = runSoloBot('jungle', difficulty);
    assert.equal(racer.finished, true, `${difficulty} should finish jungle`);
    assert.ok(hooks > 40, `${difficulty} should hook rings, got ${hooks}`);
    assert.ok(releases > 30, `${difficulty} should release swings, got ${releases}`);
  }
});

test('the hard bot finishes every course', () => {
  for (const course of courseIds()) {
    const { racer } = runSoloBot(course, 'hard');
    assert.equal(racer.finished, true, `hard should finish ${course}`);
    assert.ok(racer.finishTime > 45 && racer.finishTime < 150,
      `hard ${course} time was ${racer.finishTime}`);
  }
});

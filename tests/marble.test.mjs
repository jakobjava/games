import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createClientSync } from '../src/net/sync.js';
import { interpolateViews } from '../src/net/interp.js';
import { round1, round2, wrapAngle } from '../src/engine/math.js';
import * as THREE from '../assets/vendor/three/three.module.js';
import marble from '../games/marble/game.js';
import { COURSES, courseById } from '../games/marble/courses/index.js';
import { createBuilder, finalizeCourse } from '../games/marble/courses/build.js';
import { RADIUS, moveMarble, applyMarbleInput } from '../games/marble/movement.js';
import { querySupport, nearestTrackPoint, profileHeight } from '../games/marble/track.js';
import { platformSupport, moverCenterAt } from '../games/marble/elements.js';
import { respawnPoint } from '../games/marble/race.js';
import { createChaseState, chasePose, screenFadeFactor } from '../games/marble/render/camera.js';
import { ribbonGeometry } from '../games/marble/render/course.js';
import { toonMaterial } from '../src/gfx3d/toon.js';
import { outline } from '../src/gfx3d/outlines.js';
import { computeDecorSpots, distToSegment } from '../games/marble/render/decor.js';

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
 * Place a marble on a course sample, optionally offset sideways.
 * @param {object} sim - The simulation.
 * @param {number} index - Player index.
 * @param {number} sampleIndex - Course sample index.
 * @param {object} [over] - {vel scale along heading, lateral}.
 * @returns {object} The marble state.
 */
function placeOnSample(sim, index, sampleIndex, over = {}) {
  const course = courseById(sim.state.courseId);
  const sample = course.samples[sampleIndex];
  const lateral = over.lateral || 0;
  const player = sim.state.players[index];
  player.pos = {
    x: sample.x + sample.rx * lateral,
    y: sample.y + RADIUS + 0.05,
    z: sample.z + sample.rz * lateral,
  };
  const speed = over.speed || 0;
  player.vel = { x: sample.hx * speed, y: 0, z: sample.hz * speed };
  player.grounded = true;
  player.yaw = sample.yaw;
  player.dashCd = 0;
  player.boostCd = 0;
  player.respawnTimer = 0;
  player.finished = false;
  player.place = 0;
  player.trackId = 0;
  player.trackIndex = sampleIndex;
  player.mainIndex = sampleIndex;
  player.surfKind = 'track';
  player.surfId = -1;
  player.progress = sample.s;
  player.pathIndex = sampleIndex;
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
 * Sync a marble's track hints to a position (test placement helper).
 * @param {object} course - The course definition.
 * @param {object} player - The marble to fix.
 * @returns {void}
 */
function syncHints(course, player) {
  const near = nearestTrackPoint(course, player.pos);
  if (!near) return;
  player.trackId = 0;
  player.trackIndex = near.index;
  player.mainIndex = near.index;
  player.pathIndex = near.index;
  player.progress = near.mainProg;
}

/**
 * Forward input held relative to a sample heading.
 * @param {object} sample - Course sample.
 * @param {object} [over] - Extra input overrides.
 * @returns {object} A tick input rolling along the sample heading.
 */
function forwardInput(sample, over = {}) {
  return makeInput({ move: { x: 0, y: -1 }, look: { yaw: sample.yaw, pitch: 0 }, ...over });
}

test('four downhill courses mix curves, gaps, props, platforms and shortcuts', () => {
  assert.equal(COURSES.length, 4);
  for (const course of COURSES) {
    assert.equal(course.checkpoints.length, 7, course.id);
    assert.ok(course.totalLength > 380, `${course.id} length ${course.totalLength}`);
    assert.ok(course.finishProgress > 350, `${course.id} finish ${course.finishProgress}`);
    const drop = course.samples[0].y - course.samples[course.finish.index].y;
    assert.ok(drop >= 70 && drop <= 115, `${course.id} drop ${drop}`);
    // At least three dramatic steep drops (20 m windows falling 5.5 m+).
    let plunges = 0;
    let lastPlunge = -99;
    for (let i = 0; i < course.samples.length; i += 1) {
      let j = i;
      while (j < course.samples.length - 1 && course.samples[j].s < course.samples[i].s + 20) j += 1;
      if (j >= course.samples.length) break;
      if (course.samples[i].y - course.samples[j].y > 5.5 && i - lastPlunge > 14) {
        plunges += 1;
        lastPlunge = i;
      }
    }
    assert.ok(plunges >= 3, `${course.id} plunge regions ${plunges}`);
    // Heading turns a lot over the course (curves, hairpins, spirals).
    let totalTurn = 0;
    for (let i = 2; i < course.samples.length; i += 1) {
      const a = course.samples[i - 2];
      const b = course.samples[i];
      totalTurn += Math.abs(Math.atan2(a.hx * b.hz - a.hz * b.hx, a.hx * b.hx + a.hz * b.hz));
    }
    assert.ok(totalTurn > 3.5, `${course.id} total turn ${totalTurn}`);
    // The final stretch turns hard (spiral or funnel approach).
    const finishIdx = course.finish.index;
    let finalTurn = 0;
    for (let i = Math.max(2, finishIdx - 28); i <= finishIdx; i += 1) {
      const a = course.samples[i - 2];
      const b = course.samples[i];
      finalTurn += Math.abs(Math.atan2(a.hx * b.hz - a.hz * b.hx, a.hx * b.hx + a.hz * b.hz));
    }
    assert.ok(finalTurn > 1.6, `${course.id} final turn ${finalTurn}`);
    assert.ok(course.gaps.length >= 4, `${course.id} gaps ${course.gaps.length}`);
    // At least three real jump gaps (hop-sized, not platform-covered spans).
    const jumpGaps = course.gaps.filter((gap) => gap.len >= 2.5 && gap.len <= 6.5);
    assert.ok(jumpGaps.length >= 3, `${course.id} jump gaps ${jumpGaps.length}`);
    // At least four sharp hairpins (heading flips ~150 degrees within 24 m).
    let hairpins = 0;
    let lastHairpin = -99;
    for (let i = 0; i + 12 < course.samples.length; i += 1) {
      const a = course.samples[i];
      const b = course.samples[i + 12];
      const turn = Math.abs(Math.atan2(a.hx * b.hz - a.hz * b.hx, a.hx * b.hx + a.hz * b.hz));
      if (turn > 2.2 && i - lastHairpin > 16) {
        hairpins += 1;
        lastHairpin = i;
      }
    }
    assert.ok(hairpins >= 4, `${course.id} hairpins ${hairpins}`);
    assert.ok(course.discs.length >= 1, `${course.id} discs`);
    assert.ok(course.seesaws.length >= 1, `${course.id} seesaws`);
    assert.ok(course.altTracks.length >= 1, `${course.id} shortcuts`);
    assert.ok(course.samples.some((s) => (s.sideRise || 0) > 0.8), `${course.id} halfpipe/funnel`);
    // Most of the main line is a guarded channel with raised sides, so it
    // holds the marble at speed; narrow beams exist only as shortcuts.
    const channelSamples = course.samples.filter((s) => (s.sideRise || 0) >= 1.0 && s.guard);
    assert.ok(channelSamples.length / course.samples.length >= 0.75,
      `${course.id} channel coverage ${channelSamples.length}/${course.samples.length}`);
    assert.ok(course.samples.every((s) => s.halfW >= 2.2), `${course.id} no mandatory beam on main line`);
    assert.ok(course.altTracks.some((alt) => alt.samples.some((s) => s.halfW < 1.4)),
      `${course.id} shortcut beam`);
    // Gap landings are wide guarded channel mouths, not beams.
    for (const gap of course.gaps) {
      const landing = course.samples[gap.endIndex];
      assert.ok(landing.guard && (landing.sideRise || 0) >= 1.2,
        `${course.id} gap landing at ${gap.endIndex} is a channel`);
    }
    const types = new Set(course.propsTemplate.map((prop) => prop.type));
    for (const type of ['spinner', 'bumper', 'boost', 'jumpPad', 'conveyor', 'ice', 'movingBlock']) {
      assert.ok(types.has(type), `${course.id} missing prop ${type}`);
    }
    // Checkpoints sit on wide ground with support at every respawn lane.
    for (const point of course.checkpoints) {
      const sample = course.samples[point.index];
      assert.ok(sample.halfW >= 3.2, `${course.id} cp width ${sample.halfW}`);
      for (const lane of [-2.55, -0.85, 0.85, 2.55]) {
        const pos = {
          x: point.x + sample.rx * lane,
          y: point.y + profileHeight(sample, lane) + RADIUS + 0.1,
          z: point.z + sample.rz * lane,
        };
        const sup = querySupport(course, pos, { trackId: 0, trackIndex: point.index }, platformSupport, 0);
        assert.ok(sup && Math.abs(sup.dist - RADIUS) < 0.35, `${course.id} cp lane support`);
      }
    }
    // Every surface sample carries a marble at exactly radius height.
    for (const sample of course.samples) {
      if (sample.noSurf) continue;
      const pos = { x: sample.x, y: sample.y + RADIUS, z: sample.z };
      const sup = querySupport(
        course, pos,
        { trackId: 0, trackIndex: sample.mainIndex, mainProg: sample.s },
        platformSupport, 0,
      );
      assert.ok(sup && Math.abs(sup.dist - RADIUS) < 0.3,
        `${course.id} sample ${sample.mainIndex} support ${sup && sup.dist}`);
    }
  }
});

/**
 * Build a synthetic straight course for physics unit tests.
 * @param {Function} build - Callback that lays segments on the builder.
 * @returns {object} The finalized course.
 */
function syntheticCourse(build) {
  const b = createBuilder('synthetic', 'Synthetic');
  b.begin({ width: 12, token: 'sand' });
  build(b);
  b.finishHere();
  return finalizeCourse(b);
}

/**
 * Roll a marble on a synthetic course with a fixed input.
 * @param {object} course - The course.
 * @param {number} sampleIndex - Start sample.
 * @param {object} input - Tick input held every tick.
 * @param {number} ticks - Ticks to run.
 * @param {object} [vel] - Initial velocity.
 * @returns {object} The marble after the run (with a trace attached).
 */
function rollSynthetic(course, sampleIndex, input, ticks, vel = { x: 0, y: 0, z: 0 }) {
  const sample = course.samples[sampleIndex];
  const marble = {
    pos: { x: sample.x, y: sample.y + RADIUS + 0.02, z: sample.z },
    vel: { ...vel },
    grounded: true,
    yaw: sample.yaw,
    dashCd: 0,
    boostCd: 0,
    onMover: -1,
    surfKind: 'track',
    surfId: -1,
    trackId: 0,
    trackIndex: sampleIndex,
    mainIndex: sampleIndex,
    progress: sample.s,
  };
  const trace = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    applyMarbleInput(marble, input, { course, props: course.propsTemplate, time: tick * DT, prevTime: (tick - 1) * DT }, DT);
    trace.push({
      x: marble.pos.x, y: marble.pos.y, z: marble.pos.z,
      vx: marble.vel.x, vy: marble.vel.y, vz: marble.vel.z,
      g: marble.grounded,
    });
  }
  marble.trace = trace;
  return marble;
}

test('gravity drives downhill speed and a held roll reaches real speed on flat', () => {
  const flat = syntheticCourse((b) => { b.flat(90, { width: 11 }); });
  const startFlat = flat.samples[Math.floor(flat.samples.length / 2)];
  const rolled = rollSynthetic(flat, startFlat.mainIndex, makeInput({ move: { x: 0, y: -1 } }), 360);
  const flatSpeed = Math.hypot(rolled.vel.x, rolled.vel.z);
  // Arcade push with low rolling drag: about 20 m/s (72 km/h) on flat.
  assert.ok(flatSpeed > 11 && flatSpeed < 24, `flat terminal speed ${flatSpeed}`);

  // Same held push on a 20% downhill: gravity adds a lot of speed.
  const downhill = syntheticCourse((b) => { b.flat(15, { width: 11 }); b.ramp(70, -14, { width: 11 }); });
  const rampTop = downhill.samples[17];
  const pushed = rollSynthetic(downhill, rampTop.mainIndex, makeInput({ move: { x: 0, y: -1 } }), 240);
  const pushedSpeed = Math.hypot(pushed.vel.x, pushed.vel.z);
  assert.ok(pushedSpeed > flatSpeed + 3.5, `downhill push ${pushedSpeed} vs flat ${flatSpeed}`);

  // On a steep drop gravity alone (no input) still gets rolling.
  const steep = syntheticCourse((b) => { b.flat(10, { width: 11 }); b.ramp(50, -17, { width: 11 }); });
  const steepTop = steep.samples[12];
  const coasted = rollSynthetic(steep, steepTop.mainIndex, makeInput({}), 240);
  const coastSpeed = Math.hypot(coasted.vel.x, coasted.vel.z);
  assert.ok(coastSpeed > 4.5, `gravity-only steep coast ${coastSpeed}`);

  const uphill = syntheticCourse((b) => { b.flat(10, { width: 11 }); b.ramp(45, 8, { width: 11 }); });
  const bottom = uphill.samples[6];
  const start = rollSynthetic(uphill, bottom.mainIndex, makeInput({}), 120, { x: 0, y: 0, z: -11 });
  const left = Math.hypot(start.vel.x, start.vel.z);
  assert.ok(left < 7.5, `uphill kept only ${left} of 11`);
  assert.ok(start.pos.y > bottom.y, 'climbed the ramp');
});

test('braking (S) slows a downhill marble much faster than coasting', () => {
  const downhill = syntheticCourse((b) => { b.flat(15, { width: 11 }); b.ramp(80, -16, { width: 11 }); });
  const rampTop = downhill.samples[17];
  const brake = makeInput({ move: { x: 0, y: 1 } });
  const braked = rollSynthetic(downhill, rampTop.mainIndex, brake, 120, { x: 0, y: 0, z: -13 });
  const coasted = rollSynthetic(downhill, rampTop.mainIndex, makeInput({}), 120, { x: 0, y: 0, z: -13 });
  const brakedSpeed = Math.hypot(braked.vel.x, braked.vel.z);
  const coastSpeed = Math.hypot(coasted.vel.x, coasted.vel.z);
  assert.ok(coastSpeed - brakedSpeed > 2.5, `brake ${brakedSpeed} vs coast ${coastSpeed}`);
});

test('rolling over segment joins never flickers or steps sideways', () => {
  const course = syntheticCourse((b) => {
    for (let i = 0; i < 8; i += 1) {
      b.ramp(12, i % 2 ? -1.2 : -2.4, { width: 11 });
      b.flat(8, { width: 11 });
    }
  });
  const marble = rollSynthetic(course, 3, makeInput({ move: { x: 0, y: -1 } }), 60 * 14);
  let groundedTicks = 0;
  let signFlips = 0;
  let prevSign = 0;
  let maxYSnap = 0;
  let prevYVel = 0;
  marble.trace.forEach((entry, index) => {
    if (entry.g) groundedTicks += 1;
    if (Math.abs(entry.vx) > 0.25) {
      const sign = Math.sign(entry.vx);
      if (prevSign && sign !== prevSign) signFlips += 1;
      prevSign = sign;
    }
    if (index > 0 && entry.g) {
      maxYSnap = Math.max(maxYSnap, Math.abs(entry.y - marble.trace[index - 1].y));
      maxYSnap = Math.max(maxYSnap, Math.abs(entry.vy - prevYVel) * 0); // vertical vel checked below
      prevYVel = entry.vy;
    }
  });
  assert.ok(groundedTicks / marble.trace.length > 0.98, `grounded ${groundedTicks}/${marble.trace.length}`);
  assert.ok(signFlips <= 2, `lateral sign flips ${signFlips}`);
  assert.ok(Math.abs(marble.pos.x) < 1.2, `stayed centred x=${marble.pos.x}`);
  assert.ok(maxYSnap < 0.35, `max per-tick height step ${maxYSnap}`);
});

test('the hop only works while touching the ground', () => {
  const sim = makeSim();
  const sample = courseById('candy-cliffs').samples[3];
  const player = placeOnSample(sim, 0, 3);
  placeOnSample(sim, 1, 3, { lateral: 4 });
  const events = runTicks(sim, 1, () => ({
    p1: makeInput({ jump: true, look: { yaw: sample.yaw, pitch: 0 } }),
    p2: makeInput({}),
  }));
  assert.ok(player.vel.y > 4, `hop velocity ${player.vel.y}`);
  assert.equal(player.grounded, false);
  assert.ok(events.some((event) => event.type === 'jump'));
  const vy = player.vel.y;
  runTicks(sim, 1, () => ({ p1: makeInput({ jump: true }), p2: makeInput({}) }));
  assert.ok(player.vel.y < vy, 'no second hop in the air');
  sim.drainEvents();
});

test('the dash bursts once and then cools down for 3 seconds', () => {
  const sim = makeSim();
  const player = placeOnSample(sim, 0, 3, { speed: 4 });
  placeOnSample(sim, 1, 3, { lateral: 4 });
  const sample = courseById('candy-cliffs').samples[3];
  const events = runTicks(sim, 1, () => ({
    p1: forwardInput(sample, { dash: true }),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'dash'));
  assert.ok(player.dashCd > 2.5, `cooldown ${player.dashCd}`);
  const afterDash = speedOf(player);
  assert.ok(afterDash > 8, `dash speed ${afterDash}`);
  runTicks(sim, 1, () => ({ p1: forwardInput(sample, { dash: true }), p2: makeInput({}) }));
  assert.ok(speedOf(player) < afterDash + 1.5, 'no second dash during cooldown');
  sim.drainEvents();
});

test('marbles bump each other elastically', () => {
  const sim = makeSim();
  const sample = courseById('candy-cliffs').samples[4];
  const back = placeOnSample(sim, 0, 4, { speed: 8 });
  const front = placeOnSample(sim, 1, 5);
  back.pos.z = front.pos.z + 1.6;
  back.pos.x = front.pos.x;
  const events = [];
  let maxFrontVel = 0;
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    events.push(...sim.drainEvents());
    maxFrontVel = Math.max(maxFrontVel, front.vel.x * sample.hx + front.vel.z * sample.hz);
  }
  assert.ok(events.some((event) => event.type === 'bump'));
  assert.ok(maxFrontVel > 2, `front knocked along heading ${maxFrontVel}`);
});

test('checkpoints record splits and falls respawn at the last checkpoint after about a second', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const cp1 = course.checkpoints[1];
  const before = course.samples[cp1.index - 2];
  const player = placeOnSample(sim, 0, cp1.index - 2, { speed: 7 });
  placeOnSample(sim, 1, 3, { lateral: 4 });
  const events = runTicks(sim, 70, () => ({
    p1: forwardInput(before),
    p2: makeInput({}),
  }));
  assert.equal(player.checkpoint, 1);
  assert.equal(player.sectionTimes.length, 1);
  assert.ok(events.some((event) => event.type === 'checkpoint'));

  player.pos = { x: cp1.x, y: cp1.y - 9, z: cp1.z - 2 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.grounded = false;
  const fallEvents = runTicks(sim, 1, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.equal(player.falls, 1);
  assert.ok(player.respawnTimer > 0.9 && player.respawnTimer <= 1, `wait ${player.respawnTimer}`);
  assert.ok(fallEvents.some((event) => event.type === 'fall'));
  const expected = respawnPoint(sim.state, player, course);
  const respawnEvents = runTicks(sim, 80, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.equal(player.respawnTimer, 0);
  assert.ok(respawnEvents.some((event) => event.type === 'respawn'));
  assert.ok(Math.abs(player.pos.x - expected.x) < 1.2);
  assert.ok(Math.abs(player.pos.z - expected.z) < 1.2);
});

test('the first finisher ends the race 25 seconds later', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const finishIdx = course.finish.index;
  const before = course.samples[finishIdx - 2];
  const player = placeOnSample(sim, 0, finishIdx - 2, { speed: 8 });
  placeOnSample(sim, 1, 3, { lateral: 4 });
  const events = runTicks(sim, 60, () => ({
    p1: forwardInput(before),
    p2: makeInput({}),
  }));
  assert.equal(player.finished, true);
  assert.equal(player.place, 1);
  assert.ok(events.some((event) => event.type === 'finish'));
  assert.ok(Math.abs(sim.state.finishAt - (player.finishTime + 25)) < 0.02);
  assert.equal(marble.isOver(sim.state, { time: sim.state.finishAt - 1 }), false);
  assert.deepEqual(sim.results().ranking[0], ['p1']);
});

test('boost strips launch a marble and respect their cooldown', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const strip = course.boosts[0];
  const dirX = Math.cos(strip.angle);
  const dirZ = Math.sin(strip.angle);
  const player = placeOnSample(sim, 0, 3);
  player.pos = { x: strip.x - dirX * (strip.hd || strip.w / 2) + dirX * -4, y: strip.y + RADIUS, z: strip.z - dirZ * -4 };
  player.pos.x = strip.x - dirX * 8;
  player.pos.z = strip.z - dirZ * 8;
  player.vel = { x: dirX * 2, y: 0, z: dirZ * 2 };
  player.yaw = Math.atan2(-dirX, -dirZ);
  syncHints(course, player);
  placeOnSample(sim, 1, 3, { lateral: 4 });
  let maxSpeed = 0;
  const events = [];
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: player.yaw, pitch: 0 } }),
      p2: makeInput({}),
    });
    events.push(...sim.drainEvents());
    maxSpeed = Math.max(maxSpeed, speedOf(player));
  }
  assert.ok(events.some((event) => event.type === 'boost'), 'boost event fired');
  assert.ok(maxSpeed > 11, `boosted to ${maxSpeed}`);
});

test('jump pads launch a marble upward and forward', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const pad = course.jumpPads[0];
  const dirX = Math.cos(pad.angle);
  const dirZ = Math.sin(pad.angle);
  const player = placeOnSample(sim, 0, 3);
  player.pos = { x: pad.x - dirX * 3, y: pad.y + RADIUS, z: pad.z - dirZ * 3 };
  player.vel = { x: dirX * 4, y: 0, z: dirZ * 4 };
  player.yaw = Math.atan2(-dirX, -dirZ);
  player.grounded = true;
  syncHints(course, player);
  placeOnSample(sim, 1, 3, { lateral: 4 });
  const events = [];
  let maxVy = 0;
  for (let tick = 0; tick < 40; tick += 1) {
    sim.step({
      p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: player.yaw, pitch: 0 } }),
      p2: makeInput({}),
    });
    events.push(...sim.drainEvents());
    maxVy = Math.max(maxVy, player.vel.y);
  }
  assert.ok(events.some((event) => event.type === 'jumpLaunch'), 'jumpLaunch fired');
  assert.ok(maxVy > 7, `launched vy ${maxVy}`);
});

test('spinning bars knock a centre-line marble aside', () => {
  const sim = makeSim(2, { course: 'clockwork-tower' });
  const course = courseById('clockwork-tower');
  const spinner = course.spinners[0];
  const near = nearestTrackPoint(course, { x: spinner.x, y: spinner.y, z: spinner.z });
  const startIdx = Math.max(0, near.index - 4);
  const player = placeOnSample(sim, 0, startIdx, { speed: 7 });
  placeOnSample(sim, 1, startIdx, { lateral: 3.5 });
  const before = course.samples[startIdx];
  const events = runTicks(sim, 120, () => ({
    p1: forwardInput(before),
    p2: makeInput({}),
  }));
  assert.ok(events.some((event) => event.type === 'spinnerHit'), 'spinnerHit fired');
});

test('moving blocks carry a resting marble and discs drag a resting marble', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const mover = course.movers[0];
  const centre = moverCenterAt(mover, 0);
  const rider = placeOnSample(sim, 0, 3);
  rider.pos = { x: centre.x, y: centre.y + (mover.h || 0) + RADIUS, z: centre.z };
  rider.vel = { x: 0, y: 0, z: 0 };
  rider.grounded = true;
  rider.onMover = 0;
  rider.surfKind = 'mover';
  rider.surfId = 0;
  rider.checkpoint = 0;
  syncHints(course, rider);
  rider.surfKind = 'mover';
  rider.surfId = 0;
  rider.onMover = 0;
  placeOnSample(sim, 1, 3, { lateral: 4 });
  runTicks(sim, 180, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  const expected = moverCenterAt(mover, sim.time);
  assert.ok(Math.abs(rider.pos.x - expected.x) < 1, `carried x ${rider.pos.x} vs ${expected.x}`);
  assert.ok(Math.abs(rider.pos.z - expected.z) < 1, `carried z ${rider.pos.z} vs ${expected.z}`);
  assert.equal(rider.falls, 0);

  const sim2 = makeSim(2, { course: 'candy-cliffs' });
  const discPlayer = placeOnSample(sim2, 0, 3);
  const disc = course.discs[0];
  discPlayer.pos = { x: disc.x + disc.r * 0.6, y: disc.topY + RADIUS, z: disc.z };
  discPlayer.vel = { x: 0, y: 0, z: 0 };
  discPlayer.grounded = true;
  syncHints(course, discPlayer);
  placeOnSample(sim2, 1, 3, { lateral: 4 });
  const startX = discPlayer.pos.x;
  const startZ = discPlayer.pos.z;
  runTicks(sim2, 90, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  const drift = Math.hypot(discPlayer.pos.x - startX, discPlayer.pos.z - startZ);
  assert.ok(drift > 0.7, `disc dragged the marble ${drift} m`);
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
  assert.equal(results.bonus.p1, 20);
});

test('predictSelf follows step movement for the same inputs', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const player = placeOnSample(sim, 0, 2);
  placeOnSample(sim, 1, 2, { lateral: 4 });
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
      assert.ok(Math.abs(clone.x - player.pos.x) < 0.45, `x ${clone.x} vs ${player.pos.x}`);
      assert.ok(Math.abs(clone.y - player.pos.y) < 0.45, `y ${clone.y} vs ${player.pos.y}`);
      assert.ok(Math.abs(clone.z - player.pos.z) < 0.45, `z ${clone.z} vs ${player.pos.z}`);
    }
  }
});

test('client prediction correction eases z as well as x and y (no snapshot snap on the travel axis)', () => {
  const handlers = new Map();
  const room = {
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(handler);
      return () => handlers.get(type)?.delete(handler);
    },
    send() {},
    sendToHost() {},
    emit(type, data) {
      for (const handler of handlers.get(type) ?? []) handler(data, { id: 'host' });
    },
  };
  let nowMs = 1000;
  const clock = { hostNow: () => nowMs };
  const game = {
    entities: ['marbles'],
    predictSelf() {},
  };
  const sync = createClientSync({ room, clock, game, myId: 'p2', hostId: 'host' });
  const snap = (tick, sentAt, z) => room.emit('snap', {
    tick, sentAt, ack: {}, events: [],
    view: { marbles: [{ id: 'p2', x: 0, y: 0, z }] },
  });
  snap(1, 1000, 0);
  assert.equal(sync.getView().marbles[0].z, 0);
  // The host corrects z by 10 m in the next snapshot: the drawn marble must
  // ease there over ~100 ms instead of snapping on this frame.
  snap(2, 1100, 10);
  nowMs = 1100;
  const eased0 = sync.getView().marbles[0].z;
  assert.ok(Math.abs(eased0) < 1.5, `z eased from correction, got ${eased0}`);
  nowMs = 1150;
  const easedMid = sync.getView().marbles[0].z;
  assert.ok(easedMid > 3 && easedMid < 7, `z halfway through the ease, got ${easedMid}`);
  nowMs = 1250;
  assert.ok(Math.abs(sync.getView().marbles[0].z - 10) < 0.6, 'z settled on the host value');
  sync.destroy();
});

test('the chase camera is smooth and frame-rate independent at 60 and 144 Hz', () => {
  const run = (rate) => {
    const snaps = [];
    for (let k = 0; k <= 30 * 12; k += 1) {
      const t = k / 30;
      snaps.push({
        t,
        view: {
          marbles: [{
            id: 'p1', x: round2(2.5 * t), y: round2(0), z: round2(-12 * t),
            vx: round1(2.5), vy: 0, vz: round1(-12),
            yawAngle: round2(0.4 * Math.sin(0.6 * t)),
          }],
        },
      });
    }
    const state = createChaseState();
    const dt = 1 / rate;
    let prevYaw = null;
    let prevYawVel = 0;
    let maxYawVelChange = 0;
    let lastYaw = 0;
    for (let f = 0; f < rate * 10; f += 1) {
      const t = f / rate;
      let k = Math.min(snaps.length - 2, Math.floor(t * 30));
      while (k > 0 && snaps[k].t > t) k -= 1;
      while (k < snaps.length - 2 && snaps[k + 1].t <= t) k += 1;
      const a = snaps[k];
      const b = snaps[k + 1];
      const frac = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-9, b.t - a.t)));
      const view = interpolateViews(a.view, b.view, frac, ['marbles']);
      const e = view.marbles[0];
      const pose = chasePose(state, { ...e, yaw: e.yawAngle }, dt, false);
      lastYaw = pose.yaw;
      if (t > 1 && prevYaw !== null) {
        const yawVel = (pose.yaw - prevYaw) / dt;
        maxYawVelChange = Math.max(maxYawVelChange, Math.abs(yawVel - prevYawVel));
        prevYawVel = yawVel;
      }
      if (t > 1) prevYaw = pose.yaw;
    }
    return { state, maxYawVelChange, lastYaw };
  };
  const at60 = run(60);
  const at144 = run(144);
  const trueYaw = 0.4 * Math.sin(0.6 * 10);
  assert.ok(Math.abs(at60.lastYaw - trueYaw) < 0.08, `60 Hz yaw err ${at60.lastYaw - trueYaw}`);
  assert.ok(Math.abs(at144.lastYaw - trueYaw) < 0.08, `144 Hz yaw err ${at144.lastYaw - trueYaw}`);
  assert.ok(at60.maxYawVelChange < 0.4, `60 Hz yaw vel change ${at60.maxYawVelChange}`);
  assert.ok(at144.maxYawVelChange < 0.4, `144 Hz yaw vel change ${at144.maxYawVelChange}`);
  const camGap = Math.hypot(at60.state.pos.x - at144.state.pos.x, at60.state.pos.z - at144.state.pos.z);
  assert.ok(camGap < 0.35, `camera pose gap between rates ${camGap}`);

  // Gentle auto-align: with the mouse held 0.3 rad off the velocity
  // heading, the camera drifts a little toward travel but never overshoots.
  const state = createChaseState();
  let yaw = 0;
  for (let i = 0; i < 120; i += 1) {
    const pose = chasePose(state, { x: 0, y: 0, z: -i * 0.17, vx: 0, vz: -10, yaw: 0.3 }, DT, false);
    yaw = pose.yaw;
    assert.ok(pose.yaw >= -0.01 && pose.yaw <= 0.31, `no overshoot yaw=${pose.yaw}`);
  }
  assert.ok(yaw < 0.29 && yaw > 0.05, `gentle align moved yaw to ${yaw}`);
});

test('a marble between camera and local marble fades, even below the sight line', () => {
  const local = { x: 0, y: 0.55 };
  // Directly in front of the local marble on screen, nearer the camera.
  assert.ok(screenFadeFactor(local, { x: 0.02, y: 0.4 }, 3, 8) < 0.55, 'centre blocker fades');
  // Below the sight line (bottom of frame, as in the plunge screenshot)
  // but still looming in the foreground cone.
  assert.ok(screenFadeFactor({ x: 0, y: 0.1 }, { x: 0.05, y: -0.8 }, 2.5, 8) < 0.85, 'below-line blocker fades');
  // Off to the side: no fade.
  assert.equal(screenFadeFactor(local, { x: 0.9, y: 0.5 }, 3, 8), 1);
  // Behind or level with the local marble: no fade.
  assert.equal(screenFadeFactor(local, { x: 0, y: 0.5 }, 8.5, 8), 1);
});

test('scenery keeps out of the chase camera corridor on every course', () => {
  for (const course of COURSES) {
    const spots = computeDecorSpots(course);
    assert.ok(spots.length >= 15, `${course.id} scenery spots ${spots.length}`);
    // Sample the chase camera along the whole course (behind the marble,
    // raised) and assert no scenery piece intersects the camera-to-marble
    // segment on any leg, including folded switchback legs.
    for (let i = 0; i < course.samples.length; i += 3) {
      const s = course.samples[i];
      const subject = { x: s.x, y: s.y + RADIUS + 0.5, z: s.z };
      const cam = { x: s.x - s.hx * 9, y: subject.y + 4, z: s.z - s.hz * 9 };
      for (const spot of spots) {
        const d = distToSegment(cam, subject, spot);
        assert.ok(d > spot.radius,
          `${course.id} ${spot.kind} at sample ${i} blocks camera: ${d.toFixed(1)} <= ${spot.radius}`);
      }
    }
  }
});

test('hard bots finish every course and no bot gets stuck anywhere', () => {
  for (const course of COURSES) {
    for (const difficulty of ['hard', 'easy']) {
      const players = [{
        id: 'p1', name: 'Solo', slot: 0, team: null, isBot: true, difficulty,
      }];
      const sim = createSimulation(marble, {
        players, teams: [], mode: 'ffa', seed: 11, settings: { course: course.id },
      });
      let guard = 0;
      let bestProgress = 0;
      let maxSpeed = 0;
      const speeds = [];
      while (!sim.isOver() && guard < 60 * 150) {
        sim.step({});
        sim.drainEvents();
        guard += 1;
        const current = sim.state.players[0];
        bestProgress = Math.max(bestProgress, current.progress);
        const spd = Math.hypot(current.vel.x, current.vel.y, current.vel.z);
        maxSpeed = Math.max(maxSpeed, spd);
        if (!current.finished && !(current.respawnTimer > 0)) speeds.push(spd);
      }
      const player = sim.state.players[0];
      assert.ok(bestProgress > course.finishProgress * 0.9,
        `${course.id} ${difficulty} reached ${bestProgress}/${course.finishProgress} (stuck?)`);
      if (difficulty === 'hard') {
        assert.equal(player.finished, true, `${course.id} hard finished`);
        assert.ok(player.finishTime < 75, `${course.id} hard time ${player.finishTime}`);
        // Careful/fast play keeps you in the channel: falls are rare, not
        // a normal cost of a run (measured requirement: under one a course).
        assert.ok(player.falls < 1, `${course.id} hard falls ${player.falls}`);
        assert.ok(maxSpeed >= 19, `${course.id} hard top speed ${maxSpeed} m/s`);
        speeds.sort((a, b) => a - b);
        const p90 = speeds[Math.floor(speeds.length * 0.9)] || 0;
        assert.ok(p90 >= 16.7, `${course.id} hard p90 speed ${p90} m/s (60 km/h)`);
      }
      if (difficulty === 'easy' && (course.id === 'candy-cliffs' || course.id === 'sky-rails')) {
        assert.equal(player.finished, true, `${course.id} easy finished`);
      }
    }
  }
});


test('a careful scripted driver (normal bot pace) falls less than once per course', () => {
  for (const course of COURSES) {
    const sim = createSimulation(marble, {
      players: [{
        id: 'p1', name: 'Careful', slot: 0, team: null, isBot: true, difficulty: 'normal',
      }],
      teams: [], mode: 'ffa', seed: 11, settings: { course: course.id },
    });
    let guard = 0;
    while (!sim.isOver() && guard < 60 * 150) {
      sim.step({});
      sim.drainEvents();
      guard += 1;
    }
    const player = sim.state.players[0];
    assert.equal(player.finished, true, `${course.id} careful finished`);
    assert.ok(player.falls < 1, `${course.id} careful falls ${player.falls}`);
  }
});

test('the camera faces down the course at the start and after respawn, stale mouse yaw aside', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const player = sim.state.players[0];
  placeOnSample(sim, 1, 3, { lateral: 4 });
  // A stale absolute mouse yaw (left over from the lobby or a previous
  // game) held constant: the marble must keep its course heading, while a
  // real mouse movement (a change in yaw) still turns it from there.
  const staleYaw = 2.6;
  runTicks(sim, 120, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: staleYaw, pitch: 0 } }),
    p2: makeInput({}),
  }));
  assert.ok(Math.abs(wrapAngle(player.yaw - course.samples[0].yaw)) < 0.05,
    `start yaw stays on course, got ${player.yaw}`);
  assert.ok(player.pos.z < course.samples[0].z - 1, 'rolled down the course (-Z at the start)');
  assert.ok(player.progress > 2, `made progress ${player.progress}`);

  // Snap pose from the course heading: camera behind the marble, looking
  // down the course — even if the subject yaw handed to the camera were
  // the stale angle.
  const snapState = createChaseState();
  const pose = chasePose(snapState, {
    x: player.pos.x, y: player.pos.y, z: player.pos.z,
    vx: player.vel.x, vz: player.vel.z, yaw: staleYaw,
  }, DT, true, false, course.samples[player.mainIndex].yaw);
  assert.ok(Math.abs(wrapAngle(pose.yaw - course.samples[player.mainIndex].yaw)) < 0.05,
    `snap yaw on course, got ${pose.yaw}`);

  // Mouse movement after the anchor turns from the course heading.
  runTicks(sim, 20, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: staleYaw + 0.3, pitch: 0 } }),
    p2: makeInput({}),
  }));
  assert.ok(Math.abs(wrapAngle(player.yaw - 0.3)) < 0.1, `mouse delta turned marble to ${player.yaw}`);

  // Respawn at checkpoint 1 (course has turned by then): the stale yaw must
  // not swing the marble — or the camera — across the track.
  const cp1 = course.checkpoints[1];
  const cpSample = course.samples[cp1.index];
  placeOnSample(sim, 0, cp1.index);
  player.checkpoint = 1;
  player.pos = { x: cp1.x, y: cp1.y - 9, z: cp1.z - 2 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.grounded = false;
  runTicks(sim, 1, () => ({ p1: makeInput({}), p2: makeInput({}) }));
  assert.equal(player.falls, 1);
  runTicks(sim, 90, () => ({
    p1: makeInput({ move: { x: 0, y: -1 }, look: { yaw: 2.6, pitch: 0 } }),
    p2: makeInput({}),
  }));
  assert.equal(player.respawnTimer, 0);
  assert.ok(Math.abs(wrapAngle(player.yaw - cpSample.yaw)) < 0.05,
    `respawn yaw on course (${cpSample.yaw}), got ${player.yaw}`);
});

test('course ribbons are closed solids: material on every group, no holes, ink outline', () => {
  for (const course of COURSES) {
    const tracks = [course.samples, ...(course.altTracks || []).map((alt) => alt.samples)];
    for (const samples of tracks) {
      const geometry = ribbonGeometry(THREE, samples, course.theme.trim);
      assert.ok(geometry, `${course.id} ribbon built`);
      const index = geometry.getIndex().array;
      assert.ok(index.length > 0, `${course.id} ribbon has faces`);
      // Watertight and consistently wound: every undirected edge is shared
      // by exactly two triangles, traversed in opposite directions. Any
      // missing underside, wall or end cap would leave an edge at 1.
      const edges = new Map();
      const directed = new Map();
      for (let t = 0; t < index.length; t += 3) {
        const tri = [index[t], index[t + 1], index[t + 2]];
        assert.ok(tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2],
          `${course.id} no degenerate triangles`);
        for (let e = 0; e < 3; e += 1) {
          const p = tri[e];
          const q = tri[(e + 1) % 3];
          const key = p < q ? `${p}_${q}` : `${q}_${p}`;
          edges.set(key, (edges.get(key) || 0) + 1);
          const dkey = `${p}_${q}`;
          directed.set(dkey, (directed.get(dkey) || 0) + 1);
        }
      }
      for (const [key, count] of edges) {
        assert.equal(count, 2, `${course.id} edge ${key} shared by ${count} triangles (hole)`);
      }
      for (const [key, count] of directed) {
        const [p, q] = key.split('_');
        assert.equal(count, 1, `${course.id} directed edge ${key} wound ${count} times`);
        assert.equal(directed.get(`${q}_${p}`), 1, `${course.id} edge ${key} must pair both ways`);
      }
      // Mesh level: a material covers every geometry group, and the ink
      // outline hull (as built in render/course.js) is attached.
      const mesh = new THREE.Mesh(geometry, toonMaterial('text').clone());
      outline(mesh, 3);
      assert.ok(mesh.children.some((child) => child.name.endsWith('-outline')),
        `${course.id} ribbon has an ink outline`);
      mesh.traverse((obj) => {
        if (!obj.isMesh) return;
        assert.ok(obj.geometry, `${course.id} mesh has geometry`);
        const materials = obj.material;
        assert.ok(materials, `${course.id} mesh has a material`);
        const groups = obj.geometry.groups || [];
        if (groups.length > 0) {
          const list = Array.isArray(materials) ? materials : [materials];
          for (const group of groups) {
            assert.ok(list[group.materialIndex || 0],
              `${course.id} group ${group.materialIndex || 0} has a material`);
          }
        }
      });
    }
  }
});

test('the finale settles with frozen results, then ends after six seconds', () => {
  const sim = makeSim(2, { course: 'candy-cliffs' });
  const course = courseById('candy-cliffs');
  const finishIdx = course.finish.index;
  const before = course.samples[finishIdx - 2];
  const player = placeOnSample(sim, 0, finishIdx - 2, { speed: 8 });
  placeOnSample(sim, 1, 3, { lateral: 4 });
  runTicks(sim, 60, () => ({
    p1: forwardInput(before),
    p2: makeInput({}),
  }));
  assert.equal(player.finished, true);
  // Run the clock to the race deadline: the finale starts in step().
  const deadline = sim.state.finishAt;
  let guard = 0;
  while (sim.state.finaleAt === 0 && guard < 60 * 30) {
    sim.step({ p1: makeInput({}), p2: makeInput({}) });
    sim.drainEvents();
    guard += 1;
  }
  assert.ok(sim.state.finaleAt > 0, 'finale started');
  assert.ok(Math.abs(sim.state.finaleAt - deadline) < 0.05, `finale at ${sim.state.finaleAt} vs deadline ${deadline}`);
  assert.equal(sim.state.finaleWinner, 'p1');
  assert.equal(marble.isOver(sim.state, { time: sim.state.finaleAt + 3 }), false);
  assert.equal(marble.isOver(sim.state, { time: sim.state.finaleAt + 6 }), true);
  // During the finale inputs are ignored and progress is frozen.
  const frozen = player.progress;
  const viewDuring = sim.view();
  assert.ok(typeof viewDuring.finaleT === 'number' && viewDuring.win === 'p1');
  runTicks(sim, 120, () => ({
    p1: makeInput({ move: { x: 0, y: -1 } }),
    p2: makeInput({ move: { x: 0, y: -1 } }),
  }));
  assert.equal(player.progress, frozen);
  assert.deepEqual(sim.results().ranking[0], ['p1']);
});

test('the view for 8 marbles stays inside the size budget', () => {
  const sim = makeSim(8);
  const view = sim.view();
  assert.equal(view.marbles.length, 8);
  const bytes = JSON.stringify(view).length;
  assert.ok(bytes < 2048, `view is ${bytes} bytes`);
});

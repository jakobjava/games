import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { createRng } from '../src/engine/rng.js';
import brawl from '../games/brawl/game.js';
import {
  createTiles, tileCenter, pixelToAxial, isPointOverGround, edgeTiles,
  advanceTiles, findTile, CENTER_X, CENTER_Y, ringRadiusForCount,
  tileCountForRing, scheduleForRing, spawnRadiusForRing,
} from '../games/brawl/island.js';
import { applyMovement, DASH_SPEED } from '../games/brawl/movement.js';
import { applyHit, knockbackFor, isInCone } from '../games/brawl/combat.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move, aim, primary, secondary and dash.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  return {
    move: over.move || { x: 0, y: 0 },
    aim: over.aim || { x: CENTER_X, y: CENTER_Y },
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
      secondary: false,
      jump: false,
      dash: Boolean(over.dash),
      ability: false,
      alt: false,
    },
  };
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {string} mode - 'ffa' or 'teams'.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, mode = 'ffa') {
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
  return createSimulation(brawl, { players, teams, mode, seed: 42 });
}

/**
 * Step a simulation for a number of ticks with per-tick inputs.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to run.
 * @param {Function} inputsForTick - Builds the inputs object for a tick index.
 * @returns {Array<object>} All events drained along the way.
 */
function runTicks(sim, ticks, inputsForTick) {
  const events = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step(inputsForTick(tick));
    events.push(...sim.drainEvents().map((event) => event.type));
  }
  return events;
}

/**
 * Make a bare player object for direct combat and movement calls.
 * @param {string} id - The player id.
 * @param {object} over - Field overrides.
 * @returns {object} The player.
 */
function fakePlayer(id, over = {}) {
  return {
    id,
    team: null,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 0,
    damage: 0,
    stunTime: 0,
    hurtTime: 0,
    charging: false,
    blocking: false,
    chargeTime: 0,
    blockMeter: 1,
    attackCooldown: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashDx: 1,
    dashDy: 0,
    dashHitDone: false,
    falling: false,
    out: false,
    lastHitBy: null,
    lastHitAt: -100,
    ...over,
  };
}

/**
 * Make a fake simulation context for direct combat calls.
 * @param {string} mode - The mode.
 * @returns {object} A context with an events array.
 */
function fakeCtx(mode = 'ffa') {
  const ctx = {
    mode,
    time: 10,
    events: [],
    emit(type, data) {
      ctx.events.push({ type, data });
    },
  };
  return ctx;
}

test('island has 91 tiles, centers round-trip, edges exclude the center', () => {
  const tiles = createTiles();
  assert.equal(tiles.length, 91);
  for (const tile of tiles) {
    const center = tileCenter(tile.q, tile.r);
    const axial = pixelToAxial(center.x, center.y);
    assert.deepEqual(axial, { q: tile.q, r: tile.r });
  }
  assert.equal(isPointOverGround(tiles, CENTER_X, CENTER_Y), true);
  assert.equal(isPointOverGround(tiles, 0, 0), false);
  const edges = edgeTiles(tiles);
  assert.equal(edges.length, 30);
  assert.ok(edges.every((tile) => !(tile.q === 0 && tile.r === 0)));
});

test('knockback scales with damage', () => {
  const ctx = fakeCtx();
  const attacker = fakePlayer('p1', { x: 0, y: 0, facing: 0 });
  const target = fakePlayer('p2', { x: 50, y: 0 });

  applyHit(attacker, target, { damage: 6, baseKnockback: 260, kind: 'jab' }, ctx);
  assert.equal(target.damage, 6);
  assert.ok(Math.abs(target.vx - knockbackFor(260, 6)) < 1e-9);
  assert.ok(target.stunTime > 0);

  const firstVx = target.vx;
  applyHit(attacker, target, { damage: 6, baseKnockback: 260, kind: 'jab' }, ctx);
  assert.equal(target.damage, 12);
  assert.ok(Math.abs(target.vx - knockbackFor(260, 12)) < 1e-9);
  assert.ok(target.vx > firstVx);
});

test('blocking from the front negates damage, from behind it does not', () => {
  const ctx = fakeCtx();
  const target = fakePlayer('p2', { x: 100, y: 0, facing: 0, damage: 40, blocking: true });

  // The target faces east, so an attacker approaching from the east hits its front.
  const frontAttacker = fakePlayer('p1', { x: 160, y: 0, facing: Math.PI });
  const front = applyHit(frontAttacker, target, { damage: 6, baseKnockback: 260, kind: 'jab' }, ctx);
  assert.equal(front.blocked, true);
  assert.equal(target.damage, 40);
  assert.ok(Math.abs(Math.hypot(target.vx, target.vy) - knockbackFor(260, 40) * 0.3) < 1e-9);
  assert.ok(ctx.events.some((event) => event.type === 'block'));

  const behindAttacker = fakePlayer('p3', { x: 40, y: 0, facing: 0 });
  const behind = applyHit(behindAttacker, target, { damage: 6, baseKnockback: 260, kind: 'jab' }, ctx);
  assert.equal(behind.blocked, false);
  assert.equal(target.damage, 46);
  assert.ok(Math.abs(Math.hypot(target.vx, target.vy) - knockbackFor(260, 46)) < 1e-9);
});

test('teams: friendly hits deal no damage but still push at 40 percent', () => {
  const ctx = fakeCtx('teams');
  const attacker = fakePlayer('p1', { x: 0, y: 0, team: 't0' });
  const target = fakePlayer('p2', { x: 50, y: 0, team: 't0', damage: 40 });

  const outcome = applyHit(attacker, target, { damage: 6, baseKnockback: 260, kind: 'jab' }, ctx);
  assert.equal(outcome.friendly, true);
  assert.equal(target.damage, 40);
  assert.ok(Math.abs(target.vx - knockbackFor(260, 40) * 0.4) < 1e-9);
  assert.equal(target.stunTime, 0);
});

test('punch cone respects range and angle', () => {
  const attacker = fakePlayer('p1', { x: 0, y: 0, facing: 0 });
  assert.equal(isInCone(attacker, fakePlayer('p2', { x: 60, y: 0 })), true);
  assert.equal(isInCone(attacker, fakePlayer('p2', { x: 40, y: 40 })), true);
  assert.equal(isInCone(attacker, fakePlayer('p2', { x: -40, y: 0 })), false);
  assert.equal(isInCone(attacker, fakePlayer('p2', { x: 150, y: 0 })), false);
});

test('dash cooldown blocks a second dash until it expires', () => {
  const player = fakePlayer('p1', { x: CENTER_X, y: CENTER_Y });
  const east = { move: { x: 1, y: 0 }, aim: { x: CENTER_X + 500, y: CENTER_Y } };

  applyMovement(player, { ...east, pressed: { dash: true } }, DT);
  assert.ok(Math.abs(Math.hypot(player.vx, player.vy) - DASH_SPEED) < 1e-9);
  assert.ok(player.dashCooldown > 0);

  for (let i = 0; i < 36; i += 1) {
    applyMovement(player, { ...east }, DT);
  }
  applyMovement(player, { ...east, pressed: { dash: true } }, DT);
  // No second dash at 0.6 s: speed stays near run speed, not a fresh burst.
  assert.ok(Math.hypot(player.vx, player.vy) < DASH_SPEED);
  assert.ok(player.dashCooldown > 0);

  for (let i = 0; i < 60 && player.dashCooldown > 0; i += 1) {
    applyMovement(player, { ...east }, DT);
  }
  applyMovement(player, { ...east, pressed: { dash: true } }, DT);
  assert.ok(Math.abs(Math.hypot(player.vx, player.vy) - DASH_SPEED) < 1e-9);
});

test('stun cancels a dash in progress', () => {
  const player = fakePlayer('p1', {
    x: CENTER_X, y: CENTER_Y, vx: DASH_SPEED, vy: 0, dashTime: 0.1, stunTime: 0.25,
  });
  applyMovement(player, { move: { x: 1, y: 0 }, aim: { x: CENTER_X + 100, y: CENTER_Y } }, DT);
  assert.equal(player.dashTime, 0);
  assert.ok(Math.hypot(player.vx, player.vy) < DASH_SPEED);
});

test('block meter breaks after 2 s of holding and stuns', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  p2.x = CENTER_X + 300;
  p2.y = CENTER_Y;

  let brokeAt = -1;
  for (let tick = 0; tick < 180 && brokeAt < 0; tick += 1) {
    sim.step({
      p1: makeInput({
        secondary: true,
        aim: { x: p1.x + 100, y: p1.y },
      }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    const types = sim.drainEvents().map((event) => event.type);
    if (types.includes('blockBreak')) {
      brokeAt = tick;
    }
  }
  assert.ok(brokeAt >= 115 && brokeAt <= 130, `broke at tick ${brokeAt}`);
  assert.ok(p1.stunTime > 0.5);
  assert.ok(p1.blockMeter <= 0.01);
});

test('falling when the tile under you is gone, then knockout and ranking', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  const spot = tileCenter(2, 0);
  p1.x = spot.x;
  p1.y = spot.y;
  findTile(sim.state.tiles, 2, 0).state = 'g';
  p2.x = CENTER_X;
  p2.y = CENTER_Y;

  const types = runTicks(sim, 40, () => ({
    p1: makeInput({ aim: { x: p1.x, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  }));
  assert.ok(types.includes('fall'));
  assert.ok(types.includes('ko'));
  assert.equal(p1.out, true);
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results().ranking, [['p2'], ['p1']]);
});

test('the center tile never falls, even in sudden death', () => {
  const state = {
    tiles: createTiles(),
    nextCrackAt: 20,
    nextSuddenAt: 80,
    suddenStarted: false,
  };
  const rng = createRng(7);
  const ctx = {
    time: 0,
    rng,
    emit() {},
  };
  const centerTile = () => findTile(state.tiles, 0, 0);
  for (let tick = 0; tick < 60 * 110; tick += 1) {
    ctx.time = tick * DT;
    advanceTiles(state, DT, ctx);
    assert.equal(centerTile().state, 'i');
  }
  // The island did crumble around it.
  assert.ok(state.tiles.some((tile) => tile.state === 'g'));
});

test('a knockout within 3 s of a hit is credited to the hitter', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  const edge = tileCenter(sim.state.ringRadius, 0);
  p2.x = edge.x + 20;
  p2.y = edge.y;
  p2.facing = 0;
  p1.x = p2.x - 60;
  p1.y = p2.y;
  p1.facing = 0;

  // Tap: press one tick, release the next.
  sim.step({
    p1: makeInput({ primary: true, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  sim.drainEvents();
  const events = [];
  for (let tick = 0; tick < 90 && !p2.out; tick += 1) {
    sim.step({
      p1: makeInput({ aim: { x: p1.x + 100, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    events.push(...sim.drainEvents());
  }
  assert.equal(p2.out, true);
  assert.equal(p1.kos, 1);
  const ko = events.find((event) => event.type === 'ko');
  assert.ok(ko);
  assert.equal(ko.data.byId, 'p1');
  assert.equal(sim.results().bonus.p1, 4);
});

test('a knockout more than 3 s after the last hit is not credited', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  const edge = tileCenter(sim.state.ringRadius, 0);
  p2.x = edge.x + 20;
  p2.y = edge.y;
  p1.x = p2.x - 60;
  p1.y = p2.y;
  p1.facing = 0;

  sim.step({
    p1: makeInput({ primary: true, aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  sim.step({
    p1: makeInput({ aim: { x: p1.x + 100, y: p1.y } }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  sim.drainEvents();
  assert.equal(p2.damage, 6);
  // Age the hit beyond the credit window, then let the victim fall.
  p2.lastHitAt = sim.time - 4;
  p2.x = edge.x + 120;
  p2.y = edge.y;
  for (let tick = 0; tick < 60 && !p2.out; tick += 1) {
    sim.step({
      p1: makeInput({ aim: { x: p1.x + 100, y: p1.y } }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    sim.drainEvents();
  }
  assert.equal(p2.out, true);
  assert.equal(p1.kos, 0);
});

test('a charged smash deals more damage than a jab', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  p1.x = CENTER_X - 60;
  p1.y = CENTER_Y;
  p1.facing = 0;
  p2.x = CENTER_X;
  p2.y = CENTER_Y;

  const aimEast = { x: p1.x + 100, y: p1.y };
  // Hold primary for 0.7 s, then release.
  for (let tick = 0; tick < 42; tick += 1) {
    sim.step({
      p1: makeInput({ primary: true, aim: aimEast }),
      p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
    });
    sim.drainEvents();
    p2.x = CENTER_X;
    p2.y = CENTER_Y;
    p2.vx = 0;
    p2.vy = 0;
  }
  sim.step({
    p1: makeInput({ aim: aimEast }),
    p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
  });
  const types = sim.drainEvents().map((event) => event.type);
  assert.ok(types.includes('smash'));
  assert.ok(p2.damage >= 12);
});

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2);
  const [p1, p2] = sim.state.players;
  p1.x = CENTER_X;
  p1.y = CENTER_Y;
  p1.vx = 0;
  p1.vy = 0;
  p1.facing = 0;
  p2.x = CENTER_X;
  p2.y = CENTER_Y + 250;

  const clone = JSON.parse(JSON.stringify(p1));
  // Short phases keep the duel player on the ring-4 island (prediction
  // does not model falling off the edge).
  const phases = [
    { ticks: 15, move: { x: 1, y: 0 }, aimOffset: { x: 400, y: 0 } },
    { ticks: 1, move: { x: 1, y: 0 }, aimOffset: { x: 400, y: 0 }, dash: true },
    { ticks: 15, move: { x: 0, y: -1 }, aimOffset: { x: 0, y: -400 } },
    { ticks: 20, move: { x: 0, y: 0 }, aimOffset: { x: 400, y: 0 } },
  ];

  for (const phase of phases) {
    for (let i = 0; i < phase.ticks; i += 1) {
      const liveInput = makeInput({
        move: phase.move,
        dash: Boolean(phase.dash) && i === 0,
        aim: { x: p1.x + phase.aimOffset.x, y: p1.y + phase.aimOffset.y },
      });
      const cloneInput = makeInput({
        move: phase.move,
        dash: Boolean(phase.dash) && i === 0,
        aim: { x: clone.x + phase.aimOffset.x, y: clone.y + phase.aimOffset.y },
      });
      sim.step({
        p1: liveInput,
        p2: makeInput({ aim: { x: p2.x, y: p2.y } }),
      });
      sim.drainEvents();
      brawl.predictSelf(clone, cloneInput, DT, sim.view());
      assert.ok(Math.abs(clone.x - p1.x) < 1e-6, `x ${clone.x} vs ${p1.x}`);
      assert.ok(Math.abs(clone.y - p1.y) < 1e-6, `y ${clone.y} vs ${p1.y}`);
      assert.ok(Math.abs(clone.vx - p1.vx) < 1e-6, `vx ${clone.vx} vs ${p1.vx}`);
      assert.ok(Math.abs(clone.vy - p1.vy) < 1e-6, `vy ${clone.vy} vs ${p1.vy}`);
    }
  }
});

test('the island and its crack schedule scale with the player count', () => {
  const expected = new Map([[2, 4], [4, 5], [8, 6]]);
  for (const [count, ring] of expected) {
    assert.equal(ringRadiusForCount(count), ring, `${count} players use ring ${ring}`);
    const sim = makeSim(count);
    assert.equal(sim.state.ringRadius, ring);
    assert.equal(sim.state.tiles.length, tileCountForRing(ring));
    assert.equal(sim.view().tiles.length, tileCountForRing(ring));
    for (const player of sim.state.players) {
      assert.equal(isPointOverGround(sim.state.tiles, player.x, player.y), true,
        `${count} players: spawn on the island`);
      const dist = Math.hypot(player.x - CENTER_X, player.y - CENTER_Y);
      assert.ok(Math.abs(dist - spawnRadiusForRing(ring)) < 1e-9, 'spawn radius scales');
    }
  }
  // Larger islands start cracking earlier and faster; smaller ones later.
  assert.ok(scheduleForRing(6).suddenDeathAt < scheduleForRing(5).suddenDeathAt);
  assert.ok(scheduleForRing(5).suddenDeathAt < scheduleForRing(4).suddenDeathAt);
  assert.ok(scheduleForRing(6).crackInterval < scheduleForRing(4).crackInterval);
  assert.deepEqual(scheduleForRing(5), {
    firstCrackAt: 20,
    fastCrackAt: 60,
    suddenDeathAt: 80,
    crackInterval: 4,
    fastInterval: 1.5,
    suddenInterval: 2,
  });
});

test('view carries a tile string for the round ring and player state', () => {
  const sim = makeSim(2);
  const view = sim.view();
  assert.equal(view.tiles.length, 61);
  assert.ok([...view.tiles].every((ch) => ch === 'i'));
  const player = view.players[0];
  for (const field of ['id', 'x', 'y', 'vx', 'vy', 'facing', 'damage', 'charging',
    'charge', 'blocking', 'block', 'stunned', 'dashing', 'falling', 'out', 'glovePhase']) {
    assert.ok(field in player, `missing ${field}`);
  }
  assert.ok(JSON.stringify(view).length < 2048);
});

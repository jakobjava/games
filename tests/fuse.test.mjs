import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import fuse from '../games/fuse/game.js';
import {
  CENTER_X, CENTER_Y, arenaForCount, clampToArena, getLayout, getObstacles, layouts,
} from '../games/fuse/arena.js';
import {
  applyMovement, DASH_SPEED, MAX_SPEED, PLAYER_RADIUS,
} from '../games/fuse/movement.js';
import { dangerLevel } from '../games/fuse/bombs.js';
import { palette } from '../src/gfx/palette.js';
import { renderFuse } from '../games/fuse/render/draw.js';
import { onFuseEvent } from '../games/fuse/render/effects.js';

const DT = 1 / 60;

/**
 * Build a full tick input.
 * @param {object} over - Overrides for move and dash.
 * @returns {object} A complete input object.
 */
function makeInput(over = {}) {
  const dash = Boolean(over.dash);
  return {
    move: over.move || { x: 0, y: 0 },
    aim: over.aim || { x: CENTER_X, y: CENTER_Y },
    look: { yaw: 0, pitch: 0 },
    down: {
      primary: false, secondary: false, jump: false, dash,
      ability: false, alt: false, crouch: false, reload: false,
    },
    pressed: {
      primary: false, secondary: false, jump: false, dash,
      ability: false, alt: false, crouch: false, reload: false,
    },
  };
}

/**
 * Create a simulation with human players (fully controlled inputs).
 * @param {number} count - Player count.
 * @param {number} seed - The simulation seed.
 * @returns {object} The simulation.
 */
function makeSim(count = 2, seed = 42) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot: false,
    difficulty: null,
  }));
  return createSimulation(fuse, { players, teams: [], mode: 'ffa', seed });
}

/**
 * Find a clear point in a layout away from obstacles and arena walls.
 * @param {number} layout - The layout index.
 * @param {number} wantX - Preferred x.
 * @param {number} wantY - Preferred y.
 * @param {number} minFromOthers - Minimum distance from points in others.
 * @param {Array<object>} others - Points to stay away from.
 * @param {object} [arena] - The arena rectangle to search (default legacy).
 * @returns {{x: number, y: number}} A clear point.
 */
function findClearPoint(layout, wantX, wantY, minFromOthers = 0, others = [], arena) {
  const obstacles = getObstacles(layout, arena);
  const rect = arena || arenaForCount(6);
  let best = null;
  let bestScore = -Infinity;
  for (let x = rect.x + 110; x <= rect.x + rect.width - 110; x += 40) {
    for (let y = rect.y + 110; y <= rect.y + rect.height - 110; y += 40) {
      const clear = obstacles.every((obstacle) => {
        const reach = obstacle.r + PLAYER_RADIUS + 50;
        return Math.hypot(x - obstacle.x, y - obstacle.y) >= reach;
      });
      if (!clear) {
        continue;
      }
      if (others.some((point) => Math.hypot(x - point.x, y - point.y) < minFromOthers)) {
        continue;
      }
      const score = -Math.hypot(x - wantX, y - wantY);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  assert.ok(best, 'expected a clear point in the layout');
  return best;
}

/**
 * Place a player at a point with zero velocity.
 * @param {object} player - The player to place.
 * @param {number} x - The x position.
 * @param {number} y - The y position.
 * @returns {void}
 */
function place(player, x, y) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.dashTime = 0;
  player.dashCooldown = 0;
  player.freezeTime = 0;
}

/**
 * Step a simulation for a number of ticks with empty inputs.
 * @param {object} sim - The simulation.
 * @param {number} ticks - How many ticks to run.
 * @returns {Array<object>} All events drained along the way.
 */
function runEmpty(sim, ticks) {
  const events = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    sim.step({});
    events.push(...sim.drainEvents());
  }
  return events;
}

/**
 * Make a bare player object for direct movement calls.
 * @param {object} over - Field overrides.
 * @returns {object} The player.
 */
function fakePlayer(over = {}) {
  return {
    id: 'p1',
    x: 960,
    y: 540,
    vx: 0,
    vy: 0,
    facing: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashDx: 1,
    dashDy: 0,
    freezeTime: 0,
    carrier: false,
    out: false,
    ...over,
  };
}

test('setup has a layout, clear spawns, hidden fuses and the right bomb count', () => {
  assert.equal(layouts().length, 3);
  for (const count of [2, 5, 6, 8]) {
    const sim = makeSim(count, 100 + count);
    const state = sim.state;
    assert.ok(state.layout >= 0 && state.layout < 3);
    assert.deepEqual(state.arena, arenaForCount(count));
    assert.deepEqual(sim.view().arena, arenaForCount(count));
    const obstacles = getObstacles(state.layout, state.arena);
    for (const player of state.players) {
      const clamped = clampToArena(player.x, player.y, PLAYER_RADIUS, state.arena);
      assert.ok(Math.abs(clamped.x - player.x) < 1e-9);
      assert.ok(Math.abs(clamped.y - player.y) < 1e-9);
      for (const obstacle of obstacles) {
        const dist = Math.hypot(player.x - obstacle.x, player.y - obstacle.y);
        assert.ok(dist >= obstacle.r + PLAYER_RADIUS - 1e-9, 'spawn inside an obstacle');
      }
    }
    const active = state.bombs.filter((bomb) => bomb.carrierId);
    assert.equal(active.length, count >= 6 ? 2 : 1);
    assert.equal(new Set(active.map((bomb) => bomb.carrierId)).size, active.length);
    for (const bomb of active) {
      assert.ok(bomb.fuseTotal >= 12 && bomb.fuseTotal <= 25);
      assert.ok(Math.abs(bomb.fuseEnd - bomb.fuseTotal) < 1e-9);
      const carrier = state.players.find((player) => player.id === bomb.carrierId);
      assert.equal(carrier.carrier, true);
    }
  }
});

test('layouts include a pond and a bush ring of clumps', () => {
  assert.ok(layouts().some((layout) => layout.obstacles.some((obstacle) => obstacle.kind === 'pond')));
  const ring = layouts().find((layout) => layout.obstacles.filter((obstacle) => obstacle.kind === 'bush').length >= 6);
  assert.ok(ring, 'expected a layout with a bush ring');
  assert.ok(layouts().some((layout) => layout.obstacles.every((obstacle) => obstacle.kind === 'pillar')));
});

test('the arena and its obstacles scale with the player count', () => {
  const expected = new Map([[2, [1180, 660]], [4, [1440, 780]], [8, [1920, 1020]]]);
  for (const [count, [width, height]] of expected) {
    const arena = arenaForCount(count);
    assert.equal(arena.width, width, `${count} players arena width`);
    assert.equal(arena.height, height, `${count} players arena height`);
    assert.equal(arena.x + arena.width / 2, CENTER_X, 'arena stays centred');
    assert.equal(arena.y + arena.height / 2, CENTER_Y, 'arena stays centred');
    // Obstacles scale into the arena and stay inside it.
    for (const layout of layouts()) {
      const obstacles = getObstacles(layouts().indexOf(layout), arena);
      assert.equal(obstacles.length, layout.obstacles.length);
      for (const obstacle of obstacles) {
        assert.ok(obstacle.x - obstacle.r >= arena.x - 1, 'obstacle inside arena');
        assert.ok(obstacle.x + obstacle.r <= arena.x + arena.width + 1, 'obstacle inside arena');
        assert.ok(obstacle.y - obstacle.r >= arena.y - 1, 'obstacle inside arena');
        assert.ok(obstacle.y + obstacle.r <= arena.y + arena.height + 1, 'obstacle inside arena');
      }
    }
  }
  // The centre pillar keeps its place but its radius follows the arena.
  const small = getObstacles(0, arenaForCount(2))[0];
  const large = getObstacles(0, arenaForCount(8))[0];
  assert.equal(small.x, CENTER_X);
  assert.ok(small.r < 54 && large.r > 54, `pillar radii ${small.r} and ${large.r}`);
  // Area per player at 2, 4 and 8 stays within a factor of two.
  const perPlayer = [2, 4, 8].map((count) => {
    const arena = arenaForCount(count);
    return (arena.width * arena.height) / count;
  });
  assert.ok(Math.max(...perPlayer) / Math.min(...perPlayer) < 2,
    `area per player ${perPlayer.join(', ')}`);
});

test('view hides the fuse end, carries danger tiers and stays in budget', () => {
  const sim = makeSim(8, 7);
  const view = sim.view();
  assert.equal(view.bombs.length, 2);
  for (const bomb of view.bombs) {
    assert.ok(!('fuseEnd' in bomb));
    assert.ok(!('fuseTotal' in bomb));
    assert.ok(Number.isInteger(bomb.danger) && bomb.danger >= 0 && bomb.danger <= 4);
    assert.equal(bomb.danger, dangerLevel(sim.state.bombs.find((entry) => entry.id === bomb.id), sim.state.time));
  }
  const player = view.players[0];
  for (const field of ['id', 'x', 'y', 'vx', 'vy', 'facing', 'dash', 'dashCd', 'freeze', 'carrier', 'out']) {
    assert.ok(field in player, `missing ${field}`);
  }
  assert.ok(JSON.stringify(view).length < 2048);
});

test('danger tier rises as the fuse runs down', () => {
  const bomb = { carrierId: 'p1', fuseEnd: 100 };
  assert.equal(dangerLevel(bomb, 80), 0);
  assert.equal(dangerLevel(bomb, 92), 1);
  assert.equal(dangerLevel(bomb, 95), 2);
  assert.equal(dangerLevel(bomb, 97), 3);
  assert.equal(dangerLevel(bomb, 99), 4);
  assert.equal(dangerLevel({ carrierId: null, fuseEnd: 100 }, 99), 0);
});

test('carrier runs 12 percent faster than everyone else', () => {
  const east = { move: { x: 1, y: 0 } };
  const plain = fakePlayer({ x: 400, y: 540 });
  const carrier = fakePlayer({ x: 400, y: 540, carrier: true });
  for (let tick = 0; tick < 90; tick += 1) {
    applyMovement(plain, east, DT, []);
    applyMovement(carrier, east, DT, []);
  }
  assert.ok(Math.abs(plain.vx - MAX_SPEED) < 1e-9);
  assert.ok(Math.abs(carrier.vx - MAX_SPEED * 1.12) < 1e-9);
});

test('dash bursts, the cooldown blocks a second dash, then it returns', () => {
  const player = fakePlayer({ x: 400, y: 540 });
  const east = makeInput({ move: { x: 1, y: 0 }, dash: true });
  applyMovement(player, east, DT, []);
  assert.ok(Math.abs(Math.hypot(player.vx, player.vy) - DASH_SPEED) < 1e-9);
  assert.ok(player.dashCooldown > 0);

  for (let tick = 0; tick < 36; tick += 1) {
    applyMovement(player, makeInput({ move: { x: 1, y: 0 } }), DT, []);
  }
  applyMovement(player, east, DT, []);
  assert.ok(Math.hypot(player.vx, player.vy) < DASH_SPEED, 'second dash should be blocked');

  for (let tick = 0; tick < 90 && player.dashCooldown > 0; tick += 1) {
    applyMovement(player, makeInput({ move: { x: 1, y: 0 } }), DT, []);
  }
  applyMovement(player, east, DT, []);
  assert.ok(Math.abs(Math.hypot(player.vx, player.vy) - DASH_SPEED) < 1e-9);
});

test('a frozen player does not accelerate or dash', () => {
  const player = fakePlayer({ x: 960, y: 540, freezeTime: 0.25, dashCooldown: 0 });
  applyMovement(player, makeInput({ move: { x: 1, y: 0 }, dash: true }), DT, []);
  assert.equal(player.x, 960);
  assert.equal(player.vx, 0);
  assert.equal(player.dashTime, 0);
});

test('obstacles and the arena wall block movement', () => {
  const layoutIndex = layouts().findIndex((layout) => layout.obstacles.some((obstacle) => obstacle.kind === 'pillar' && obstacle.x === CENTER_X));
  assert.ok(layoutIndex >= 0);
  const pillar = getObstacles(layoutIndex).find((obstacle) => obstacle.x === CENTER_X);
  const player = fakePlayer({ x: pillar.x - pillar.r - PLAYER_RADIUS - 40, y: pillar.y });
  for (let tick = 0; tick < 90; tick += 1) {
    applyMovement(player, makeInput({ move: { x: 1, y: 0 } }), DT, getObstacles(layoutIndex));
  }
  const dist = Math.hypot(player.x - pillar.x, player.y - pillar.y);
  assert.ok(dist >= pillar.r + PLAYER_RADIUS - 1e-9);
  assert.ok(player.x <= pillar.x - pillar.r - PLAYER_RADIUS + 1e-9);

  const atWall = fakePlayer({ x: 180, y: 540 });
  for (let tick = 0; tick < 60; tick += 1) {
    applyMovement(atWall, makeInput({ move: { x: -1, y: 0 } }), DT, []);
  }
  assert.ok(atWall.x >= 110 + PLAYER_RADIUS - 1e-9);
});

test('touching passes the bomb and freezes the new carrier', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time + 20;
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const target = state.players.find((player) => player.id !== carrier.id);
  const bystander = state.players.find((player) => player.id !== carrier.id && player.id !== target.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(carrier, spot.x, spot.y);
  place(target, spot.x + 40, spot.y);
  place(bystander, spot.x, spot.y + 400);

  sim.step({});
  sim.drainEvents();
  assert.equal(bomb.carrierId, target.id);
  assert.equal(carrier.carrier, false);
  assert.equal(target.carrier, true);
  assert.ok(target.freezeTime > 0.15 && target.freezeTime <= 0.25);
  assert.equal(bomb.lastFromId, carrier.id);
  assert.ok(bomb.passBlockedUntil > sim.time);
  assert.equal(carrier.passes, 1);
  assert.equal(target.passes, 0);
});

test('a pass emits a pass event toward the new carrier', () => {
  const sim = makeSim(3, 11);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time + 20;
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const target = state.players.find((player) => player.id !== carrier.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(carrier, spot.x, spot.y);
  place(target, spot.x + 40, spot.y);
  for (const player of state.players) {
    if (player.id !== carrier.id && player.id !== target.id) {
      place(player, spot.x, spot.y + 400);
    }
  }
  sim.step({});
  const pass = sim.drainEvents().find((event) => event.type === 'pass');
  assert.ok(pass);
  assert.equal(pass.data.fromId, carrier.id);
  assert.equal(pass.data.toId, target.id);
  assert.equal(pass.data.late, false);
});

test('the bomb cannot ping-pong straight back within 0.6 seconds', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time + 20;
  const first = state.players.find((player) => player.id === bomb.carrierId);
  const second = state.players.find((player) => player.id !== first.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(first, spot.x, spot.y);
  place(second, spot.x + 40, spot.y);
  sim.step({});
  sim.drainEvents();
  assert.equal(bomb.carrierId, second.id);

  // Keep the two in touch through the freeze and past it, still under 0.6 s.
  for (let tick = 0; tick < 30; tick += 1) {
    place(first, spot.x, spot.y);
    place(second, spot.x + 40, spot.y);
    sim.step({});
    sim.drainEvents();
    assert.equal(bomb.carrierId, second.id, `passed back early at tick ${tick}`);
  }

  // Past the block, touching passes it back.
  for (let tick = 0; tick < 30 && bomb.carrierId === second.id; tick += 1) {
    place(first, spot.x, spot.y);
    place(second, spot.x + 40, spot.y);
    sim.step({});
    sim.drainEvents();
  }
  assert.equal(bomb.carrierId, first.id);
});

test('a blocked previous carrier does not stop a pass to a third player', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time + 20;
  const first = state.players.find((player) => player.id === bomb.carrierId);
  const second = state.players.find((player) => player.id !== first.id);
  const third = state.players.find((player) => player.id !== first.id && player.id !== second.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(first, spot.x, spot.y);
  place(second, spot.x + 40, spot.y);
  place(third, spot.x + 400, spot.y + 300);
  sim.step({});
  sim.drainEvents();
  assert.equal(bomb.carrierId, second.id);

  // After the freeze, touch the previous carrier and a third player at once.
  second.freezeTime = 0;
  place(first, spot.x - 40, spot.y);
  place(second, spot.x, spot.y);
  place(third, spot.x + 40, spot.y);
  sim.step({});
  sim.drainEvents();
  assert.equal(bomb.carrierId, third.id);
});

test('explosion knocks the carrier out, pushes neighbors and starts a break', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const near = state.players.find((player) => player.id !== carrier.id);
  const far = state.players.find((player) => player.id !== carrier.id && player.id !== near.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(carrier, spot.x, spot.y);
  place(near, spot.x + 100, spot.y);
  place(far, spot.x, spot.y + 400);
  bomb.fuseEnd = sim.time;

  sim.step({});
  const events = sim.drainEvents();
  assert.equal(carrier.out, true);
  assert.equal(carrier.outTick, 0);
  assert.equal(bomb.carrierId, null);
  assert.ok(Math.abs(bomb.breakEnd - 2) < 1e-9);
  assert.ok(events.some((event) => event.type === 'explode' && event.data.playerId === carrier.id));
  assert.ok(events.some((event) => event.type === 'feed'));
  assert.ok(near.vx > 100, `near player pushed east, vx=${near.vx}`);
  assert.ok(Math.abs(far.vx) < 1e-9 && Math.abs(far.vy) < 1e-9, 'far player untouched');
  assert.equal(sim.isOver(), false);
});

test('after the 2 second break a bomb is relit for a remaining player', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  const carrierId = bomb.carrierId;
  bomb.fuseEnd = sim.time;
  sim.step({}); // explosion at tick 0
  sim.drainEvents();
  assert.equal(bomb.carrierId, null);

  const events = runEmpty(sim, 130);
  const relit = state.bombs.find((entry) => entry.id === bomb.id);
  assert.ok(relit && relit.carrierId, 'bomb should be relit after the break');
  assert.notEqual(relit.carrierId, carrierId, 'the carrier who exploded stays out');
  assert.ok(relit.fuseTotal >= 12 && relit.fuseTotal <= 25);
  assert.ok(events.some((event) => event.type === 'fuseStart'));
  const carrier = state.players.find((player) => player.id === relit.carrierId);
  assert.equal(carrier.out, false);
  assert.equal(carrier.carrier, true);
});

test('with 6 or more still in, an exploded bomb is replaced after its break', () => {
  const sim = makeSim(8, 42);
  const state = sim.state;
  assert.equal(state.bombs.filter((bomb) => bomb.carrierId).length, 2);
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time;
  sim.step({});
  sim.drainEvents();
  assert.equal(state.players.filter((player) => !player.out).length, 7);
  assert.equal(state.bombs.filter((entry) => entry.carrierId).length, 1);

  // The other fuse lasts at least 12 s, so it cannot explode during the break.
  runEmpty(sim, 130);
  const active = state.bombs.filter((entry) => entry.carrierId);
  assert.equal(active.length, 2);
  assert.equal(new Set(active.map((entry) => entry.carrierId)).size, 2);
});

test('below 6 players the second bomb slot is dropped after its break', () => {
  const sim = makeSim(6, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time;
  sim.step({});
  sim.drainEvents();
  assert.equal(state.players.filter((player) => !player.out).length, 5);
  runEmpty(sim, 130);
  assert.equal(state.bombs.filter((entry) => entry.carrierId).length, 1);
});

test('an urgent event fires once when the last 4 seconds begin', () => {
  const sim = makeSim(2, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  bomb.fuseEnd = sim.time + 5;
  bomb.urgentSent = false;
  let urgentCount = 0;
  for (let tick = 0; tick < 90; tick += 1) {
    sim.step({});
    urgentCount += sim.drainEvents().filter((event) => event.type === 'urgent').length;
    if (bomb.fuseEnd - sim.time <= 0) {
      break;
    }
  }
  assert.equal(urgentCount, 1);
});

test('a last-second pass is late and earns bonus twice the count, capped', () => {
  const sim = makeSim(3, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const target = state.players.find((player) => player.id !== carrier.id);
  const spot = findClearPoint(state.layout, CENTER_X, CENTER_Y, 0, [], state.arena);
  place(carrier, spot.x, spot.y);
  place(target, spot.x + 40, spot.y);
  for (const player of state.players) {
    if (player.id !== carrier.id && player.id !== target.id) {
      place(player, spot.x, spot.y + 400);
    }
  }
  bomb.fuseEnd = sim.time + 2;
  sim.step({});
  const events = sim.drainEvents();
  const pass = events.find((event) => event.type === 'pass');
  assert.ok(pass);
  assert.equal(pass.data.late, true);
  assert.equal(carrier.latePasses, 1);
  assert.equal(sim.results().bonus[carrier.id], 2);

  carrier.latePasses = 15;
  assert.equal(sim.results().bonus[carrier.id], 20);
});

test('the last player standing wins and ranking follows knockout order', () => {
  const sim = makeSim(2, 42);
  const state = sim.state;
  const bomb = state.bombs[0];
  const carrier = state.players.find((player) => player.id === bomb.carrierId);
  const other = state.players.find((player) => player.id !== carrier.id);
  bomb.fuseEnd = sim.time;
  sim.step({});
  sim.drainEvents();
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results().ranking, [[other.id], [carrier.id]]);
});

test('predictSelf matches step movement for the same inputs', () => {
  const sim = makeSim(2, 42);
  const state = sim.state;
  const me = state.players[0];
  const other = state.players[1];
  const start = findClearPoint(state.layout, 700, 540, 0, [], state.arena);
  place(me, start.x, start.y);
  me.facing = 0;
  me.carrier = false;
  const otherSpot = findClearPoint(state.layout, 1500, 300, 300, [{ x: start.x, y: start.y }], state.arena);
  place(other, otherSpot.x, otherSpot.y);
  for (const bomb of state.bombs) {
    bomb.carrierId = null;
  }
  me.carrier = false;
  other.carrier = false;

  const clone = JSON.parse(JSON.stringify(me));
  const phases = [
    { ticks: 30, move: { x: 1, y: 0 } },
    { ticks: 1, move: { x: 1, y: 0 }, dash: true },
    { ticks: 30, move: { x: 0, y: -1 } },
    { ticks: 20, move: { x: -1, y: 0 } },
    { ticks: 10, move: { x: 0, y: 0 } },
  ];
  let dashEvents = 0;
  for (const phase of phases) {
    for (let tick = 0; tick < phase.ticks; tick += 1) {
      const dash = Boolean(phase.dash) && tick === 0;
      const live = makeInput({ move: phase.move, dash });
      sim.step({ [me.id]: live, [other.id]: makeInput({}) });
      dashEvents += sim.drainEvents().filter((event) => event.type === 'dash').length;
      fuse.predictSelf(clone, makeInput({ move: phase.move, dash }), DT, sim.view());
      assert.ok(Math.abs(clone.x - me.x) < 1e-6, `x ${clone.x} vs ${me.x}`);
      assert.ok(Math.abs(clone.y - me.y) < 1e-6, `y ${clone.y} vs ${me.y}`);
      assert.ok(Math.abs(clone.vx - me.vx) < 1e-6, `vx ${clone.vx} vs ${me.vx}`);
      assert.ok(Math.abs(clone.vy - me.vy) < 1e-6, `vy ${clone.vy} vs ${me.vy}`);
    }
  }
  assert.equal(dashEvents, 1);
});

test('bots play a full round without leaving the arena', () => {
  const players = Array.from({ length: 8 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Bot ${index + 1}`,
    slot: index,
    team: null,
    isBot: true,
    difficulty: ['easy', 'normal', 'hard'][index % 3],
  }));
  const sim = createSimulation(fuse, { players, teams: [], mode: 'ffa', seed: 99 });
  let passes = 0;
  let explosions = 0;
  const obstacles = getObstacles(sim.state.layout, sim.state.arena);
  while (!sim.isOver() && sim.tick < 60 * 180) {
    sim.step({});
    for (const event of sim.drainEvents()) {
      if (event.type === 'pass') passes += 1;
      if (event.type === 'explode') explosions += 1;
    }
    for (const player of sim.state.players) {
      if (player.out) {
        continue;
      }
      const clamped = clampToArena(player.x, player.y, PLAYER_RADIUS, sim.state.arena);
      assert.ok(Math.abs(clamped.x - player.x) < 1e-6, 'bot left the arena');
      for (const obstacle of obstacles) {
        const dist = Math.hypot(player.x - obstacle.x, player.y - obstacle.y);
        assert.ok(dist >= obstacle.r + PLAYER_RADIUS - 1e-6, 'bot inside an obstacle');
      }
    }
  }
  assert.equal(sim.isOver(), true);
  assert.ok(passes > 0, 'bots should pass the bomb');
  assert.ok(explosions >= 7, 'bots should be knocked out until one remains');
  const ids = sim.results().ranking.flat();
  assert.equal(new Set(ids).size, 8);
});

/**
 * Build a recording fake renderer for render and effects tests.
 * @returns {{r: object, calls: object}} The fake kit and its call log.
 */
function fakeRenderer() {
  const calls = {
    bursts: [], shakes: [], texts: [], shapes: 0, shapeNames: [], avatars: 0, youGround: 0, youTop: 0,
  };
  const ctx = new Proxy({}, {
    get: () => () => {},
    set: () => true,
  });
  const text = (str) => { calls.texts.push(String(str)); };
  text.measure = (str, opts = {}) => String(str).length * (opts.size || 24) * 0.52;
  const shape = {};
  for (const name of ['circle', 'rect', 'roundRect', 'polygon', 'line']) {
    shape[name] = () => { calls.shapes += 1; calls.shapeNames.push(name); };
  }
  const youMarker = () => {};
  youMarker.ground = () => { calls.youGround += 1; };
  youMarker.top = () => { calls.youTop += 1; };
  const r = {
    ctx,
    palette,
    shape,
    text,
    avatar: () => { calls.avatars += 1; },
    shadow: () => {},
    youMarker,
    particles: { burst: (x, y, opts) => { calls.bursts.push({ x, y, opts }); } },
    camera: { shake: (amount) => { calls.shakes.push(amount); } },
    screenSpace: (fn) => { fn(); },
    afterEffects: (fn) => { fn(); },
  };
  return { r, calls };
}

/**
 * Build a minimal view player for render tests.
 * @param {string} id - The player id.
 * @param {object} over - Field overrides.
 * @returns {object} The view player.
 */
function fakeViewPlayer(id, over = {}) {
  return {
    id,
    x: 960,
    y: 540,
    vx: 0,
    vy: 0,
    facing: 0,
    dash: 0,
    dashCd: 0,
    freeze: 0,
    carrier: false,
    out: false,
    ...over,
  };
}

test('render draws a full 8 player frame against a fake renderer', () => {
  const sim = makeSim(8, 5);
  const infos = sim.state.players.map((player, index) => ({
    id: player.id,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot: false,
    difficulty: null,
  }));
  const { r, calls } = fakeRenderer();
  renderFuse(r, sim.view(), {
    time: 1.5, dt: DT, myId: 'p1', mode: 'ffa', players: infos, teams: [], input: null,
  });
  assert.equal(calls.avatars, 8);
  assert.equal(calls.youGround, 1);
  assert.equal(calls.youTop, 1);
  assert.ok(calls.shapes > 100, `expected arena and bomb shapes, got ${calls.shapes}`);
  assert.ok(calls.texts.some((text) => text.includes('Still in: 8')));
});

test('render shows the carrier warning and hot bomb at danger 4', () => {
  const infos = Array.from({ length: 8 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot: false,
    difficulty: null,
  }));
  const players = infos.map((info, index) => fakeViewPlayer(info.id, {
    x: 300 + index * 180,
    y: 300 + (index % 3) * 180,
    carrier: info.id === 'p2',
    freeze: info.id === 'p3' ? 0.2 : 0,
    dash: info.id === 'p4' ? 0.1 : 0,
    dashCd: info.id === 'p2' ? 1.2 : 0,
    out: info.id === 'p8',
  }));
  const view = {
    timeLeft: 50,
    layout: 1,
    bombs: [
      { id: 0, carrierId: 'p2', danger: 4 },
      { id: 1, carrierId: null, danger: 0, break: 1.2 },
    ],
    players,
  };
  const { r, calls } = fakeRenderer();
  renderFuse(r, view, {
    time: 20, dt: DT, myId: 'p2', mode: 'ffa', players: infos, teams: [], input: null,
  });
  assert.equal(calls.avatars, 7, 'the knocked-out player is not drawn');
  assert.ok(calls.texts.some((text) => text.includes('Pass the bomb!')));
  // The danger edge adds eight rects in screen space on top of the arena.
  const rects = calls.shapeNames.filter((name) => name === 'rect').length;
  assert.ok(rects >= 9, `expected background plus danger edge rects, got ${rects}`);
});

test('events burst and shake without throwing against a fake renderer', () => {
  const infos = Array.from({ length: 2 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    slot: index,
    team: null,
    isBot: false,
    difficulty: null,
  }));
  const ctx = {
    time: 3, dt: DT, myId: 'p1', mode: 'ffa', players: infos, teams: [], input: null,
  };

  const dash = fakeRenderer();
  onFuseEvent(dash.r, { type: 'dash', data: { playerId: 'p2', x: 500, y: 400, facing: 0 } }, ctx);
  assert.equal(dash.calls.bursts.length, 1);

  const pass = fakeRenderer();
  onFuseEvent(pass.r, {
    type: 'pass', data: { bombId: 0, fromId: 'p2', toId: 'p1', x: 600, y: 400, late: true },
  }, ctx);
  assert.equal(pass.calls.bursts.length, 1);
  assert.deepEqual(pass.calls.shakes, [0.22]);

  const urgent = fakeRenderer();
  onFuseEvent(urgent.r, {
    type: 'urgent', data: { bombId: 0, playerId: 'p1', x: 600, y: 400 },
  }, ctx);
  assert.equal(urgent.calls.bursts.length, 1);
  assert.deepEqual(urgent.calls.shakes, [0.18]);

  const start = fakeRenderer();
  onFuseEvent(start.r, {
    type: 'fuseStart', data: { bombId: 1, playerId: 'p2', x: 700, y: 420 },
  }, ctx);
  assert.equal(start.calls.bursts.length, 1);

  const boom = fakeRenderer();
  onFuseEvent(boom.r, {
    type: 'explode', data: { bombId: 0, playerId: 'p2', x: 800, y: 450 },
  }, ctx);
  assert.ok(boom.calls.bursts.length >= 3, 'poof, stars and ring bursts');
  assert.deepEqual(boom.calls.shakes, [0.5]);

  const ignored = fakeRenderer();
  onFuseEvent(ignored.r, { type: 'feed', data: { text: 'Boom.' } }, ctx);
  onFuseEvent(ignored.r, null, ctx);
  onFuseEvent(ignored.r, { type: 'mystery', data: {} }, ctx);
  assert.equal(ignored.calls.bursts.length, 0);
  assert.equal(ignored.calls.shakes.length, 0);
});

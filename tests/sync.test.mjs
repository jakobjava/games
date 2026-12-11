import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHostSync, createClientSync } from '../src/net/sync.js';
import { createSimulation } from '../src/engine/sim.js';
import { emptyInput } from '../src/engine/input-state.js';
import dummyGame from '../games/dummy/game.js';

const ALL_FALSE = { primary: false, secondary: false, jump: false, dash: false, ability: false, alt: false, crouch: false, reload: false };
const ALL_ZERO = { primary: 0, secondary: 0, jump: 0, dash: 0, ability: 0, alt: 0, crouch: 0, reload: 0 };

/** A fake room: records sends, delivers messages to registered handlers. */
function createFakeRoom({ myId = 'host', players = [] } = {}) {
  const handlers = new Map();
  const sent = [];
  return {
    myId,
    players,
    sent,
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(handler);
      return () => handlers.get(type)?.delete(handler);
    },
    send(type, data, to = null) {
      sent.push({ type, data, to });
    },
    sendToHost(type, data) {
      sent.push({ type, data, to: 'host', via: 'sendToHost' });
    },
    emit(type, data, from) {
      for (const handler of [...(handlers.get(type) ?? [])]) handler(data, from);
    },
    handlerCount(type) {
      return handlers.get(type)?.size ?? 0;
    },
  };
}

/** Raw input in the shape `input.read()` produces. */
function rawInput(move = { x: 0, y: 0 }, { presses = {}, buttons = {} } = {}) {
  return {
    move,
    aim: { x: 0, y: 0 },
    look: { yaw: 0, pitch: 0 },
    buttons: { ...ALL_FALSE, ...buttons },
    presses: { ...ALL_ZERO, ...presses },
  };
}

/** A minimal sim double with the surface the host sync uses. */
function createFakeSim() {
  const sim = {
    tick: 0,
    events: [],
    lastInputs: null,
    step(inputs) {
      sim.lastInputs = inputs;
      sim.tick += 1;
    },
    view() {
      return { tick: sim.tick, players: [{ id: 'p2', x: sim.tick * 10, y: 0 }] };
    },
    drainEvents() {
      const drained = sim.events;
      sim.events = [];
      return drained;
    },
  };
  return sim;
}

const HOST_PLAYERS = [
  { id: 'host', name: 'Host', isMe: true, isHost: true },
  { id: 'p2', name: 'Guest', isMe: false, isHost: false },
];

test('host sync turns raw inputs into tick inputs and tracks presses once', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  let nowMs = 1000;
  const sync = createHostSync({ room, sim, clock: { hostNow: () => nowMs } });

  // No input yet: every human gets an empty input stamped with the
  // current tick, bots are not our concern.
  assert.deepEqual(sync.getInputs().p2, { ...emptyInput(), viewTick: 0 });
  assert.deepEqual(sync.getInputs().host, { ...emptyInput(), viewTick: 0 });

  room.emit('in', { seq: 1, ...rawInput({ x: 1, y: 0 }, { presses: { jump: 1 } }) }, { id: 'p2' });
  const first = sync.getInputs();
  assert.deepEqual(first.p2.move, { x: 1, y: 0 });
  assert.equal(first.p2.pressed.jump, true);
  // A second call in the same tick returns the same object (no double press).
  assert.equal(sync.getInputs(), first);

  sync.step();
  assert.equal(sim.lastInputs.p2.pressed.jump, true);
  // Next tick with the same raw input: still held, but not newly pressed.
  const second = sync.getInputs();
  assert.equal(second.p2.pressed.jump, false);
  assert.deepEqual(second.p2.move, { x: 1, y: 0 });

  // A quick tap that landed in a later message is still caught exactly once.
  room.emit('in', { seq: 2, ...rawInput({ x: 0, y: 0 }, { presses: { jump: 2 } }) }, { id: 'p2' });
  sim.step(sync.getInputs());
  assert.equal(sim.lastInputs.p2.pressed.jump, true);
  sim.step(sync.getInputs());
  assert.equal(sim.lastInputs.p2.pressed.jump, false);
  sync.destroy();
});

test('host sync drops stale or repeated sequence numbers', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  const sync = createHostSync({ room, sim });
  room.emit('in', { seq: 5, ...rawInput({ x: 1, y: 0 }) }, { id: 'p2' });
  room.emit('in', { seq: 3, ...rawInput({ x: -1, y: 0 }) }, { id: 'p2' });
  room.emit('in', { seq: 5, ...rawInput({ x: 0, y: 1 }) }, { id: 'p2' });
  assert.deepEqual(sync.getInputs().p2.move, { x: 1, y: 0 });
  room.emit('in', { seq: 6, ...rawInput({ x: -1, y: 0 }) }, { id: 'p2' });
  sim.tick += 1;
  assert.deepEqual(sync.getInputs().p2.move, { x: -1, y: 0 });
  // Messages without a seq are accepted (forgiving of simple senders).
  assert.equal(sync.receiveInput('p2', rawInput({ x: 0, y: 1 })), true);
  sim.tick += 1;
  assert.deepEqual(sync.getInputs().p2.move, { x: 0, y: 1 });
  sync.destroy();
});

test('host sync counts a silent human as idle after 3 s, without removing them', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  let nowMs = 1000;
  const sync = createHostSync({ room, sim, clock: { hostNow: () => nowMs } });
  room.emit('in', { seq: 1, ...rawInput({ x: 1, y: 0 }) }, { id: 'p2' });
  assert.deepEqual(sync.getInputs().p2.move, { x: 1, y: 0 });

  sim.tick += 1;
  nowMs = 3999;
  assert.deepEqual(sync.getInputs().p2.move, { x: 1, y: 0 });
  sim.tick += 1;
  nowMs = 4001;
  const idle = sync.getInputs();
  assert.deepEqual(idle.p2, { ...emptyInput(), viewTick: 2 });
  assert.ok('p2' in idle);

  // Input resumes normally afterwards, with press counters intact.
  room.emit('in', { seq: 2, ...rawInput({ x: 0, y: 1 }, { presses: { jump: 1 } }) }, { id: 'p2' });
  sim.tick += 1;
  const resumed = sync.getInputs();
  assert.deepEqual(resumed.p2.move, { x: 0, y: 1 });
  assert.equal(resumed.p2.pressed.jump, true);
  sync.destroy();
});

test('host sync sends a snapshot every 3rd tick with ack, view and drained events', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  let nowMs = 10000;
  const sync = createHostSync({ room, sim, clock: { hostNow: () => nowMs } });
  room.emit('in', { seq: 7, ...rawInput({ x: 1, y: 0 }) }, { id: 'p2' });
  room.emit('in', { seq: 2, ...rawInput({ x: 0, y: 1 }) }, { id: 'host' });

  // Manual step + tick, the documented pattern.
  sim.step(sync.getInputs());
  sync.tick();
  sim.step(sync.getInputs());
  sync.tick();
  assert.equal(room.sent.filter((s) => s.type === 'snap').length, 0);

  sim.events.push({ type: 'hit', data: { by: 'p2' }, tick: 2 });
  sim.step(sync.getInputs());
  sync.tick();
  const snaps = room.sent.filter((s) => s.type === 'snap');
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0].data.tick, 3);
  assert.equal(snaps[0].data.sentAt, 10000);
  assert.deepEqual(snaps[0].data.ack, { host: 2, p2: 7 });
  assert.deepEqual(snaps[0].data.view, { tick: 3, players: [{ id: 'p2', x: 30, y: 0 }] });
  assert.deepEqual(snaps[0].data.events, [{ type: 'hit', data: { by: 'p2' }, tick: 2 }]);

  // The next snapshot carries no events and acks the newest seq.
  room.emit('in', { seq: 8, ...rawInput() }, { id: 'p2' });
  nowMs = 10150;
  for (let i = 0; i < 3; i += 1) {
    sim.step(sync.getInputs());
    sync.tick();
  }
  const all = room.sent.filter((s) => s.type === 'snap');
  assert.equal(all.length, 2);
  assert.equal(all[1].data.sentAt, 10150);
  assert.deepEqual(all[1].data.events, []);
  assert.equal(all[1].data.ack.p2, 8);
  sync.destroy();
});

test('host sync honors netRate 30 from the game (snapshot every 2 ticks)', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  const sync = createHostSync({ room, sim, clock: { hostNow: () => 1000 }, game: { netRate: 30 } });
  assert.equal(sync.snapshotEveryTicks, 2);
  for (let index = 0; index < 6; index += 1) {
    sim.step(sync.getInputs());
    sync.tick();
  }
  assert.deepEqual(
    room.sent.filter((s) => s.type === 'snap').map((s) => s.data.tick),
    [2, 4, 6],
  );
  sync.destroy();

  const fallback = createHostSync({ room: createFakeRoom({ players: HOST_PLAYERS }), sim: createFakeSim() });
  assert.equal(fallback.snapshotEveryTicks, 3);
  fallback.destroy();
});

test('host sync sanitizes look and clamps viewTick to the last 60 ticks', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  sim.tick = 100;
  const sync = createHostSync({ room, sim, clock: { hostNow: () => 1000 } });
  const lookLimit = Math.PI / 2 - 0.01;

  room.emit('in', {
    seq: 1, ...rawInput({ x: 0, y: 0 }), look: { yaw: 10, pitch: 99 }, viewTick: 0,
  }, { id: 'p2' });
  let inputs = sync.getInputs();
  assert.equal(inputs.p2.viewTick, 40);
  assert.ok(Math.abs(inputs.p2.look.yaw - (10 - Math.PI * 4)) < 1e-9);
  assert.equal(inputs.p2.look.pitch, lookLimit);

  sim.tick = 101;
  room.emit('in', { seq: 2, ...rawInput({ x: 0, y: 0 }), viewTick: 99999 }, { id: 'p2' });
  inputs = sync.getInputs();
  assert.equal(inputs.p2.viewTick, 101);

  sim.tick = 102;
  room.emit('in', { seq: 3, ...rawInput({ x: 0, y: 0 }), viewTick: 'soon' }, { id: 'p2' });
  inputs = sync.getInputs();
  assert.equal(inputs.p2.viewTick, 102);
  sync.destroy();
});

test('host sync ignores unknown senders gracefully and destroy unsubscribes', () => {
  const room = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const sim = createFakeSim();
  const sync = createHostSync({ room, sim });
  assert.equal(sync.receiveInput(null, rawInput()), false);
  assert.equal(sync.receiveInput('p2', null), false);
  room.emit('in', { seq: 1, ...rawInput({ x: 1, y: 0 }) }, undefined);
  assert.equal(room.handlerCount('in'), 1);
  assert.equal(sync.receiveInput('p2', { seq: 1, ...rawInput({ x: 1, y: 0 }) }), true);
  assert.deepEqual(sync.getInputs().p2.move, { x: 1, y: 0 });
  sync.destroy();
  sync.destroy();
  assert.equal(room.handlerCount('in'), 0);
  room.emit('in', { seq: 9, ...rawInput({ x: -1, y: 0 }) }, { id: 'p2' });
  sim.tick += 1;
  assert.deepEqual(sync.getInputs().p2.move, { x: 1, y: 0 });
});

test('host sync accepts explicit player lists when the room lists none', () => {
  const room = createFakeRoom({ myId: 'host', players: [] });
  const sync = createHostSync({
    room, sim: createFakeSim(), playerIds: ['me'],
  });
  sync.receiveInput('me', { seq: 1, ...rawInput({ x: 0, y: -1 }) });
  assert.deepEqual(sync.getInputs().me.move, { x: 0, y: -1 });
  sync.destroy();
});

test('client sync sends on change and at least every 50 ms, with increasing seq', () => {
  const room = createFakeRoom({ myId: 'p2' });
  let nowMs = 1000;
  const clock = { hostNow: () => nowMs };
  const sync = createClientSync({
    room, clock, game: { entities: ['players'] }, myId: 'p2', hostId: 'host',
  });
  assert.equal(sync.sendInput(rawInput({ x: 1, y: 0 })), 1);
  assert.equal(room.sent.length, 1);
  assert.equal(room.sent[0].type, 'in');
  assert.equal(room.sent[0].to, 'host');
  // Sent raw forwards look, and viewTick is null until snapshots arrive.
  assert.deepEqual(room.sent[0].data, { seq: 1, ...rawInput({ x: 1, y: 0 }), viewTick: null });

  // Unchanged input inside 50 ms is not resent.
  nowMs = 1049;
  assert.equal(sync.sendInput(rawInput({ x: 1, y: 0 })), 1);
  assert.equal(room.sent.length, 1);
  // The heartbeat fires at 50 ms.
  nowMs = 1050;
  assert.equal(sync.sendInput(rawInput({ x: 1, y: 0 })), 2);
  assert.equal(room.sent.length, 2);
  // A change sends immediately.
  nowMs = 1060;
  assert.equal(sync.sendInput(rawInput({ x: 0, y: 1 })), 3);
  assert.equal(room.sent[2].data.seq, 3);
  assert.deepEqual(room.sent[2].data.move, { x: 0, y: 1 });
  sync.destroy();
});

test('client sync sends look and the interpolation render tick as viewTick', () => {
  const room = createFakeRoom({ myId: 'p2' });
  let nowMs = 1100;
  const clock = { hostNow: () => nowMs };
  const sync = createClientSync({
    room, clock, game: { entities: ['players'] }, myId: 'p2', hostId: 'host',
  });
  assert.equal(sync.getViewTick(), null);
  const view = { players: [{ id: 'p2', x: 0, y: 0 }] };
  room.emit('snap', { tick: 60, sentAt: 1000, ack: {}, view, events: [] }, { id: 'host' });
  room.emit('snap', { tick: 63, sentAt: 1050, ack: {}, view, events: [] }, { id: 'host' });

  // Render time 1025 (now 1125 minus the 100 ms delay) is halfway between
  // the snapshots: tick 61.5 rounds to 62.
  nowMs = 1125;
  assert.equal(sync.getViewTick(), 62);
  sync.sendInput({ ...rawInput({ x: 1, y: 0 }), look: { yaw: 0.5, pitch: -0.25 } });
  assert.equal(room.sent.length, 1);
  assert.deepEqual(room.sent[0].data.look, { yaw: 0.5, pitch: -0.25 });
  assert.equal(room.sent[0].data.viewTick, 62);

  // Past the newest snapshot the render tick holds at its tick.
  nowMs = 5000;
  assert.equal(sync.getViewTick(), 63);
  sync.destroy();
});

test('client sync interpolates snapshots and holds the last view', () => {
  const room = createFakeRoom({ myId: 'p2' });
  let nowMs = 1100;
  const clock = { hostNow: () => nowMs };
  const game = { entities: ['players'] };
  const sync = createClientSync({ room, clock, game, myId: 'p2', hostId: 'host' });
  assert.equal(sync.getView(), null);

  const viewAt = (x) => ({ players: [{ id: 'p2', x, y: 0 }, { id: 'p3', x: x * 2, y: 5 }] });
  room.emit('snap', { tick: 1, sentAt: 1000, ack: {}, view: viewAt(0), events: [] }, { id: 'host' });
  // One snapshot: used as-is even though the render time is before it.
  assert.equal(sync.getView().players[0].x, 0);

  room.emit('snap', { tick: 2, sentAt: 1100, ack: {}, view: viewAt(100), events: [] }, { id: 'host' });
  nowMs = 1150; // render time 1050: halfway
  const mid = sync.getView();
  assert.equal(mid.players[0].x, 50);
  assert.equal(mid.players[1].x, 100);
  nowMs = 1200; // render time 1100: exactly the newer snapshot
  assert.equal(sync.getView().players[0].x, 100);
  nowMs = 9000; // snapshots stopped: hold the last view, no extrapolation
  assert.equal(sync.getView().players[0].x, 100);
  sync.destroy();
});

test('client sync delivers each event exactly once, when its snapshot time arrives', () => {
  const room = createFakeRoom({ myId: 'p2' });
  let nowMs = 1000;
  const clock = { hostNow: () => nowMs };
  const sync = createClientSync({
    room, clock, game: { entities: ['players'] }, myId: 'p2', hostId: 'host',
  });
  const view = { players: [] };
  room.emit('snap', {
    tick: 1, sentAt: 1000, ack: {}, view, events: [{ type: 'a', data: {}, tick: 0 }],
  }, { id: 'host' });
  room.emit('snap', {
    tick: 2, sentAt: 1100, ack: {},
    view, events: [{ type: 'b', data: {}, tick: 1 }, { type: 'c', data: {}, tick: 2 }],
  }, { id: 'host' });
  // A duplicate snapshot must not redeliver its events.
  room.emit('snap', {
    tick: 2, sentAt: 1100, ack: {},
    view, events: [{ type: 'b', data: {}, tick: 1 }, { type: 'c', data: {}, tick: 2 }],
  }, { id: 'host' });

  nowMs = 1099; // render 999: nothing reached yet
  assert.deepEqual(sync.drainEvents(), []);
  nowMs = 1100; // render 1000: first snapshot's events
  assert.deepEqual(sync.drainEvents().map((e) => e.type), ['a']);
  assert.deepEqual(sync.drainEvents(), []);
  nowMs = 1199; // render 1099: second snapshot not reached yet
  assert.deepEqual(sync.drainEvents(), []);
  nowMs = 1200; // render 1100
  assert.deepEqual(sync.drainEvents().map((e) => e.type), ['b', 'c']);
  assert.deepEqual(sync.drainEvents(), []);
  sync.destroy();
});

test('client sync prediction replays unacked inputs from the newest snapshot', () => {
  const room = createFakeRoom({ myId: 'me' });
  let nowMs = 1000;
  const calls = [];
  const game = {
    entities: ['players'],
    predictSelf(me, input, dt, view) {
      calls.push({ input, dt, hasView: Boolean(view) });
      me.x += input.move.x * 10;
      me.y += input.move.y * 10;
    },
  };
  const sync = createClientSync({
    room, clock: { hostNow: () => nowMs }, game, myId: 'me', hostId: 'host',
  });
  // Three sampled ticks: seq 1 at t=1000, seq 2 at the 50 ms heartbeat.
  sync.sendInput(rawInput({ x: 1, y: 0 }));
  sync.sendInput(rawInput({ x: 1, y: 0 }));
  nowMs = 1050;
  sync.sendInput(rawInput({ x: 1, y: 0 }));
  assert.deepEqual(room.sent.map((s) => s.data.seq), [1, 2]);

  // The snapshot acks seq 1 and shows us at x=0: the two unacked samples
  // (seq 2 was assigned to both) replay on top of it.
  room.emit('snap', {
    tick: 3, sentAt: 1000, ack: { me: 1 },
    view: { players: [{ id: 'me', x: 0, y: 0 }, { id: 'other', x: 50, y: 0 }] },
    events: [],
  }, { id: 'host' });
  nowMs = 1100;
  const view = sync.getView();
  assert.equal(view.players.find((p) => p.id === 'me').x, 20);
  assert.equal(view.players.find((p) => p.id === 'other').x, 50);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].dt, 1 / 60);
  assert.equal(calls[0].hasView, true);
  sync.destroy();
});

test('client sync prediction correction eases out over about 100 ms', () => {
  const room = createFakeRoom({ myId: 'me' });
  let nowMs = 1000;
  const game = {
    entities: ['players'],
    predictSelf(me, input) {
      me.x += input.move.x * 10;
      me.y += input.move.y * 10;
    },
  };
  const sync = createClientSync({
    room, clock: { hostNow: () => nowMs }, game, myId: 'me', hostId: 'host',
  });
  sync.sendInput(rawInput({ x: 1, y: 0 }));
  room.emit('snap', {
    tick: 1, sentAt: 1000, ack: { me: 0 },
    view: { players: [{ id: 'me', x: 0, y: 0 }] }, events: [],
  }, { id: 'host' });
  nowMs = 1100;
  assert.equal(sync.getView().players[0].x, 10);

  // The host corrects us to x=5 with everything acked: no snap backwards,
  // the difference (10 - 5) eases out over 100 ms.
  nowMs = 1150;
  room.emit('snap', {
    tick: 2, sentAt: 1150, ack: { me: 1 },
    view: { players: [{ id: 'me', x: 5, y: 0 }] }, events: [],
  }, { id: 'host' });
  assert.equal(sync.getView().players[0].x, 10);
  nowMs = 1200;
  assert.equal(sync.getView().players[0].x, 7.5);
  nowMs = 1250;
  assert.equal(sync.getView().players[0].x, 5);
  sync.destroy();
});

test('client sync without predictSelf just interpolates', () => {
  const room = createFakeRoom({ myId: 'me' });
  let nowMs = 1100;
  const sync = createClientSync({
    room, clock: { hostNow: () => nowMs },
    game: { entities: ['players'] }, myId: 'me', hostId: 'host',
  });
  sync.sendInput(rawInput({ x: 1, y: 0 }));
  room.emit('snap', {
    tick: 1, sentAt: 1000, ack: { me: 0 },
    view: { players: [{ id: 'me', x: 0, y: 0 }] }, events: [],
  }, { id: 'host' });
  room.emit('snap', {
    tick: 2, sentAt: 1100, ack: { me: 1 },
    view: { players: [{ id: 'me', x: 100, y: 0 }] }, events: [],
  }, { id: 'host' });
  assert.equal(sync.getView().players[0].x, 0);
  sync.destroy();
});

test('client sync delivers results once to each handler, including late ones', () => {
  const room = createFakeRoom({ myId: 'me' });
  const sync = createClientSync({
    room, game: { entities: [] }, myId: 'me', hostId: 'host',
  });
  const seen = [];
  const off = sync.onResults((results) => seen.push(['early', results]));
  const results = { ranking: [['me']] };
  room.emit('results', results, { id: 'host' });
  assert.deepEqual(seen, [['early', results]]);
  sync.onResults((late) => seen.push(['late', late]));
  assert.deepEqual(seen, [['early', results], ['late', results]]);
  assert.equal(sync.results, results);
  off();
  room.emit('results', { ranking: [['host']] }, { id: 'host' });
  assert.deepEqual(seen[2], ['late', { ranking: [['host']] }]);
  assert.equal(seen.length, 3);
  sync.destroy();
});

test('client sync destroy stops listening and sending', () => {
  const room = createFakeRoom({ myId: 'me' });
  const sync = createClientSync({
    room, game: { entities: ['players'] }, myId: 'me', hostId: 'host',
  });
  sync.destroy();
  sync.destroy();
  assert.equal(room.handlerCount('snap'), 0);
  assert.equal(room.handlerCount('results'), 0);
  assert.equal(sync.sendInput(rawInput({ x: 1, y: 0 })), 0);
  assert.equal(room.sent.length, 0);
  assert.equal(sync.getView(), null);
});

test('host and client sync talk through a loopback pair of rooms', () => {
  const hostRoom = createFakeRoom({ myId: 'host', players: HOST_PLAYERS });
  const guestRoom = createFakeRoom({ myId: 'p2' });
  let nowMs = 10000;
  const clock = { hostNow: () => nowMs };
  const sim = createFakeSim();
  const hostSync = createHostSync({ room: hostRoom, sim, clock });
  const clientGame = {
    entities: ['players'],
    predictSelf(me, input) {
      me.x += input.move.x * 10;
    },
  };
  const clientSync = createClientSync({
    room: guestRoom, clock, game: clientGame, myId: 'p2', hostId: 'host',
  });
  const pump = () => {
    for (const message of guestRoom.sent.splice(0)) {
      hostRoom.emit(message.type, message.data, { id: 'p2' });
    }
    for (const message of hostRoom.sent.splice(0)) {
      if (message.type === 'snap') guestRoom.emit('snap', message.data, { id: 'host' });
    }
  };

  clientSync.sendInput(rawInput({ x: 1, y: 0 }));
  pump();
  for (let i = 0; i < 3; i += 1) {
    sim.step(hostSync.getInputs());
    hostSync.tick();
    pump();
  }
  // The guest sees the host's simulated player (x = tick * 10 at tick 3),
  // plus one predicted tick for the still-unacked sample... the snapshot
  // acked seq 1, which the single sample carried, so nothing is replayed.
  const view = clientSync.getView();
  assert.equal(view.players[0].x, 30);
  hostSync.destroy();
  clientSync.destroy();
});

test('dummy predictSelf matches step movement for the same inputs', () => {
  const players = [
    { id: 'p1', name: 'One', slot: 0, team: null, isBot: false, difficulty: null },
  ];
  const sim = createSimulation(dummyGame, { players, mode: 'ffa', seed: 3 });
  const live = sim.state.players[0];
  const clone = { ...live };
  const dt = 1 / 60;
  const moves = [
    { x: 1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -0.5, y: 0.5 }, { x: 0, y: 0 },
  ];
  for (const move of moves) {
    sim.step({ p1: { move } });
    dummyGame.predictSelf(clone, { move }, dt, sim.view());
    assert.equal(clone.x, live.x);
    assert.equal(clone.y, live.y);
  }
  // Prediction clamps to the arena exactly like step does.
  clone.x = 99999;
  dummyGame.predictSelf(clone, { move: { x: 1, y: 0 } }, dt, sim.view());
  assert.equal(clone.x, 1920 - 28);
  dummyGame.predictSelf(null, { move: { x: 1, y: 0 } }, dt, sim.view());
});

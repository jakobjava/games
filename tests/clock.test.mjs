import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createClientClock, createClock, createHostClock, estimateOffset, offsetFromSample,
} from '../src/net/clock.js';

/** A fake room that records sends and lets tests deliver messages. */
function createFakeRoom({ myId = 'me', isHost = false } = {}) {
  const handlers = new Map();
  const sent = [];
  return {
    myId,
    isHost,
    hostId: 'host',
    sent,
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(handler);
      return () => handlers.get(type)?.delete(handler);
    },
    send(type, data, to = null) {
      sent.push({ type, data, to });
    },
    emit(type, data, from = { id: 'host' }) {
      for (const handler of [...(handlers.get(type) ?? [])]) handler(data, from);
    },
    handlerCount(type) {
      return handlers.get(type)?.size ?? 0;
    },
  };
}

/** Fake timers: nothing runs until a test pumps the next scheduled callback. */
function createFakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeoutFn(fn, delay) {
      const id = nextId++;
      pending.set(id, { fn, delay });
      return id;
    },
    clearTimeoutFn(id) {
      pending.delete(id);
    },
    runNext() {
      const entry = pending.entries().next().value;
      if (!entry) return null;
      pending.delete(entry[0]);
      entry[1].fn();
      return entry[1].delay;
    },
    get size() {
      return pending.size;
    },
    nextDelay() {
      return pending.values().next().value?.delay ?? null;
    },
  };
}

test('offsetFromSample applies hostTime + rtt / 2 - localTime', () => {
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: 100, receivedAt: 5000 }), -3950);
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: 0, receivedAt: 5000 }), -4000);
  assert.equal(offsetFromSample({ hostTime: 2048, rtt: 40, receivedAt: 1000 }), 1068);
  // `localTime` is accepted as an alias for `receivedAt`.
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: 100, localTime: 5000 }), -3950);
  // With only `sentAt` and `rtt`, the reply arrived at sentAt + rtt.
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: 100, sentAt: 4900 }), -3950);
});

test('offsetFromSample rejects unusable samples', () => {
  assert.equal(offsetFromSample(null), null);
  assert.equal(offsetFromSample('nope'), null);
  assert.equal(offsetFromSample({ hostTime: 1000, receivedAt: 5000 }), null);
  assert.equal(offsetFromSample({ hostTime: NaN, rtt: 10, receivedAt: 5000 }), null);
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: -1, receivedAt: 5000 }), null);
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: 10 }), null);
  assert.equal(offsetFromSample({ hostTime: 1000, rtt: Infinity, receivedAt: 5 }), null);
});

test('estimateOffset picks the lowest RTT sample', () => {
  const samples = [
    { hostTime: 1000, rtt: 200, receivedAt: 5000 },
    { hostTime: 9000, rtt: 40, receivedAt: 13000 },
    { hostTime: 2000, rtt: 90, receivedAt: 6100 },
  ];
  const best = estimateOffset(samples);
  assert.equal(best.rtt, 40);
  assert.equal(best.offset, 9000 + 20 - 13000);
  assert.equal(best.sample, samples[1]);
  // A tie keeps the first sample.
  const tied = estimateOffset([
    { hostTime: 100, rtt: 50, receivedAt: 1000 },
    { hostTime: 9999, rtt: 50, receivedAt: 1000 },
  ]);
  assert.equal(tied.offset, 100 + 25 - 1000);
  assert.equal(tied.sample.hostTime, 100);
  assert.equal(estimateOffset([]), null);
  assert.equal(estimateOffset(null), null);
  assert.equal(estimateOffset([{ nope: true }]), null);
});

test('estimateClockOffset is the same estimator', async () => {
  const { estimateClockOffset } = await import('../src/net/clock.js');
  assert.equal(estimateClockOffset, estimateOffset);
});

test('the host clock answers pings with its own time, addressed to the pinger', () => {
  const room = createFakeRoom({ myId: 'host', isHost: true });
  let nowMs = 12345;
  const clock = createHostClock({ room, now: () => nowMs });
  assert.equal(clock.hostNow(), 12345);
  assert.equal(clock.rtt, 0);

  room.emit('clock-ping', { sentAt: 100 }, { id: 'guest' });
  assert.deepEqual(room.sent, [
    { type: 'clock-pong', data: { sentAt: 100, hostTime: 12345 }, to: 'guest' },
  ]);

  // A bare number payload is treated as the sent-at time too.
  nowMs = 13000;
  room.emit('clock-ping', 55, { id: 'guest2' });
  assert.deepEqual(room.sent[1].data, { sentAt: 55, hostTime: 13000 });
  assert.equal(room.sent[1].to, 'guest2');

  clock.destroy();
  assert.equal(room.handlerCount('clock-ping'), 0);
  room.emit('clock-ping', { sentAt: 1 }, { id: 'guest' });
  assert.equal(room.sent.length, 2);
});

test('a client clock pings 5 times quickly, then every 2 s', () => {
  const room = createFakeRoom();
  const timers = createFakeTimers();
  let nowMs = 1000;
  const clock = createClientClock({
    room, hostId: 'host', now: () => nowMs,
    setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn,
  });
  // The first ping goes out immediately.
  assert.equal(room.sent.length, 1);
  assert.deepEqual(room.sent[0], { type: 'clock-ping', data: { sentAt: 1000 }, to: 'host' });
  const delays = [];
  for (let i = 0; i < 5; i += 1) {
    nowMs += 10;
    delays.push(timers.runNext());
  }
  assert.deepEqual(delays, [100, 100, 100, 100, 2000]);
  assert.equal(room.sent.length, 6);
  assert.equal(timers.runNext(), 2000);
  assert.equal(room.sent.length, 7);
  clock.destroy();
  assert.equal(timers.size, 0);
});

test('a client clock estimates the host time and resolves ready after one sample', async () => {
  const room = createFakeRoom();
  const timers = createFakeTimers();
  let nowMs = 5000;
  const clock = createClientClock({
    room, hostId: 'host', now: () => nowMs,
    setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn,
  });
  assert.equal(clock.rtt, null);
  assert.equal(clock.hostNow(), 5000);
  let readyDone = false;
  clock.ready.then(() => {
    readyDone = true;
  });
  await Promise.resolve();
  assert.equal(readyDone, false);

  // Host stamped 9000 half a round trip (25 ms) before our 5050 reply time.
  nowMs = 5050;
  room.emit('clock-pong', { sentAt: 5000, hostTime: 9025 });
  await clock.ready;
  assert.equal(readyDone, true);
  assert.equal(clock.rtt, 50);
  assert.equal(clock.offset, 9025 + 25 - 5050);
  nowMs = 6000;
  assert.equal(clock.hostNow(), 6000 + 4000);

  // A worse sample does not displace the best one.
  nowMs = 7000;
  room.emit('clock-pong', { sentAt: 6000, hostTime: 11000 });
  assert.equal(clock.rtt, 50);
  // A better sample does.
  nowMs = 8000;
  room.emit('clock-pong', { sentAt: 7980, hostTime: 12010 });
  assert.equal(clock.rtt, 20);
  assert.equal(clock.offset, 12010 + 10 - 8000);
  clock.destroy();
  assert.equal(room.handlerCount('clock-pong'), 0);
});

test('a client clock keeps only the last 10 samples', () => {
  const room = createFakeRoom();
  const timers = createFakeTimers();
  let nowMs = 0;
  const clock = createClientClock({
    room, hostId: 'host', now: () => nowMs,
    setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn,
  });
  for (let i = 0; i < 12; i += 1) {
    nowMs = i * 1000;
    // RTT grows each time, so the displaced first sample was the best.
    room.emit('clock-pong', { sentAt: nowMs - (10 + i), hostTime: 100000 + i * 1000 });
  }
  assert.equal(clock.samples.length, 10);
  assert.equal(clock.samples[0].hostTime, 102000);
  assert.equal(clock.rtt, 12);
  clock.destroy();
});

test('destroy stops client pings and is idempotent', () => {
  const room = createFakeRoom();
  const timers = createFakeTimers();
  const clock = createClientClock({
    room, hostId: 'host', now: () => 0,
    setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn,
  });
  clock.destroy();
  clock.destroy();
  assert.equal(timers.size, 0);
  assert.equal(timers.runNext(), null);
  assert.equal(room.sent.length, 1);
  assert.equal(room.handlerCount('clock-pong'), 0);
});

test('clocks work without a room (solo play)', async () => {
  const host = createHostClock({ now: () => 42 });
  assert.equal(host.hostNow(), 42);
  await host.ready;
  host.destroy();
  const client = createClientClock({ now: () => 7 });
  assert.equal(client.hostNow(), 7);
  assert.equal(client.rtt, null);
  await client.ready;
  client.destroy();
});

test('createClock picks host or client from the room', () => {
  const timers = createFakeTimers();
  const hostRoom = createFakeRoom({ myId: 'host', isHost: true });
  const hostClock = createClock({ room: hostRoom, now: () => 5 });
  assert.equal(hostClock.hostNow(), 5);
  assert.equal(hostClock.rtt, 0);
  assert.equal(hostRoom.handlerCount('clock-ping'), 1);
  hostClock.destroy();

  const guestRoom = createFakeRoom({ myId: 'guest', isHost: false });
  const guestClock = createClock({
    room: guestRoom, hostId: 'host', now: () => 5,
    setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn,
  });
  assert.equal(guestClock.rtt, null);
  assert.equal(guestRoom.sent.filter((s) => s.type === 'clock-ping').length, 1);
  guestClock.destroy();
});

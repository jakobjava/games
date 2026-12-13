import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { rawToTickInput, sanitizeInput } from '../src/engine/input-state.js';
import { createHostSync } from '../src/net/host-sync.js';
import { createClientSync } from '../src/net/client-sync.js';
import beatGame from '../games/beat/game.js';
import { getChart } from '../games/beat/chart.js';
import {
  createCalibration,
  loadOffsetMs,
  offsetFromTaps,
  saveOffsetMs,
} from '../games/beat/calibration.js';
import { music } from '../src/audio/music.js';
import {
  beatClient, destroyBeatClient, ensureBeatMusic, unlockBeatAudio,
} from '../games/beat/client.js';
import { drawSoundHint } from '../games/beat/render.js';

test('hits and lanes survive the raw input pipeline unchanged', () => {
  const raw = {
    hits: [[3, -12], [17, 40]],
    lanes: [true, false, false, true],
  };
  const converted = rawToTickInput(raw, null);
  assert.deepEqual(converted.input.hits, [[3, -12], [17, 40]]);
  assert.deepEqual(converted.input.lanes, [true, false, false, true]);
  assert.deepEqual(sanitizeInput(converted.input).hits, [[3, -12], [17, 40]]);
  // Garbage hits are cleaned, ordinary inputs keep their exact shape.
  assert.deepEqual(sanitizeInput({ hits: 'nope', lanes: [true] }), sanitizeInput({}));
  assert.equal('hits' in sanitizeInput({}), false);
  assert.equal('lanes' in sanitizeInput({}), false);
});

test("a client's judgments reach the host unchanged and score there", () => {
  const sent = [];
  const room = {
    on: () => () => {},
    send: (type, message) => sent.push({ type, message }),
    sendToHost: (type, message) => sent.push({ type, message }),
  };
  const client = createClientSync({
    room, myId: 'p1', hostId: 'host', game: { entities: ['players'] },
  });
  client.sendInput({ hits: [[7, -30]], lanes: [false, true, false, false] });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].message.hits, [[7, -30]]);
  assert.deepEqual(sent[0].message.lanes, [false, true, false, false]);
  client.destroy();

  const sim = createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'Ann', slot: 0, team: null, isBot: false, difficulty: null },
    ],
    teams: [],
    mode: 'ffa',
    seed: 9,
    settings: { song: 'chip-bounce', difficulty: 'easy' },
  });
  const host = createHostSync({ room, sim, playerIds: ['p1'] });
  assert.equal(host.receiveInput('p1', { seq: 1, ...sent[0].message }), true);
  const inputs = host.getInputs();
  assert.deepEqual(inputs.p1.hits, [[7, -30]]);
  assert.deepEqual(inputs.p1.lanes, [false, true, false, false]);
  sim.step(inputs);
  const chart = getChart(sim.state.songId, sim.state.difficulty, sim.state.chartSeed);
  assert.ok(chart.notes.length > 7);
  assert.equal(sim.state.players.p1.perfect, 1);
  assert.equal(sim.state.players.p1.score, 300);
  host.destroy();
});

test('a client defers music until its clock is ready, then unlocks aligned', () => {
  const origPlay = music.playSong;
  const origUnlock = music.unlock;
  const origStop = music.stop;
  const blockedDesc = Object.getOwnPropertyDescriptor(music, 'audioBlocked');
  let blocked = true;
  let nowMs = 5000;
  const playCalls = [];
  Object.defineProperty(music, 'audioBlocked', {
    configurable: true,
    get: () => blocked,
  });
  music.playSong = (songId, opts) => {
    playCalls.push({ songId, ...opts });
    return true;
  };
  music.unlock = () => {
    blocked = false;
    return true;
  };
  music.stop = () => {};
  try {
    const clock = { rtt: null, hostNow: () => nowMs };
    const view = {
      songId: 'chip-bounce', difficulty: 'easy', chartSeed: 7,
      songStart: 10000, phase: 'play',
    };
    // No clock sample yet: the host-time estimate is meaningless, so the
    // song must not start against it.
    ensureBeatMusic(view, { clock });
    assert.equal(playCalls.length, 0, 'music deferred until the client clock is ready');
    assert.equal(beatClient.audioBlocked, false);

    clock.rtt = 20;
    ensureBeatMusic(view, { clock });
    assert.equal(playCalls.length, 1, 'a client starts its own music locally');
    assert.equal(playCalls[0].startAtHostMs, 10000);
    assert.equal(playCalls[0].hostNowMs, 5000);
    assert.equal(beatClient.audioBlocked, true, 'suspended context shows as blocked');

    // The sound hint renders only while blocked.
    const texts = [];
    const hintR = {
      view: { x: 0, y: 0, w: 1920, h: 1080 },
      shape: { roundRect() {} },
      text(value) { texts.push(String(value)); },
    };
    drawSoundHint(hintR);
    assert.deepEqual(texts, ['Press any key for sound']);

    // The player's first key press unlocks audio and restarts the song
    // aligned to the same shared start, from the current position.
    nowMs = 12000;
    assert.equal(unlockBeatAudio(), true);
    assert.equal(playCalls.length, 2, 'song restarted on unlock');
    assert.equal(playCalls[1].songId, 'chip-bounce');
    assert.equal(playCalls[1].startAtHostMs, 10000, 'same shared song start');
    assert.equal(playCalls[1].hostNowMs, 12000, 'aligned from the press moment');
    assert.equal(beatClient.audioBlocked, false);
    texts.length = 0;
    drawSoundHint(hintR);
    assert.deepEqual(texts, [], 'hint gone once sound runs');
  } finally {
    destroyBeatClient();
    music.playSong = origPlay;
    music.unlock = origUnlock;
    music.stop = origStop;
    if (blockedDesc) {
      Object.defineProperty(music, 'audioBlocked', blockedDesc);
    }
  }
});

test('calibration math: median tap error, outliers dropped, clicks claimed once', () => {
  const clicks = [1000, 1600, 2200, 2800];
  const taps = [1120, 1720, 2210, 2900, 1125];
  const result = offsetFromTaps(taps, clicks);
  // Each tap claims its nearest click once; the fifth tap finds none left.
  assert.deepEqual(result.errors, [120, 120, 10, 100]);
  assert.equal(result.used, 4);
  assert.equal(result.offsetMs, 110);
  // A tap far from every click counts for nothing, and frees nothing.
  assert.equal(offsetFromTaps([5000], clicks).used, 0);
  assert.equal(loadOffsetMs({ getItem: () => '9999' }), 300);
  assert.equal(loadOffsetMs({ getItem: () => null }), 0);
  const storage = { value: null, getItem() { return this.value; }, setItem(k, v) { this.value = v; } };
  assert.equal(saveOffsetMs(-45.6, storage), -46);
  assert.equal(storage.value, '-46');
  assert.equal(loadOffsetMs(storage), -46);
});

test('a calibration session saves its offset after enough taps', () => {
  const storage = { value: null, getItem() { return this.value; }, setItem(k, v) { this.value = v; } };
  let done = null;
  const calibration = createCalibration({
    storage,
    onDone(offsetMs) { done = offsetMs; },
  });
  const clicks = Array.from({ length: 14 }, (_, i) => 1000 + i * 600);
  calibration.start(clicks);
  assert.equal(calibration.isActive(), true);
  for (let i = 0; i < 7; i++) calibration.tap(clicks[i] + 130);
  assert.equal(calibration.isActive(), true);
  assert.equal(done, null);
  calibration.tap(clicks[7] + 150);
  assert.equal(calibration.isActive(), false);
  assert.equal(done, 130);
  assert.equal(storage.value, '130');
  calibration.start(clicks);
  calibration.cancel();
  assert.equal(calibration.isActive(), false);
});

test('the placeholder render draws the highway without throwing', () => {
  const sim = createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'Ann', slot: 0, team: null, isBot: false, difficulty: null },
      { id: 'p2', name: 'Bob', slot: 1, team: null, isBot: true, difficulty: 'normal' },
    ],
    teams: [],
    mode: 'ffa',
    seed: 31,
    settings: { song: 'chip-bounce', difficulty: 'easy' },
  });
  let calls = 0;
  const shape = new Proxy({}, {
    get: () => () => { calls += 1; },
  });
  const r = {
    shape,
    text: () => { calls += 1; },
    avatar: () => { calls += 1; },
    view: { x: 0, y: 0, w: 1920, h: 1080 },
  };
  const view = sim.view();
  view.songStart = 1000;
  beatGame.render(r, view, {
    clock: { hostNow: () => 2500 },
    myId: 'p1',
    mode: 'ffa',
    players: sim.state ? [
      { id: 'p1', name: 'Ann', slot: 0, team: null },
      { id: 'p2', name: 'Bob', slot: 1, team: null },
    ] : [],
    teams: [],
  });
  assert.ok(calls > 20, `render drew ${calls} calls`);
  beatGame.destroyClient();
});

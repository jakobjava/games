import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import beatGame from '../games/beat/game.js';
import { getChart } from '../games/beat/chart.js';
import { danceEnergy } from '../games/beat/stage.js';
import { drawBeatFinale, finaleEntries, finaleRevealTime } from '../games/beat/finale.js';
import { FINALE_SECONDS, FINALE_WINNER_SEC } from '../games/beat/rules.js';
import { createMusicPlayer } from '../src/audio/music.js';

/**
 * A two-human simulation on a fixed song.
 * @returns {object} The simulation.
 */
function humanSim() {
  return createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'Ann', slot: 0, team: null, isBot: false, difficulty: null },
      { id: 'p2', name: 'Bob', slot: 1, team: null, isBot: false, difficulty: null },
    ],
    teams: [],
    mode: 'ffa',
    seed: 4242,
    settings: { song: 'chip-bounce', difficulty: 'easy' },
  });
}

test('the simulation finale freezes records, ignores inputs, then ends', () => {
  const sim = humanSim();
  const chart = getChart(sim.state.songId, sim.state.difficulty, sim.state.chartSeed);
  let guard = 0;
  while (sim.state.phase === 'play' && guard < 60 * 200) {
    sim.step({});
    guard += 1;
  }
  assert.equal(sim.state.phase, 'finale');
  assert.equal(beatGame.isOver(sim.state, {}), false);
  assert.deepEqual(sim.state.finalOrder, ['p1', 'p2']);

  const frozen = JSON.stringify(sim.state.players.p2);
  const allPerfect = chart.notes.map((_, index) => [index, 0]);
  for (let tick = 0; tick < 30; tick++) {
    sim.step({ p2: { hits: allPerfect }, p1: { hits: allPerfect } });
  }
  assert.equal(JSON.stringify(sim.state.players.p2), frozen, 'records frozen in the finale');
  assert.equal(sim.state.players.p2.perfect, 0);
  assert.equal(sim.state.players.p2.miss, chart.notes.length);
  assert.equal(JSON.parse(frozen).score, 0);

  guard = 0;
  while (!sim.isOver() && guard < 60 * 30) {
    sim.step({});
    guard += 1;
  }
  assert.equal(sim.isOver(), true);
  assert.ok(sim.state.finaleTime >= FINALE_SECONDS);
  const view = sim.view();
  assert.equal(view.phase, 'finale');
  assert.deepEqual(view.finalOrder, ['p1', 'p2']);
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1', 'p2']]);
});

test('finale reveal runs last place first and lands before the winner moment', () => {
  const times = [0, 1, 2, 3].map((index) => finaleRevealTime(index, 4));
  assert.ok(times[3] < times[2] && times[2] < times[1] && times[1] < times[0]);
  assert.ok(times[0] < FINALE_WINNER_SEC);
  assert.ok(finaleRevealTime(0, 1) > 0 && finaleRevealTime(0, 1) < FINALE_WINNER_SEC);
});

test('finale entries group ties and value teams by average accuracy', () => {
  const players = [
    { id: 'p1', name: 'Ann', slot: 0, team: 't0' },
    { id: 'p2', name: 'Bob', slot: 1, team: 't0' },
    { id: 'p3', name: 'Cid', slot: 2, team: 't1' },
    { id: 'p4', name: 'Dee', slot: 3, team: 't1' },
  ];
  const view = {
    songId: 'chip-bounce', difficulty: 'easy', chartSeed: 5,
    finalOrder: [],
    players: [
      { id: 'p1', score: 900, perfect: 30, great: 0, good: 0, miss: 0 },
      { id: 'p2', score: 900, perfect: 30, great: 0, good: 0, miss: 0 },
      { id: 'p3', score: 2000, perfect: 6, great: 1, good: 0, miss: 0 },
      { id: 'p4', score: 100, perfect: 0, great: 0, good: 0, miss: 5 },
    ],
  };
  const ffa = finaleEntries(view, { players, mode: 'ffa', teams: [] });
  assert.deepEqual(ffa.map((entry) => entry.ids), [['p3'], ['p1', 'p2'], ['p4']]);
  assert.deepEqual(ffa.map((entry) => entry.place), [1, 2, 4]);
  assert.deepEqual(ffa.map((entry) => entry.value), [2000, 900, 100]);

  const teams = finaleEntries(view, {
    players,
    mode: 'teams',
    teams: [
      { id: 't0', name: 'Reds', colorIndex: 0, members: ['p1', 'p2'] },
      { id: 't1', name: 'Blues', colorIndex: 1, members: ['p3', 'p4'] },
    ],
  });
  assert.equal(teams[0].name, 'Reds');
  assert.equal(teams[0].place, 1);
  assert.equal(teams[1].place, 2);
  assert.equal(teams[0].suffix, '%');
  assert.ok(teams[0].value > teams[1].value, 'average accuracy decides teams');
});

test('dance energy rewards combos and slumps on a fresh miss', () => {
  const idle = danceEnergy({ combo: 0, lastGrade: '', lastAt: -10, miss: 0 }, 10);
  const hot = danceEnergy({ combo: 30, lastGrade: 'perfect', lastAt: 9.9, miss: 0 }, 10);
  const slumped = danceEnergy({ combo: 30, lastGrade: 'miss', lastAt: 9.9, miss: 1 }, 10);
  assert.ok(idle > 0.1 && idle < 0.3, `idle ${idle}`);
  assert.ok(hot > 0.8, `hot ${hot}`);
  assert.equal(slumped, 0.1);
  const recovered = danceEnergy({ combo: 30, lastGrade: 'miss', lastAt: 5, miss: 1 }, 10);
  assert.ok(recovered > 0.6, `recovered ${recovered}`);
});

/**
 * A recording fake renderer for finale draws.
 * @returns {{r: object, calls: () => number}} The fake and its counter.
 */
function fakeRenderer() {
  let calls = 0;
  const shape = new Proxy({}, {
    get: () => () => { calls += 1; },
  });
  const r = {
    shape,
    text: Object.assign(() => { calls += 1; }, { measure: () => ({ width: 100 }) }),
    avatar: () => { calls += 1; },
    shadow: () => { calls += 1; },
    particles: { burst: () => { calls += 1; } },
    camera: { shake: () => {} },
    view: { x: 0, y: 0, w: 1920, h: 1080 },
  };
  return { r, calls: () => calls };
}

test('the finale scene draws banner, reveal rows and the winner moment without throwing', () => {
  const sim = humanSim();
  let guard = 0;
  while (sim.state.phase === 'play' && guard < 60 * 200) {
    sim.step({});
    guard += 1;
  }
  // Advance into the winner moment.
  for (let tick = 0; tick < 60 * 6; tick++) sim.step({});
  const view = sim.view();
  assert.equal(view.phase, 'finale');
  const { r, calls } = fakeRenderer();
  const ctx = {
    clock: { hostNow: () => 0 },
    myId: 'p1',
    mode: 'ffa',
    players: [
      { id: 'p1', name: 'Ann', slot: 0, team: null },
      { id: 'p2', name: 'Bob', slot: 1, team: null },
    ],
    teams: [],
  };
  drawBeatFinale(r, view, ctx, view.finaleStart + FINALE_WINNER_SEC + 0.5);
  assert.ok(calls() > 30, `finale drew ${calls()} calls`);
  // Also at the settle start (banner only).
  drawBeatFinale(r, view, ctx, view.finaleStart + 0.2);
  assert.ok(calls() > 30);
});

test('playFinaleChord schedules the tonic chord over a soft crash', () => {
  let nowMs = 0;
  const oscillators = [];
  const bufferSources = [];
  function param(initial) {
    return {
      value: initial,
      setValueAtTime(v) { this.value = v; },
      linearRampToValueAtTime(v) { this.value = v; },
      exponentialRampToValueAtTime(v) { this.value = v; },
      setTargetAtTime(v) { this.value = v; },
    };
  }
  function node(extra = {}) {
    return { ...extra, connect() {}, disconnect() {} };
  }
  class FakeContext {
    constructor() {
      this.state = 'running';
      this.sampleRate = 44100;
      this.destination = {};
    }

    get currentTime() {
      return nowMs / 1000;
    }

    resume() {
      return Promise.resolve();
    }

    createGain() {
      const gain = node({ gain: param(1) });
      return gain;
    }

    createOscillator() {
      const osc = node({
        type: '',
        frequency: param(440),
        start(at) { this.startedAt = at; },
        stop() {},
      });
      oscillators.push(osc);
      return osc;
    }

    createBufferSource() {
      const source = node({
        buffer: null,
        loop: false,
        start(at) { this.startedAt = at; },
        stop() {},
      });
      bufferSources.push(source);
      return source;
    }

    createBiquadFilter() {
      return node({ type: '', frequency: param(1000), Q: param(1) });
    }

    createDynamicsCompressor() {
      return node({
        threshold: param(-24), knee: param(0), ratio: param(4),
        attack: param(0.01), release: param(0.2),
      });
    }

    createBuffer(channels, length, sampleRate) {
      return { getChannelData: () => new Float32Array(length) };
    }
  }
  const timers = [];
  const player = createMusicPlayer({
    audioContextClass: FakeContext,
    getVolume: () => 0.6,
    setTimeoutFn: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimeoutFn: () => {},
  });
  nowMs = 5000;
  assert.equal(player.playFinaleChord('chip-bounce'), true);
  assert.ok(oscillators.length >= 6, `chord voices ${oscillators.length}`);
  assert.ok(bufferSources.length >= 1, 'crash noise scheduled');
  const firstStart = Math.min(...oscillators.map((osc) => osc.startedAt));
  assert.ok(Math.abs(firstStart - 5.02) < 0.05, `chord starts now (${firstStart})`);
  assert.equal(player.playFinaleChord('no-such-song'), false);
  const silent = createMusicPlayer({ audioContextClass: null, getVolume: () => 0.6 });
  assert.equal(silent.playFinaleChord('chip-bounce'), false);
});

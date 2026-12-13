import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { rawToTickInput } from '../src/engine/input-state.js';
import { createHostSync } from '../src/net/host-sync.js';
import { createClientSync } from '../src/net/client-sync.js';
import { SONGS, getSongTimeline, gridTimeForStep, songStepSeconds } from '../src/audio/songs.js';
import beatGame from '../games/beat/game.js';
import { buildChart, getChart, gradeForOffset } from '../games/beat/chart.js';
import { createLocalJudge, comboMultiplier } from '../games/beat/judge.js';
import { accuracyOf } from '../games/beat/rules.js';

const SONG_IDS = SONGS.map((song) => song.id);

/**
 * A two-human simulation on a fixed song and chart.
 * @param {object} [settings] - Lobby settings overrides.
 * @returns {object} The simulation.
 */
function humanSim(settings = {}) {
  return createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'Ann', slot: 0, team: null, isBot: false, difficulty: null },
      { id: 'p2', name: 'Bob', slot: 1, team: null, isBot: false, difficulty: null },
    ],
    teams: [],
    mode: 'ffa',
    seed: 4242,
    settings: { song: 'chip-bounce', difficulty: 'easy', ...settings },
  });
}

/**
 * Run a simulation with no input until it ends (bounded).
 * @param {object} sim - The simulation.
 * @returns {void}
 */
function runToEnd(sim) {
  let guard = 0;
  while (!sim.isOver() && guard < 60 * 200) {
    sim.step({});
    guard += 1;
  }
  assert.equal(sim.isOver(), true);
}

test('charts are deterministic for the same song, difficulty and seed', () => {
  for (const songId of SONG_IDS) {
    for (const difficulty of ['easy', 'normal', 'hard']) {
      const first = buildChart(songId, difficulty, 777);
      const second = buildChart(songId, difficulty, 777);
      assert.deepEqual(first, second, `${songId}/${difficulty}`);
      const other = buildChart(songId, difficulty, 778);
      assert.notDeepEqual(first.notes, other.notes, `${songId}/${difficulty} seed matters`);
    }
  }
});

test('charts are playable: sorted, valid lanes, spaced, with holds at every difficulty', () => {
  for (const songId of SONG_IDS) {
    const counts = {};
    for (const difficulty of ['easy', 'normal', 'hard']) {
      const chart = buildChart(songId, difficulty, 99);
      counts[difficulty] = chart.notes.length;
      assert.ok(chart.notes.length > 80, `${songId}/${difficulty} has notes`);
      let previousT = -1;
      const laneLastAt = [-10, -10, -10, -10];
      let holds = 0;
      for (const note of chart.notes) {
        assert.ok(note.t >= previousT, 'notes sorted by time');
        assert.ok(Number.isInteger(note.lane) && note.lane >= 0 && note.lane <= 3);
        assert.ok(note.dur >= 0);
        if (note.dur > 0) {
          holds += 1;
          assert.ok(Math.abs(note.end - (note.t + note.dur)) < 0.002, 'hold end matches');
          assert.ok(note.dur >= 0.5, 'holds are genuinely long');
        }
        previousT = note.t;
        const laneGap = note.t - laneLastAt[note.lane];
        if (laneGap > 0) {
          assert.ok(laneGap >= 0.09, `${songId}/${difficulty} same-lane spacing ${laneGap}`);
        }
        laneLastAt[note.lane] = Math.max(laneLastAt[note.lane], note.t);
      }
      assert.ok(holds >= 5, `${songId}/${difficulty} has ${holds} holds`);
      assert.ok(chart.notes[0].t > 1, 'first bar is a count-in');
    }
    assert.ok(counts.easy < counts.normal, `normal denser than easy (${counts})`);
    assert.ok(counts.normal < counts.hard, `hard denser than normal (${counts})`);
  }
});

test('every chart note sits on the beat grid the music plays on', () => {
  for (const song of SONGS) {
    const stepSec = songStepSeconds(song);
    const timeline = getSongTimeline(song.id);
    const musicTimes = new Set(timeline.events.map((event) => Math.round(event.t * 1000)));
    for (const difficulty of ['easy', 'normal', 'hard']) {
      const chart = buildChart(song.id, difficulty, 1234);
      for (const note of chart.notes) {
        const headStep = Math.round(note.t / stepSec);
        assert.ok(Math.abs(gridTimeForStep(song, headStep) - note.t) <= 0.0015,
          `${song.id}/${difficulty} head ${note.t} on the grid (step ${headStep})`);
        assert.ok(musicTimes.has(Math.round(note.t * 1000)),
          `${song.id}/${difficulty} head ${note.t} is a time the music plays`);
        if (note.dur > 0) {
          const endStep = Math.round(note.end / stepSec);
          assert.ok(Math.abs(gridTimeForStep(song, endStep) - note.end) <= 0.0015,
            `${song.id}/${difficulty} tail ${note.end} on the grid (step ${endStep})`);
        }
      }
    }
  }
});

test('timing windows grade at the design boundaries', () => {
  assert.equal(gradeForOffset(0), 'perfect');
  assert.equal(gradeForOffset(35), 'perfect');
  assert.equal(gradeForOffset(-35), 'perfect');
  assert.equal(gradeForOffset(36), 'great');
  assert.equal(gradeForOffset(70), 'great');
  assert.equal(gradeForOffset(71), 'good');
  assert.equal(gradeForOffset(110), 'good');
  assert.equal(gradeForOffset(-110), 'good');
  assert.equal(gradeForOffset(111), 'miss');
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(9), 1);
  assert.equal(comboMultiplier(10), 2);
  assert.equal(comboMultiplier(25), 3);
  assert.equal(comboMultiplier(90), 4);
});

test('the local judge finds notes, applies the audio offset, and never double-judges', () => {
  const chart = {
    notes: [
      { t: 1, lane: 0, dur: 0, end: 1, src: 'lead' },
      { t: 2, lane: 2, dur: 1, end: 3, src: 'lead' },
      { t: 4, lane: 1, dur: 0, end: 4, src: 'lead' },
    ],
  };
  const judge = createLocalJudge(chart, { offsetMs: 120 });
  // Raw press at 1.13 with a 120 ms offset is really 1.01: perfect.
  const first = judge.press(0, 1.13);
  assert.equal(first.hit, true);
  assert.equal(first.grade, 'perfect');
  assert.deepEqual(judge.drainHits(), [[0, 10]]);
  // The same note pressed again judges nothing.
  assert.equal(judge.press(0, 1.01).hit, false);
  assert.deepEqual(judge.drainHits(), []);
  // A press in the wrong lane, or far from any note, judges nothing.
  assert.equal(judge.press(3, 1.0).hit, false);
  assert.equal(judge.press(1, 3.0).hit, false);
  // A press 100 ms late in its lane is good but counts.
  const late = judge.press(1, 4.22);
  assert.equal(late.grade, 'good');
  assert.deepEqual(judge.drainHits(), [[2, 100]]);
});

test('the local judge completes held tails and fails early releases', () => {
  const chart = {
    notes: [
      { t: 2, lane: 2, dur: 1, end: 3, src: 'lead' },
    ],
  };
  const heldJudge = createLocalJudge(chart);
  heldJudge.press(2, 2.0);
  heldJudge.drainHits();
  heldJudge.drainFeedback();
  heldJudge.poll(2.95);
  const tailHits = heldJudge.drainHits();
  assert.equal(tailHits.length, 1);
  assert.equal(tailHits[0][0], 0);
  assert.ok(tailHits[0][1] >= -110 && tailHits[0][1] <= 0);
  assert.equal(heldJudge.drainFeedback()[0].kind, 'tail');

  const earlyJudge = createLocalJudge(chart);
  earlyJudge.press(2, 2.0);
  earlyJudge.drainHits();
  earlyJudge.drainFeedback();
  earlyJudge.release(2, 2.4);
  const failed = earlyJudge.drainFeedback();
  assert.equal(failed.length, 1);
  assert.equal(failed[0].grade, 'miss');
  assert.equal(failed[0].kind, 'tail');
  earlyJudge.poll(3.5);
  assert.deepEqual(earlyJudge.drainHits(), []);
});

test('step validates hits: duplicates and out-of-window offsets never score', () => {
  const sim = humanSim();
  const chart = getChart(sim.state.songId, sim.state.difficulty, sim.state.chartSeed);
  assert.ok(chart.notes.length > 12);
  sim.step({
    p1: {
      hits: [
        [0, 10], [0, 10], [1, 500], [1, -111], [1, 110], [9999, 0], [-1, 0], ['x', 0],
      ],
    },
    p2: { hits: [[0, 0]] },
  });
  const p1 = sim.state.players.p1;
  assert.equal(p1.perfect, 1);
  assert.equal(p1.good, 1);
  assert.equal(p1.score, 300 + 100);
  assert.equal(p1.combo, 2);
  assert.equal(p2Record(sim).perfect, 1);
});

function p2Record(sim) {
  return sim.state.players.p2;
}

test('scoring: combo multiplier, expiry misses, ranking, bonus and accuracy', () => {
  const sim = humanSim();
  const chart = getChart(sim.state.songId, sim.state.difficulty, sim.state.chartSeed);

  // p1 plays the whole chart perfectly in batches of hits.
  const allHits = [];
  chart.notes.forEach((note, index) => {
    allHits.push([index, 0]);
    if (note.dur > 0) allHits.push([index, 0]);
  });
  for (let start = 0; start < allHits.length; start += 24) {
    sim.step({ p1: { hits: allHits.slice(start, start + 24), lanes: [true, true, true, true] } });
  }
  const perfectRecord = sim.state.players.p1;
  assert.equal(perfectRecord.miss, 0);
  assert.equal(perfectRecord.perfect, chart.notes.length);
  assert.equal(perfectRecord.combo, chart.notes.length + perfectRecord.tailHit);

  runToEnd(sim);
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1'], ['p2']]);
  const expectedBonus = Math.min(20, 5 + Math.floor(chart.notes.length / 10));
  assert.equal(results.bonus.p1, expectedBonus);
  assert.equal(results.bonus.p2, 0);
  assert.equal(accuracyOf(perfectRecord, chart.notes.length), 1);
  assert.equal(accuracyOf(sim.state.players.p2, chart.notes.length), 0);
  assert.ok(results.highlights.length >= 1 && results.highlights.length <= 3);
});

test('tied players with identical records share the top group', () => {
  const sim = humanSim();
  runToEnd(sim);
  const results = sim.results();
  assert.deepEqual(results.ranking, [['p1', 'p2']]);
});

test('bots are judged in step and hard beats normal beats easy', () => {
  const sim = createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'Easy', slot: 0, team: null, isBot: true, difficulty: 'easy' },
      { id: 'p2', name: 'Normal', slot: 1, team: null, isBot: true, difficulty: 'normal' },
      { id: 'p3', name: 'Hard', slot: 2, team: null, isBot: true, difficulty: 'hard' },
    ],
    teams: [],
    mode: 'ffa',
    seed: 1234,
    settings: { song: 'corner-funk', difficulty: 'normal' },
  });
  runToEnd(sim);
  const easy = sim.state.players.p1;
  const normal = sim.state.players.p2;
  const hard = sim.state.players.p3;
  assert.ok(hard.score > normal.score, `hard ${hard.score} > normal ${normal.score}`);
  assert.ok(normal.score > easy.score, `normal ${normal.score} > easy ${easy.score}`);
  assert.ok(hard.perfect > easy.perfect);
  assert.ok(hard.miss < easy.miss);
  const results = sim.results();
  assert.equal(results.ranking.flat().length, 3);
});

test('teams rank by average accuracy', () => {
  const sim = createSimulation(beatGame, {
    players: [
      { id: 'p1', name: 'A', slot: 0, team: 't0', isBot: false, difficulty: null },
      { id: 'p2', name: 'B', slot: 1, team: 't1', isBot: false, difficulty: null },
    ],
    teams: [
      { id: 't0', name: 'Team 1', colorIndex: 0, members: ['p1'] },
      { id: 't1', name: 'Team 2', colorIndex: 1, members: ['p2'] },
    ],
    mode: 'teams',
    seed: 55,
    settings: { song: 'sunday-rain', difficulty: 'easy' },
  });
  const chart = getChart(sim.state.songId, sim.state.difficulty, sim.state.chartSeed);
  sim.step({ p1: { hits: chart.notes.slice(0, 20).map((_, i) => [i, 0]) } });
  runToEnd(sim);
  const results = sim.results();
  assert.deepEqual(results.teamRanking, [['t0'], ['t1']]);
});

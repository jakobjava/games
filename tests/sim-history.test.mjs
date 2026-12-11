import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';

const HUMAN = { id: 'p1', name: 'Human', slot: 0, team: null, isBot: false, difficulty: null };
const BOT = { id: 'p2', name: 'Bot', slot: 1, team: null, isBot: true, difficulty: 'normal' };

/**
 * Make a lag-compensation fake game: p1 advances 1 unit per tick, p2 by 2.
 * @param {object} captured - Records step contexts and history lookups.
 * @param {object} [options] - Set lagCompensation false to disable history.
 * @returns {object} The fake game module.
 */
function makeGame(captured, options = {}) {
  return {
    lagCompensation: options.lagCompensation !== false,
    setup(ctx) {
      captured.setupCtx = ctx;
      return { p1x: 0, p2x: 100 };
    },
    history(state) {
      captured.historyCalls = (captured.historyCalls || 0) + 1;
      return { p1: { x: state.p1x }, p2: { x: state.p2x } };
    },
    bot(state, playerId, ctx) {
      captured.botHistory = ctx.historyAt ? ctx.historyAt(ctx.tick) : 'missing';
      return { move: { x: 1, y: 0 }, viewTick: 9999 };
    },
    step(state, inputs, ctx) {
      captured.stepCtx = ctx;
      const at = (tick) => {
        const found = ctx.historyAt(tick);
        return found ? found.p1.x : null;
      };
      captured.steps.push({
        tick: ctx.tick,
        p1ViewTick: inputs.p1.viewTick,
        p2ViewTick: inputs.p2.viewTick,
        atZero: at(0),
        atTick: at(ctx.tick),
        atOld: at(ctx.tick - 500),
        atFuture: at(ctx.tick + 500),
        atMissing: at(undefined),
        atNaN: at(Number.NaN),
      });
      state.p1x += 1;
      state.p2x += 2;
    },
    isOver() {
      return false;
    },
    results() {
      return { ranking: [['p1'], ['p2']] };
    },
  };
}

test('history records the setup state and one entry per tick', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured), { players: [HUMAN, BOT], mode: 'ffa', seed: 1 });

  // The setup snapshot is available before any step runs.
  assert.deepEqual(captured.setupCtx.historyAt(0), { p1: { x: 0 }, p2: { x: 100 } });
  sim.step({});
  sim.step({});
  sim.step({});

  assert.deepEqual(captured.steps[0], {
    tick: 0,
    p1ViewTick: 0,
    p2ViewTick: 0,
    atZero: 0,
    atTick: 0,
    atOld: 0,
    atFuture: 0,
    atMissing: 0,
    atNaN: 0,
  });
  assert.equal(captured.steps[1].atZero, 0);
  assert.equal(captured.steps[1].atTick, 1);
  assert.equal(captured.steps[2].atZero, 0);
  assert.equal(captured.steps[2].atTick, 2);
  // One record for setup plus one per completed step.
  assert.equal(captured.historyCalls, 4);
  // Bots can read the history too, at the current tick.
  assert.equal(captured.botHistory.p1.x, 2);
});

test('historyAt clamps to the oldest and newest recorded ticks', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured), { players: [HUMAN, BOT], mode: 'ffa', seed: 1 });
  for (let index = 0; index < 70; index += 1) {
    sim.step({});
  }
  const last = captured.steps[69];
  assert.equal(last.tick, 69);
  // 60 entries are kept: ticks 10..69 while tick 69 steps.
  assert.equal(last.atZero, 10);
  assert.equal(last.atOld, 10);
  assert.equal(last.atTick, 69);
  assert.equal(last.atFuture, 69);
  // After the run the window has slid on by one more tick.
  assert.equal(captured.stepCtx.historyAt(0).p1.x, 11);
  assert.equal(captured.stepCtx.historyAt(70).p1.x, 70);
  assert.equal(captured.stepCtx.historyAt(9999).p1.x, 70);
});

test('viewTick defaults to the tick and remote values clamp to 60 ticks back', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured), { players: [HUMAN, BOT], mode: 'ffa', seed: 1 });
  for (let index = 0; index < 100; index += 1) {
    sim.step({});
  }

  sim.step({ p1: { viewTick: 95 } });
  assert.equal(captured.steps[100].p1ViewTick, 95);
  sim.step({ p1: { viewTick: 0 } });
  assert.equal(captured.steps[101].p1ViewTick, 41);
  sim.step({ p1: { viewTick: 99999 } });
  assert.equal(captured.steps[102].p1ViewTick, 102);
  sim.step({ p1: { viewTick: 102.9 } });
  assert.equal(captured.steps[103].p1ViewTick, 102);
  sim.step({ p1: { viewTick: 'soon' } });
  assert.equal(captured.steps[104].p1ViewTick, 104);
  sim.step({});
  assert.equal(captured.steps[105].p1ViewTick, 105);
  // The bot asked for tick 9999 and still sees the current tick.
  assert.equal(captured.steps[105].p2ViewTick, 105);
});

test('a human shot can be tested against the history at its view tick', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured), { players: [HUMAN, BOT], mode: 'ffa', seed: 1 });
  for (let index = 0; index < 10; index += 1) {
    sim.step({});
  }
  // At tick 10 the shooter is looking at tick 5, when p2 stood at x=110.
  sim.step({ p1: { viewTick: 5 } });
  const seen = captured.stepCtx.historyAt(5);
  assert.equal(seen.p1.x, 5);
  assert.equal(seen.p2.x, 110);
});

test('without lagCompensation nothing is recorded and historyAt is null', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured, { lagCompensation: false }), {
    players: [HUMAN, BOT], mode: 'ffa', seed: 1,
  });
  sim.step({});
  sim.step({});
  assert.equal(captured.historyCalls || 0, 0);
  assert.equal(captured.steps[0].atTick, null);
  assert.equal(captured.steps[1].atTick, null);
  assert.equal(captured.botHistory, null);
  // View ticks are still stamped for every input.
  assert.equal(captured.steps[1].p1ViewTick, 1);
  assert.equal(captured.steps[1].p2ViewTick, 1);
});

test('history lives outside the game state', () => {
  const captured = { steps: [] };
  const sim = createSimulation(makeGame(captured), { players: [HUMAN, BOT], mode: 'ffa', seed: 1 });
  sim.step({});
  sim.step({});
  assert.deepEqual(sim.state, { p1x: 2, p2x: 104 });
  assert.deepEqual(JSON.parse(JSON.stringify(sim.state)), sim.state);
});

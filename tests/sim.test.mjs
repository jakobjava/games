import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/engine/sim.js';
import { emptyInput } from '../src/engine/input-state.js';

const HUMAN = { id: 'p1', name: 'Human', slot: 0, team: null, isBot: false, difficulty: null };
const BOT_ONE = { id: 'p2', name: 'Bot one', slot: 1, team: null, isBot: true, difficulty: 'normal' };
const BOT_TWO = { id: 'p3', name: 'Bot two', slot: 2, team: null, isBot: true, difficulty: 'hard' };

/**
 * Make a small fake game that records call order and bot memories.
 * @param {Array<string>} calls - Log that records bot and step calls.
 * @returns {object} The fake game and captured contexts.
 */
function makeFakeGame(calls) {
  const captured = { memories: {}, inputsByTick: [] };
  const game = {
    setup(ctx) {
      captured.setupCtx = ctx;
      return { count: 0, drift: 0, lastMove: null };
    },
    bot(state, playerId, ctx) {
      calls.push(`bot:${playerId}`);
      captured.memories[playerId] = ctx.memory;
      captured[`botCtx:${playerId}`] = ctx;
      ctx.memory.count = (ctx.memory.count || 0) + 1;
      return { move: { x: ctx.memory.count, y: ctx.rng.next() } };
    },
    step(state, inputs, ctx) {
      calls.push('step');
      captured.stepCtx = ctx;
      captured.inputsByTick.push(inputs);
      state.count += 1;
      state.drift += ctx.rng.next();
      state.lastMove = inputs.p1 ? inputs.p1.move : null;
      ctx.emit('tick', { tick: ctx.tick });
    },
    isOver(state, ctx) {
      captured.isOverCtx = ctx;
      return ctx.tick >= 3;
    },
    results(state, ctx) {
      captured.resultsCtx = ctx;
      return { ranking: [['p2'], ['p3'], ['p1']] };
    },
  };
  return { game, captured };
}

test('bots run before step, humans do not, and tick and time advance', () => {
  const calls = [];
  const { game } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [HUMAN, BOT_ONE], mode: 'ffa', seed: 7 });

  assert.equal(sim.tick, 0);
  assert.equal(sim.time, 0);
  sim.step({ p1: { move: { x: 2, y: 0 } } });
  assert.deepEqual(calls, ['bot:p2', 'step']);
  assert.equal(sim.tick, 1);
  assert.ok(Math.abs(sim.time - 1 / 60) < 1e-12);

  sim.step({});
  assert.deepEqual(calls, ['bot:p2', 'step', 'bot:p2', 'step']);
  assert.equal(sim.tick, 2);
});

test('every participant gets a sanitized input, humans included', () => {
  const calls = [];
  const { game, captured } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [HUMAN, BOT_ONE, BOT_TWO], mode: 'ffa', seed: 11 });

  sim.step({ p1: { move: { x: 3, y: 4 }, down: { jump: true } } });
  const firstInputs = captured.inputsByTick[0];
  assert.deepEqual(Object.keys(firstInputs).sort(), ['p1', 'p2', 'p3']);
  assert.deepEqual(firstInputs.p1.move, { x: 0.6, y: 0.8 });
  assert.equal(firstInputs.p1.down.jump, true);
  assert.deepEqual(firstInputs.p1.pressed, emptyInput().pressed);
  assert.ok(Math.hypot(firstInputs.p2.move.x, firstInputs.p2.move.y) <= 1);
  assert.ok(Math.hypot(firstInputs.p3.move.x, firstInputs.p3.move.y) <= 1);

  sim.step({});
  assert.deepEqual(captured.inputsByTick[1].p1, { ...emptyInput(), viewTick: 1 });
});

test('bots get separate persistent memory objects', () => {
  const calls = [];
  const { game, captured } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [BOT_ONE, BOT_TWO], mode: 'ffa', seed: 3 });

  sim.step({});
  sim.step({});
  sim.step({});

  assert.notEqual(captured.memories.p2, captured.memories.p3);
  assert.equal(captured.memories.p2.count, 3);
  assert.equal(captured.memories.p3.count, 3);
  captured.memories.p2.count = 99;
  assert.equal(captured.memories.p3.count, 3);
});

test('bot contexts carry memory and their own rng, other contexts carry the game rng', () => {
  const calls = [];
  const { game, captured } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [BOT_ONE, BOT_TWO], mode: 'ffa', seed: 5 });

  sim.step({});

  assert.equal(typeof captured.memories.p2, 'object');
  assert.notEqual(captured['botCtx:p2'].rng, captured.stepCtx.rng);
  assert.notEqual(captured['botCtx:p2'].rng, captured['botCtx:p3'].rng);
  assert.equal(captured['botCtx:p2'].memory, captured.memories.p2);
  assert.equal(captured.setupCtx.memory, undefined);
  assert.equal(captured.stepCtx.memory, undefined);
  assert.equal(captured.setupCtx.tick, 0);
  assert.equal(captured.stepCtx.tick, 0);
  assert.equal(captured.stepCtx.dt, 1 / 60);
  assert.equal(captured.stepCtx.mode, 'ffa');
  assert.deepEqual(captured.stepCtx.settings, {});
});

test('emit throws outside step and events drain once', () => {
  const calls = [];
  const { game, captured } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [HUMAN, BOT_ONE], mode: 'ffa', seed: 9 });

  assert.throws(() => captured.setupCtx.emit('early', {}), /only be called during step/);
  assert.deepEqual(sim.drainEvents(), []);

  sim.step({});
  assert.deepEqual(sim.drainEvents(), [{ type: 'tick', data: { tick: 0 }, tick: 0 }]);
  assert.deepEqual(sim.drainEvents(), []);

  assert.throws(() => captured.stepCtx.emit('late', {}), /only be called during step/);
  assert.throws(() => captured['botCtx:p2'].emit('late', {}), /only be called during step/);

  sim.step({});
  assert.deepEqual(sim.drainEvents(), [{ type: 'tick', data: { tick: 1 }, tick: 1 }]);
});

test('emit inside a bot call throws because bot is not step', () => {
  const game = {
    setup() {
      return {};
    },
    bot(state, playerId, ctx) {
      ctx.emit('nope', {});
      return {};
    },
    step() {},
    isOver() {
      return false;
    },
    results() {
      return { ranking: [] };
    },
  };
  const sim = createSimulation(game, { players: [BOT_ONE], mode: 'ffa', seed: 1 });
  assert.throws(() => sim.step({}), /only be called during step/);
  assert.equal(sim.tick, 0);
});

test('the same seed gives the same final state', () => {
  function run(seed) {
    const calls = [];
    const { game } = makeFakeGame(calls);
    const sim = createSimulation(game, { players: [HUMAN, BOT_ONE, BOT_TWO], mode: 'ffa', seed });
    for (let index = 0; index < 3; index += 1) {
      sim.step({ p1: { move: { x: 0.25, y: -0.5 } } });
    }
    return sim.state;
  }

  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

test('view falls back to the state, isOver and results delegate, state is a getter', () => {
  const calls = [];
  const { game } = makeFakeGame(calls);
  const sim = createSimulation(game, { players: [HUMAN], mode: 'ffa', seed: 2 });

  assert.equal(sim.view(), sim.state);
  assert.equal(sim.isOver(), false);
  sim.step({});
  sim.step({});
  sim.step({});
  assert.equal(sim.isOver(), true);
  assert.deepEqual(sim.results(), { ranking: [['p2'], ['p3'], ['p1']] });

  const withView = { ...game, view: (state) => ({ count: state.count }) };
  const sim2 = createSimulation(withView, { players: [HUMAN], mode: 'ffa', seed: 2 });
  assert.deepEqual(sim2.view(), { count: 0 });
});

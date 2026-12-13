import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startOlympiad, startQuickPlay } from '../src/app/flow.js';
import {
  createLobbyState, setBotFillTo, syncAssignments, updateOlympiad,
} from '../src/lobby/state.js';
import {
  buildClientSceneParams, createSharedSceneWatcher,
} from '../src/lobby/watcher.js';
import { VERSION_MISMATCH_MESSAGE, hasVersionMismatch } from '../src/lobby/version-check.js';
import { VERSION } from '../src/version.js';
import {
  applyLeftPlayers,
  attachNetListeners,
  markLeftPlayer,
  netTiming,
  rankLeaversLast,
  setupMatchNet,
  syncNetPhase,
} from '../src/scenes/match-net.js';
import { INTRO_START_DELAY_MS } from '../src/match/transitions.js';
import { createSimulation } from '../src/engine/sim.js';
import { emptyInput } from '../src/engine/input-state.js';
import dummyGame from '../games/dummy/game.js';

const BRAWL = {
  id: 'brawl',
  title: 'Brawl Ring',
  tagline: 'Punch your friends off a shrinking platform.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 90,
  settings: [],
};
const GAMES = [BRAWL];

/** A fake room: records sends, captures handlers, serves one shared state. */
function fakeRoom({ myId = 'p1', hostId = 'p1', players = [] } = {}) {
  const handlers = new Map();
  const sent = [];
  let playersCallback = null;
  let shared = null;
  const room = {
    myId,
    hostId,
    players,
    get isHost() {
      return room.hostId === room.myId;
    },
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
      sent.push({ type, data, to: room.hostId });
    },
    onPlayersChange(handler) {
      playersCallback = handler;
      return () => {
        playersCallback = null;
      };
    },
    sharedState() {
      return shared;
    },
    setShared(next) {
      shared = next;
    },
    emit(type, data, from) {
      for (const handler of [...(handlers.get(type) ?? [])]) handler(data, from);
    },
    emitPlayers() {
      if (playersCallback) playersCallback(room.players);
    },
    handlerCount(type) {
      return handlers.get(type)?.size ?? 0;
    },
  };
  return room;
}

/** A fake shared state handle with change callbacks. */
function fakeShared(initial = {}) {
  let value = initial;
  const sets = [];
  let changeCallback = null;
  return {
    sets,
    get value() {
      return value;
    },
    get() {
      return value;
    },
    set(next) {
      sets.push(next);
      value = next;
    },
    onChange(handler) {
      changeCallback = handler;
      return () => {
        changeCallback = null;
      };
    },
    emitChange() {
      if (changeCallback) changeCallback(value);
    },
  };
}

/** A fake simulation with the surface net setup uses. */
function fakeSim() {
  const sim = {
    tick: 0,
    time: 0,
    state: { balls: [{ id: 'p1' }, { id: 'p2' }] },
    events: [],
    view() {
      return { tick: sim.tick };
    },
    step() {
      sim.tick += 1;
      sim.time = sim.tick / 60;
    },
    drainEvents() {
      const drained = sim.events;
      sim.events = [];
      return drained;
    },
  };
  return sim;
}

/** A lobby with the given players assigned. */
function lobbyWith(ids, games = GAMES) {
  return syncAssignments(createLobbyState(games), ids);
}

test('version mismatch needs a reported different version', () => {
  assert.equal(hasVersionMismatch([{ version: VERSION }], VERSION), false);
  assert.equal(hasVersionMismatch([{ version: '2020-old' }], VERSION), true);
  assert.equal(hasVersionMismatch([{ version: null }, {}], VERSION), false);
  assert.equal(hasVersionMismatch('nope', VERSION), false);
  assert.equal(hasVersionMismatch(null, VERSION), false);
});

test('online quick play writes the shared match and returns everyone to the lobby', async () => {
  const fakeGame = { id: 'brawl' };
  const loaded = [{ ...BRAWL, load: async () => ({ default: fakeGame }) }];
  const room = fakeRoom({
    players: [
      { id: 'p1', name: 'Host', version: VERSION },
      { id: 'p2', name: 'Guest', version: VERSION },
    ],
  });
  const shared = fakeShared({ scene: 'lobby', lobby: { note: 'keep-me' } });
  room.setShared(shared);
  const clock = {
    hostNow: () => 1000,
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
  };
  const seen = [];
  const started = await startQuickPlay({
    lobby: lobbyWith(['p1', 'p2'], loaded),
    humans: [
      { id: 'p1', name: 'Host', version: VERSION },
      { id: 'p2', name: 'Guest', version: VERSION },
    ],
    games: loaded,
    seed: 9,
    myId: 'p1',
    room,
    clock,
    goto: (name, params) => seen.push({ name, params }),
    showMessage: (message) => assert.fail(`unexpected message: ${message}`),
  });

  assert.equal(started, true);
  assert.equal(shared.value.scene, 'match');
  assert.deepEqual(shared.value.lobby, { note: 'keep-me' });
  assert.equal(shared.value.match.gameId, 'brawl');
  assert.equal(shared.value.match.mode, 'ffa');
  assert.equal(shared.value.match.seed, 9);
  assert.equal(shared.value.match.startAt, 1000 + INTRO_START_DELAY_MS);
  assert.deepEqual(
    shared.value.match.participants.map((player) => player.id),
    ['p1', 'p2', 'bot-2', 'bot-3'],
  );
  assert.equal(seen.length, 1);
  assert.equal(seen[0].name, 'match');
  assert.equal(seen[0].params.game, fakeGame);
  assert.equal(seen[0].params.net.isHost, true);
  assert.equal(seen[0].params.net.clock, clock);
  assert.equal(seen[0].params.net.startAt, 1000 + INTRO_START_DELAY_MS);
  assert.equal(seen[0].params.net.room, room);

  // When the host's match ends, the shared scene goes back to the lobby.
  seen[0].params.onDone({ ranking: [['p1']] });
  assert.equal(shared.value.scene, 'lobby');
  assert.equal(shared.value.match, null);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].name, 'lobby');
  assert.equal(seen[1].params.room, room);
});

test('a version mismatch blocks an online start before anything is written', async () => {
  const loaded = [{ ...BRAWL, load: async () => ({ default: { id: 'brawl' } }) }];
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'lobby' });
  room.setShared(shared);
  const messages = [];
  const started = await startQuickPlay({
    lobby: lobbyWith(['p1', 'p2'], loaded),
    humans: [
      { id: 'p1', name: 'Host', version: VERSION },
      { id: 'p2', name: 'Guest', version: '2020-old' },
    ],
    games: loaded,
    seed: 1,
    myId: 'p1',
    room,
    goto: () => assert.fail('should not enter a match'),
    showMessage: (message) => messages.push(message),
  });
  assert.equal(started, false);
  assert.deepEqual(messages, [VERSION_MISMATCH_MESSAGE]);
  assert.deepEqual(shared.sets, []);
});

test('players without a reported version do not block an online start', async () => {
  const loaded = [{ ...BRAWL, load: async () => ({ default: { id: 'brawl' } }) }];
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'lobby' });
  room.setShared(shared);
  const started = await startQuickPlay({
    lobby: lobbyWith(['p1', 'p2'], loaded),
    humans: [{ id: 'p1', name: 'Host' }, { id: 'p2', name: 'Guest' }],
    games: loaded,
    seed: 1,
    myId: 'p1',
    room,
    clock: { hostNow: () => 0 },
    goto: () => {},
    showMessage: (message) => assert.fail(`unexpected message: ${message}`),
  });
  assert.equal(started, true);
  assert.equal(shared.value.match.startAt, INTRO_START_DELAY_MS);
});

test('net timing puts the countdown right before the shared start', () => {
  assert.equal(netTiming(10000, 4000).phase, 'intro');
  const countStart = netTiming(10000, 6600);
  assert.equal(countStart.phase, 'countdown');
  assert.ok(Math.abs(countStart.phaseTime) < 1e-9);
  const mid = netTiming(10000, 8300);
  assert.equal(mid.phase, 'countdown');
  assert.ok(Math.abs(mid.phaseTime - 1.7) < 1e-9);
  assert.equal(netTiming(10000, 10000).phase, 'play');
  assert.equal(netTiming(10000, 12000).phase, 'play');
});

test('syncNetPhase walks intro, countdown sounds, then play exactly once', () => {
  let now = 0;
  const sounds = [];
  let plays = 0;
  const session = {
    netSetup: { clock: { hostNow: () => now } },
    netStartAt: 10000,
    netEnteredAt: 0,
    phase: 'intro',
    phaseTime: 0,
    countdownSoundsPlayed: 0,
  };
  const handlers = {
    playSound: (name) => sounds.push(name),
    onPlay: () => {
      plays += 1;
    },
  };
  syncNetPhase(session, handlers);
  now = 2000;
  syncNetPhase(session, handlers);
  assert.equal(session.phase, 'intro');
  assert.equal(session.phaseTime, 2);

  now = 6600;
  syncNetPhase(session, handlers);
  assert.equal(session.phase, 'countdown');
  assert.deepEqual(sounds, ['tick']);

  now = 8700;
  syncNetPhase(session, handlers);
  assert.deepEqual(sounds, ['tick', 'tick']);

  now = 9700;
  syncNetPhase(session, handlers);
  assert.deepEqual(sounds, ['tick', 'tick', 'go']);

  now = 10000;
  syncNetPhase(session, handlers);
  assert.equal(session.phase, 'play');
  assert.equal(plays, 1);
  now = 11000;
  syncNetPhase(session, handlers);
  assert.equal(plays, 1);
});

test('host net setup tees snapshot events for the host screen and destroys cleanly', () => {
  const room = fakeRoom({
    players: [{ id: 'p1' }, { id: 'p2' }],
  });
  const sim = fakeSim();
  sim.events = [{ type: 'hit', data: {}, tick: 0 }];
  const clock = {
    hostNow: () => 5000,
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
  };
  const setup = setupMatchNet(
    { room, isHost: true, hostId: 'p1', clock, startAt: 9999 },
    {
      game: { entities: [] },
      simulation: sim,
      participants: [{ id: 'p1', isBot: false }, { id: 'p2', isBot: false }],
      myId: 'p1',
    },
  );
  assert.equal(setup.isHost, true);
  assert.equal(setup.startAt, 9999);
  setup.sync.tick();
  assert.deepEqual(setup.capturedEvents, [{ type: 'hit', data: {}, tick: 0 }]);
  assert.equal(room.sent.filter((message) => message.type === 'snap').length, 1);
  setup.destroy();
  assert.equal(clock.destroyed, true);
  assert.equal(room.handlerCount('in'), 0);
});

test('client net setup defaults the start time from its clock', () => {
  const room = fakeRoom({ myId: 'p2', hostId: 'p1', players: [{ id: 'p1' }, { id: 'p2' }] });
  const setup = setupMatchNet(
    { room, isHost: false, hostId: 'p1', clock: { hostNow: () => 2000 } },
    { game: { entities: [] }, simulation: fakeSim(), participants: [], myId: 'p2' },
  );
  assert.equal(setup.isHost, false);
  assert.equal(setup.startAt, 2000 + INTRO_START_DELAY_MS);
  assert.equal(setup.sync.getView(), null);
  setup.destroy();
});

test('a player who left on a bot game is driven by the game bot on the host', () => {
  const participants = [
    { id: 'p1', name: 'One', slot: 0, team: null, isBot: false, difficulty: null },
    { id: 'p2', name: 'Two', slot: 1, team: null, isBot: false, difficulty: null },
  ];
  const simulation = createSimulation(dummyGame, { players: participants, mode: 'ffa', seed: 7 });
  const session = {
    game: dummyGame,
    simulation,
    participants,
    teams: [],
    mode: 'ffa',
    settings: {},
    seed: 7,
    leftPlayers: new Map(),
    leftOrder: [],
  };
  assert.equal(markLeftPlayer(session, 'p2'), true);
  assert.equal(markLeftPlayer(session, 'p2'), false);
  assert.deepEqual(session.leftOrder, ['p2']);

  const inputs = { p2: emptyInput() };
  applyLeftPlayers(session, inputs);
  assert.ok(inputs.p2.move.x !== 0 || inputs.p2.move.y !== 0);

  const before = { ...simulation.state.players.find((player) => player.id === 'p2') };
  simulation.step({ p1: emptyInput(), p2: inputs.p2 });
  const after = simulation.state.players.find((player) => player.id === 'p2');
  assert.ok(after.x !== before.x || after.y !== before.y);
});

test('a player who left on a remove game loses their entity and ranks last', () => {
  const simulation = fakeSim();
  const session = {
    game: { onLeave: 'remove', entities: ['balls'] },
    simulation,
    participants: [{ id: 'p2', isBot: false }],
    teams: [],
    mode: 'ffa',
    settings: {},
    seed: 3,
    leftPlayers: new Map(),
    leftOrder: [],
  };
  assert.equal(markLeftPlayer(session, 'p2'), true);
  assert.deepEqual(simulation.state.balls, [{ id: 'p1' }]);
  const inputs = { p2: { move: { x: 1, y: 0 } } };
  applyLeftPlayers(session, inputs);
  assert.deepEqual(inputs.p2, emptyInput());

  const results = {
    ranking: [['a', 'b'], ['c'], ['d']],
    bonus: { a: 3, b: 5 },
    teamRanking: [['t0']],
  };
  const adjusted = rankLeaversLast(results, ['b']);
  assert.deepEqual(adjusted.ranking, [['a'], ['c'], ['d'], ['b']]);
  assert.deepEqual(adjusted.bonus, { a: 3 });
  assert.deepEqual(adjusted.teamRanking, [['t0']]);
  assert.deepEqual(results.ranking, [['a', 'b'], ['c'], ['d']]);
  assert.equal(rankLeaversLast(results, []), results);
});

test('client listeners report a changed host and a lobby abort', () => {
  const room = fakeRoom({ myId: 'p2', hostId: 'p1', players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'match' });
  room.setShared(shared);
  const setup = setupMatchNet(
    { room, isHost: false, hostId: 'p1', clock: { hostNow: () => 0 } },
    { game: { entities: [] }, simulation: fakeSim(), participants: [], myId: 'p2' },
  );
  const session = { netSetup: setup, participants: [], myId: 'p2' };
  let hostLefts = 0;
  const cleanups = attachNetListeners(session, {
    onHostLeft: () => {
      hostLefts += 1;
    },
  });
  room.hostId = 'p9';
  room.emitPlayers();
  assert.equal(hostLefts, 1);

  shared.set({ scene: 'lobby', match: null });
  shared.emitChange();
  assert.equal(hostLefts, 2);

  for (const cleanup of cleanups) cleanup();
  room.emitPlayers();
  assert.equal(hostLefts, 2);
  setup.destroy();
});

test('host listeners note a matchLeave message for the leaving player', () => {
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const simulation = fakeSim();
  const setup = setupMatchNet(
    { room, isHost: true, hostId: 'p1', clock: { hostNow: () => 0 }, startAt: 6000 },
    {
      game: { entities: ['balls'] },
      simulation,
      participants: [{ id: 'p1', isBot: false }, { id: 'p2', isBot: false }],
      myId: 'p1',
    },
  );
  const session = {
    netSetup: setup,
    game: { onLeave: 'remove', entities: ['balls'] },
    simulation,
    participants: [{ id: 'p1', isBot: false }, { id: 'p2', isBot: false }],
    myId: 'p1',
    leftPlayers: new Map(),
    leftOrder: [],
  };
  const cleanups = attachNetListeners(session, {});
  room.emit('matchLeave', { playerId: 'p2' }, { id: 'p2' });
  assert.deepEqual(session.leftOrder, ['p2']);
  assert.deepEqual(simulation.state.balls, [{ id: 'p1' }]);
  for (const cleanup of cleanups) cleanup();
  setup.destroy();
});

/** Fake registry entries whose games load instantly. */
function olympiadGames(ids) {
  return ids.map((id) => ({
    id,
    title: id,
    tagline: 'Fake.',
    modes: ['ffa'],
    players: { min: 2, max: 8 },
    roundSeconds: 60,
    showdown: false,
    settings: [],
    load: async () => ({
      default: {
        id, title: id, tagline: 'Fake.', modes: ['ffa'],
        players: { min: 2, max: 8 }, roundSeconds: 60, showdown: false, settings: [],
      },
    }),
  }));
}

/** Two version-matched humans, host first. */
function olympiadHumans() {
  return [
    { id: 'p1', name: 'Host', version: VERSION },
    { id: 'p2', name: 'Guest', version: VERSION },
  ];
}

test('online Olympiad drives matches and standings through shared state', async () => {
  const loaded = olympiadGames(['alpha', 'beta']);
  let lobby = createLobbyState(loaded);
  lobby = updateOlympiad(lobby, {
    type: 'solo', gameChoice: 'pick', pickedGames: ['alpha'], rounds: 1, showdown: false,
  });
  lobby.olympiad.rounds = 1;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['p1', 'p2']);
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'lobby' });
  room.setShared(shared);
  const scenes = [];
  const presented = [];
  let doneState = null;
  const started = await startOlympiad({
    lobby,
    humans: olympiadHumans(),
    games: loaded,
    seed: 5,
    myId: 'p1',
    room,
    clock: { hostNow: () => 1000 },
    onDone: (state) => {
      doneState = state;
    },
    goto: (name, params) => {
      scenes.push(name);
      if (name === 'match') {
        assert.equal(params.net.isHost, true);
        assert.equal(shared.value.scene, 'match');
        assert.ok(shared.value.match.participants.some((player) => player.id === 'p2'));
        presented.push(['match', shared.value.match.olympiadStepId]);
        params.onDone({ ranking: params.participants.map((player) => [player.id]) });
      } else if (name === 'standings') {
        presented.push([params.kind, shared.value.olympiad.stepId]);
        params.onDone();
      } else if (name === 'lobby') {
        assert.equal(shared.value.scene, 'lobby');
      }
    },
    showMessage: (message) => assert.fail(`unexpected message: ${message}`),
  });
  assert.equal(started, true);
  assert.deepEqual(scenes, ['match', 'standings', 'lobby']);
  assert.deepEqual(presented, [['match', 1], ['final', 2]]);
  assert.equal(doneState.current, 1);
  assert.deepEqual(doneState.played, ['alpha']);
  assert.equal(shared.value.scene, 'lobby');
});

test('online Olympiad forwards lobby filters to the run', async () => {
  const specs = [
    ['alpha', 'simple', '2d'],
    ['beta', 'skill', '3d'],
    ['gamma', 'skill', '2d'],
  ];
  const loaded = specs.map(([id, kind, dimension]) => ({
    id,
    title: id,
    tagline: 'Fake.',
    modes: ['ffa'],
    players: { min: 2, max: 8 },
    roundSeconds: 60,
    kind,
    dimension,
    showdown: false,
    settings: [],
    load: async () => ({
      default: {
        id, title: id, tagline: 'Fake.', modes: ['ffa'],
        players: { min: 2, max: 8 }, roundSeconds: 60, kind, dimension, showdown: false, settings: [],
      },
    }),
  }));
  let lobby = createLobbyState(loaded);
  lobby = updateOlympiad(lobby, {
    type: 'solo',
    gameChoice: 'random',
    rounds: 1,
    showdown: false,
    filters: { dimension: '3d', kind: 'skill' },
  });
  lobby.olympiad.rounds = 1;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['p1', 'p2']);
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'lobby' });
  room.setShared(shared);
  let doneState = null;
  const started = await startOlympiad({
    lobby,
    humans: olympiadHumans(),
    games: loaded,
    seed: 5,
    myId: 'p1',
    room,
    clock: { hostNow: () => 1000 },
    onDone: (state) => {
      doneState = state;
    },
    goto: (name, params) => {
      if (name === 'match') {
        assert.equal(params.gameId, 'beta');
        assert.equal(shared.value.match.gameId, 'beta');
        params.onDone({ ranking: params.participants.map((player) => [player.id]) });
      } else if (name === 'standings') {
        params.onDone();
      }
    },
    showMessage: (message) => assert.fail(`unexpected message: ${message}`),
  });
  assert.equal(started, true);
  assert.deepEqual(doneState.played, ['beta']);
  assert.deepEqual(doneState.settings.filters, { dimension: '3d', kind: 'skill' });
});

test('online Olympiad vote collects the host and client ballots', async () => {
  const loaded = olympiadGames(['alpha', 'beta', 'gamma']);
  let lobby = createLobbyState(loaded);
  lobby = updateOlympiad(lobby, {
    type: 'solo', gameChoice: 'vote', rounds: 1, showdown: false,
  });
  lobby.olympiad.rounds = 1;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['p1', 'p2']);
  const room = fakeRoom({ players: [{ id: 'p1' }, { id: 'p2' }] });
  const shared = fakeShared({ scene: 'lobby' });
  room.setShared(shared);
  const scenes = [];
  let voteOptions = null;
  let doneState = null;
  const started = await startOlympiad({
    lobby,
    humans: olympiadHumans(),
    games: loaded,
    seed: 5,
    myId: 'p1',
    room,
    clock: { hostNow: () => 1000 },
    onDone: (state) => {
      doneState = state;
    },
    goto: (name, params) => {
      scenes.push(name);
      if (name === 'vote') {
        assert.equal(shared.value.scene, 'vote');
        voteOptions = shared.value.olympiad.options;
        params.onVote('beta');
        room.emit('olympiadVote', { stepId: shared.value.olympiad.stepId, gameId: 'beta' }, { id: 'p2' });
      } else if (name === 'match') {
        assert.equal(params.gameId, 'beta');
        params.onDone({ ranking: params.participants.map((player) => [player.id]) });
      } else if (name === 'standings') {
        params.onDone();
      }
    },
    showMessage: (message) => assert.fail(`unexpected message: ${message}`),
  });
  assert.equal(started, true);
  assert.deepEqual(scenes, ['vote', 'match', 'standings', 'lobby']);
  assert.deepEqual(voteOptions.map((option) => option.id).sort(), ['alpha', 'beta', 'gamma']);
  assert.equal(voteOptions[0].load, undefined);
  assert.deepEqual(doneState.played, ['beta']);
});

test('multiplayer Olympiad without a room still gets the calm message', async () => {
  const loaded = olympiadGames(['alpha']);
  let lobby = createLobbyState(loaded);
  lobby = updateOlympiad(lobby, { type: 'solo', gameChoice: 'pick', pickedGames: ['alpha'], rounds: 1 });
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['p1', 'p2']);
  const messages = [];
  const started = await startOlympiad({
    lobby,
    humans: olympiadHumans(),
    games: loaded,
    seed: 1,
    myId: 'p1',
    goto: () => assert.fail('should not open a scene'),
    showMessage: (message) => messages.push(message),
  });
  assert.equal(started, false);
  assert.deepEqual(messages, ['Online Olympiad arrives with the next update']);
});

test('the watcher follows Olympiad scenes only for participants', () => {
  const shared = fakeShared({
    scene: 'standings',
    olympiad: { stepId: 7, participants: [{ id: 'me', isBot: false }] },
  });
  const entered = [];
  let late = 0;
  const watcher = createSharedSceneWatcher({
    shared,
    games: [],
    myId: 'me',
    onEnterScene: (scene, payload) => entered.push([scene, payload.stepId]),
    onLateJoin: () => {
      late += 1;
    },
  });
  watcher.check(false);
  assert.deepEqual(entered, [['standings', 7]]);

  shared.set({
    scene: 'vote',
    olympiad: { stepId: 8, participants: [{ id: 'me', isBot: false }] },
  });
  shared.emitChange();
  assert.deepEqual(entered, [['standings', 7], ['vote', 8]]);

  shared.set({
    scene: 'vote',
    olympiad: { stepId: 9, participants: [{ id: 'other', isBot: false }] },
  });
  shared.emitChange();
  assert.deepEqual(entered, [['standings', 7], ['vote', 8]]);
  assert.equal(late, 1);
  watcher.destroy();
});

test('client vote params send the ballot to the host and advance on done', () => {
  const sent = [];
  const room = {
    hostId: 'host',
    sendToHost(type, data) {
      sent.push([type, data]);
    },
  };
  let nexts = 0;
  const onHostLeft = () => {};
  const params = buildClientSceneParams('vote', { stepId: 3 }, {
    shared: fakeShared({ scene: 'vote' }),
    room,
    myId: 'me',
    onHostLeft,
    gotoNext: () => {
      nexts += 1;
    },
  });
  assert.equal(params.solo, false);
  assert.equal(params.sharedScene, 'vote');
  assert.equal(params.onHostLeft, onHostLeft);
  assert.equal(params.room, room);
  params.onVote('beta');
  params.onDone();
  assert.deepEqual(sent, [['olympiadVote', { stepId: 3, gameId: 'beta' }]]);
  assert.equal(nexts, 1);
});

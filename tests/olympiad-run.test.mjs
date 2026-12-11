import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandings,
  createOlympiadRun,
  planNextRound,
  showdownGameId,
  showdownParticipants,
  showdownWinner,
} from '../src/olympiad/run.js';
import { createOlympiad, finalStandings, isFinished } from '../src/olympiad/olympiad.js';
import {
  soloOlympiadShortcut, startOlympiad,
} from '../src/app/flow.js';
import {
  createLobbyState, setBotFillTo, syncAssignments, updateOlympiad,
} from '../src/lobby/state.js';

function players(ids) {
  return ids.map((id, index) => ({
    id, name: `Player ${id.slice(1)}`, slot: index, team: null, isBot: id !== 'p1', difficulty: id === 'p1' ? null : 'normal',
  }));
}

function rankingWithWinner(winner, ids) {
  return [[winner], ...ids.filter((id) => id !== winner).map((id) => [id])];
}

const soloCatalog = [
  { id: 'alpha', title: 'Alpha', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: false },
  { id: 'beta', title: 'Beta', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: true },
  { id: 'gamma', title: 'Gamma', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: true },
  { id: 'delta', title: 'Delta', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: false },
];

test('solo run: matches, standings, showdown upset and final podium', async () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const people = players(ids);
  const regularWinners = ['p1', 'p1', 'p2'];
  const showdownWinners = ['p2', 'p2'];
  const sequence = [];
  const finals = [];
  const run = createOlympiadRun({
    state: createOlympiad({ rounds: 3, participants: ids, seed: 7 }),
    catalog: soloCatalog,
    participants: people,
    playMatch: async (step) => {
      sequence.push(step.type);
      if (step.type === 'showdown-match') {
        const winner = showdownWinners.shift();
        return { ranking: rankingWithWinner(winner, step.participants.map((p) => p.id)) };
      }
      const winner = regularWinners.shift();
      return { ranking: rankingWithWinner(winner, step.participants.map((p) => p.id)) };
    },
    showStandings: async (step) => {
      sequence.push(`standings:${step.round}`);
      assert.equal(step.rows.length, 4);
      assert.ok(step.label.length > 0 || step.round === 3);
    },
    showShowdown: async (step) => {
      sequence.push(`showdown:${step.aName} vs ${step.bName}:${step.wins[step.a]}-${step.wins[step.b]}`);
      assert.ok(['beta', 'gamma'].includes(step.gameId));
      assert.equal(step.participants.length, 2);
    },
    showFinal: async (step) => {
      sequence.push('final');
      finals.push(step);
    },
  });
  const state = await run.run();
  assert.deepEqual(sequence, [
    'match', 'standings:1',
    'match', 'standings:2',
    'match', 'standings:3',
    'showdown:Player 1 vs Player 2:1-0', 'showdown-match',
    'showdown:Player 1 vs Player 2:1-1', 'showdown-match',
    'final',
  ]);
  assert.equal(state.current, 3);
  assert.equal(state.history.length, 3);
  // Round multipliers for 3 rounds are 1, 1, then 2 in the last round.
  assert.deepEqual(state.totals, { p1: 140, p2: 140, p3: 80, p4: 40 });
  assert.deepEqual(state.showdown.wins, { p1: 1, p2: 2 });
  assert.equal(isFinished(state), true);
  assert.deepEqual(finalStandings(state), ['p2', 'p1', 'p3', 'p4']);
  assert.deepEqual(finals[0].standings, ['p2', 'p1', 'p3', 'p4']);
});

test('vote run: the winning ballot decides each round, no showdown when off', async () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const played = [];
  let voteOffer = null;
  const run = createOlympiadRun({
    state: createOlympiad({ gameChoice: 'vote', rounds: 2, showdown: false, participants: ids, seed: 3 }),
    catalog: soloCatalog,
    participants: players(ids),
    vote: async (step) => {
      voteOffer = step.options.slice();
      return { p1: step.options[1], p2: step.options[1] };
    },
    playMatch: async (step) => {
      played.push(step.gameId);
      return { ranking: rankingWithWinner('p1', step.participants.map((p) => p.id)) };
    },
    showShowdown: async () => assert.fail('showdown is off'),
  });
  const state = await run.run();
  assert.equal(played.length, 2);
  assert.deepEqual(state.played, played);
  assert.ok(voteOffer.includes(played[1]));
  assert.equal(state.showdown, null);
  assert.equal(isFinished(state), true);
});

test('a participant who leaves keeps points and drops out of later rounds', async () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  let roundsPlayed = 0;
  const run = createOlympiadRun({
    state: createOlympiad({ rounds: 2, showdown: false, participants: ids, seed: 5 }),
    catalog: soloCatalog,
    participants: players(ids),
    playMatch: async (step) => {
      roundsPlayed += 1;
      assert.equal(step.participants.length, roundsPlayed === 1 ? 4 : 3);
      return { ranking: rankingWithWinner('p2', step.participants.map((p) => p.id)) };
    },
    showStandings: async (step) => {
      if (step.round === 1) {
        const rows = buildStandings(run.removeParticipant('p1'), players(ids));
        assert.equal(rows.find((row) => row.id === 'p1').left, true);
        assert.equal(rows.find((row) => row.id === 'p1').total, 30);
      }
    },
  });
  const state = await run.run();
  assert.equal(state.totals.p1, 30);
  assert.deepEqual(state.settings.left, ['p1']);
  assert.deepEqual(planNextRound(state, soloCatalog).type, 'done');
});

test('teams run: showdown uses only the top two teams', async () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const people = ids.map((id, index) => ({
    id, name: `Player ${index + 1}`, slot: index,
    team: `t${(index % 3) + 1}`, isBot: id !== 'p1', difficulty: id === 'p1' ? null : 'normal',
  }));
  const teams = [1, 2, 3].map((n) => ({
    id: `t${n}`, name: `Team ${n}`, colorIndex: n - 1,
    members: people.filter((p) => p.team === `t${n}`).map((p) => p.id),
  }));
  const catalog = [
    { id: 'race', title: 'Race', modes: ['teams'], players: { min: 2, max: 8 } },
    { id: 'brawl', title: 'Brawl', modes: ['teams'], players: { min: 2, max: 8 } },
  ];
  const showdownSteps = [];
  const run = createOlympiadRun({
    state: createOlympiad({ type: 'teams', rounds: 1, participants: people, teams, seed: 4 }),
    catalog, participants: people, teams,
    playMatch: async (step) => {
      if (step.type === 'showdown-match') {
        showdownSteps.push(step);
        const winner = showdownSteps.length === 1 ? 't3' : 't2';
        const loser = winner === 't3' ? 't2' : 't3';
        return { teamRanking: [[winner], [loser]] };
      }
      return { teamRanking: [['t2'], ['t3'], ['t1']] };
    },
  });
  const state = await run.run();
  assert.equal(showdownSteps.length, 2);
  for (const step of showdownSteps) {
    assert.deepEqual(step.teams.map((team) => team.id), ['t2', 't3']);
    assert.deepEqual(step.participants.map((p) => p.id).sort(), ['p2', 'p3', 'p5', 'p6']);
    assert.equal(step.mode, 'teams');
  }
  assert.deepEqual(finalStandings(state), ['t2', 't3', 't1']);
  assert.deepEqual(showdownParticipants(state, people, teams).teams.map((t) => t.id), ['t2', 't3']);
  assert.ok(['race', 'brawl'].includes(showdownGameId(state, catalog, people, teams)));
  assert.equal(showdownWinner(state, { teamRanking: [['t3']] }, teams), 't3');
});

test('showdownGameId picks only duel games for solo and fits the players', async () => {
  const ids = ['p1', 'p2', 'p3'];
  let state = createOlympiad({ rounds: 1, participants: ids, seed: 2 });
  state = { ...state, current: 1 };
  const catalog = [
    { id: 'wide', title: 'Wide', modes: ['ffa'], players: { min: 4, max: 8 }, showdown: true },
    { id: 'duel', title: 'Duel', modes: ['ffa'], players: { min: 2, max: 2 }, showdown: true },
    { id: 'plain', title: 'Plain', modes: ['ffa'], players: { min: 2, max: 8 }, showdown: false },
  ];
  assert.equal(showdownGameId(state, catalog, players(ids)), 'duel');
  assert.equal(planNextRound(state, catalog).type, 'done');
});

test('startOlympiad drives scenes through goto and returns to the lobby', async () => {
  const fakeGame = (id) => ({
    id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
    roundSeconds: 60, showdown: false, settings: [],
  });
  const games = ['alpha', 'beta'].map((id) => ({
    id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
    load: async () => ({ default: fakeGame(id) }),
  }));
  let lobby = createLobbyState(games);
  lobby = updateOlympiad({ ...lobby, view: 'olympiad' }, {
    type: 'solo', gameChoice: 'random', rounds: 5, showdown: false,
  });
  lobby.olympiad.rounds = 2;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['local-player']);
  const scenes = [];
  const matchParams = [];
  let finalKind = null;
  let doneState = null;
  const started = await startOlympiad({
    lobby,
    humans: [{ id: 'local-player', name: 'You' }],
    games,
    seed: 11,
    myId: 'local-player',
    onDone: (state) => { doneState = state; },
    goto: (name, params) => {
      scenes.push(name);
      if (name === 'match') {
        matchParams.push(params);
        const ids = params.participants.map((p) => p.id);
        params.onDone({ ranking: ids.map((id) => [id]) });
      } else if (name === 'standings') {
        if (params.kind === 'final') finalKind = params.kind;
        params.onDone();
      } else if (name !== 'lobby') {
        params.onDone();
      }
    },
  });
  assert.equal(started, true);
  assert.deepEqual(scenes, ['match', 'standings', 'match', 'standings', 'lobby']);
  // Every Olympiad match carries the flag that skips the results card.
  assert.equal(matchParams.length, 2);
  for (const params of matchParams) {
    assert.equal(params.olympiad, true);
    assert.equal(params.skipResults, true);
  }
  assert.equal(finalKind, 'final');
  assert.equal(doneState.current, 2);
  assert.equal(doneState.played.length, 2);
});

test('startOlympiad forwards lobby filters to the run', async () => {
  const specs = [
    ['alpha', 'simple', '2d'],
    ['beta', 'skill', '3d'],
    ['gamma', 'skill', '2d'],
    ['delta', 'simple', '3d'],
  ];
  const games = specs.map(([id, kind, dimension]) => ({
    id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
    kind, dimension, roundSeconds: 60, showdown: false, settings: [],
    load: async () => ({
      default: {
        id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
        kind, dimension, roundSeconds: 60, showdown: false, settings: [],
      },
    }),
  }));
  let lobby = createLobbyState(games);
  lobby = updateOlympiad({ ...lobby, view: 'olympiad' }, {
    type: 'solo',
    gameChoice: 'random',
    rounds: 5,
    showdown: false,
    filters: { dimension: '3d', kind: 'skill' },
  });
  lobby.olympiad.rounds = 2;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['local-player']);
  const playedGames = [];
  let doneState = null;
  const started = await startOlympiad({
    lobby,
    humans: [{ id: 'local-player', name: 'You' }],
    games,
    seed: 11,
    myId: 'local-player',
    onDone: (state) => { doneState = state; },
    goto: (name, params) => {
      if (name === 'match') {
        playedGames.push(params.gameId);
        const ids = params.participants.map((p) => p.id);
        params.onDone({ ranking: ids.map((id) => [id]) });
      } else if (name === 'standings') {
        params.onDone();
      }
    },
  });
  assert.equal(started, true);
  assert.deepEqual(playedGames, ['beta', 'beta']);
  assert.deepEqual(doneState.played, ['beta', 'beta']);
  assert.deepEqual(doneState.settings.filters, { dimension: '3d', kind: 'skill' });
});

/**
 * Build a fake online room for startOlympiad: shared app state in
 * memory, message handlers recorded so tests can deliver votes.
 * @returns {object} The fake room, with its handler and shared-state accessors.
 */
function fakeOnlineRoom() {
  const handlers = new Map();
  let shared = null;
  const sharedHandle = {
    get: () => shared,
    set: (value) => { shared = value; },
    onChange: () => () => {},
  };
  return {
    hostId: 'local-player',
    players: [{ id: 'local-player' }, { id: 'other' }],
    sharedState: () => sharedHandle,
    on: (type, fn) => {
      handlers.set(type, fn);
      return () => { handlers.delete(type); };
    },
    send: () => {},
    sendToHost: () => {},
    handler: (type) => handlers.get(type),
    sharedNow: () => shared,
  };
}

/**
 * Start a one-round online vote Olympiad with a fake room and goto fake.
 * @returns {object} The room, captured scenes/params and the run promise.
 */
function startOnlineVoteOlympiad() {
  const fakeGame = (id) => ({
    id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
    roundSeconds: 60, showdown: false, settings: [],
  });
  const games = ['alpha', 'beta', 'gamma'].map((id) => ({
    id, title: id, tagline: 'Fake.', modes: ['ffa'], players: { min: 2, max: 8 },
    load: async () => ({ default: fakeGame(id) }),
  }));
  let lobby = createLobbyState(games);
  lobby = updateOlympiad({ ...lobby, view: 'olympiad' }, {
    type: 'solo', gameChoice: 'vote', rounds: 5, showdown: false,
  });
  lobby.olympiad.rounds = 1;
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['local-player', 'other']);
  const room = fakeOnlineRoom();
  const seen = { vote: null, matches: [] };
  const promise = startOlympiad({
    lobby,
    humans: [{ id: 'local-player', name: 'You' }, { id: 'other', name: 'Other' }],
    games,
    seed: 11,
    myId: 'local-player',
    room,
    clock: { hostNow: () => 1000 },
    goto: (name, params) => {
      if (name === 'vote') {
        seen.vote = params;
      } else if (name === 'match') {
        seen.matches.push(params);
        const ids = params.participants.map((p) => p.id);
        params.onDone({ ranking: ids.map((id) => [id]) });
      } else if (name === 'standings') {
        params.onDone();
      }
    },
  });
  return { room, seen, promise };
}

/**
 * Let queued microtasks (the fake catalog loads and run driver) settle.
 * @returns {Promise<void>} Resolves when the flush loop ends.
 */
async function flushMicrotasks() {
  for (let i = 0; i < 60; i += 1) await Promise.resolve();
}

test('online Olympiad vote ends early once every human voted', async () => {
  const { room, seen, promise } = startOnlineVoteOlympiad();
  await flushMicrotasks();
  assert.ok(seen.vote, 'vote scene shown');
  assert.equal(seen.matches.length, 0);
  const choice = seen.vote.options[0].id;
  seen.vote.onVote(choice);
  await flushMicrotasks();
  assert.equal(seen.matches.length, 0, 'still waiting for the other human');
  const stepId = room.sharedNow()?.olympiad?.stepId;
  room.handler('olympiadVote')(
    { playerId: 'other', gameId: choice, stepId },
    { id: 'other' },
  );
  await flushMicrotasks();
  assert.equal(seen.matches.length, 1, 'match starts without waiting out the vote');
  assert.equal(seen.matches[0].olympiad, true);
  assert.equal(seen.matches[0].skipResults, true);
  assert.equal(await promise, true);
});

test('online Olympiad vote falls back after 8 seconds when a human abstains', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { seen, promise } = startOnlineVoteOlympiad();
    await flushMicrotasks();
    assert.ok(seen.vote, 'vote scene shown');
    seen.vote.onVote(seen.vote.options[0].id);
    await flushMicrotasks();
    t.mock.timers.tick(7999);
    await flushMicrotasks();
    assert.equal(seen.matches.length, 0, 'vote still open just before 8 s');
    t.mock.timers.tick(1);
    await flushMicrotasks();
    assert.equal(seen.matches.length, 1, 'vote resolved by the 8 s fallback');
    assert.equal(seen.matches[0].olympiad, true);
    assert.equal(await promise, true);
  } finally {
    t.mock.timers.reset();
  }
});

test('solo olympiad shortcut parses autoplay and stage flags', () => {
  assert.deepEqual(soloOlympiadShortcut('#solo-olympiad'), { autoplay: false, stage: null });
  assert.deepEqual(
    soloOlympiadShortcut('#solo-olympiad&autoplay=1'),
    { autoplay: true, stage: null },
  );
  assert.deepEqual(
    soloOlympiadShortcut('solo-olympiad&autoplay=1&stage=final'),
    { autoplay: true, stage: 'final' },
  );
  assert.equal(soloOlympiadShortcut('#solo-start=golf'), null);
  assert.equal(soloOlympiadShortcut('#solo-olympiad-extra'), null);
  assert.equal(soloOlympiadShortcut(42), null);
});

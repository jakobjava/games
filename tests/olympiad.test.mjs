import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeParticipants,
  applyRound,
  applyShowdownGame,
  createOlympiad,
  eligibleGames,
  finalStandings,
  isFinished,
  isRegularDone,
  nextGame,
  removeParticipant,
  resolveVote,
  roundMultiplier,
  roundPoints,
  startShowdown,
} from '../src/olympiad/olympiad.js';

function playerIds(count) {
  const ids = [];
  for (let i = 1; i <= count; i++) {
    ids.push(`p${i}`);
  }
  return ids;
}

function catalogGame(id, modes, min, max, showdown = false, kind, dimension) {
  const game = { id, modes, players: { min, max }, showdown };
  if (kind !== undefined) game.kind = kind;
  if (dimension !== undefined) game.dimension = dimension;
  return game;
}

const filterCatalog = [
  catalogGame('s2', ['ffa'], 1, 8, false, 'simple', '2d'),
  catalogGame('s3', ['ffa'], 1, 8, false, 'simple', '3d'),
  catalogGame('k2', ['ffa'], 1, 8, false, 'skill', '2d'),
  catalogGame('k3', ['ffa'], 1, 8, false, 'skill', '3d'),
  catalogGame('tk3', ['teams'], 1, 8, false, 'skill', '3d'),
];

function singleRanking(ids) {
  return ids.map((id) => [id]);
}

function withCurrent(state, current) {
  return { ...state, current };
}

function assertJsonSafe(state) {
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
}

const catalog = [
  catalogGame('brawl', ['ffa', 'teams'], 2, 8),
  catalogGame('stack', ['ffa'], 2, 8),
  catalogGame('race', ['teams'], 2, 8),
  catalogGame('big', ['ffa', 'teams'], 6, 8),
  catalogGame('tiny', ['ffa', 'teams'], 1, 4),
];

test('createOlympiad returns the documented initial state', () => {
  const state = createOlympiad({ participants: playerIds(4), seed: 42 });
  assert.equal(state.type, 'solo');
  assert.equal(state.rounds, 8);
  assert.equal(state.current, 0);
  assert.deepEqual(state.played, []);
  assert.deepEqual(state.totals, { p1: 0, p2: 0, p3: 0, p4: 0 });
  assert.deepEqual(state.teamTotals, {});
  assert.deepEqual(state.history, []);
  assert.equal(state.showdown, null);
  assert.equal(state.settings.gameChoice, 'random');
  assert.equal(state.settings.showdown, true);
  assert.equal(state.settings.seed, 42);
  assert.deepEqual(state.settings.participants, ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(state.settings.left, []);
  assertJsonSafe(state);
});

test('createOlympiad with pick uses the picked games as the rounds', () => {
  const state = createOlympiad({
    gameChoice: 'pick',
    rounds: 99,
    pickedGames: ['brawl', 'stack', 'brawl'],
    participants: playerIds(2),
    seed: 1,
  });
  assert.equal(state.rounds, 3);
  assert.deepEqual(state.settings.pickedGames, ['brawl', 'stack', 'brawl']);
});

test('createOlympiad derives teams from participant objects', () => {
  const state = createOlympiad({
    type: 'teams',
    rounds: 5,
    participants: [
      { id: 'p1', team: 't1' },
      { id: 'p2', team: 't1' },
      { id: 'p3', team: 't2' },
      { id: 'p4', team: 't2' },
    ],
    seed: 2,
  });
  assert.deepEqual(state.settings.participants, ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(state.settings.teams, [
    { id: 't1', members: ['p1', 'p2'] },
    { id: 't2', members: ['p3', 'p4'] },
  ]);
  assert.deepEqual(state.teamTotals, { t1: 0, t2: 0 });
});

test('createOlympiad derives participants from a teams map', () => {
  const state = createOlympiad({
    type: 'teams',
    rounds: 5,
    teams: { t1: ['p1', 'p2'], t2: ['p3', 'p4'] },
    seed: 3,
  });
  assert.deepEqual(state.settings.participants, ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(state.teamTotals, { t1: 0, t2: 0 });
  assertJsonSafe(state);
});

test('eligibleGames filters by mode and participant count', () => {
  const solo4 = createOlympiad({ participants: playerIds(4), seed: 1 });
  assert.deepEqual(eligibleGames(solo4, catalog).map((game) => game.id), ['brawl', 'stack', 'tiny']);

  const solo8 = createOlympiad({ participants: playerIds(8), seed: 1 });
  assert.deepEqual(eligibleGames(solo8, catalog).map((game) => game.id), ['brawl', 'stack', 'big']);

  const teams4 = createOlympiad({ type: 'teams', participants: playerIds(4), seed: 1 });
  assert.deepEqual(eligibleGames(teams4, catalog).map((game) => game.id), ['brawl', 'race', 'tiny']);
});

test('eligibleGames avoids repeats until every eligible game was played', () => {
  const base = createOlympiad({ participants: playerIds(4), seed: 1 });
  const partly = { ...base, played: ['brawl'] };
  assert.deepEqual(eligibleGames(partly, catalog).map((game) => game.id), ['stack', 'tiny']);

  const exhausted = { ...base, played: ['brawl', 'stack', 'tiny'] };
  assert.deepEqual(eligibleGames(exhausted, catalog).map((game) => game.id), ['brawl', 'stack', 'tiny']);
  assert.deepEqual(base.played, []);
});

test('createOlympiad stores normalized dimension and kind filters', () => {
  const plain = createOlympiad({ participants: playerIds(4), seed: 1 });
  assert.deepEqual(plain.settings.filters, { dimension: 'both', kind: 'both' });

  const filtered = createOlympiad({
    participants: playerIds(4),
    filters: { dimension: '3d', kind: 'skill' },
    seed: 1,
  });
  assert.deepEqual(filtered.settings.filters, { dimension: '3d', kind: 'skill' });

  const partial = createOlympiad({
    participants: playerIds(4),
    filters: { dimension: '2d', kind: 'arcade' },
    seed: 1,
  });
  assert.deepEqual(partial.settings.filters, { dimension: '2d', kind: 'both' });

  const ids = playerIds(4);
  const after = applyRound(filtered, 'k3', { ranking: singleRanking(ids) }, ids);
  assert.deepEqual(after.settings.filters, { dimension: '3d', kind: 'skill' });
  assertJsonSafe(after);
});

test('eligibleGames applies dimension and kind filters', () => {
  const both = createOlympiad({ participants: playerIds(4), seed: 1 });
  assert.deepEqual(
    eligibleGames(both, filterCatalog).map((game) => game.id),
    ['s2', 's3', 'k2', 'k3'],
  );

  const dimensionOnly = createOlympiad({
    participants: playerIds(4), filters: { dimension: '3d' }, seed: 1,
  });
  assert.deepEqual(
    eligibleGames(dimensionOnly, filterCatalog).map((game) => game.id),
    ['s3', 'k3'],
  );

  const kindOnly = createOlympiad({
    participants: playerIds(4), filters: { kind: 'skill' }, seed: 1,
  });
  assert.deepEqual(
    eligibleGames(kindOnly, filterCatalog).map((game) => game.id),
    ['k2', 'k3'],
  );

  const bothFilters = createOlympiad({
    participants: playerIds(4), filters: { dimension: '3d', kind: 'skill' }, seed: 1,
  });
  assert.deepEqual(
    eligibleGames(bothFilters, filterCatalog).map((game) => game.id),
    ['k3'],
  );

  const manual = {
    ...both,
    settings: { ...both.settings, filters: { dimension: '2d', kind: 'simple' } },
  };
  assert.deepEqual(eligibleGames(manual, filterCatalog).map((game) => game.id), ['s2']);
  assert.deepEqual(eligibleGames(bothFilters, [filterCatalog[0]]), []);
});

test('random draw alternates kind and dimension where possible', () => {
  const ids = playerIds(4);
  function playKinds(catalog, rounds, seed) {
    let state = createOlympiad({ rounds, participants: ids, seed });
    const drawn = [];
    for (let round = 0; round < rounds; round++) {
      const gameId = nextGame(state, catalog);
      drawn.push(gameId);
      state = applyRound(state, gameId, { ranking: singleRanking(ids) }, ids);
    }
    return drawn;
  }

  const kindCatalog = [
    catalogGame('s1', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('s2', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('k1', ['ffa'], 1, 8, false, 'skill', '2d'),
    catalogGame('k2', ['ffa'], 1, 8, false, 'skill', '2d'),
  ];
  const kindById = new Map(kindCatalog.map((game) => [game.id, game.kind]));
  for (const seed of [1, 7, 42]) {
    const drawn = playKinds(kindCatalog, 8, seed);
    const kinds = drawn.map((id) => kindById.get(id));
    for (let index = 1; index < kinds.length; index++) {
      assert.notEqual(kinds[index], kinds[index - 1]);
    }
  }

  const dimensionCatalog = [
    catalogGame('d1', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('d2', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('t1', ['ffa'], 1, 8, false, 'simple', '3d'),
    catalogGame('t2', ['ffa'], 1, 8, false, 'simple', '3d'),
  ];
  const dimensionById = new Map(dimensionCatalog.map((game) => [game.id, game.dimension]));
  for (const seed of [2, 11, 42]) {
    const drawn = playKinds(dimensionCatalog, 8, seed);
    const dimensions = drawn.map((id) => dimensionById.get(id));
    for (let index = 1; index < dimensions.length; index++) {
      assert.notEqual(dimensions[index], dimensions[index - 1]);
    }
  }
});

test('random draw prefers games unlike the last one, and copes with one kind', () => {
  const comboCatalog = [
    catalogGame('s2', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('s2b', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('s3', ['ffa'], 1, 8, false, 'simple', '3d'),
    catalogGame('k2', ['ffa'], 1, 8, false, 'skill', '2d'),
    catalogGame('k3', ['ffa'], 1, 8, false, 'skill', '3d'),
  ];
  for (const seed of [1, 2, 3, 42, 99]) {
    const base = createOlympiad({ rounds: 8, participants: playerIds(4), seed });
    const afterSimple2d = { ...base, played: ['s2'], current: 1 };
    assert.equal(nextGame(afterSimple2d, comboCatalog), 'k3');

    const withoutOpposite = comboCatalog.filter((game) => game.id !== 'k3');
    assert.ok(['s3', 'k2'].includes(nextGame(afterSimple2d, withoutOpposite)));
  }

  const oneKindCatalog = [
    catalogGame('only1', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('only2', ['ffa'], 1, 8, false, 'simple', '3d'),
    catalogGame('only3', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('only4', ['ffa'], 1, 8, false, 'simple', '3d'),
  ];
  const ids = playerIds(4);
  let state = createOlympiad({ rounds: 4, participants: ids, seed: 5 });
  const drawn = [];
  for (let round = 0; round < 4; round++) {
    const gameId = nextGame(state, oneKindCatalog);
    assert.ok(oneKindCatalog.some((game) => game.id === gameId));
    drawn.push(gameId);
    state = applyRound(state, gameId, { ranking: singleRanking(ids) }, ids);
  }
  assert.equal(new Set(drawn).size, 4);
});

test('vote offers a mix of kinds and dimensions where possible', () => {
  const mixedCatalog = [
    ...filterCatalog.slice(0, 4),
    catalogGame('s2b', ['ffa'], 1, 8, false, 'simple', '2d'),
    catalogGame('k3b', ['ffa'], 1, 8, false, 'skill', '3d'),
  ];
  const byId = new Map(mixedCatalog.map((game) => [game.id, game]));
  for (let seed = 1; seed <= 10; seed++) {
    const state = createOlympiad({
      gameChoice: 'vote', rounds: 8, participants: playerIds(4), seed,
    });
    const offer = nextGame(state, mixedCatalog).vote;
    assert.equal(offer.length, 3);
    assert.equal(new Set(offer.map((id) => byId.get(id).kind)).size, 2);
    assert.equal(new Set(offer.map((id) => byId.get(id).dimension)).size, 2);
  }

  const twoDimensional = createOlympiad({
    gameChoice: 'vote',
    rounds: 8,
    participants: playerIds(4),
    filters: { dimension: '2d' },
    seed: 4,
  });
  const offer = nextGame(twoDimensional, mixedCatalog).vote;
  assert.ok(offer.every((id) => byId.get(id).dimension === '2d'));
  assert.equal(new Set(offer.map((id) => byId.get(id).kind)).size, 2);
});

test('nextGame with pick returns the picked games in order, repeats included', () => {
  let state = createOlympiad({
    gameChoice: 'pick',
    pickedGames: ['brawl', 'stack', 'brawl'],
    participants: playerIds(4),
    seed: 1,
  });
  const ids = playerIds(4);
  assert.equal(nextGame(state, catalog), 'brawl');
  state = applyRound(state, 'brawl', { ranking: singleRanking(ids) }, ids);
  assert.equal(nextGame(state, catalog), 'stack');
  state = applyRound(state, 'stack', { ranking: singleRanking(ids) }, ids);
  assert.equal(nextGame(state, catalog), 'brawl');
});

test('nextGame with random is seeded and draws without repeats per cycle', () => {
  const randomCatalog = [
    catalogGame('brawl', ['ffa'], 2, 8),
    catalogGame('stack', ['ffa'], 2, 8),
    catalogGame('race', ['ffa'], 2, 8),
    catalogGame('hop', ['ffa'], 2, 8),
  ];
  function playRun() {
    let state = createOlympiad({ rounds: 4, participants: playerIds(4), seed: 42 });
    const ids = playerIds(4);
    const drawn = [];
    for (let round = 0; round < 4; round++) {
      const gameId = nextGame(state, randomCatalog);
      drawn.push(gameId);
      state = applyRound(state, gameId, { ranking: singleRanking(ids) }, ids);
    }
    return { drawn, played: state.played };
  }
  const first = playRun();
  const second = playRun();
  assert.deepEqual(first.drawn, second.drawn);
  assert.deepEqual(first.played, first.drawn);
  assert.equal(new Set(first.drawn).size, 4);
});

test('nextGame with vote offers three eligible games', () => {
  const state = createOlympiad({ gameChoice: 'vote', rounds: 8, participants: playerIds(8), seed: 9 });
  const offer = nextGame(state, catalog);
  assert.deepEqual(Object.keys(offer), ['vote']);
  assert.equal(offer.vote.length, 3);
  assert.equal(new Set(offer.vote).size, 3);
  for (const id of offer.vote) {
    assert.ok(['brawl', 'stack', 'big'].includes(id));
  }
  assert.deepEqual(nextGame(state, catalog), offer);
});

test('resolveVote returns the most voted game in list, map and tally forms', () => {
  const state = createOlympiad({ gameChoice: 'vote', participants: playerIds(4), seed: 5 });
  assert.equal(resolveVote(state, ['stack', 'brawl', 'stack']), 'stack');
  assert.equal(resolveVote(state, { p1: 'brawl', p2: 'brawl', p3: 'stack' }), 'brawl');
  assert.equal(resolveVote(state, { brawl: 1, stack: 3 }), 'stack');
  assert.equal(resolveVote(state, {}), null);
  assert.equal(resolveVote(state, []), null);
});

test('resolveVote breaks ties with the seeded rng', () => {
  const state = createOlympiad({ gameChoice: 'vote', participants: playerIds(4), seed: 5 });
  const votes = { p1: 'brawl', p2: 'stack' };
  const winner = resolveVote(state, votes);
  assert.ok(winner === 'brawl' || winner === 'stack');
  assert.equal(resolveVote(state, votes), winner);
});

test('roundPoints with 8 solo players gives 80 down to 10', () => {
  const ids = playerIds(8);
  const state = createOlympiad({ participants: ids, seed: 1 });
  const points = roundPoints(state, { ranking: singleRanking(ids) }, ids);
  assert.deepEqual(points, { p1: 80, p2: 70, p3: 60, p4: 50, p5: 40, p6: 30, p7: 20, p8: 10 });
});

test('roundPoints gives a tied group the points of its place', () => {
  const ids = playerIds(4);
  const state = createOlympiad({ participants: ids, seed: 1 });
  const points = roundPoints(state, { ranking: [['p1', 'p2'], ['p3'], ['p4']] }, ids);
  assert.deepEqual(points, { p1: 40, p2: 40, p3: 30, p4: 20 });
});

test('roundPoints caps bonus at 20 and clamps it at 0', () => {
  const ids = playerIds(4);
  const state = createOlympiad({ participants: ids, seed: 1 });
  const results = { ranking: singleRanking(ids), bonus: { p1: 25, p2: 20, p3: -5, p4: 7 } };
  assert.deepEqual(roundPoints(state, results, ids), { p1: 60, p2: 50, p3: 20, p4: 17 });
});

test('multipliers apply in the last third and double the last round', () => {
  const standard = createOlympiad({ rounds: 8, participants: playerIds(8), seed: 1 });
  assert.equal(roundMultiplier(withCurrent(standard, 4)), 1);
  assert.equal(roundMultiplier(withCurrent(standard, 5)), 1.5);
  assert.equal(roundMultiplier(withCurrent(standard, 6)), 1.5);
  assert.equal(roundMultiplier(withCurrent(standard, 7)), 2);

  const short = createOlympiad({ rounds: 5, participants: playerIds(8), seed: 1 });
  assert.equal(roundMultiplier(withCurrent(short, 2)), 1);
  assert.equal(roundMultiplier(withCurrent(short, 3)), 1.5);
  assert.equal(roundMultiplier(withCurrent(short, 4)), 2);

  const ids = playerIds(8);
  const results = { ranking: singleRanking(ids) };
  assert.equal(roundPoints(withCurrent(standard, 5), results, ids).p1, 120);
  assert.equal(roundPoints(withCurrent(standard, 5), results, ids).p8, 15);
  assert.equal(roundPoints(withCurrent(standard, 7), results, ids).p1, 160);
});

test('roundPoints applies the multiplier to base plus capped bonus', () => {
  const ids = playerIds(8);
  const standard = createOlympiad({ rounds: 8, participants: ids, seed: 1 });
  const results = { ranking: singleRanking(ids), bonus: { p1: 10 } };
  assert.equal(roundPoints(withCurrent(standard, 7), results, ids).p1, 180);
});

test('roundPoints with 2 teams of 4 gives 80 and 40', () => {
  const ids = playerIds(8);
  const state = createOlympiad({
    type: 'teams',
    participants: ids,
    teams: [
      { id: 't1', members: ids.slice(0, 4) },
      { id: 't2', members: ids.slice(4) },
    ],
    seed: 1,
  });
  const points = roundPoints(state, { teamRanking: [['t1'], ['t2']] }, ids);
  assert.deepEqual(points, { p1: 80, p2: 80, p3: 80, p4: 80, p5: 40, p6: 40, p7: 40, p8: 40 });
});

test('roundPoints rounds team points and handles tied teams', () => {
  const ids = playerIds(8);
  const threeTeams = createOlympiad({
    type: 'teams',
    participants: ids,
    teams: [
      { id: 't1', members: ['p1', 'p2', 'p3'] },
      { id: 't2', members: ['p4', 'p5', 'p6'] },
      { id: 't3', members: ['p7', 'p8'] },
    ],
    seed: 1,
  });
  const points = roundPoints(threeTeams, { teamRanking: [['t1'], ['t2'], ['t3']] }, ids);
  assert.equal(points.p1, 80);
  assert.equal(points.p4, 53);
  assert.equal(points.p7, 27);

  const tied = roundPoints(threeTeams, { teamRanking: [['t1', 't2'], ['t3']] }, ids);
  assert.equal(tied.p1, 80);
  assert.equal(tied.p4, 80);
  assert.equal(tied.p7, 40);
});

test('applyRound updates totals, history, played and current without mutating', () => {
  const ids = playerIds(4);
  const state = createOlympiad({ rounds: 5, participants: ids, seed: 1 });
  const before = JSON.stringify(state);
  const results = {
    ranking: [['p2'], ['p1'], ['p3'], ['p4']],
    bonus: { p2: 5 },
    highlights: ['Nice run.'],
  };
  const next = applyRound(state, 'brawl', results, ids);
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(next, state);
  assert.deepEqual(next.totals, { p1: 30, p2: 45, p3: 20, p4: 10 });
  assert.deepEqual(next.played, ['brawl']);
  assert.equal(next.current, 1);
  assert.deepEqual(next.history, [
    {
      gameId: 'brawl',
      points: { p1: 30, p2: 45, p3: 20, p4: 10 },
      highlights: ['Nice run.'],
      ranking: [['p2'], ['p1'], ['p3'], ['p4']],
    },
  ]);
  assert.equal(isRegularDone(next), false);
  assertJsonSafe(next);
});

test('applyRound sums team points into team totals', () => {
  const ids = playerIds(8);
  let state = createOlympiad({
    type: 'teams',
    participants: ids,
    teams: [
      { id: 't1', members: ids.slice(0, 4) },
      { id: 't2', members: ids.slice(4) },
    ],
    seed: 1,
  });
  state = applyRound(state, 'race', { teamRanking: [['t1'], ['t2']] }, ids);
  assert.deepEqual(state.teamTotals, { t1: 320, t2: 160 });
  assert.equal(state.totals.p1, 80);
  assert.equal(state.totals.p8, 40);
});

test('a full 5-round solo run ends with the showdown champion first', () => {
  const ids = playerIds(4);
  const gameCatalog = [
    catalogGame('brawl', ['ffa'], 2, 8),
    catalogGame('stack', ['ffa'], 2, 8),
    catalogGame('race', ['ffa'], 2, 8),
    catalogGame('hop', ['ffa'], 2, 8),
  ];
  let state = createOlympiad({ rounds: 5, participants: ids, seed: 7 });
  const winners = ['p1', 'p1', 'p2', 'p1', 'p2'];
  for (const winner of winners) {
    const ranking = [[winner], ...ids.filter((id) => id !== winner).map((id) => [id])];
    const gameId = nextGame(state, gameCatalog);
    assert.equal(typeof gameId, 'string');
    state = applyRound(state, gameId, { ranking }, ids);
  }
  assert.equal(state.current, 5);
  assert.equal(isRegularDone(state), true);
  assert.equal(isFinished(state), false);
  assert.deepEqual(state.totals, { p1: 230, p2: 225, p3: 130, p4: 65 });

  state = startShowdown(state);
  assert.deepEqual(state.showdown, { a: 'p1', b: 'p2', wins: { p1: 1, p2: 0 } });
  state = applyShowdownGame(state, 'p2');
  assert.deepEqual(state.showdown.wins, { p1: 1, p2: 1 });
  assert.equal(isFinished(state), false);
  state = applyShowdownGame(state, 'p2');
  assert.deepEqual(state.showdown.wins, { p1: 1, p2: 2 });
  assert.equal(isFinished(state), true);
  assert.deepEqual(finalStandings(state), ['p2', 'p1', 'p3', 'p4']);
  assertJsonSafe(state);
});

test('a teams run including the showdown crowns the winning team', () => {
  const ids = playerIds(8);
  const gameCatalog = [catalogGame('race', ['teams'], 2, 8), catalogGame('brawl', ['teams'], 2, 8)];
  let state = createOlympiad({
    type: 'teams',
    rounds: 3,
    participants: ids,
    teams: [
      { id: 't1', members: ids.slice(0, 4) },
      { id: 't2', members: ids.slice(4) },
    ],
    seed: 4,
  });
  for (let round = 0; round < 3; round++) {
    const gameId = nextGame(state, gameCatalog);
    state = applyRound(state, gameId, { teamRanking: [['t1'], ['t2']] }, ids);
  }
  assert.equal(isRegularDone(state), true);
  assert.deepEqual(state.teamTotals, { t1: 1280, t2: 640 });

  state = startShowdown(state);
  assert.deepEqual(state.showdown, { a: 't1', b: 't2', wins: { t1: 1, t2: 0 } });
  state = applyShowdownGame(state, 't2');
  state = applyShowdownGame(state, 't2');
  assert.equal(isFinished(state), true);
  assert.deepEqual(finalStandings(state), ['t2', 't1']);
  assertJsonSafe(state);
});

test('applyShowdownGame accepts side labels and can start the showdown', () => {
  const ids = playerIds(2);
  let state = createOlympiad({ rounds: 1, participants: ids, seed: 1 });
  state = applyRound(state, 'brawl', { ranking: singleRanking(ids) }, ids);
  state = applyShowdownGame(state, 'p2');
  assert.deepEqual(state.showdown, { a: 'p1', b: 'p2', wins: { p1: 1, p2: 1 } });
  state = applyShowdownGame(state, 'b');
  assert.equal(isFinished(state), true);
  assert.deepEqual(finalStandings(state), ['p2', 'p1']);
});

test('startShowdown does nothing before the regular rounds are done', () => {
  const state = createOlympiad({ rounds: 5, participants: playerIds(4), seed: 1 });
  const next = startShowdown(state);
  assert.equal(next.showdown, null);
  assert.equal(state.showdown, null);
  assert.notEqual(next, state);
});

test('with the showdown off, tied totals are broken by round wins', () => {
  const ids = playerIds(3);
  let state = createOlympiad({ rounds: 2, participants: ids, showdown: false, seed: 1 });
  state = applyRound(state, 'brawl', { ranking: [['p1', 'p2'], ['p3']] }, ids);
  state = applyRound(state, 'stack', { ranking: singleRanking(ids), bonus: { p2: 10 } }, ids);
  assert.deepEqual(state.totals, { p1: 90, p2: 90, p3: 40 });
  state = startShowdown(state);
  assert.equal(state.showdown, null);
  assert.equal(isFinished(state), true);
  assert.deepEqual(finalStandings(state), ['p1', 'p2', 'p3']);
});

test('a full vote round can be resolved and applied', () => {
  const ids = playerIds(4);
  let state = createOlympiad({ gameChoice: 'vote', rounds: 8, participants: ids, seed: 11 });
  const offer = nextGame(state, catalog);
  const winner = resolveVote(state, { p1: offer.vote[0], p2: offer.vote[0], p3: offer.vote[1] });
  assert.equal(winner, offer.vote[0]);
  state = applyRound(state, winner, { ranking: singleRanking(ids) }, ids);
  assert.deepEqual(state.played, [winner]);
  assert.equal(state.current, 1);
});

test('leaving mid-Olympiad keeps points and drops out of later rounds', () => {
  const ids = playerIds(8);
  let state = createOlympiad({ rounds: 8, participants: ids, seed: 1 });
  state = applyRound(state, 'brawl', { ranking: singleRanking(ids) }, ids);
  assert.equal(state.totals.p1, 80);
  const sizeCatalog = [
    catalogGame('full', ['ffa'], 8, 8),
    catalogGame('normal', ['ffa'], 1, 8),
  ];
  assert.deepEqual(eligibleGames(state, sizeCatalog).map((game) => game.id), ['full', 'normal']);

  const afterLeave = removeParticipant(state, 'p1');
  assert.equal(afterLeave.totals.p1, 80);
  assert.deepEqual(afterLeave.settings.left, ['p1']);
  assert.deepEqual(activeParticipants(afterLeave), ids.slice(1));
  assert.deepEqual(state.settings.left, []);
  assert.deepEqual(removeParticipant(afterLeave, 'p1').settings.left, ['p1']);
  assert.deepEqual(eligibleGames(afterLeave, sizeCatalog).map((game) => game.id), ['normal']);
  assert.ok(finalStandings(afterLeave).includes('p1'));

  const activeRound = applyRound(
    afterLeave,
    'stack',
    { ranking: singleRanking(ids.slice(1)) },
    ids.slice(1),
  );
  assert.equal(activeRound.totals.p1, 80);
  assert.equal(activeRound.totals.p2, 140);
  assertJsonSafe(activeRound);
});

test('a player who left is excluded from the showdown', () => {
  const ids = playerIds(4);
  let state = createOlympiad({ rounds: 1, participants: ids, seed: 1 });
  state = applyRound(state, 'brawl', { ranking: singleRanking(ids) }, ids);
  state = removeParticipant(state, 'p1');
  state = startShowdown(state);
  assert.deepEqual(state.showdown, { a: 'p2', b: 'p3', wins: { p2: 1, p3: 0 } });
});

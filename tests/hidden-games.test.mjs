import { test } from 'node:test';
import assert from 'node:assert/strict';
import { games as registryGames, hasDevFlag, visibleGames } from '../games/registry.js';
import {
  addPickedGame,
  createLobbyState,
  setQuickGame,
  setView,
  syncAssignments,
  updateOlympiad,
  validateStart,
} from '../src/lobby/state.js';
import {
  applyRound,
  createOlympiad,
  eligibleGames,
  nextGame,
  startShowdown,
} from '../src/olympiad/olympiad.js';
import { planNextRound, showdownGameId } from '../src/olympiad/run-data.js';

const VISIBLE = {
  id: 'visible-game',
  title: 'Visible Game',
  tagline: 'Shown to everyone.',
  modes: ['ffa', 'teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 60,
  kind: 'simple',
  dimension: '2d',
  settings: [],
};
const HIDDEN = {
  ...VISIBLE,
  id: 'hidden-game',
  title: 'Hidden Game',
  tagline: 'Not shown yet.',
  dimension: '3d',
  kind: 'skill',
  hidden: true,
};
const FAKE_GAMES = [HIDDEN, VISIBLE];

/**
 * Make a fake Olympiad catalog entry.
 * @param {string} id - The game id.
 * @param {object} [extra] - Extra metadata such as hidden or showdown.
 * @returns {object} The catalog entry.
 */
function catalogGame(id, extra = {}) {
  return {
    id,
    modes: ['ffa'],
    players: { min: 1, max: 8 },
    kind: 'simple',
    dimension: '2d',
    ...extra,
  };
}

const CATALOG = [
  catalogGame('hidden-one', { hidden: true, kind: 'skill', dimension: '3d' }),
  catalogGame('alpha'),
  catalogGame('beta', { kind: 'skill' }),
  catalogGame('gamma', { dimension: '3d' }),
];

test('hidden registry games are left out, and listed again with dev on', () => {
  const hiddenIds = registryGames.filter((game) => game.hidden).map((game) => game.id);
  const visibleIds = visibleGames(registryGames).map((game) => game.id);
  const devIds = visibleGames(registryGames, { dev: true }).map((game) => game.id);
  for (const id of hiddenIds) {
    assert.ok(!visibleIds.includes(id));
    assert.ok(devIds.includes(id));
  }
  assert.equal(visibleIds.length, registryGames.length - hiddenIds.length);
  assert.equal(devIds.length, registryGames.length);
  assert.deepEqual(
    visibleGames(FAKE_GAMES).map((game) => game.id),
    ['visible-game'],
  );
  assert.deepEqual(
    visibleGames(FAKE_GAMES, { dev: true }).map((game) => game.id),
    ['hidden-game', 'visible-game'],
  );
});

test('hasDevFlag reads dev=1 from the search string or the hash', () => {
  assert.equal(hasDevFlag('?dev=1', ''), true);
  assert.equal(hasDevFlag('', '#room-code&dev=1'), true);
  assert.equal(hasDevFlag('?x=1', '#room-code'), false);
  assert.equal(hasDevFlag('?dev=0', ''), false);
  assert.equal(hasDevFlag(), false);
});

test('a fresh lobby never defaults to a hidden game', () => {
  assert.equal(createLobbyState(FAKE_GAMES).quick.gameId, 'visible-game');
  assert.equal(
    createLobbyState(visibleGames(FAKE_GAMES)).quick.gameId,
    'visible-game',
  );
  const lobby = createLobbyState(visibleGames(FAKE_GAMES));
  assert.equal(
    setQuickGame(lobby, visibleGames(FAKE_GAMES), 'hidden-game').quick.gameId,
    'visible-game',
  );
  assert.equal(
    setQuickGame(lobby, visibleGames(FAKE_GAMES, { dev: true }), 'hidden-game').quick.gameId,
    'hidden-game',
  );
});

test('start validation rejects a hidden quick game and hidden picks', () => {
  const humans = [{ id: 'p1', name: 'Ann' }];
  const lobby = syncAssignments(createLobbyState(visibleGames(FAKE_GAMES)), ['p1']);
  const hiddenQuick = { ...lobby, quick: { ...lobby.quick, gameId: 'hidden-game' } };
  assert.equal(
    validateStart(hiddenQuick, humans, visibleGames(FAKE_GAMES)),
    'Pick a game first.',
  );

  let olympiad = setView(lobby, 'olympiad');
  olympiad = updateOlympiad(olympiad, { gameChoice: 'pick', pickedGames: ['hidden-game'] });
  assert.equal(
    validateStart(olympiad, humans, FAKE_GAMES),
    'One of the picked games is not available yet.',
  );

  olympiad = updateOlympiad(olympiad, {
    gameChoice: 'random',
    filters: { dimension: '3d', kind: 'skill' },
  });
  assert.equal(
    validateStart(olympiad, humans, FAKE_GAMES),
    'No 3D skill games match these filters. Loosen the filters to start.',
  );
});

test('hidden games cannot be added to the Olympiad pick list', () => {
  const lobby = createLobbyState(FAKE_GAMES);
  assert.deepEqual(addPickedGame(lobby, FAKE_GAMES, 'hidden-game').olympiad.pickedGames, []);
  assert.deepEqual(
    addPickedGame(lobby, FAKE_GAMES, 'visible-game').olympiad.pickedGames,
    ['visible-game'],
  );
});

test('hidden games are not drawn at random or offered in votes', () => {
  const participants = ['p1', 'p2', 'p3', 'p4'];
  for (let seed = 1; seed <= 5; seed++) {
    const random = createOlympiad({ participants, seed });
    assert.ok(!eligibleGames(random, CATALOG).some((game) => game.id === 'hidden-one'));
    assert.notEqual(nextGame(random, CATALOG), 'hidden-one');

    const vote = createOlympiad({ gameChoice: 'vote', participants, seed });
    const offer = nextGame(vote, CATALOG).vote;
    assert.equal(offer.length, 3);
    assert.ok(!offer.includes('hidden-one'));
    assert.ok(!planNextRound(vote, CATALOG).options.includes('hidden-one'));
  }
});

test('a hidden game is never picked for the final showdown', () => {
  const participants = ['p1', 'p2'];
  let state = createOlympiad({ rounds: 1, participants, seed: 3 });
  state = applyRound(state, 'alpha', { ranking: [['p1'], ['p2']] }, participants);
  state = startShowdown(state);
  assert.ok(state.showdown);
  const hiddenDuel = catalogGame('hidden-duel', { showdown: true, hidden: true });
  const visibleDuel = catalogGame('visible-duel', { showdown: true });
  assert.equal(showdownGameId(state, [hiddenDuel, visibleDuel]), 'visible-duel');
  assert.equal(showdownGameId(state, [hiddenDuel]), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botNames } from '../src/bots/names.js';
import { createRng } from '../src/engine/rng.js';
import { buildQuickPlayParams, startOlympiad, startQuickPlay } from '../src/app/flow.js';
import { games as registryGames } from '../games/registry.js';
import {
  addPickedGame,
  applyLobbyRequest,
  assignPlayer,
  buildParticipants,
  botCountFor,
  createLobbyState,
  countTeams,
  effectiveFillTo,
  minimumPlayers,
  movePickedGame,
  removePickedGame,
  restoreLobbyState,
  setBotDifficulty,
  setBotFillTo,
  setQuickGame,
  setQuickMode,
  setQuickSetting,
  setQuickTeamCount,
  setView,
  shufflePickedGames,
  syncAssignments,
  updateOlympiad,
  validateLobbyRequest,
  validateStart,
} from '../src/lobby/state.js';

const BRAWL = {
  id: 'brawl',
  title: 'Brawl Ring',
  tagline: 'Punch your friends off a shrinking platform.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 90,
  kind: 'skill',
  dimension: '2d',
  settings: [{
    key: 'arena',
    label: 'Arena',
    default: 'random',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'pit', label: 'Pit' },
    ],
  }],
};
const GOLF = {
  id: 'golf',
  title: 'Crazy Golf',
  tagline: 'Putt past the windmill.',
  modes: ['ffa'],
  players: { min: 1, max: 8 },
  roundSeconds: 120,
  kind: 'simple',
  dimension: '2d',
  settings: [],
};
const TINY = {
  id: 'tiny',
  title: 'Tiny',
  tagline: 'A very small game.',
  modes: ['ffa'],
  players: { min: 1, max: 2 },
  roundSeconds: 30,
  kind: 'simple',
  dimension: '3d',
  settings: [],
};
const DUEL = {
  id: 'duel',
  title: 'Duel',
  tagline: 'Two teams, one winner.',
  modes: ['teams'],
  players: { min: 1, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 60,
  kind: 'skill',
  dimension: '3d',
  settings: [],
};
const GAMES = [BRAWL, GOLF, TINY, DUEL];

/**
 * Make fake humans with the given ids.
 * @param {Array<string>} ids - The player ids.
 * @returns {Array<object>} The humans.
 */
function humans(ids) {
  return ids.map((id) => ({ id, name: `Name ${id}` }));
}

/**
 * Make a lobby with the given players assigned.
 * @param {Array<string>} ids - The player ids.
 * @param {Array<object>} [games=GAMES] - The registry entries.
 * @returns {object} The lobby state.
 */
function lobbyWith(ids, games = GAMES) {
  return syncAssignments(createLobbyState(games), ids);
}

test('default lobby state picks the first game with its default settings', () => {
  const lobby = createLobbyState(GAMES);
  assert.equal(lobby.view, 'quick');
  assert.equal(lobby.quick.gameId, 'brawl');
  assert.equal(lobby.quick.mode, 'ffa');
  assert.deepEqual(lobby.quick.settings, { arena: 'random' });
  assert.deepEqual(lobby.bots, { fillTo: 4, difficulty: 'normal', removed: [] });
  assert.deepEqual(lobby.olympiad, {
    type: 'solo',
    gameChoice: 'random',
    rounds: 8,
    pickedGames: [],
    filters: { dimension: 'both', kind: 'both' },
    showdown: true,
    teamCount: 2,
  });
  assert.deepEqual(lobby.assignments, {});
});

test('new players get the lowest free slot and departed slots are reused', () => {
  let lobby = createLobbyState(GAMES);
  lobby = assignPlayer(lobby, 'p1');
  lobby = assignPlayer(lobby, 'p2');
  lobby = assignPlayer(lobby, 'p3');
  assert.deepEqual(
    [lobby.assignments.p1.slot, lobby.assignments.p2.slot, lobby.assignments.p3.slot],
    [0, 1, 2],
  );
  const synced = syncAssignments(lobby, ['p1', 'p3', 'p4']);
  assert.equal(synced.assignments.p2, undefined);
  assert.equal(synced.assignments.p4.slot, 1);
  assert.equal(synced.ready.p2, undefined);
  assert.equal(lobby.assignments.p2.slot, 1);
});

test('slot requests reject taken slots, bad slots and other players', () => {
  const lobby = lobbyWith(['p1', 'p2']);
  const taken = validateLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 0 }, 'p2', false,
  );
  assert.equal(taken.ok, false);
  assert.equal(taken.reason, 'That color is already taken.');
  assert.equal(validateLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 8 }, 'p2', false,
  ).ok, false);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 3 }, 'p1', false,
  ).ok, false);
  const moved = applyLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 3 }, 'p2', false,
  );
  assert.equal(moved.assignments.p2.slot, 3);
  assert.equal(lobby.assignments.p2.slot, 1);
  const unchanged = applyLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 0 }, 'p2', false,
  );
  assert.deepEqual(unchanged.assignments, lobby.assignments);
  const hostMoved = applyLobbyRequest(
    lobby, { type: 'slot', playerId: 'p2', slot: 4 }, 'p1', true,
  );
  assert.equal(hostMoved.assignments.p2.slot, 4);
});

test('ready toggles only for the player themselves', () => {
  const lobby = lobbyWith(['p1', 'p2']);
  const ready = applyLobbyRequest(
    lobby, { type: 'ready', playerId: 'p1', ready: true }, 'p1', false,
  );
  assert.equal(ready.ready.p1, true);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'ready', playerId: 'p1', ready: true }, 'p2', false,
  ).ok, false);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'ready', playerId: 'p1', ready: 'yes' }, 'p1', false,
  ).ok, false);
});

test('teams auto-balance on join and on mode or team count changes', () => {
  let lobby = setQuickMode(createLobbyState(GAMES), GAMES, 'teams');
  for (const id of ['p1', 'p2', 'p3', 'p4']) lobby = assignPlayer(lobby, id);
  assert.deepEqual(
    ['p1', 'p2', 'p3', 'p4'].map((id) => lobby.assignments[id].team),
    ['t0', 't1', 't0', 't1'],
  );
  assert.deepEqual(countTeams(lobby.assignments, 2), [2, 2]);

  const threeTeams = setQuickTeamCount(lobby, GAMES, 3);
  assert.deepEqual(countTeams(threeTeams.assignments, 3), [2, 1, 1]);

  const ffa = setQuickMode(threeTeams, GAMES, 'ffa');
  assert.deepEqual(
    Object.values(ffa.assignments).map((assignment) => assignment.team),
    [null, null, null, null],
  );
});

test('the host can unbalance teams, and the next joiner fills the smallest team', () => {
  let lobby = setQuickMode(lobbyWith(['p1', 'p2', 'p3', 'p4']), GAMES, 'teams');
  lobby = applyLobbyRequest(lobby, { type: 'team', playerId: 'p1', team: 't1' }, 'p1', true);
  assert.deepEqual(countTeams(lobby.assignments, 2), [1, 3]);
  const joined = assignPlayer(lobby, 'p5');
  assert.equal(joined.assignments.p5.team, 't0');

  assert.equal(validateLobbyRequest(
    lobby, { type: 'team', playerId: 'p2', team: 't0' }, 'p3', false,
  ).ok, false);
  const ownMove = applyLobbyRequest(
    lobby, { type: 'team', playerId: 'p2', team: 't0' }, 'p2', false,
  );
  assert.equal(ownMove.assignments.p2.team, 't0');
  assert.equal(validateLobbyRequest(
    lobby, { type: 'team', playerId: 'p2', team: 't9' }, 'p2', false,
  ).ok, false);
});

test('team requests are rejected in free-for-all', () => {
  const lobby = lobbyWith(['p1']);
  const verdict = validateLobbyRequest(
    lobby, { type: 'team', playerId: 'p1', team: 't0' }, 'p1', false,
  );
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, 'Teams are not in play right now.');
});

test('switching games resets unsupported modes and settings', () => {
  let lobby = setQuickMode(lobbyWith(['p1', 'p2']), GAMES, 'teams');
  lobby = setQuickSetting(lobby, GAMES, 'arena', 'pit');
  assert.equal(lobby.quick.settings.arena, 'pit');
  assert.equal(setQuickSetting(lobby, GAMES, 'arena', 'moon').quick.settings.arena, 'pit');

  const golf = setQuickGame(lobby, GAMES, 'golf');
  assert.equal(golf.quick.gameId, 'golf');
  assert.equal(golf.quick.mode, 'ffa');
  assert.deepEqual(golf.quick.settings, {});
  assert.equal(golf.assignments.p1.team, null);
  assert.equal(setQuickMode(golf, GAMES, 'teams').quick.mode, 'ffa');
  assert.equal(setQuickGame(golf, GAMES, 'missing').quick.gameId, 'golf');
});

test('bots fill to the target, never below the game minimum', () => {
  const solo = [{ id: 'p1', name: 'Ann' }];
  let lobby = setBotFillTo(lobbyWith(['p1']), 0);
  assert.equal(botCountFor(lobby, 1, GAMES), 1);
  assert.equal(effectiveFillTo(lobby, GAMES), 2);
  let participants = buildParticipants(lobby, solo, GAMES);
  assert.equal(participants.length, 2);
  assert.equal(participants[1].isBot, true);
  assert.equal(participants[1].slot, 1);

  lobby = setBotDifficulty(setBotFillTo(lobby, 4), 'hard');
  participants = buildParticipants(lobby, solo, GAMES);
  assert.equal(participants.length, 4);
  assert.deepEqual(
    participants.filter((entry) => entry.isBot).map((entry) => entry.difficulty),
    ['hard', 'hard', 'hard'],
  );
  assert.deepEqual(participants.map((entry) => entry.slot), [0, 1, 2, 3]);
});

test('bot names skip human names and bots take free slots', () => {
  const lobby = setBotFillTo(lobbyWith(['p1']), 3);
  const participants = buildParticipants(lobby, [{ id: 'p1', name: 'Biscuit' }], GAMES);
  const bots = participants.filter((entry) => entry.isBot);
  assert.equal(bots[0].name, 'Pickles');
  assert.equal(new Set(bots.map((entry) => entry.name)).size, bots.length);
  assert.deepEqual(botNames(2, ['Biscuit', 'Pickles']), ['Noodle', 'Waffles']);
});

test('bot fill respects the game maximum and balances bot teams', () => {
  const tinyLobby = setQuickGame(setBotFillTo(lobbyWith(['p1'], [TINY]), 8), [TINY], 'tiny');
  assert.equal(buildParticipants(tinyLobby, humans(['p1']), [TINY]).length, 2);

  let lobby = setQuickMode(lobbyWith(['p1', 'p2']), GAMES, 'teams');
  lobby = setBotFillTo(lobby, 4);
  const participants = buildParticipants(lobby, humans(['p1', 'p2']), GAMES);
  assert.deepEqual(countTeams(
    Object.fromEntries(participants.map((entry) => [entry.id, entry])), 2,
  ), [2, 2]);
  assert.deepEqual(participants.filter((entry) => entry.isBot).map((entry) => entry.slot), [2, 3]);
});

test('olympiad picked games raise the bot minimum to the largest picked minimum', () => {
  let lobby = setView(lobbyWith(['p1']), 'olympiad');
  lobby = updateOlympiad(lobby, { gameChoice: 'pick', pickedGames: ['golf', 'brawl'] });
  lobby = setBotFillTo(lobby, 0);
  assert.equal(minimumPlayers(lobby, GAMES), 2);
  assert.equal(effectiveFillTo(lobby, GAMES), 2);
});

test('start validation reports short reasons for invalid setups', () => {
  const tinyLobby = setQuickGame(lobbyWith(['p1', 'p2', 'p3'], [TINY]), [TINY], 'tiny');
  assert.equal(
    validateStart(tinyLobby, humans(['p1', 'p2', 'p3']), [TINY]),
    'Tiny supports at most 2 players.',
  );

  const duelLobby = setBotFillTo(
    setQuickGame(lobbyWith(['p1'], [DUEL]), [DUEL], 'duel'),
    0,
  );
  assert.equal(
    validateStart(duelLobby, humans(['p1']), [DUEL]),
    'Duel needs at least 2 players. Add a bot?',
  );

  const big = [{
    id: 'big',
    title: 'Big',
    tagline: 'Too big.',
    modes: ['ffa'],
    players: { min: 9, max: 8 },
    roundSeconds: 60,
    settings: [],
  }];
  const bigLobby = setBotFillTo(lobbyWith(['p1'], big), 8);
  assert.equal(
    validateStart(bigLobby, humans(['p1']), big),
    'Big needs at least 9 players. Add a bot?',
  );

  assert.equal(validateStart(lobbyWith(['p1']), humans(['p1']), GAMES), null);
});

test('start validation covers the Olympiad pick list', () => {
  let lobby = setView(lobbyWith(['p1']), 'olympiad');
  lobby = updateOlympiad(lobby, { gameChoice: 'pick' });
  assert.equal(
    validateStart(lobby, humans(['p1']), GAMES),
    'Pick at least one game for the Olympiad.',
  );
  lobby = updateOlympiad(lobby, { pickedGames: ['missing'] });
  assert.equal(
    validateStart(lobby, humans(['p1']), GAMES),
    'One of the picked games is not available yet.',
  );
  lobby = updateOlympiad(lobby, { gameChoice: 'random' });
  assert.equal(validateStart(lobby, humans(['p1']), GAMES), null);
});

test('olympiad pick list edits move, remove and shuffle deterministically', () => {
  let lobby = createLobbyState(GAMES);
  lobby = addPickedGame(lobby, GAMES, 'brawl');
  lobby = addPickedGame(lobby, GAMES, 'golf');
  lobby = addPickedGame(lobby, GAMES, 'brawl');
  assert.deepEqual(lobby.olympiad.pickedGames, ['brawl', 'golf', 'brawl']);
  assert.deepEqual(addPickedGame(lobby, GAMES, 'missing').olympiad.pickedGames,
    ['brawl', 'golf', 'brawl']);

  const moved = movePickedGame(lobby, 2, -1);
  assert.deepEqual(moved.olympiad.pickedGames, ['brawl', 'brawl', 'golf']);
  assert.deepEqual(movePickedGame(lobby, 0, -1).olympiad.pickedGames, lobby.olympiad.pickedGames);
  assert.deepEqual(removePickedGame(moved, 1).olympiad.pickedGames, ['brawl', 'golf']);
  assert.deepEqual(removePickedGame(moved, 9).olympiad.pickedGames, moved.olympiad.pickedGames);

  const shuffled = shufflePickedGames(lobby, createRng(7));
  assert.deepEqual(shuffled.olympiad.pickedGames.slice().sort(),
    lobby.olympiad.pickedGames.slice().sort());
  assert.deepEqual(
    shufflePickedGames(lobby, createRng(7)).olympiad.pickedGames,
    shuffled.olympiad.pickedGames,
  );
});

test('olympiad filters default to both and patch one side at a time', () => {
  let lobby = setView(lobbyWith(['p1']), 'olympiad');
  assert.deepEqual(lobby.olympiad.filters, { dimension: 'both', kind: 'both' });

  lobby = updateOlympiad(lobby, { filters: { dimension: '3d' } });
  assert.deepEqual(lobby.olympiad.filters, { dimension: '3d', kind: 'both' });

  lobby = updateOlympiad(lobby, { filters: { kind: 'skill' } });
  assert.deepEqual(lobby.olympiad.filters, { dimension: '3d', kind: 'skill' });

  lobby = updateOlympiad(lobby, { filters: { dimension: '9d', kind: 'both' } });
  assert.deepEqual(lobby.olympiad.filters, { dimension: '3d', kind: 'both' });

  lobby = updateOlympiad(lobby, { dimension: '2d' });
  assert.deepEqual(lobby.olympiad.filters, { dimension: '2d', kind: 'both' });

  const restored = restoreLobbyState(
    { olympiad: { filters: { dimension: '3d', kind: 'arcade' } } }, GAMES,
  );
  assert.deepEqual(restored.olympiad.filters, { dimension: '3d', kind: 'both' });
});

test('start validation explains when the filters leave no eligible game', () => {
  let lobby = setView(lobbyWith(['p1']), 'olympiad');
  lobby = updateOlympiad(lobby, { filters: { dimension: '3d', kind: 'skill' } });
  assert.equal(
    validateStart(lobby, humans(['p1']), GAMES),
    'No 3D skill games match these filters. Loosen the filters to start.',
  );

  lobby = updateOlympiad(lobby, { gameChoice: 'vote' });
  assert.equal(
    validateStart(lobby, humans(['p1']), GAMES),
    'No 3D skill games match these filters. Loosen the filters to start.',
  );

  lobby = updateOlympiad(lobby, { filters: { dimension: '3d', kind: 'both' } });
  assert.equal(
    validateStart(lobby, humans(['p1']), [BRAWL, GOLF]),
    'No 3D games match these filters. Loosen the filters to start.',
  );
  lobby = updateOlympiad(lobby, { filters: { dimension: '2d', kind: 'skill' } });
  assert.equal(validateStart(lobby, humans(['p1']), GAMES), null);

  lobby = updateOlympiad(lobby, {
    gameChoice: 'pick', pickedGames: ['brawl'], filters: { dimension: '3d', kind: 'skill' },
  });
  assert.equal(validateStart(lobby, humans(['p1']), GAMES), null);
});

test('match params builder assembles participants, teams, seed and settings', () => {
  let lobby = setQuickMode(lobbyWith(['p1', 'p2']), GAMES, 'teams');
  lobby = setBotFillTo(setQuickSetting(lobby, GAMES, 'arena', 'pit'), 4);
  const params = buildQuickPlayParams(lobby, humans(['p1', 'p2']), GAMES, 42);
  assert.equal(params.gameId, 'brawl');
  assert.equal(params.mode, 'teams');
  assert.equal(params.seed, 42);
  assert.deepEqual(params.settings, { arena: 'pit' });
  params.settings.arena = 'random';
  assert.equal(lobby.quick.settings.arena, 'pit');
  assert.equal(params.participants.length, 4);
  assert.deepEqual(params.participants.map((entry) => entry.slot), [0, 1, 2, 3]);
  assert.deepEqual(params.teams.map((team) => team.members.length), [2, 2]);
  assert.deepEqual(
    params.participants.find((entry) => entry.id === 'p1'),
    {
      id: 'p1',
      name: 'Name p1',
      slot: 0,
      team: 't0',
      isBot: false,
      difficulty: null,
      look: { hat: 'none', face: 'round', accessory: 'none' },
    },
  );

  const ffa = buildQuickPlayParams(
    setBotFillTo(lobbyWith(['p1']), 1), humans(['p1']), GAMES, 3,
  );
  assert.deepEqual(ffa.teams, []);
  assert.equal(ffa.participants[0].team, null);
});

test('restoreLobbyState brings a saved solo setup back over the defaults', () => {
  let saved = setQuickMode(lobbyWith(['p1', 'p2']), GAMES, 'teams');
  saved = setBotFillTo(setBotDifficulty(saved, 'hard'), 6);
  saved = setQuickSetting(saved, GAMES, 'arena', 'pit');
  const restored = restoreLobbyState(saved, GAMES);
  assert.equal(restored.quick.gameId, 'brawl');
  assert.equal(restored.quick.mode, 'teams');
  assert.deepEqual(restored.quick.settings, { arena: 'pit' });
  assert.deepEqual(restored.bots, { fillTo: 6, difficulty: 'hard', removed: [] });
  assert.equal(restored.assignments.p1.slot, 0);
  restored.assignments.p1.slot = 5;
  assert.equal(saved.assignments.p1.slot, 0);

  const golf = restoreLobbyState(setQuickGame(saved, GAMES, 'golf'), GAMES);
  assert.equal(golf.quick.gameId, 'golf');
  assert.deepEqual(golf.quick.settings, {});

  assert.deepEqual(restoreLobbyState(null, GAMES), createLobbyState(GAMES));
  assert.deepEqual(restoreLobbyState('junk', GAMES), createLobbyState(GAMES));
  const partial = restoreLobbyState({ bots: { fillTo: 2 }, quick: { gameId: 'missing' } }, GAMES);
  assert.deepEqual(partial.bots, { fillTo: 2, difficulty: 'normal', removed: [] });
  assert.equal(partial.quick.gameId, 'brawl');
});

test('startQuickPlay loads the game and hands off to the match scene', async () => {
  const fakeGame = { id: 'brawl' };
  const loaded = [{ ...BRAWL, load: async () => ({ default: fakeGame }) }];
  const lobby = lobbyWith(['p1'], loaded);
  let seen = null;
  const started = await startQuickPlay({
    lobby,
    humans: humans(['p1']),
    games: loaded,
    seed: 9,
    myId: 'p1',
    goto: (name, params) => { seen = { name, params }; },
    showMessage: () => assert.fail('should not show a message'),
  });
  assert.equal(started, true);
  assert.equal(seen.name, 'match');
  assert.equal(seen.params.game, fakeGame);
  assert.equal(seen.params.gameId, 'brawl');
  assert.equal(seen.params.myId, 'p1');
  assert.equal(seen.params.seed, 9);
});

test('startQuickPlay shows a calm message when the match scene is missing', async () => {
  const loaded = [{ ...BRAWL, load: async () => ({ default: { id: 'brawl' } }) }];
  const messages = [];
  const started = await startQuickPlay({
    lobby: lobbyWith(['p1'], loaded),
    humans: humans(['p1']),
    games: loaded,
    seed: 1,
    goto: () => { throw new Error('Unknown scene: "match".'); },
    showMessage: (message) => messages.push(message),
  });
  assert.equal(started, false);
  assert.deepEqual(messages, ['Match scene not available yet']);
});

test('startOlympiad without a lobby still says so', () => {
  const messages = [];
  assert.equal(startOlympiad({ showMessage: (message) => messages.push(message) }), false);
  assert.deepEqual(messages, ['Olympiad coming soon']);
});

test('registry metadata matches the loaded game modules', async () => {
  const expectedKinds = {
    golf: ['simple', '2d'],
    brawl: ['skill', '2d'],
    blaster: ['skill', '3d'],
    racing: ['skill', '2d'],
    tower: ['simple', '2d'],
    tanks: ['skill', '2d'],
    fuse: ['simple', '2d'],
    marble: ['skill', '3d'],
    bottomless: ['simple', '3d'],
    thruster: ['simple', '2d'],
    football: ['skill', '2d'],
    beat: ['skill', '2d'],
    hook: ['skill', '2d'],
  };
  for (const entry of registryGames) {
    assert.deepEqual([entry.kind, entry.dimension], expectedKinds[entry.id]);
    const loaded = await entry.load();
    const game = loaded.default || loaded;
    assert.equal(entry.id, game.id);
    assert.equal(entry.tagline, game.tagline);
    assert.deepEqual(entry.modes, game.modes);
    assert.deepEqual(entry.players, game.players);
    assert.equal(entry.roundSeconds, game.roundSeconds);
    assert.equal(entry.kind, game.kind);
    assert.equal(entry.dimension, game.dimension);
    assert.equal(Boolean(entry.ownTimer), Boolean(game.ownTimer));
    assert.deepEqual(entry.settings, game.settings || []);
    if (entry.id === 'dummy') {
      // The dummy entry is a temporary dev placeholder titled "Dummy".
      assert.equal(entry.title, 'Dummy');
      assert.equal(game.title, 'Dummy Coins');
    } else {
      assert.equal(entry.title, game.title);
    }
  }
  const dummy = (await import('../games/dummy/game.js')).default;
  assert.deepEqual([dummy.kind, dummy.dimension], ['simple', '2d']);
});

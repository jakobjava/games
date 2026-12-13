import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCESSORIES, DEFAULT_LOOK, FACES, HATS,
  applyLookPatch, botLookFor, isValidLookPatch, loadStoredLook,
  looksEqual, normalizeLook, saveStoredLook,
} from '../src/gfx/avatar-look.js';
import { palette } from '../src/gfx/palette.js';
import { avatar } from '../src/gfx/avatar.js';
import {
  applyLobbyRequest, buildParticipants, createLobbyState, removeBot,
  setBotFillTo, syncAssignments, validateLobbyRequest,
} from '../src/lobby/state.js';
import { renderContext } from '../src/scenes/match-helpers.js';

const GAMES = [{
  id: 'brawl',
  title: 'Brawl Ring',
  tagline: 'Punch your friends off a shrinking platform.',
  modes: ['ffa', 'teams'],
  players: { min: 2, max: 8 },
  teams: { min: 2, max: 4 },
  roundSeconds: 90,
  kind: 'skill',
  dimension: '2d',
  settings: [],
}];

/**
 * Convert a hex colour to its RGB channels.
 * @param {string} hex - A #rrggbb colour.
 * @returns {Array<number>} The [r, g, b] channels.
 */
function rgb(hex) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
}

/**
 * Euclidean distance between two hex colours in RGB space.
 * @param {string} first - The first colour.
 * @param {string} second - The second colour.
 * @returns {number} The distance.
 */
function colourDistance(first, second) {
  const a = rgb(first);
  const b = rgb(second);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Build a permissive fake 2D context that records its calls.
 * @returns {object} The fake context, with a calls array.
 */
function fakeCtx() {
  const calls = [];
  const ctx = { calls };
  const methods = [
    'save', 'restore', 'translate', 'rotate', 'scale', 'beginPath', 'moveTo',
    'lineTo', 'bezierCurveTo', 'arc', 'ellipse', 'fill', 'stroke', 'clip',
    'fillRect', 'quadraticCurveTo', 'closePath', 'rect', 'roundRect',
    'setTransform', 'clearRect', 'drawImage',
  ];
  for (const method of methods) {
    ctx[method] = (...args) => { calls.push([method, ...args]); };
  }
  ctx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  ctx.canvas = { width: 400, height: 400, ownerDocument: null };
  return ctx;
}

test('slot 3 is a dark green, distinct from the other players and the props', () => {
  assert.equal(palette.p3, '#0e7a3d');
  assert.equal(palette.team3, '#0e7a3d');
  const others = ['p0', 'p1', 'p2', 'p4', 'p5', 'p6', 'p7'];
  for (const token of others) {
    assert.ok(
      colourDistance(palette.p3, palette[token]) > 50,
      `p3 is too close to ${token}`,
    );
  }
  for (const family of ['movement', 'travel', 'reward', 'bounce']) {
    assert.ok(
      colourDistance(palette.p3, palette.props[family]) > 50,
      `p3 is too close to props.${family}`,
    );
  }
  const playerColours = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'].map((t) => palette[t]);
  assert.equal(new Set(playerColours).size, 8, 'all eight player colours differ');
});

test('look lists include a white wizard hat plus six or more other hats', () => {
  const hatIds = HATS.map((hat) => hat.id);
  assert.ok(hatIds.includes('wizard'));
  assert.ok(hatIds.includes('none'));
  assert.ok(hatIds.length - 2 >= 6, 'at least six hats besides none and wizard');
  assert.equal(new Set(hatIds).size, hatIds.length);
  assert.ok(FACES.length >= 4);
  assert.ok(ACCESSORIES.length >= 5);
  for (const options of [HATS, FACES, ACCESSORIES]) {
    assert.equal(new Set(options.map((option) => option.id)).size, options.length);
    for (const option of options) {
      assert.equal(typeof option.label, 'string');
      assert.ok(option.label.length > 0);
    }
  }
});

test('normalizeLook falls back per field and rejects unknown ids', () => {
  assert.deepEqual(normalizeLook(null), DEFAULT_LOOK);
  assert.deepEqual(normalizeLook({ hat: 'wizard', face: 'wink', accessory: 'scarf' }), {
    hat: 'wizard', face: 'wink', accessory: 'scarf',
  });
  assert.deepEqual(normalizeLook({ hat: 'nope', face: 'sleepy', accessory: 7 }), {
    hat: 'none', face: 'sleepy', accessory: 'none',
  });
  assert.equal(isValidLookPatch({ hat: 'crown' }), true);
  assert.equal(isValidLookPatch({ hat: 'crown', face: 'nope' }), false);
  assert.equal(isValidLookPatch({ team: 't0' }), false);
  assert.equal(isValidLookPatch(null), false);
  assert.deepEqual(applyLookPatch(DEFAULT_LOOK, { accessory: 'glasses' }), {
    hat: 'none', face: 'round', accessory: 'glasses',
  });
  assert.deepEqual(applyLookPatch(DEFAULT_LOOK, { hat: 'nope' }), DEFAULT_LOOK);
  assert.equal(looksEqual({ hat: 'cap' }, { hat: 'cap', face: 'round', accessory: 'none' }), true);
  assert.equal(looksEqual({ hat: 'cap' }, { hat: 'crown' }), false);
});

test('bot looks are deterministic, valid and varied across slots', () => {
  const seen = new Set();
  for (let slot = 0; slot < 8; slot += 1) {
    const name = `Bot ${slot}`;
    const look = botLookFor(slot, name);
    assert.deepEqual(look, botLookFor(slot, name), 'same bot, same outfit everywhere');
    assert.deepEqual(normalizeLook(look), look);
    seen.add(`${look.hat}:${look.face}:${look.accessory}`);
  }
  assert.ok(seen.size >= 5, 'bots do not all wear the same outfit');
});

test('stored looks round-trip through injected storage and survive junk', () => {
  const store = new Map();
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };
  assert.equal(loadStoredLook(storage), null);
  assert.equal(saveStoredLook({ hat: 'wizard', face: 'starry', accessory: 'bowtie' }, storage), true);
  assert.deepEqual(loadStoredLook(storage), { hat: 'wizard', face: 'starry', accessory: 'bowtie' });
  store.set('game-night:look', '{not json');
  assert.equal(loadStoredLook(storage), null);
  store.set('game-night:look', JSON.stringify({ hat: 'halo' }));
  assert.deepEqual(loadStoredLook(storage), { hat: 'halo', face: 'round', accessory: 'none' });
  assert.equal(saveStoredLook(DEFAULT_LOOK, null), false);
  assert.equal(loadStoredLook(null), null);
});

test('every hat, face and accessory draws without throwing', () => {
  const expressions = ['normal', 'happy', 'hurt', 'dizzy', 'ko', 'determined'];
  for (const hat of HATS) {
    const ctx = fakeCtx();
    avatar(ctx, 100, 160, {
      player: { slot: 3, team: null, look: { hat: hat.id, face: 'round', accessory: 'none' } },
      scale: 1,
      time: 1,
      blink: false,
    });
    assert.ok(ctx.calls.length > 20, `hat ${hat.id} drew something`);
  }
  for (const face of FACES) {
    for (const expression of expressions) {
      const ctx = fakeCtx();
      avatar(ctx, 100, 160, {
        player: { slot: 1, team: null, look: { hat: 'wizard', face: face.id, accessory: 'glasses' } },
        expression,
        scale: 0.57,
        time: 2,
        blink: false,
      });
      assert.ok(ctx.calls.some(([method]) => method === 'fill'), `${face.id}/${expression} drew`);
    }
  }
  for (const accessory of ACCESSORIES) {
    const ctx = fakeCtx();
    avatar(ctx, 100, 160, {
      player: { slot: 6, team: 't1', look: { hat: 'cap', face: 'wink', accessory: accessory.id } },
      mode: 'teams',
      scale: 1,
      time: 0,
      alpha: 0.5,
    });
    assert.ok(ctx.calls.length > 0, `accessory ${accessory.id} drew`);
  }
});

test('look requests belong to the player themselves and patch one part', () => {
  const lobby = syncAssignments(createLobbyState(GAMES), ['p1', 'p2']);
  const own = applyLobbyRequest(
    lobby, { type: 'look', playerId: 'p1', look: { hat: 'wizard' } }, 'p1', false,
  );
  assert.deepEqual(own.assignments.p1.look, { hat: 'wizard', face: 'round', accessory: 'none' });
  assert.deepEqual(lobby.assignments.p1.look, DEFAULT_LOOK, 'original state untouched');

  const other = applyLobbyRequest(
    lobby, { type: 'look', playerId: 'p2', look: { hat: 'crown' } }, 'p1', false,
  );
  assert.deepEqual(other.assignments.p2.look, DEFAULT_LOOK);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'look', playerId: 'p2', look: { hat: 'crown' } }, 'p1', false,
  ).ok, false);
  // Even the host only changes their own outfit this way.
  assert.equal(validateLobbyRequest(
    lobby, { type: 'look', playerId: 'p2', look: { hat: 'crown' } }, 'p1', true,
  ).ok, false);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'look', playerId: 'p1', look: { hat: 'jetpack' } }, 'p1', false,
  ).ok, false);
  assert.equal(validateLobbyRequest(
    lobby, { type: 'look', playerId: 'p1', look: { hat: 'party', mood: 'bold' } }, 'p1', false,
  ).ok, false);
});

test('looks survive assignment syncs, restores and participant building', () => {
  let lobby = syncAssignments(createLobbyState(GAMES), ['p1', 'p2']);
  lobby = applyLobbyRequest(
    lobby, { type: 'look', playerId: 'p2', look: { face: 'starry', accessory: 'scarf' } }, 'p2', false,
  );
  const synced = syncAssignments(lobby, ['p2', 'p3']);
  assert.deepEqual(synced.assignments.p2.look, { hat: 'none', face: 'starry', accessory: 'scarf' });
  assert.deepEqual(synced.assignments.p3.look, DEFAULT_LOOK);

  const participants = buildParticipants(synced, [
    { id: 'p2', name: 'Two' },
    { id: 'p3', name: 'Three' },
  ], GAMES);
  assert.deepEqual(
    participants.find((entry) => entry.id === 'p2').look,
    { hat: 'none', face: 'starry', accessory: 'scarf' },
  );
  for (const bot of participants.filter((entry) => entry.isBot)) {
    assert.deepEqual(normalizeLook(bot.look), bot.look, 'bots wear valid outfits');
  }
});

test('removing one bot leaves the others and a fresh fill restores them', () => {
  const humans = [{ id: 'p1', name: 'One' }];
  let lobby = syncAssignments(createLobbyState(GAMES), ['p1']);
  lobby = setBotFillTo(lobby, 4);
  let bots = buildParticipants(lobby, humans, GAMES).filter((entry) => entry.isBot);
  assert.deepEqual(bots.map((entry) => entry.slot), [1, 2, 3]);

  const namesBefore = bots.map((entry) => entry.name);
  lobby = removeBot(lobby, 2);
  bots = buildParticipants(lobby, humans, GAMES).filter((entry) => entry.isBot);
  assert.deepEqual(bots.map((entry) => entry.slot), [1, 3], 'only the middle bot is gone');
  assert.deepEqual(
    bots.map((entry) => entry.name),
    [namesBefore[0], namesBefore[2]],
    'removing a bot does not rename the others',
  );

  lobby = removeBot(lobby, 2);
  bots = buildParticipants(lobby, humans, GAMES).filter((entry) => entry.isBot);
  assert.deepEqual(bots.map((entry) => entry.slot), [1, 3], 'removing twice changes nothing');

  lobby = setBotFillTo(lobby, 4);
  bots = buildParticipants(lobby, humans, GAMES).filter((entry) => entry.isBot);
  assert.deepEqual(bots.map((entry) => entry.slot), [1, 2, 3], 'a fresh fill brings bots back');

  assert.deepEqual(removeBot(lobby, 9), lobby, 'an invalid slot changes nothing');
});

test('client render time follows the snapshot tick, host time is untouched', () => {
  const base = {
    simulation: { time: 2.5 },
    participants: [],
    teams: [],
    mode: 'ffa',
    myId: 'p1',
    isParticipant: true,
    currentInput: null,
    lastFrameSeconds: 0,
    settings: {},
  };
  const host = renderContext({
    ...base,
    netSetup: { isHost: true, sync: { getViewTick: () => 9999 } },
  });
  assert.equal(host.time, 2.5);

  const client = renderContext({
    ...base,
    simulation: { time: 0 },
    netSetup: { isHost: false, sync: { getViewTick: () => 180 } },
  });
  assert.equal(client.time, 3);

  const earlyClient = renderContext({
    ...base,
    simulation: { time: 0 },
    netSetup: { isHost: false, sync: { getViewTick: () => null } },
  });
  assert.equal(earlyClient.time, 0, 'before the first snapshot the clock is zero');

  const offline = renderContext({ ...base, netSetup: null });
  assert.equal(offline.time, 2.5);
});

import {
  buildParticipants,
  buildTeams,
  createLobbyState,
  getActiveTeamCount,
  setBotFillTo,
  setQuickGame,
  syncAssignments,
  validateStart,
} from '../lobby/state.js';
import { createHostClock } from '../net/clock.js';
import { VERSION_MISMATCH_MESSAGE, hasVersionMismatch } from '../lobby/version-check.js';
import { VERSION } from '../version.js';

const ONLINE_START_DELAY_MS = INTRO_START_DELAY_MS;
import { defaultSettings, updateOlympiad } from '../lobby/state.js';
import { createSimulation } from '../engine/sim.js';
import { createOlympiad } from '../olympiad/olympiad.js';
import { createOlympiadRun } from '../olympiad/run.js';
import { INTRO_START_DELAY_MS, VOTE_SECONDS } from '../match/transitions.js';

/**
 * Build the parameters handed to the match scene for quick play.
 * @param {object} lobby - The lobby state.
 * @param {Array<{id: string, name: string}>} humans - The humans present.
 * @param {Array<object>} games - Registry entries.
 * @param {number|string} seed - The match seed.
 * @param {object} [extras={}] - Optional myId, onDone, net and room pass-throughs.
 * @returns {object} Match scene parameters.
 */
export function buildQuickPlayParams(lobby, humans, games, seed, extras = {}) {
  const participants = buildParticipants(lobby, humans, games);
  const params = {
    gameId: lobby.quick.gameId,
    mode: lobby.quick.mode,
    participants,
    teams: buildTeams(participants, lobby.quick.mode, getActiveTeamCount({
      ...lobby,
      view: 'quick',
    })),
    seed,
    settings: { ...lobby.quick.settings },
  };
  if (extras.myId !== undefined) params.myId = extras.myId;
  if (extras.onDone !== undefined) params.onDone = extras.onDone;
  if (extras.net !== undefined) params.net = extras.net;
  if (extras.room !== undefined) params.room = extras.room;
  return params;
}

/**
 * Merge a patch into the room's shared app state, keeping the lobby setup
 * and anything else the host has written there.
 * @param {object} room - The room.
 * @param {object} patch - The fields to set.
 * @returns {object|null} The shared state handle, or null without a room.
 */
function writeSharedApp(room, patch) {
  if (!room || typeof room.sharedState !== 'function') return null;
  const shared = room.sharedState('app');
  const current = shared && typeof shared.get === 'function' ? shared.get() : null;
  if (shared && typeof shared.set === 'function') {
    shared.set({ ...(current && typeof current === 'object' ? current : {}), ...patch });
  }
  return shared;
}

/**
 * Check whether a start would involve more than one human, from the
 * humans list or from a room's player list.
 * @param {object} ctx - Start context, with an optional room.
 * @param {Array<object>} humans - The humans present.
 * @returns {boolean} True when other humans would be involved.
 */
function isMultiplayerStart(ctx, humans) {
  const humanCount = (humans || []).filter((human) => human && human.id).length;
  if (humanCount > 1) {
    return true;
  }
  const room = ctx && ctx.room;
  const roomPlayers = room && Array.isArray(room.players)
    ? room.players.filter((player) => player && player.id).length
    : 0;
  return roomPlayers > 1;
}

/**
 * Build the parameters for returning to the lobby after a match: the same
 * room (or solo), the local player's name and the lobby state as it was.
 * Room lobbies read their setup back through shared state; the lobby
 * state is also passed here so solo lobbies can restore it later.
 * @param {object} ctx - Start context, with lobby, room, myId and onDone.
 * @param {Array<object>} humans - The humans present.
 * @returns {object} Lobby scene parameters.
 */
function lobbyReturnParams(ctx, humans) {
  const room = ctx.room || null;
  const me = (humans || []).find((human) => human && human.id === ctx.myId);
  return {
    room,
    solo: !room,
    name: (me && me.name) || ctx.name || 'Player 1',
    code: room && room.code ? room.code : null,
    lobby: ctx.lobby,
    net: ctx.net,
    onDone: typeof ctx.onDone === 'function' ? ctx.onDone : undefined,
  };
}

/**
 * Start a quick play match, or show why it cannot start yet.
 * @param {object} [ctx={}] - Lobby, humans, games, seed, goto and showMessage.
 * @returns {Promise<boolean>} True when the match scene was opened.
 */
export async function startQuickPlay(ctx = {}) {
  const showMessage = typeof ctx.showMessage === 'function' ? ctx.showMessage : () => {};
  const fail = (message) => {
    showMessage(message);
    return false;
  };
  if (!ctx.lobby) return fail('Lobby is not ready yet.');
  const humans = ctx.humans || [];
  const games = ctx.games || [];
  const reason = validateStart(ctx.lobby, humans, games);
  if (reason) return fail(reason);
  if (hasVersionMismatch(humans, VERSION)) return fail(VERSION_MISMATCH_MESSAGE);
  const room = ctx.room || null;
  if (room && room.isHost === false) {
    return fail('Only the host can start the match.');
  }
  const entry = games.find((game) => game && game.id === ctx.lobby.quick.gameId);
  if (!entry || typeof entry.load !== 'function') {
    return fail('That game is not available yet.');
  }
  let game;
  try {
    const loaded = await entry.load();
    game = loaded && loaded.default ? loaded.default : loaded;
  } catch (error) {
    console.warn('Could not load the selected game:', error);
    return fail('That game could not be loaded.');
  }
  if (typeof ctx.goto !== 'function') return fail('Match scene not available yet');
  const callerOnDone = typeof ctx.onDone === 'function' ? ctx.onDone : null;
  const returnParams = lobbyReturnParams(ctx, humans);

  if (room) {
    // Online start: the host clock sets a shared start time, everyone in
    // the lobby follows the shared state into the match scene (see the
    // lobby watcher), and the host brings everyone back at the end.
    if (typeof room.sharedState !== 'function') {
      return fail('Online matches are not available right now.');
    }
    const clock = ctx.clock ?? ctx.net?.clock ?? createHostClock({ room });
    const startAt = Number.isFinite(ctx.startAt)
      ? ctx.startAt
      : (Number.isFinite(ctx.net?.startAt)
        ? ctx.net.startAt
        : clock.hostNow() + ONLINE_START_DELAY_MS);
    const net = {
      ...(ctx.net && typeof ctx.net === 'object' ? ctx.net : {}),
      room,
      isHost: true,
      hostId: ctx.net?.hostId ?? room.hostId ?? ctx.myId ?? null,
      clock,
      startAt,
    };
    const params = buildQuickPlayParams(ctx.lobby, humans, games, ctx.seed ?? 0, {
      myId: ctx.myId,
      net,
      room,
    });
    params.game = game;
    writeSharedApp(room, {
      scene: 'match',
      match: {
        gameId: params.gameId,
        mode: params.mode,
        participants: params.participants,
        teams: params.teams,
        seed: params.seed,
        settings: params.settings,
        startAt,
      },
    });
    params.onDone = (result, meta) => {
      writeSharedApp(room, { scene: 'lobby', match: null });
      ctx.goto('lobby', { ...returnParams, hostLeft: Boolean(meta && meta.hostLeft) });
      if (callerOnDone) {
        callerOnDone(result, meta);
      }
    };
    try {
      ctx.goto('match', params);
    } catch (error) {
      writeSharedApp(room, { scene: 'lobby', match: null });
      if (error && typeof error.message === 'string'
        && error.message.includes('Unknown scene')) {
        return fail('Match scene not available yet');
      }
      throw error;
    }
    return true;
  }

  const params = buildQuickPlayParams(ctx.lobby, humans, games, ctx.seed ?? 0, {
    myId: ctx.myId,
    onDone: ctx.onDone,
    net: ctx.net,
    room: ctx.room,
  });
  params.game = game;
  // When the match ends, go back to the lobby with the same room and setup.
  // A caller-supplied onDone still hears the result afterwards.
  params.onDone = (result, meta) => {
    ctx.goto('lobby', returnParams);
    if (callerOnDone) {
      callerOnDone(result, meta);
    }
  };
  try {
    ctx.goto('match', params);
  } catch (error) {
    if (error && typeof error.message === 'string'
      && error.message.includes('Unknown scene')) {
      return fail('Match scene not available yet');
    }
    throw error;
  }
  return true;
}

/**
 * Dev shortcut only: read the game id from a `#solo-start=<game>` hash.
 * This is not part of the normal flow; it exists so screenshots and quick
 * checks can jump straight into a solo match.
 * @param {string} hash - The location hash (with or without '#').
 * @returns {string|null} The requested game id, or null when absent.
 */
export function soloStartGameId(hash) {
  if (typeof hash !== 'string') {
    return null;
  }
  const match = /^#?solo-start=([a-z0-9][a-z0-9-]*)$/.exec(hash.trim());
  return match ? match[1] : null;
}

/**
 * Dev shortcut only: start a solo quick play match straight away (one
 * human plus three bots) for the game named in a `#solo-start=<game>`
 * hash. Not part of the normal flow; used by main.js for screenshots.
 * @param {object} [ctx={}] - Hash, games, goto and optional seed, name,
 *   onDone and showMessage.
 * @returns {Promise<boolean>} True when the match scene was opened.
 */
export async function startSoloDevMatch(ctx = {}) {
  const hash = ctx.hash
    ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const gameId = soloStartGameId(hash);
  if (!gameId) {
    return false;
  }
  const games = ctx.games || [];
  if (!games.some((entry) => entry && entry.id === gameId)) {
    return false;
  }
  let lobby = createLobbyState(games);
  lobby = setQuickGame(lobby, games, gameId);
  lobby = setBotFillTo(lobby, 4);
  lobby = syncAssignments(lobby, ['local-player']);
  return startQuickPlay({
    lobby,
    humans: [{ id: 'local-player', name: ctx.name || 'You' }],
    games,
    seed: ctx.seed ?? 7,
    goto: ctx.goto,
    myId: 'local-player',
    room: null,
    onDone: ctx.onDone,
    showMessage: ctx.showMessage,
  });
}

/** Load one registry entry's game module. @param {object} entry - Registry entry. @returns {Promise<object>} The module. */
async function loadEntry(entry) {
  const loaded = await entry.load();
  return loaded && loaded.default ? loaded.default : loaded;
}

/**
 * Load every catalog game once, merging loaded metadata (showdown,
 * kind, dimension) that lazy registry entries do not carry. Hidden
 * games never reach the Olympiad catalog.
 * @param {Array<object>} games - Registry entries. @returns {Promise<object>} Enriched entries.
 */
async function enrichCatalog(games) {
  const catalog = [];
  const loadedById = new Map();
  for (const entry of games || []) {
    if (!entry || !entry.id || entry.hidden) continue;
    let game = null;
    if (typeof entry.load === 'function') {
      try {
        game = await loadEntry(entry);
      } catch (error) {
        console.warn(`Could not load ${entry.id} for the Olympiad:`, error);
      }
    }
    if (game) loadedById.set(entry.id, game);
    catalog.push({
      ...entry,
      title: entry.title || game?.title || entry.id,
      tagline: entry.tagline || game?.tagline || '',
      showdown: game?.showdown ?? entry.showdown ?? false,
      kind: game?.kind ?? entry.kind,
      dimension: game?.dimension ?? entry.dimension,
    });
  }
  return { catalog, loadedById };
}

/** Resolve a match instantly by simulating it with bots headless. @param {object} game - Game module. @param {object} step - Match step. @param {object} settings - Defaults. @returns {object} Results. */
function headlessResults(game, step, settings) {
  const players = step.participants.map((player) => ({
    ...player, isBot: true, difficulty: player.difficulty || 'normal',
  }));
  const sim = createSimulation(game, {
    players, teams: step.teams, mode: step.mode, seed: step.seed, settings,
  });
  const maxTicks = Math.ceil((game.roundSeconds || 90) * 1.5 * 60);
  while (!sim.isOver() && sim.tick < maxTicks) sim.step({});
  return sim.results();
}

/**
 * Dev shortcut only: parse a `#solo-olympiad` hash, with optional
 * `&autoplay=1` and `&stage=standings|final|vote|showdown` holds.
 * @param {string} hash - Location hash. @returns {object|null} Flags, or null.
 */
export function soloOlympiadShortcut(hash) {
  if (typeof hash !== 'string') return null;
  const match = /^#?solo-olympiad(?:&([a-z0-9=&-]*))?$/i.exec(hash.trim());
  if (!match) return null;
  const pairs = {};
  for (const part of (match[1] || '').split('&')) {
    const [key, value] = part.split('=');
    if (key) pairs[key.toLowerCase()] = value || '';
  }
  return { autoplay: pairs.autoplay === '1', stage: pairs.stage || null };
}

/**
 * Start a Short solo Olympiad (5 rounds, 3 bots, Random) for `#solo-olympiad`.
 * @param {object} [ctx={}] - Hash, games, goto, optional seed or name.
 * @returns {Promise<boolean>} True when the Olympiad was opened.
 */
export async function startSoloDevOlympiad(ctx = {}) {
  const hash = ctx.hash
    ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const shortcut = soloOlympiadShortcut(hash);
  if (!shortcut || !(ctx.games || []).length) return false;
  const gameChoice = shortcut.stage === 'vote' ? 'vote' : 'random';
  let lobby = updateOlympiad({ ...createLobbyState(ctx.games), view: 'olympiad' },
    { type: 'solo', gameChoice, rounds: 5, showdown: true });
  lobby = syncAssignments(setBotFillTo(lobby, 4), ['local-player']);
  return startOlympiad({
    lobby,
    humans: [{ id: 'local-player', name: ctx.name || 'You' }],
    games: ctx.games,
    seed: ctx.seed ?? 7,
    goto: ctx.goto,
    myId: 'local-player',
    room: null,
    autoplay: shortcut.autoplay,
    stage: shortcut.stage,
    showMessage: ctx.showMessage,
  });
}

/**
 * Start an Olympiad and play it through with the run driver: vote or
 * announce each round, matches, standings, showdown, podium, lobby.
 * Online (with a room) the host drives the run: every scene is written
 * to the shared app state for the clients to follow, matches start the
 * quick-play way, and votes arrive from clients as room messages.
 * A context without a lobby (the old lobby stub call) gets the same
 * "coming soon" message it always showed.
 * @param {object} [ctx={}] - Lobby, humans, games, seed, goto, myId, room,
 *   net, name, onDone, onOlympiadState, showMessage, dev autoplay/stage.
 * @returns {Promise<boolean>|boolean} False if it cannot start, else the run.
 */
export function startOlympiad(ctx = {}) {
  const showMessage = typeof ctx.showMessage === 'function' ? ctx.showMessage : () => {};
  const fail = (message) => { showMessage(message); return false; };
  if (!ctx.lobby) return fail('Olympiad coming soon');
  if (typeof ctx.goto !== 'function') return fail('Olympiad is not available yet.');
  const found = (ctx.humans || []).filter((human) => human && human.id);
  const humans = found.length > 0 ? found : [{ id: ctx.myId || 'local-player', name: ctx.name || 'You' }];
  const games = ctx.games || [];
  const lobby = { ...ctx.lobby, view: 'olympiad' };
  const reason = validateStart(lobby, humans, games);
  if (reason) return fail(reason);
  if (hasVersionMismatch(humans, VERSION)) return fail(VERSION_MISMATCH_MESSAGE);
  const room = ctx.room || null;
  if (room && room.isHost === false) {
    return fail('Only the host can start the match.');
  }
  const online = Boolean(room);
  if (isMultiplayerStart(ctx, humans) && !online) {
    return fail('Online Olympiad arrives with the next update');
  }
  if (online && typeof room.sharedState !== 'function') {
    return fail('Online Olympiad is not available right now.');
  }
  return (async () => {
    const { catalog, loadedById } = await enrichCatalog(games);
    const byId = new Map(catalog.map((entry) => [entry.id, entry]));
    const participants = buildParticipants(lobby, humans, catalog);
    const setup = lobby.olympiad || {};
    const teams = setup.type === 'teams'
      ? buildTeams(participants, 'teams', getActiveTeamCount(lobby))
      : [];
    const showScene = (name, params) => new Promise((resolve, reject) => {
      try { ctx.goto(name, { ...params, onDone: (result) => resolve(result) }); }
      catch (error) { reject(error); }
    });
    const playMatchOffline = async (step) => {
      const entry = byId.get(step.gameId) || step.game;
      const game = loadedById.get(step.gameId) || (entry ? await loadEntry(entry) : null);
      if (!game) throw new Error(`Game not available: ${step.gameId}`);
      const settings = defaultSettings(entry);
      if (ctx.autoplay) return headlessResults(game, step, settings);
      return showScene('match', {
        gameId: step.gameId, game, mode: step.mode, participants: step.participants,
        teams: step.teams, seed: step.seed, settings,
        myId: ctx.myId, net: ctx.net, room: ctx.room,
        // Olympiad rounds skip the results card: standings follow the finale.
        olympiad: true, skipResults: true,
      });
    };
    const voteOffline = async (step) => {
      if (ctx.autoplay && ctx.stage !== 'vote') return {};
      return showScene('vote', {
        options: step.games, participants: step.participants, myId: ctx.myId,
        round: step.round, rounds: step.rounds, multiplier: step.multiplier,
        durationSeconds: ctx.stage === 'vote' ? Infinity : undefined, onVote: ctx.onVote,
      });
    };
    const showStandingsOffline = (step) => showScene('standings', {
      kind: 'standings', state: step.state, participants: step.participants,
      teams: step.teams, rows: step.rows, round: step.round, rounds: step.rounds,
      highlights: step.highlights, nextLabel: step.label, nextMultiplier: step.multiplier,
      durationSeconds: ctx.stage === 'standings' ? Infinity
        : ctx.autoplay ? (ctx.stage === 'final' ? 0.8 : 2.5) : undefined,
    });
    const showShowdownOffline = (step) => showScene('standings', {
      kind: 'showdown', state: step.state, participants: step.participants,
      teams: step.teams, aName: step.aName, bName: step.bName, wins: step.wins,
      gameTitle: step.game ? step.game.title : '',
      durationSeconds: ctx.stage === 'showdown' ? Infinity
        : ctx.autoplay ? 1.2 : undefined,
    });
    const showFinalOffline = (step) => showScene('standings', {
      kind: 'final', state: step.state, participants: step.participants,
      teams: step.teams, rows: step.rows, finalOrder: step.standings,
    });

    // Online presenters: write the scene to shared state first so every
    // client follows, then show it locally on the host. Votes from
    // clients arrive as room messages; the host's own vote comes from
    // its vote scene. The vote resolves as soon as every human voted.
    let stepCounter = 0;
    let olympiadRun = null;
    let cleanupOnline = () => {};
    const nextStepId = () => {
      stepCounter += 1;
      return stepCounter;
    };
    const playMatchOnline = async (step) => {
      const entry = byId.get(step.gameId) || step.game;
      const game = loadedById.get(step.gameId) || (entry ? await loadEntry(entry) : null);
      if (!game) throw new Error(`Game not available: ${step.gameId}`);
      const settings = defaultSettings(entry);
      const clock = ctx.clock ?? createHostClock({ room });
      const startAt = clock.hostNow() + ONLINE_START_DELAY_MS;
      const stepId = nextStepId();
      writeSharedApp(room, {
        scene: 'match',
        olympiad: { stepId, active: true },
        match: {
          gameId: step.gameId, mode: step.mode, participants: step.participants,
          teams: step.teams, seed: step.seed, settings, startAt, olympiadStepId: stepId,
        },
      });
      const net = {
        room, isHost: true, hostId: room.hostId ?? ctx.myId ?? null, clock, startAt,
      };
      return new Promise((resolve, reject) => {
        try {
          ctx.goto('match', {
            gameId: step.gameId, game, mode: step.mode, participants: step.participants,
            teams: step.teams, seed: step.seed, settings, myId: ctx.myId, net, room,
            olympiad: true, skipResults: true,
            onDone: (result, meta) => {
              if (meta && (meta.left || meta.hostLeft)) {
                reject(new Error('Olympiad match left'));
              } else {
                resolve(result);
              }
            },
          });
        } catch (error) {
          reject(error);
        }
      });
    };
    const voteOnline = (step) => {
      const stepId = nextStepId();
      const expected = new Set(
        step.participants.filter((player) => player && !player.isBot).map((player) => String(player.id)),
      );
      const optionIds = new Set(step.options);
      const votes = {};
      writeSharedApp(room, {
        scene: 'vote',
        match: null,
        olympiad: {
          stepId,
          options: (step.games || []).map((entry) => ({
            id: entry.id, title: entry.title || entry.id, tagline: entry.tagline || '',
            modes: entry.modes || [], kind: entry.kind || null, dimension: entry.dimension || null,
          })),
          participants: step.participants, round: step.round, rounds: step.rounds,
          multiplier: step.multiplier,
        },
      });
      return new Promise((resolve) => {
        let settled = false;
        let offVote = null;
        let timer = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timer !== null) clearTimeout(timer);
          if (typeof offVote === 'function') offVote();
          resolve({ ...votes });
        };
        const maybeFinish = () => {
          if (expected.size > 0
            && [...expected].every((id) => Object.prototype.hasOwnProperty.call(votes, id))) {
            finish();
          }
        };
        if (room && typeof room.on === 'function') {
          offVote = room.on('olympiadVote', (data, from) => {
            const voterId = String((data && data.playerId) || (from && from.id) || '');
            if (!voterId || !expected.has(voterId)) return;
            if (data && data.stepId !== undefined && data.stepId !== stepId) return;
            const gameId = data && data.gameId;
            if (typeof gameId !== 'string' || !optionIds.has(gameId)) return;
            votes[voterId] = gameId;
            maybeFinish();
          });
        }
        // The vote scene lasts 8s (VOTE_SECONDS); collect stragglers'
        // abstentions when it runs out. maybeFinish above ends the vote
        // as soon as every human has voted.
        timer = setTimeout(finish, VOTE_SECONDS * 1000);
        try {
          ctx.goto('vote', {
            options: step.games, participants: step.participants, myId: ctx.myId,
            round: step.round, rounds: step.rounds, multiplier: step.multiplier, solo: false,
            onVote: (gameId) => {
              if (gameId) {
                votes[String(ctx.myId)] = gameId;
                maybeFinish();
              }
            },
            onDone: () => {},
          });
        } catch (error) {
          console.warn('Could not show the vote scene:', error);
          finish();
        }
      });
    };
    const presentStandingsOnline = (payload) => {
      const stepId = nextStepId();
      writeSharedApp(room, {
        scene: 'standings',
        match: null,
        olympiad: { ...payload, stepId },
      });
      // The host's own standings scene uses the room to hear clients
      // pressing continue, so it can end the card for everyone early.
      return showScene('standings', { ...payload, stepId, room, isHost: true, myId: ctx.myId });
    };
    const showStandingsOnline = (step) => presentStandingsOnline({
      kind: 'standings', state: step.state, participants: step.participants,
      teams: step.teams, rows: step.rows, round: step.round, rounds: step.rounds,
      highlights: step.highlights, nextLabel: step.label, nextMultiplier: step.multiplier,
    });
    const showShowdownOnline = (step) => presentStandingsOnline({
      kind: 'showdown', state: step.state, participants: step.participants,
      teams: step.teams, aName: step.aName, bName: step.bName, wins: step.wins,
      gameTitle: step.game ? step.game.title : '',
    });
    const showFinalOnline = (step) => presentStandingsOnline({
      kind: 'final', state: step.state, participants: step.participants,
      teams: step.teams, rows: step.rows, finalOrder: step.standings,
    });
    const playMatch = online ? playMatchOnline : playMatchOffline;
    const vote = online ? voteOnline : voteOffline;
    const showStandings = online ? showStandingsOnline : showStandingsOffline;
    const showShowdown = online ? showShowdownOnline : showShowdownOffline;
    const showFinal = online ? showFinalOnline : showFinalOffline;
    const initial = createOlympiad({
      type: setup.type, rounds: setup.rounds, gameChoice: setup.gameChoice,
      pickedGames: setup.pickedGames, filters: setup.filters, showdown: setup.showdown,
      participants, teams, seed: ctx.seed ?? 0,
    });
    const run = createOlympiadRun({
      state: initial, catalog, participants, teams, playMatch, vote,
      showStandings, showShowdown, showFinal, onOlympiadState: ctx.onOlympiadState,
    });
    olympiadRun = run;
    if (online && room && typeof room.on === 'function') {
      const offLeave = room.on('matchLeave', (data, from) => {
        const id = (data && data.playerId) || (from && from.id);
        if (id && olympiadRun) olympiadRun.removeParticipant(id);
      });
      if (typeof offLeave === 'function') cleanupOnline = offLeave;
    }
    let finalState;
    try {
      finalState = await run.run();
    } catch (error) {
      console.warn('The Olympiad could not continue:', error);
      cleanupOnline();
      if (online) writeSharedApp(room, { scene: 'lobby', match: null, olympiad: null });
      fail('The Olympiad could not continue. Back to the lobby.');
      try { ctx.goto('lobby', lobbyReturnParams(ctx, humans)); } catch { /* already leaving */ }
      return false;
    }
    cleanupOnline();
    if (online) writeSharedApp(room, { scene: 'lobby', match: null, olympiad: null });
    try {
      ctx.goto('lobby', lobbyReturnParams(ctx, humans));
    } catch (error) {
      if (error && typeof error.message === 'string'
        && error.message.includes('Unknown scene')) {
        return fail('Olympiad scenes not available yet.');
      }
      throw error;
    }
    if (typeof ctx.onDone === 'function') ctx.onDone(finalState);
    return true;
  })();
}

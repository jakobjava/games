// Pure Olympiad series logic: game selection, scoring, multipliers,
// the final showdown and players leaving. Functions take plain data and
// return new plain data (JSON-safe), so state can live in shared room
// state and be tested in Node. Random draws use createRng forks keyed
// by settings.seed and the current round: stable within a round, fresh
// each round, and always from the seed.

import { createRng } from '../engine/rng.js';
import { visibleGames } from '../../games/registry.js';

function clonePlain(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return undefined;
  }
}

function cloneState(state) {
  const cloned = clonePlain(state);
  return plainObject(cloned) ? cloned : {};
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function toId(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') {
    if (Array.isArray(value)) return null;
    const raw = value.id ?? value.playerId ?? value.gameId ?? value.teamId;
    return raw === null || raw === undefined ? null : String(raw);
  }
  return String(value);
}

function toIdList(values, keepDuplicates = false) {
  const result = [];
  const seen = new Set();
  if (!Array.isArray(values)) return result;
  for (const value of values) {
    const id = toId(value);
    if (id !== null && (keepDuplicates || !seen.has(id))) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function normalizeGameChoice(value) {
  const raw = String(value ?? 'random').toLowerCase();
  if (raw === 'pick' || raw === 'picked') return 'pick';
  if (raw === 'vote' || raw === 'voting') return 'vote';
  return 'random';
}

const FILTER_DIMENSIONS = ['both', '2d', '3d'];
const FILTER_KINDS = ['both', 'simple', 'skill'];

/**
 * Normalize a game filter object to {dimension, kind}, with 'both' for
 * anything missing or invalid.
 * @param {*} raw - A filters object, if any.
 * @param {*} [fallback] - Values to keep when raw has none.
 * @returns {{dimension: string, kind: string}} The normalized filters.
 */
export function normalizeFilters(raw, fallback) {
  const base = plainObject(fallback) ? fallback : {};
  const source = plainObject(raw) ? raw : {};
  const dimension = String(source.dimension ?? source.filterDimension ?? '').toLowerCase();
  const kind = String(source.kind ?? source.filterKind ?? '').toLowerCase();
  const baseDimension = String(base.dimension ?? '').toLowerCase();
  const baseKind = String(base.kind ?? '').toLowerCase();
  return {
    dimension: FILTER_DIMENSIONS.includes(dimension)
      ? dimension
      : (FILTER_DIMENSIONS.includes(baseDimension) ? baseDimension : 'both'),
    kind: FILTER_KINDS.includes(kind)
      ? kind
      : (FILTER_KINDS.includes(baseKind) ? baseKind : 'both'),
  };
}

function filtersOf(state) {
  const settings = plainObject(state?.settings) || {};
  let filters = { dimension: 'both', kind: 'both' };
  const sources = [
    { dimension: state?.dimension, kind: state?.kind },
    { dimension: settings.dimension, kind: settings.kind },
    settings.filters,
    state?.filters,
  ];
  for (const source of sources) {
    if (plainObject(source)) filters = normalizeFilters(source, filters);
  }
  return filters;
}

function knownKind(value) {
  const raw = String(value ?? '').toLowerCase();
  return raw === 'simple' || raw === 'skill' ? raw : null;
}

function knownDimension(value) {
  const raw = String(value ?? '').toLowerCase();
  return raw === '2d' || raw === '3d' ? raw : null;
}

function lastPlayedEntry(state, catalog) {
  const played = toIdList(state?.played, true);
  if (played.length === 0 || !Array.isArray(catalog)) return null;
  const lastId = played[played.length - 1];
  return catalog.find((entry) => plainObject(entry) && toId(entry) === lastId) || null;
}

// Random draws prefer a game unlike the previous one: the best pool is
// the one whose kind and dimension differ most from the last game played,
// so alternation happens where the eligible games allow it.
function alternationPool(state, catalog, eligible) {
  const last = lastPlayedEntry(state, catalog);
  if (!last) return eligible;
  const lastKind = knownKind(last.kind);
  const lastDimension = knownDimension(last.dimension);
  if (!lastKind && !lastDimension) return eligible;
  const scored = eligible.map((entry) => {
    let score = 0;
    if (lastKind && knownKind(entry.kind) && knownKind(entry.kind) !== lastKind) score += 1;
    if (lastDimension && knownDimension(entry.dimension)
      && knownDimension(entry.dimension) !== lastDimension) score += 1;
    return { entry, score };
  });
  const best = Math.max(...scored.map((item) => item.score), 0);
  if (best <= 0) return eligible;
  return scored.filter((item) => item.score === best).map((item) => item.entry);
}

// Vote offers are shuffled, then greedily topped up with the games that
// add a new kind or dimension, so the three choices mix where possible.
function mixedVoteOffers(state, eligible) {
  const remaining = rngFor(state, `next-vote-${currentOf(state)}`).shuffle(eligible);
  const offers = [];
  const seenKinds = new Set();
  const seenDimensions = new Set();
  while (offers.length < 3 && remaining.length > 0) {
    let index = 0;
    if (offers.length > 0) {
      let bestScore = -1;
      remaining.forEach((entry, candidateIndex) => {
        let score = 0;
        const kind = knownKind(entry.kind);
        const dimension = knownDimension(entry.dimension);
        if (kind && !seenKinds.has(kind)) score += 1;
        if (dimension && !seenDimensions.has(dimension)) score += 1;
        if (score > bestScore) {
          bestScore = score;
          index = candidateIndex;
        }
      });
    }
    const [picked] = remaining.splice(index, 1);
    offers.push(picked);
    const kind = knownKind(picked.kind);
    const dimension = knownDimension(picked.dimension);
    if (kind) seenKinds.add(kind);
    if (dimension) seenDimensions.add(dimension);
  }
  return offers;
}

// Teams may be given as contract-shaped {id, members} objects, arrays of
// members, a {teamId: members} map, or derived from participant objects
// carrying a team field. Output is always [{id, members: [playerId]}].
function normalizeTeams(input, rawParticipants) {
  const teams = [];
  const byId = new Map();
  function addTeam(rawId, rawMembers, extras = {}) {
    const id = rawId === null || rawId === undefined ? `t${teams.length + 1}` : String(rawId);
    let team = byId.get(id);
    if (!team) {
      team = { ...extras, id, members: [] };
      byId.set(id, team);
      teams.push(team);
    }
    for (const member of toIdList(rawMembers)) {
      if (!team.members.includes(member)) team.members.push(member);
    }
  }
  let entries = [];
  if (Array.isArray(input)) {
    entries = input.map((entry, index) => (Array.isArray(entry) ? { id: `t${index + 1}`, members: entry } : entry));
  } else if (plainObject(input)) {
    entries = Object.entries(input).map(([id, value]) => (
      Array.isArray(value) ? { id, members: value } : { ...(plainObject(value) || {}), id }
    ));
  }
  for (const entry of entries) {
    if (Array.isArray(entry)) continue;
    if (plainObject(entry)) {
      addTeam(toId(entry), entry.members ?? entry.players, clonePlain(entry) || {});
    } else if (entry !== null && entry !== undefined) {
      addTeam(entry, []);
    }
  }
  if (teams.length === 0 && Array.isArray(rawParticipants)) {
    for (const person of rawParticipants) {
      if (plainObject(person) && person.team !== null && person.team !== undefined) {
        addTeam(person.team, [person]);
      }
    }
  }
  return teams;
}

function settingsOf(state) {
  return plainObject(state?.settings) || {};
}
function seedOf(state) {
  return settingsOf(state).seed ?? state?.seed ?? 0;
}
function gameChoiceOf(state) {
  return normalizeGameChoice(settingsOf(state).gameChoice ?? state?.gameChoice);
}
function showdownOn(state) {
  const settings = settingsOf(state);
  if (typeof settings.showdown === 'boolean') return settings.showdown;
  return typeof settings.showdownEnabled === 'boolean' ? settings.showdownEnabled : true;
}
function roundsOf(state) {
  return Number.isFinite(state?.rounds) ? Math.max(0, Math.floor(state.rounds)) : 8;
}
function currentOf(state) {
  return Number.isFinite(state?.current) ? Math.max(0, Math.floor(state.current)) : 0;
}
function pickedGamesOf(state) {
  return toIdList(settingsOf(state).pickedGames, true);
}
function teamsOf(state) {
  const settings = settingsOf(state);
  return normalizeTeams(settings.teams, settings.participants);
}
function participantsOf(state) {
  const settings = settingsOf(state);
  if (Array.isArray(settings.participants) && settings.participants.length > 0) {
    return toIdList(settings.participants);
  }
  const fromTeams = teamsOf(state).flatMap((team) => team.members);
  return fromTeams.length > 0 ? toIdList(fromTeams) : Object.keys(state?.totals || {});
}
function leftIdsOf(state) {
  const settings = settingsOf(state);
  const result = toIdList(settings.left);
  if (Array.isArray(settings.participants)) {
    for (const person of settings.participants) {
      const id = plainObject(person) && person.left === true ? toId(person) : null;
      if (id !== null && !result.includes(id)) result.push(id);
    }
  }
  return result;
}
function rngFor(state, label) {
  return createRng(seedOf(state)).fork(label);
}

/**
 * Participant ids still taking part (players who left excluded).
 * @param {object} state - The Olympiad state.
 * @returns {string[]} Active participant ids, in participant order.
 */
export function activeParticipants(state) {
  const left = new Set(leftIdsOf(state));
  return participantsOf(state).filter((id) => !left.has(id));
}

/**
 * Multiplier for state.current: 1x normally, 1.5x in the last third of
 * the regular rounds, 2x in the last regular round.
 * @param {object} state - The Olympiad state.
 * @returns {number} The multiplier for the current round.
 */
export function roundMultiplier(state) {
  const rounds = roundsOf(state);
  const current = currentOf(state);
  if (rounds <= 0) return 1;
  if (current >= rounds - 1) return 2;
  return current >= Math.floor((2 * rounds) / 3) ? 1.5 : 1;
}

function totalFor(state, id, teamsMode) {
  const value = Number((teamsMode ? state?.teamTotals : state?.totals)?.[String(id)]);
  return Number.isFinite(value) ? value : 0;
}

function winsFor(state, id, teamsMode) {
  const map = teamsMode ? settingsOf(state).teamRoundWins : settingsOf(state).roundWins;
  const value = Number(map?.[String(id)]);
  return Number.isFinite(value) ? value : 0;
}

function rankIds(state, ids, teamsMode) {
  const order = new Map(ids.map((id, index) => [id, index]));
  return ids.slice().sort((a, b) => {
    const byTotal = totalFor(state, b, teamsMode) - totalFor(state, a, teamsMode);
    if (byTotal !== 0) return byTotal;
    const byWins = winsFor(state, b, teamsMode) - winsFor(state, a, teamsMode);
    return byWins !== 0 ? byWins : order.get(a) - order.get(b);
  });
}

function championOf(state) {
  const direct = toId(settingsOf(state).champion ?? state?.champion);
  if (direct !== null) return direct;
  const wins = plainObject(state?.showdown?.wins);
  if (wins) {
    for (const [id, value] of Object.entries(wins)) {
      if (Number(value) >= 2) return String(id);
    }
  }
  return null;
}

function contenderIds(state, teamsMode) {
  if (!teamsMode) return activeParticipants(state);
  const teams = teamsOf(state);
  if (teams.length === 0) return activeParticipants(state);
  const left = new Set(leftIdsOf(state));
  return teams
    .filter((team) => team.members.length === 0 || team.members.some((id) => !left.has(id)))
    .map((team) => team.id);
}

// Fill missing canonical fields on an already-cloned state, so transitions
// also work for hand-built states carrying only the documented fields.
function prepareState(state) {
  const settings = plainObject(state.settings) || {};
  state.settings = settings;
  const participants = participantsOf(state);
  const teams = teamsOf(state);
  const left = leftIdsOf(state);
  state.type = state.type === 'teams' ? 'teams' : 'solo';
  state.rounds = roundsOf(state);
  state.current = currentOf(state);
  if (!Array.isArray(state.played)) state.played = [];
  if (!Array.isArray(state.history)) state.history = [];
  if (!plainObject(state.totals)) state.totals = {};
  if (!plainObject(state.teamTotals)) state.teamTotals = {};
  if (state.showdown === undefined) state.showdown = null;
  settings.participants = participants;
  settings.teams = teams;
  settings.left = left;
  settings.pickedGames = pickedGamesOf(state);
  settings.gameChoice = gameChoiceOf(state);
  settings.filters = filtersOf(state);
  settings.seed = seedOf(state);
  settings.showdown = showdownOn(state);
  const champion = toId(settings.champion);
  if (champion !== null) settings.champion = champion;
  if (!plainObject(settings.roundWins)) settings.roundWins = {};
  if (!plainObject(settings.teamRoundWins)) settings.teamRoundWins = {};
  for (const id of participants) {
    if (settings.roundWins[id] === undefined) settings.roundWins[id] = 0;
    if (state.totals[id] === undefined) state.totals[id] = 0;
  }
  for (const team of teams) {
    if (settings.teamRoundWins[team.id] === undefined) settings.teamRoundWins[team.id] = 0;
    if (state.type === 'teams' && state.teamTotals[team.id] === undefined) state.teamTotals[team.id] = 0;
  }
  return state;
}

/**
 * Create the initial Olympiad state described in docs/olympiad.md.
 * @param {object} options - type, rounds, gameChoice ('pick'|'random'|'vote'),
 *   pickedGames, filters ({dimension, kind}), showdown (boolean, default true),
 *   participants, teams, seed.
 * @returns {object} The initial Olympiad state.
 */
export function createOlympiad(options = {}) {
  const opts = plainObject(options) || {};
  const rawType = String(opts.type ?? opts.mode ?? 'solo').toLowerCase();
  const type = rawType === 'teams' || rawType === 'team' ? 'teams' : 'solo';
  const gameChoice = normalizeGameChoice(opts.gameChoice);
  const participantList = Array.isArray(opts.participants ?? opts.players) ? (opts.participants ?? opts.players) : [];
  const teams = normalizeTeams(opts.teams, participantList);
  let participants = toIdList(participantList);
  if (participants.length === 0) participants = toIdList(teams.flatMap((team) => team.members));
  const pickedGames = toIdList(opts.pickedGames, true);
  const rounds = gameChoice === 'pick'
    ? pickedGames.length
    : Number.isFinite(opts.rounds) ? Math.max(0, Math.floor(opts.rounds)) : 8;
  return {
    type,
    rounds,
    current: 0,
    played: [],
    totals: Object.fromEntries(participants.map((id) => [id, 0])),
    teamTotals: type === 'teams' ? Object.fromEntries(teams.map((team) => [team.id, 0])) : {},
    history: [],
    showdown: null,
    settings: {
      gameChoice,
      pickedGames,
      filters: normalizeFilters(
        plainObject(opts.filters) ? opts.filters : { dimension: opts.dimension, kind: opts.kind },
      ),
      showdown: Boolean(opts.showdown ?? opts.showdownEnabled ?? true),
      participants,
      teams,
      seed: opts.seed ?? 0,
      left: [],
      roundWins: Object.fromEntries(participants.map((id) => [id, 0])),
      teamRoundWins: Object.fromEntries(teams.map((team) => [team.id, 0])),
    },
  };
}

/**
 * Catalog games playable now: matching type, fitting the active
 * participant count and the dimension/kind filters, and not yet played
 * in the current cycle (the cycle resets once every eligible game has
 * been played). Hidden games are never eligible.
 * @param {object} state - The Olympiad state.
 * @param {object[]} catalog - Game metadata ({id, modes, players, showdown, kind, dimension}).
 * @returns {object[]} Eligible catalog entries (copies), in catalog order.
 */
export function eligibleGames(state, catalog) {
  const neededMode = state?.type === 'teams' ? 'teams' : 'ffa';
  const count = activeParticipants(state).length;
  const filters = filtersOf(state);
  const eligible = visibleGames(catalog)
    .filter((entry) => plainObject(entry))
    .filter((entry) => !Array.isArray(entry.modes) || entry.modes.length === 0 || entry.modes.includes(neededMode))
    .filter((entry) => typeof entry.players?.min !== 'number' || count >= entry.players.min)
    .filter((entry) => typeof entry.players?.max !== 'number' || count <= entry.players.max)
    .filter((entry) => filters.dimension === 'both' || knownDimension(entry.dimension) === filters.dimension)
    .filter((entry) => filters.kind === 'both' || knownKind(entry.kind) === filters.kind)
    .map((entry) => clonePlain(entry) ?? { ...entry });
  // Walk the played history keeping only the current cycle: the set
  // clears each time it covers every eligible game, so later cycles
  // exclude only the games played since the last reset.
  const eligibleIds = eligible.map((entry) => toId(entry)).filter((id) => id !== null);
  const inCycle = new Set();
  for (const id of toIdList(state?.played, true)) {
    if (!eligibleIds.includes(id)) continue;
    inCycle.add(id);
    if (inCycle.size >= eligibleIds.length && eligibleIds.length > 0) inCycle.clear();
  }
  const fresh = eligible.filter((entry) => !inCycle.has(toId(entry) ?? ''));
  return fresh.length > 0 ? fresh : eligible;
}

/**
 * Next game: pick returns the next picked id, random a seeded draw from
 * the eligible games (preferring a kind/dimension unlike the previous
 * game), vote returns {vote: [three ids]} offering a mix where possible.
 * Null if none.
 * @param {object} state - The Olympiad state.
 * @param {object[]} catalog - Game metadata objects.
 * @returns {string|object|null} A game id, a vote offer, or null.
 */
export function nextGame(state, catalog) {
  const choice = gameChoiceOf(state);
  const current = currentOf(state);
  if (choice === 'pick') return pickedGamesOf(state)[current] ?? null;
  const eligible = eligibleGames(state, catalog);
  if (choice === 'vote') {
    const offered = mixedVoteOffers(state, eligible);
    return { vote: offered.map((entry) => toId(entry)).filter((id) => id !== null) };
  }
  if (eligible.length === 0) return null;
  const pool = alternationPool(state, catalog, eligible);
  return toId(rngFor(state, `next-${current}`).pick(pool));
}

/**
 * Resolve ballots to the winning game id: most votes wins, ties are
 * broken by the seeded rng. Accepts a list of ids, a voter-to-game map,
 * or a game-to-count tally.
 * @param {object} state - The Olympiad state.
 * @param {Array|object|string} votes - The ballots cast.
 * @returns {string|null} The winning game id, or null without votes.
 */
export function resolveVote(state, votes) {
  const counts = new Map();
  const order = [];
  function addVote(rawId, weight = 1) {
    const id = toId(rawId);
    if (id === null) return;
    if (!counts.has(id)) {
      counts.set(id, 0);
      order.push(id);
    }
    counts.set(id, counts.get(id) + (Number.isFinite(weight) ? Math.max(0, weight) : 0));
  }
  if (Array.isArray(votes)) {
    for (const entry of votes) {
      if (plainObject(entry)) {
        addVote(entry.gameId ?? entry.id ?? entry.vote ?? entry.choice, entry.count ?? entry.weight ?? 1);
      } else {
        addVote(entry);
      }
    }
  } else if (typeof votes === 'string') {
    addVote(votes);
  } else if (plainObject(votes)) {
    for (const [key, value] of Object.entries(votes)) {
      if (typeof value === 'number') addVote(key, value);
      else if (typeof value === 'string') addVote(value);
      else if (plainObject(value)) addVote(value.gameId ?? value.id ?? value.vote ?? value.choice, value.count ?? 1);
    }
  }
  if (order.length === 0) return null;
  const best = Math.max(...order.map((id) => counts.get(id)));
  const tied = order.filter((id) => counts.get(id) === best);
  if (tied.length === 1) return tied[0];
  return rngFor(state, `vote-tie-${currentOf(state)}-${tied.join('|')}`).pick(tied) ?? tied[0];
}

function bonusFor(results, id) {
  const value = Number(results?.bonus?.[String(id)]);
  return Number.isFinite(value) ? Math.min(20, Math.max(0, value)) : 0;
}

function resolveRoster(state, participantsInRound) {
  if (Array.isArray(participantsInRound)) {
    return { ids: toIdList(participantsInRound), count: participantsInRound.length, raw: participantsInRound };
  }
  if (typeof participantsInRound === 'number' && Number.isFinite(participantsInRound)) {
    return { ids: [], count: Math.max(0, Math.floor(participantsInRound)), raw: [] };
  }
  const ids = activeParticipants(state);
  return { ids, count: ids.length, raw: [] };
}

function playerTeamMapOf(state, rawRound) {
  const map = new Map();
  for (const team of teamsOf(state)) {
    for (const member of team.members) {
      if (!map.has(member)) map.set(member, team.id);
    }
  }
  for (const source of [rawRound, settingsOf(state).participants]) {
    if (!Array.isArray(source)) continue;
    for (const entry of source) {
      if (!plainObject(entry) || entry.team === null || entry.team === undefined) continue;
      const id = toId(entry);
      const teamId = toId(entry.team);
      if (id !== null && teamId !== null && !map.has(id)) map.set(id, teamId);
    }
  }
  return map;
}

// Ordered team groups (best first) from teamRanking, or derived from the
// player ranking by first appearance when only that is present.
function teamGroupsOf(state, results, rawRound) {
  const playerTeam = playerTeamMapOf(state, rawRound);
  const teamIds = new Set(teamsOf(state).map((team) => team.id));
  if (Array.isArray(results?.teamRanking) && results.teamRanking.length > 0) {
    const groups = [];
    for (const group of results.teamRanking) {
      const resolved = [];
      for (const entry of Array.isArray(group) ? group : [group]) {
        const id = toId(entry);
        if (id === null) continue;
        const teamId = !teamIds.has(id) && playerTeam.has(id) ? playerTeam.get(id) : id;
        if (!resolved.includes(teamId)) resolved.push(teamId);
      }
      if (resolved.length > 0) groups.push(resolved);
    }
    return groups;
  }
  if (Array.isArray(results?.ranking)) {
    const groups = [];
    const seen = new Set();
    for (const group of results.ranking) {
      for (const entry of Array.isArray(group) ? group : [group]) {
        const player = toId(entry);
        if (player === null) continue;
        const teamId = playerTeam.get(player) ?? player;
        if (!seen.has(teamId)) {
          seen.add(teamId);
          groups.push([teamId]);
        }
      }
    }
    return groups;
  }
  return [];
}

/**
 * Points for one round, by participant. Solo: 10 * (N - place + 1) with
 * place the 1-based ranking group. Teams: round(10 * N * (T - place + 1) / T)
 * per member. Bonus is capped at 20, the multiplier applies last, and
 * totals are rounded to integers.
 * @param {object} state - Olympiad state (its current round sets the multiplier).
 * @param {object} results - Game results ({ranking, teamRanking, bonus}).
 * @param {Array|number} [participantsInRound] - Round participants, or their count.
 * @returns {object} Round points by participant id.
 */
export function roundPoints(state, results, participantsInRound) {
  const roster = resolveRoster(state, participantsInRound);
  const multiplier = roundMultiplier(state);
  const points = {};
  for (const id of roster.ids) points[id] = Math.round(bonusFor(results, id) * multiplier);
  if (!plainObject(results)) return points;
  const scored = new Set();
  function award(rawId, base) {
    const id = toId(rawId);
    if (id === null || scored.has(id)) return;
    scored.add(id);
    points[id] = Math.round((Math.max(0, base) + bonusFor(results, id)) * multiplier);
  }
  if (state?.type !== 'teams') {
    (Array.isArray(results.ranking) ? results.ranking : []).forEach((group, index) => {
      const base = 10 * (roster.count - index);
      for (const entry of Array.isArray(group) ? group : [group]) award(entry, base);
    });
    return points;
  }
  const groups = teamGroupsOf(state, results, roster.raw);
  if (groups.length === 0) return points;
  const byId = new Map(teamsOf(state).map((team) => [team.id, team]));
  const rosterSet = new Set(roster.ids);
  const membersByTeam = new Map();
  for (const [player, teamId] of playerTeamMapOf(state, roster.raw)) {
    if (!membersByTeam.has(teamId)) membersByTeam.set(teamId, []);
    membersByTeam.get(teamId).push(player);
  }
  groups.forEach((group, index) => {
    const base = Math.round((10 * roster.count * (groups.length - index)) / groups.length);
    for (const teamId of group) {
      let members = byId.get(teamId)?.members ?? membersByTeam.get(teamId) ?? [];
      if (members.length === 0 && rosterSet.has(teamId)) members = [teamId];
      for (const member of members) {
        if (roster.ids.length === 0 || rosterSet.has(member)) award(member, base);
      }
    }
  });
  return points;
}

/**
 * Record a finished round: new totals and team totals, round wins,
 * history entry, played game and next round index.
 * @param {object} state - The Olympiad state before the round.
 * @param {string} gameId - The game just played.
 * @param {object} results - Game results ({ranking, teamRanking, bonus, highlights}).
 * @param {Array|number} [participantsInRound] - Round participants, or their count.
 * @returns {object} The new Olympiad state.
 */
export function applyRound(state, gameId, results, participantsInRound) {
  const next = prepareState(cloneState(state));
  const points = roundPoints(state, results, participantsInRound);
  for (const [id, value] of Object.entries(points)) {
    next.totals[id] = (Number(next.totals[id]) || 0) + value;
  }
  const rawRound = Array.isArray(participantsInRound) ? participantsInRound : [];
  if (next.type === 'teams') {
    for (const team of teamsOf(next)) {
      let gained = 0;
      for (const member of team.members) gained += Number(points[member]) || 0;
      next.teamTotals[team.id] = (Number(next.teamTotals[team.id]) || 0) + gained;
    }
    for (const teamId of teamGroupsOf(state, results, rawRound)[0] ?? []) {
      next.settings.teamRoundWins[teamId] = (Number(next.settings.teamRoundWins[teamId]) || 0) + 1;
    }
  } else {
    const firstGroup = Array.isArray(results?.ranking?.[0]) ? results.ranking[0] : [];
    for (const entry of firstGroup) {
      const id = toId(entry);
      if (id !== null) next.settings.roundWins[id] = (Number(next.settings.roundWins[id]) || 0) + 1;
    }
  }
  const playedId = toId(gameId);
  if (playedId !== null) next.played.push(playedId);
  const highlights = Array.isArray(results?.highlights) ? clonePlain(results.highlights) ?? [] : [];
  // Keep the round's ranking with the history so the merged score
  // screen can show this round's places next to the totals.
  const roundRanking = next.type === 'teams' ? results?.teamRanking : results?.ranking;
  const ranking = Array.isArray(roundRanking) ? clonePlain(roundRanking) ?? [] : [];
  next.history.push({ gameId: playedId, points: { ...points }, highlights, ranking });
  next.current = currentOf(state) + 1;
  return next;
}

/**
 * Whether all regular rounds have been played.
 * @param {object} state - The Olympiad state.
 * @returns {boolean} True when current has reached the round count.
 */
export function isRegularDone(state) {
  return currentOf(state) >= roundsOf(state);
}

/**
 * Start the showdown between the top two active players or teams, the
 * leader starting at 1-0. Returns a state with showdown still null when
 * the showdown is off, the regular rounds are not done, or fewer than
 * two contenders remain.
 * @param {object} state - The Olympiad state.
 * @returns {object} The new Olympiad state.
 */
export function startShowdown(state) {
  const next = prepareState(cloneState(state));
  if (next.showdown || !showdownOn(next) || !isRegularDone(next)) return next;
  const teamsMode = next.type === 'teams';
  const ranked = rankIds(next, contenderIds(next, teamsMode), teamsMode);
  if (ranked.length < 2) return next;
  const [a, b] = ranked;
  next.showdown = { a, b, wins: { [a]: 1, [b]: 0 } };
  return next;
}

/**
 * Record one showdown game; first to 2 wins is champion. winnerSide is a
 * contender id or the side label 'a'/'b'. Starts the showdown first when
 * needed (regular rounds done and showdown on).
 * @param {object} state - The Olympiad state.
 * @param {string} winnerSide - Winning contender id, or 'a'/'b'.
 * @returns {object} The new Olympiad state.
 */
export function applyShowdownGame(state, winnerSide) {
  let next = prepareState(cloneState(state));
  if (!showdownOn(next) || championOf(next) !== null) return next;
  if (!plainObject(next.showdown)) {
    next = startShowdown(next);
    if (!plainObject(next.showdown)) return next;
  }
  const showdown = next.showdown;
  if (!plainObject(showdown.wins)) showdown.wins = { [showdown.a]: 1, [showdown.b]: 0 };
  if (showdown.wins[showdown.a] === undefined) showdown.wins[showdown.a] = 1;
  if (showdown.wins[showdown.b] === undefined) showdown.wins[showdown.b] = 0;
  const wanted = toId(winnerSide);
  let winner = null;
  if (wanted !== null && wanted === toId(showdown.a)) winner = showdown.a;
  else if (wanted !== null && wanted === toId(showdown.b)) winner = showdown.b;
  else if (winnerSide === 'a') winner = showdown.a;
  else if (winnerSide === 'b') winner = showdown.b;
  if (winner === null || winner === undefined) return next;
  showdown.wins[winner] = (Number(showdown.wins[winner]) || 0) + 1;
  if (showdown.wins[winner] >= 2) next.settings.champion = winner;
  return next;
}

/**
 * Whether the Olympiad needs no more games: a champion is decided, or
 * the regular rounds are done with the showdown off or impossible.
 * @param {object} state - The Olympiad state.
 * @returns {boolean} True when finished.
 */
export function isFinished(state) {
  if (championOf(state) !== null) return true;
  if (!isRegularDone(state)) return false;
  if (!showdownOn(state)) return true;
  return contenderIds(state, state?.type === 'teams').length < 2;
}

/**
 * Final ordering: champion first, then by total, ties broken by round
 * wins then participant order. Solo returns player ids, teams team ids.
 * @param {object} state - The Olympiad state.
 * @returns {string[]} Ids in final standing order.
 */
export function finalStandings(state) {
  const teamsMode = state?.type === 'teams';
  let ids = teamsMode ? teamsOf(state).map((team) => team.id) : participantsOf(state);
  if (ids.length === 0) ids = participantsOf(state);
  const extras = teamsMode && teamsOf(state).length > 0 ? state?.teamTotals : state?.totals;
  for (const id of plainObject(extras) ? Object.keys(extras) : []) {
    if (!ids.includes(id)) ids.push(id);
  }
  const ranked = rankIds(state, ids, teamsMode);
  const champion = championOf(state);
  if (champion !== null) {
    const index = ranked.indexOf(champion);
    if (index >= 0) ranked.splice(index, 1);
    ranked.unshift(champion);
  }
  return ranked;
}

/**
 * Mark a participant as left: keeps points and standing, but is excluded
 * from further rounds and from the showdown.
 * @param {object} state - The Olympiad state.
 * @param {string} id - The participant id that left.
 * @returns {object} The new Olympiad state.
 */
export function removeParticipant(state, id) {
  const next = prepareState(cloneState(state));
  const participantId = toId(id);
  if (participantId !== null && !next.settings.left.includes(participantId)) {
    next.settings.left.push(participantId);
  }
  return next;
}

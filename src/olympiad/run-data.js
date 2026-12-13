// Pure Olympiad run data: participants, standings rows, round planning
// and showdown contenders. Functions take plain data and return plain
// data; the driver in run.js owns the sequence of scenes.

import { createRng } from '../engine/rng.js';
import { visibleGames } from '../../games/registry.js';
import {
  activeParticipants,
  isRegularDone,
  nextGame,
  resolveVote,
  roundMultiplier,
  startShowdown,
} from './olympiad.js';

/**
 * Read a plain id from a participant given as a string or an object.
 * @param {*} participant - The participant entry.
 * @returns {string|null} The participant id, or null.
 */
function participantId(participant) {
  if (typeof participant === 'string') return participant;
  return participant && participant.id !== null && participant.id !== undefined
    ? String(participant.id)
    : null;
}

/**
 * Coerce a participant entry into a plain participant object.
 * @param {*} participant - The entry as given by the caller.
 * @param {number} index - Fallback slot for bare id strings.
 * @returns {object} A participant object copy.
 */
function participantObject(participant, index) {
  if (participant && typeof participant === 'object') return { ...participant };
  const id = participantId(participant);
  return { id, name: id, slot: index, team: null, isBot: false, difficulty: null };
}

/**
 * Copy a participant list into plain participant objects.
 * @param {Array} participants - Entries as strings or objects.
 * @returns {Array<object>} Participant copies, slot order kept.
 */
export function copyParticipants(participants) {
  return (Array.isArray(participants) ? participants : [])
    .map((participant, index) => participantObject(participant, index));
}

/**
 * Copy a team list, keeping only the members still in the round.
 * @param {Array} teams - Team objects with members.
 * @param {Set<string>|null} keepIds - Members to keep, or null for all.
 * @returns {Array<object>} Team copies with copied member lists.
 */
export function copyTeams(teams, keepIds = null) {
  return (Array.isArray(teams) ? teams : []).map((team) => ({
    ...team,
    members: (Array.isArray(team.members) ? team.members : [])
      .map((member) => String(member))
      .filter((member) => !keepIds || keepIds.has(member)),
  }));
}

/**
 * Team definitions merged from the caller list and the Olympiad state.
 * @param {object} state - The Olympiad state.
 * @param {Array} teams - Caller team objects (names, colors).
 * @returns {Array<object>} Team definitions in state order.
 */
export function teamDefinitions(state, teams) {
  const caller = new Map(copyTeams(teams).map((team) => [String(team.id), team]));
  const fromState = state?.settings?.teams;
  const source = Array.isArray(fromState) && fromState.length > 0 ? fromState : teams;
  return copyTeams(source).map((team) => ({
    ...(caller.get(String(team.id)) || {}),
    ...team,
    name: team.name || caller.get(String(team.id))?.name || String(team.id),
  }));
}

/**
 * Whether a showdown can still happen once the regular rounds end.
 * @param {object} state - The Olympiad state.
 * @returns {boolean} True when two contenders remain and it is on.
 */
export function showdownPending(state) {
  if (state?.settings?.showdown === false) return false;
  if (state?.type === 'teams') {
    const left = new Set(state.settings?.left || []);
    const contenders = (state.settings?.teams || [])
      .filter((team) => (team.members || []).some((member) => !left.has(member)));
    return contenders.length >= 2;
  }
  return activeParticipants(state).length >= 2;
}

/**
 * Display name for a player id or team id in the given lists.
 * @param {string} id - The id to name.
 * @param {Array<object>} participants - Participant objects.
 * @param {Array<object>} teams - Team objects.
 * @returns {string} The display name, or the id itself.
 */
function nameFor(id, participants, teams) {
  const key = String(id);
  const player = participants.find((entry) => String(entry.id) === key);
  if (player) return player.name || key;
  const team = teams.find((entry) => String(entry.id) === key);
  return team ? team.name || key : key;
}

/**
 * Active participants for the next regular round (left players out).
 * @param {object} state - The Olympiad state.
 * @param {Array} participants - All participant objects.
 * @returns {Array<object>} Participant copies still taking part.
 */
export function roundParticipants(state, participants) {
  const active = new Set(activeParticipants(state));
  const all = copyParticipants(participants);
  if (all.length === 0) {
    return [...active].map((id, index) => participantObject(id, index));
  }
  return all.filter((participant) => active.has(String(participant.id)));
}

/**
 * Standings rows sorted best first, with last-round points and the
 * previous position, for the standings and final scenes.
 * @param {object} state - The Olympiad state after the last round.
 * @param {Array} participants - Participant objects.
 * @param {Array} [teams] - Team objects, for teams Olympiads.
 * @returns {Array<object>} Rows with id, name, totals and left flags.
 */
export function buildStandings(state, participants, teams = []) {
  const allPlayers = copyParticipants(participants);
  const allTeams = teamDefinitions(state, teams);
  const last = Array.isArray(state?.history) ? state.history[state.history.length - 1] : null;
  const lastPoints = last && last.points && typeof last.points === 'object' ? last.points : {};
  // This round's places (cumulative group places), for the merged
  // score screen that shows the round result above the totals.
  const roundPlaceById = new Map();
  if (last && Array.isArray(last.ranking)) {
    let place = 1;
    for (const group of last.ranking) {
      const ids = (Array.isArray(group) ? group : [group]).map((entry) => String(entry));
      for (const id of ids) {
        if (!roundPlaceById.has(id)) roundPlaceById.set(id, place);
      }
      place += ids.length;
    }
  }
  const left = new Set(state?.settings?.left || []);
  const wins = state?.settings?.roundWins || {};
  const teamWins = state?.settings?.teamRoundWins || {};
  let rows;
  if (state?.type === 'teams' && allTeams.length > 0) {
    rows = allTeams.map((team, index) => {
      const gained = (team.members || []).reduce(
        (sum, member) => sum + (Number(lastPoints[member]) || 0), 0,
      );
      const total = Number(state.teamTotals?.[team.id]) || 0;
      const memberPlayers = (team.members || [])
        .map((member) => allPlayers.find((p) => String(p.id) === String(member)))
        .filter(Boolean);
      return {
        id: String(team.id), teamId: String(team.id), name: team.name || String(team.id),
        total, lastPoints: gained, roundPoints: gained,
        roundPlace: roundPlaceById.get(String(team.id)) ?? null,
        previousTotal: total - gained, wins: teamWins[team.id] || 0,
        left: (team.members || []).every((member) => left.has(String(member))),
        player: memberPlayers[0] || null, players: memberPlayers, team, order: index,
      };
    });
  } else {
    const ids = allPlayers.length > 0
      ? allPlayers.map((player) => String(player.id))
      : Object.keys(state?.totals || {});
    rows = ids.map((id, index) => {
      const total = Number(state?.totals?.[id]) || 0;
      const gained = Number(lastPoints[id]) || 0;
      const player = allPlayers.find((entry) => String(entry.id) === id) || null;
      return {
        id, playerId: id, name: player ? player.name || id : id,
        total, lastPoints: gained, roundPoints: gained,
        roundPlace: roundPlaceById.get(id) ?? null,
        previousTotal: total - gained, wins: wins[id] || 0,
        left: left.has(id), player, players: player ? [player] : [], team: null, order: index,
      };
    });
  }
  const byPrevious = rows.slice().sort((a, b) => (
    b.previousTotal - a.previousTotal || a.order - b.order
  ));
  byPrevious.forEach((row, index) => { row.previousRank = index + 1; });
  rows.sort((a, b) => b.total - a.total || b.wins - a.wins || a.order - b.order);
  rows.forEach((row, index) => { row.rank = index + 1; });
  return rows;
}

/**
 * Highlights of the most recently completed round, at most three lines.
 * @param {object} state - The Olympiad state.
 * @returns {string[]} Short highlight lines.
 */
export function lastHighlights(state) {
  const history = Array.isArray(state?.history) ? state.history : [];
  const last = history[history.length - 1];
  return last && Array.isArray(last.highlights) ? last.highlights.slice(0, 3) : [];
}

/**
 * Plan the next regular round without playing it.
 * @param {object} state - The Olympiad state.
 * @param {Array<object>} catalog - Game metadata entries.
 * @returns {object} A vote step, a match step, or a done step (plain data).
 */
export function planNextRound(state, catalog) {
  const base = {
    round: (Number(state?.current) || 0) + 1,
    rounds: Number(state?.rounds) || 0,
    multiplier: roundMultiplier(state),
  };
  if (isRegularDone(state)) return { type: 'done', ...base };
  const picked = nextGame(state, catalog);
  if (picked && typeof picked === 'object' && Array.isArray(picked.vote)) {
    return { type: 'vote', ...base, options: picked.vote.slice() };
  }
  if (typeof picked === 'string') return { type: 'match', ...base, gameId: picked };
  return { type: 'done', ...base };
}

/**
 * Contenders and players for the final showdown (top two players, or
 * the members of the top two teams in a teams Olympiad).
 * @param {object} state - The Olympiad state, regular rounds done.
 * @param {Array} participants - Participant objects.
 * @param {Array} [teams] - Team objects.
 * @returns {object} Plain data: state, a, b, names, players and teams.
 */
export function showdownParticipants(state, participants, teams = []) {
  const ready = state?.showdown ? state : startShowdown(state);
  const allPlayers = copyParticipants(participants);
  const empty = { state: ready, a: null, b: null, aName: '', bName: '', players: [], teams: [] };
  if (!ready?.showdown) return empty;
  const { a, b } = ready.showdown;
  const findPlayer = (id) => allPlayers.find((p) => String(p.id) === String(id))
    || participantObject(String(id), 0);
  if (ready.type !== 'teams') {
    return {
      ...empty, a, b,
      aName: nameFor(a, allPlayers, []), bName: nameFor(b, allPlayers, []),
      players: [findPlayer(a), findPlayer(b)].map((p) => ({ ...p, team: null })),
      teams: [],
    };
  }
  const definitions = teamDefinitions(ready, teams);
  const active = new Set(activeParticipants(ready));
  const selected = [a, b].map((id) => definitions.find((t) => String(t.id) === String(id)))
    .filter(Boolean)
    .map((team) => ({
      ...team,
      members: (team.members || []).filter((member) => active.has(String(member))),
    }));
  const players = selected.flatMap((team) => team.members.map((id) => findPlayer(id)));
  return {
    ...empty, a, b,
    aName: nameFor(a, allPlayers, definitions),
    bName: nameFor(b, allPlayers, definitions),
    players, teams: selected,
  };
}

/**
 * Seeded pick of the showdown game: a duel game (`showdown: true`) for
 * solo, any teams-mode game fitting the two teams otherwise.
 * @param {object} state - The Olympiad state, regular rounds done.
 * @param {Array<object>} catalog - Game metadata entries.
 * @param {Array} [participants] - Participant objects.
 * @param {Array} [teams] - Team objects.
 * @returns {string|null} The showdown game id, or null when none fits.
 */
export function showdownGameId(state, catalog, participants = [], teams = []) {
  const info = showdownParticipants(state, participants, teams);
  if (!info.a) return null;
  const count = info.players.length;
  const neededMode = state?.type === 'teams' ? 'teams' : 'ffa';
  const candidates = visibleGames(catalog).filter((entry) => entry
    && Array.isArray(entry.modes) && entry.modes.includes(neededMode)
    && (state?.type === 'teams' || entry.showdown === true)
    && (typeof entry.players?.min !== 'number' || count >= entry.players.min)
    && (typeof entry.players?.max !== 'number' || count <= entry.players.max)
    && (state?.type !== 'teams' || !entry.teams
      || (2 >= entry.teams.min && 2 <= entry.teams.max)));
  if (candidates.length === 0) return null;
  const wins = info.state.showdown.wins || {};
  const played = Object.values(wins).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const seed = state?.settings?.seed ?? state?.seed ?? 0;
  return createRng(seed).fork(`showdown-${played}`).pick(candidates)?.id ?? null;
}

/**
 * Winner of a showdown game from its results, or null for a tie.
 * @param {object} state - The Olympiad state with a showdown started.
 * @param {object} results - Game results ({ranking, teamRanking}).
 * @param {Array} [teams] - Team objects, to derive teams from players.
 * @returns {string|null} The winning contender id (`a` or `b` side).
 */
export function showdownWinner(state, results, teams = []) {
  const showdown = state?.showdown;
  if (!showdown || !results) return null;
  const contenders = [String(showdown.a), String(showdown.b)];
  const topGroup = (groups) => {
    if (!Array.isArray(groups) || !Array.isArray(groups[0])) return null;
    const present = groups[0].map((entry) => String(entry)).filter((id) => contenders.includes(id));
    return present.length === 1 ? present[0] : null;
  };
  if (state.type === 'teams') {
    const fromTeams = topGroup(results.teamRanking);
    if (fromTeams) return fromTeams;
    const teamOf = new Map();
    for (const team of teamDefinitions(state, teams)) {
      for (const member of team.members || []) teamOf.set(String(member), String(team.id));
    }
    if (Array.isArray(results.ranking) && Array.isArray(results.ranking[0])) {
      const seen = [];
      for (const entry of results.ranking[0]) {
        const teamId = teamOf.get(String(entry));
        if (teamId && contenders.includes(teamId) && !seen.includes(teamId)) seen.push(teamId);
      }
      return seen.length === 1 ? seen[0] : null;
    }
    return null;
  }
  return topGroup(results.ranking);
}

/**
 * What the standings screen should announce as next.
 * @param {object} state - The Olympiad state after a round.
 * @param {Array<object>} catalog - Game metadata entries.
 * @returns {object} Plain data: label, isVote, gameId, options, multiplier.
 */
export function nextPreview(state, catalog) {
  if (!isRegularDone(state)) {
    const plan = planNextRound(state, catalog);
    if (plan.type === 'vote') {
      return { label: 'Vote next', isVote: true, gameId: null, options: plan.options, multiplier: plan.multiplier };
    }
    const entry = (catalog || []).find((game) => game && game.id === plan.gameId);
    return {
      label: entry ? `Next: ${entry.title}` : 'Next round', isVote: false,
      gameId: plan.gameId || null, options: [], multiplier: plan.multiplier,
    };
  }
  if (showdownPending(state)) {
    return { label: 'Final showdown', isVote: false, gameId: null, options: [], multiplier: 1 };
  }
  return { label: '', isVote: false, gameId: null, options: [], multiplier: 1 };
}

/**
 * Resolve vote ballots (any form `resolveVote` accepts, plus a bare
 * game id) to a game id, falling back to a seeded pick with no votes.
 * @param {object} state - The Olympiad state.
 * @param {Array<string>} options - Offered game ids.
 * @param {*} votes - The ballots, a game id, or {gameId}.
 * @returns {string|null} The winning game id, or null without options.
 */
export function voteWinner(state, options, votes) {
  if (typeof votes === 'string') return votes;
  if (votes && typeof votes === 'object' && !Array.isArray(votes)
    && typeof votes.gameId === 'string') return votes.gameId;
  const winner = resolveVote(state, votes);
  if (winner) return winner;
  if (options.length === 0) return null;
  const seed = state?.settings?.seed ?? state?.seed ?? 0;
  return createRng(seed).fork(`vote-fallback-${state?.current || 0}`).pick(options) ?? null;
}


import { playerName, teamScores } from './rules.js';

/**
 * Group ids by a key function, best key first, equal keys sharing a group.
 * @param {Array<string>} ids - Player ids in participant order.
 * @param {Function} keyOf - Gets a comparable key string for an id.
 * @param {Function} compare - Orders two ids' players (negative: a first).
 * @param {object} byId - Player state by id.
 * @returns {Array<Array<string>>} Ranking groups.
 */
function groupsBy(ids, byId, compare) {
  const sorted = ids.slice().sort((a, b) => compare(byId[a], byId[b]));
  const groups = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && compare(byId[last[0]], byId[id]) === 0) {
      last.push(id);
    } else {
      groups.push([id]);
    }
  }
  return groups;
}

/**
 * Build results: ranking by knockouts (ties by fewer deaths), team ranking
 * the same way by team totals, +2 bonus per knockout capped at 20, and up
 * to three highlight lines.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results object.
 */
export function buildResults(state, ctx) {
  const byId = {};
  for (const player of state.players) byId[player.id] = player;
  const order = ctx.players.map((player) => player.id);
  const ranking = groupsBy(order, byId, (a, b) => {
    if (b.kos !== a.kos) return b.kos - a.kos;
    return (a.deaths || 0) - (b.deaths || 0);
  });

  const output = { ranking };

  const bonus = {};
  for (const player of state.players) {
    const value = Math.min(20, (player.kos || 0) * 2);
    if (value > 0) bonus[player.id] = value;
  }
  if (Object.keys(bonus).length > 0) {
    output.bonus = bonus;
  }

  if (ctx.mode === 'teams') {
    const scores = teamScores(state, ctx);
    const deathsOf = {};
    for (const team of ctx.teams || []) {
      deathsOf[team.id] = (team.members || [])
        .reduce((total, id) => total + (byId[id] ? byId[id].deaths || 0 : 0), 0);
    }
    const teamIds = (ctx.teams || []).map((team) => team.id);
    const teamGroups = [];
    const sorted = teamIds.slice().sort((a, b) => {
      if (scores[b] !== scores[a]) return scores[b] - scores[a];
      return deathsOf[a] - deathsOf[b];
    });
    for (const id of sorted) {
      const last = teamGroups[teamGroups.length - 1];
      if (last && scores[last[0]] === scores[id] && deathsOf[last[0]] === deathsOf[id]) {
        last.push(id);
      } else {
        teamGroups.push([id]);
      }
    }
    output.teamRanking = teamGroups;
  }

  const highlights = [];
  const sortedPlayers = state.players.slice().sort((a, b) => b.kos - a.kos);
  const top = sortedPlayers[0];
  if (top && top.kos > 0) {
    highlights.push(`${playerName(ctx, top.id)} popped ${top.kos} ${top.kos === 1 ? 'rival' : 'rivals'}.`);
  }
  const streaks = state.players.slice().sort((a, b) => (b.bestStreak || 0) - (a.bestStreak || 0));
  if (streaks[0] && streaks[0].bestStreak >= 3) {
    highlights.push(`${playerName(ctx, streaks[0].id)} kept a ${streaks[0].bestStreak} knockout streak going.`);
  }
  const snipers = state.players.slice()
    .sort((a, b) => (b.longshotHeadshots || 0) - (a.longshotHeadshots || 0));
  if (snipers[0] && snipers[0].longshotHeadshots > 0) {
    highlights.push(`${playerName(ctx, snipers[0].id)} landed ${snipers[0].longshotHeadshots} Longshot headshots.`);
  }
  if (highlights.length > 0) {
    output.highlights = highlights.slice(0, 3);
  }
  return output;
}

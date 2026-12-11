const KO_BONUS = 4;
const MAX_BONUS = 20;

/**
 * Look up a display name for a player id.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The player id.
 * @returns {string} The name, or the id when unknown.
 */
export function playerName(ctx, id) {
  const info = (ctx.players || []).find((player) => player.id === id);
  return info ? info.name : id;
}

/**
 * Group player ids by a numeric key, best (largest) key first.
 * @param {Array<string>} ids - Player ids in participant order.
 * @param {object} byId - Player state by id.
 * @param {Function} keyOf - Gets the grouping key for a player id.
 * @returns {Array<Array<string>>} Ranking groups, best first.
 */
function groupsByKeyDesc(ids, byId, keyOf) {
  const sorted = ids.slice().sort((a, b) => keyOf(byId[b]) - keyOf(byId[a]));
  const groups = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && keyOf(byId[last[0]]) === keyOf(byId[id])) {
      last.push(id);
    } else {
      groups.push([id]);
    }
  }
  return groups;
}

/**
 * Build the team ranking for teams mode.
 * @param {object} byId - Player state by id.
 * @param {object} ctx - The simulation context.
 * @returns {Array<Array<string>>} Team ranking groups, best first.
 */
function teamRankingFor(byId, ctx) {
  const entries = ctx.teams.map((team) => {
    const members = team.members.map((id) => byId[id]).filter(Boolean);
    const alive = members.filter((member) => !member.out && !member.falling);
    const allOut = members.length > 0 && members.every((member) => member.out);
    const damageSum = alive.reduce((total, member) => total + member.damage, 0);
    let tick = -1;
    if (allOut) {
      tick = Math.max(...members.map((member) => member.outTick));
    } else if (alive.length === 0 && members.length > 0) {
      tick = Math.max(...members.map((member) => member.fallTick));
    }
    return {
      id: team.id, aliveCount: alive.length, damageSum, allOut, tick,
    };
  });
  const category = (entry) => (entry.aliveCount > 0 ? 0 : (entry.allOut ? 2 : 1));
  const sorted = entries.slice().sort((a, b) => {
    const byCategory = category(a) - category(b);
    if (byCategory !== 0) {
      return byCategory;
    }
    if (category(a) === 0) {
      return (b.aliveCount - a.aliveCount) || (a.damageSum - b.damageSum);
    }
    return b.tick - a.tick;
  });
  const ranking = [];
  for (const entry of sorted) {
    const last = ranking[ranking.length - 1];
    const lastEntry = last ? entries.find((item) => item.id === last[0]) : null;
    const same = lastEntry && category(lastEntry) === category(entry)
      && (category(entry) === 0
        ? lastEntry.aliveCount === entry.aliveCount && lastEntry.damageSum === entry.damageSum
        : lastEntry.tick === entry.tick);
    if (same) {
      last.push(entry.id);
    } else {
      ranking.push([entry.id]);
    }
  }
  return ranking;
}

/**
 * Rank survivors by damage, then falling and out players by when they fell.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results, with team ranking and KO bonuses in teams.
 */
export function buildResults(state, ctx) {
  const byId = {};
  for (const player of state.players) {
    byId[player.id] = player;
  }
  const order = ctx.players.map((player) => player.id);

  const survivors = order.filter((id) => !byId[id].out && !byId[id].falling);
  const falling = order.filter((id) => !byId[id].out && byId[id].falling);
  const outPlayers = order.filter((id) => byId[id].out && byId[id].outTick >= 0);
  const missing = order.filter((id) => byId[id].out && byId[id].outTick < 0);

  const survivorGroups = groupsByKeyDesc(survivors, byId, (player) => -player.damage);
  const ranking = [
    ...survivorGroups,
    ...groupsByKeyDesc(falling, byId, (player) => player.fallTick),
    ...groupsByKeyDesc(outPlayers, byId, (player) => player.outTick),
  ];
  if (missing.length > 0) {
    ranking.push(missing);
  }

  const output = { ranking };

  const bonus = {};
  for (const player of state.players) {
    if (player.kos > 0) {
      bonus[player.id] = Math.min(MAX_BONUS, player.kos * KO_BONUS);
    }
  }
  if (Object.keys(bonus).length > 0) {
    output.bonus = bonus;
  }

  if (ctx.mode === 'teams') {
    output.teamRanking = teamRankingFor(byId, ctx);
  }

  const highlights = [];
  const topKo = state.players.slice().sort((a, b) => b.kos - a.kos)[0];
  if (topKo && topKo.kos > 0) {
    highlights.push(`${playerName(ctx, topKo.id)} knocked out ${topKo.kos} ${topKo.kos === 1 ? 'person' : 'people'}.`);
  }
  if (ranking.length > 0 && ranking[0].length > 0) {
    highlights.push(`${playerName(ctx, ranking[0][0])} finished highest.`);
  }
  if (state.suddenStarted) {
    highlights.push('Sudden death shrank the island to almost nothing.');
  }
  if (highlights.length > 0) {
    output.highlights = highlights.slice(0, 3);
  }
  return output;
}

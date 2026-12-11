// Match ranking: round wins first, then knockouts, then fewer deaths.

const KO_BONUS = 2;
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
 * Cumulative stats for a player, with zero defaults when missing.
 * @param {object} state - The game state.
 * @param {string} id - The player id.
 * @returns {{wins: number, kos: number, deaths: number}} The stats.
 */
export function statsFor(state, id) {
  const stats = state && state.stats ? state.stats[id] : null;
  if (stats) {
    return stats;
  }
  return { wins: 0, kos: 0, deaths: 0 };
}

/**
 * Whether two stat lines tie on wins, knockouts and deaths.
 * @param {object} a - First stats.
 * @param {object} b - Second stats.
 * @returns {boolean} True when all three numbers match.
 */
function statsTie(a, b) {
  return a.wins === b.wins && a.kos === b.kos && a.deaths === b.deaths;
}

/**
 * Group sorted ids into ranking groups where consecutive ids tie.
 * @param {Array<string>} sortedIds - Ids best first.
 * @param {Function} sameAsPrevious - (id, previousId) returns true to tie.
 * @returns {Array<Array<string>>} Ranking groups.
 */
function groupSorted(sortedIds, sameAsPrevious) {
  const groups = [];
  for (const id of sortedIds) {
    const last = groups[groups.length - 1];
    if (last && sameAsPrevious(id, last[last.length - 1])) {
      last.push(id);
    } else {
      groups.push([id]);
    }
  }
  return groups;
}

/**
 * Build the match results with ranking, optional team ranking and bonuses.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results object.
 */
export function buildResults(state, ctx) {
  const order = (ctx.players || []).map((player) => player.id);
  const teamWinsOf = (id) => {
    if (ctx.mode !== 'teams') {
      return 0;
    }
    const info = (ctx.players || []).find((player) => player.id === id);
    const wins = state.teamWins ? state.teamWins[info ? info.team : null] : 0;
    return typeof wins === 'number' ? wins : 0;
  };
  const keyOf = (id) => {
    const stats = statsFor(state, id);
    return {
      wins: ctx.mode === 'teams' ? teamWinsOf(id) : stats.wins,
      kos: stats.kos,
      deaths: stats.deaths,
    };
  };
  const sorted = order.slice().sort((a, b) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    return (kb.wins - ka.wins) || (kb.kos - ka.kos) || (ka.deaths - kb.deaths);
  });
  const ranking = groupSorted(sorted, (id, previous) => statsTie(keyOf(id), keyOf(previous)));

  const output = { ranking };

  const bonus = {};
  for (const id of order) {
    const kos = statsFor(state, id).kos;
    if (kos > 0) {
      bonus[id] = Math.min(MAX_BONUS, kos * KO_BONUS);
    }
  }
  if (Object.keys(bonus).length > 0) {
    output.bonus = bonus;
  }

  if (ctx.mode === 'teams') {
    const entries = (ctx.teams || []).map((team) => {
      let kos = 0;
      let deaths = 0;
      for (const memberId of team.members) {
        const stats = statsFor(state, memberId);
        kos += stats.kos;
        deaths += stats.deaths;
      }
      const wins = state.teamWins && typeof state.teamWins[team.id] === 'number'
        ? state.teamWins[team.id]
        : 0;
      return { id: team.id, wins, kos, deaths };
    });
    const sortedTeams = entries.slice().sort((a, b) => {
      return (b.wins - a.wins) || (b.kos - a.kos) || (a.deaths - b.deaths);
    });
    output.teamRanking = groupSorted(
      sortedTeams.map((entry) => entry.id),
      (id, previous) => {
        const current = entries.find((entry) => entry.id === id);
        const before = entries.find((entry) => entry.id === previous);
        return current.wins === before.wins && current.kos === before.kos
          && current.deaths === before.deaths;
      },
    );
  }

  const highlights = [];
  if (ranking.length > 0 && ranking[0].length > 0) {
    const topId = ranking[0][0];
    const topStats = statsFor(state, topId);
    if (ctx.mode === 'teams') {
      const info = (ctx.players || []).find((player) => player.id === topId);
      const team = (ctx.teams || []).find((entry) => entry.id === (info ? info.team : null));
      const teamName = team ? team.name : 'A team';
      highlights.push(`${teamName} won the match.`);
    } else {
      highlights.push(`${playerName(ctx, topId)} won ${topStats.wins} ${topStats.wins === 1 ? 'round' : 'rounds'}.`);
    }
  }
  let topKoId = null;
  let topKoCount = 0;
  for (const id of order) {
    const kos = statsFor(state, id).kos;
    if (kos > topKoCount) {
      topKoCount = kos;
      topKoId = id;
    }
  }
  if (topKoId) {
    highlights.push(`${playerName(ctx, topKoId)} knocked out ${topKoCount} ${topKoCount === 1 ? 'tank' : 'tanks'}.`);
  }
  if (state.round >= 7) {
    highlights.push('The full seven rounds were needed. Nobody settled it early.');
  }
  if (highlights.length > 0) {
    output.highlights = highlights.slice(0, 3);
  }
  return output;
}

// Ranking and bonuses for Bean Football. The team with more goals
// wins; players inside a team rank by goals, then assists, then
// tackles. A drawn match ranks everybody together by those numbers.
// Bonus is +3 per goal and +1 per assist, capped at 20.

/**
 * Display name for a player id.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The player id.
 * @returns {string} The player's name, or the id when unknown.
 */
export function playerName(state, ctx, id) {
  const info = ((ctx && ctx.players) || []).find((entry) => entry.id === id);
  if (info) {
    return info.name || id;
  }
  const player = ((state && state.players) || []).find((entry) => entry.id === id);
  return (player && player.name) || id;
}

/**
 * Display name for a team id.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {string} id - The team id.
 * @returns {string} The team's name, or the id when unknown.
 */
export function teamName(state, ctx, id) {
  const team = ((ctx && ctx.teams) || []).find((entry) => entry.id === id);
  if (team) {
    return team.name || id;
  }
  return (state && state.teamNames && state.teamNames[id]) || id;
}

/**
 * Build the final results: team ranking by goals, player ranking by
 * team result then goals/assists/tackles, bonuses and highlights.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results object for the framework.
 */
export function buildResults(state, ctx) {
  const teamIds = (state.teamIds && state.teamIds.length > 0
    ? state.teamIds.slice()
    : ((ctx && ctx.teams) || []).map((team) => team.id));
  const scoreOf = (teamId) => (state.score ? state.score[teamId] || 0 : 0);

  const sortedTeams = teamIds.slice().sort((a, b) => scoreOf(b) - scoreOf(a));
  const teamRanking = [];
  for (const teamId of sortedTeams) {
    const last = teamRanking[teamId === sortedTeams[0] ? 0 : teamRanking.length - 1];
    if (teamRanking.length === 0 || scoreOf(teamId) !== scoreOf(last[0])) {
      teamRanking.push([teamId]);
    } else {
      last.push(teamId);
    }
  }

  const topScore = sortedTeams.length > 0 ? scoreOf(sortedTeams[0]) : 0;
  const winnerTeam = sortedTeams.length > 1 && scoreOf(sortedTeams[1]) < topScore
    ? sortedTeams[0]
    : null;
  const bucketOf = (player) => (winnerTeam
    ? (player.team === winnerTeam ? 0 : 1)
    : 0);

  const sortedPlayers = state.players.slice().sort((a, b) => {
    const bucketDiff = bucketOf(a) - bucketOf(b);
    if (bucketDiff !== 0) return bucketDiff;
    if ((b.goals || 0) !== (a.goals || 0)) return (b.goals || 0) - (a.goals || 0);
    if ((b.assists || 0) !== (a.assists || 0)) return (b.assists || 0) - (a.assists || 0);
    return (b.tackles || 0) - (a.tackles || 0);
  });
  const ranking = [];
  let previousKey = null;
  for (const player of sortedPlayers) {
    const key = `${bucketOf(player)}:${player.goals || 0}:${player.assists || 0}:${player.tackles || 0}`;
    if (key !== previousKey) {
      ranking.push([player.id]);
      previousKey = key;
    } else {
      ranking[ranking.length - 1].push(player.id);
    }
  }

  const bonus = {};
  for (const player of state.players) {
    const points = Math.min(20, (player.goals || 0) * 3 + (player.assists || 0));
    if (points > 0) {
      bonus[player.id] = points;
    }
  }

  const highlights = [];
  if (sortedTeams.length >= 2) {
    const first = sortedTeams[0];
    const second = sortedTeams[1];
    if (scoreOf(first) === scoreOf(second)) {
      highlights.push(`${teamName(state, ctx, first)} drew ${scoreOf(first)}-${scoreOf(second)}.`);
    } else {
      highlights.push(`${teamName(state, ctx, first)} won ${scoreOf(first)}-${scoreOf(second)}.`);
    }
  }
  const byStat = (field) => state.players.slice().sort(
    (a, b) => (b[field] || 0) - (a[field] || 0),
  )[0];
  const topScorer = byStat('goals');
  if (topScorer && (topScorer.goals || 0) > 0) {
    const goals = topScorer.goals;
    highlights.push(`${playerName(state, ctx, topScorer.id)} scored ${goals} ${goals === 1 ? 'goal' : 'goals'}.`);
  }
  const topAssister = byStat('assists');
  if (topAssister && (topAssister.assists || 0) > 0
    && (!topScorer || topAssister.id !== topScorer.id)) {
    const assists = topAssister.assists;
    highlights.push(`${playerName(state, ctx, topAssister.id)} set up ${assists} ${assists === 1 ? 'goal' : 'goals'}.`);
  } else {
    const topTackler = byStat('tackles');
    if (topTackler && (topTackler.tackles || 0) > 0) {
      highlights.push(`${playerName(state, ctx, topTackler.id)} won the ball ${topTackler.tackles} times.`);
    }
  }

  return { ranking, teamRanking, bonus, highlights };
}

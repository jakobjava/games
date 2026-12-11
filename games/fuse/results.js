const LATE_PASS_BONUS = 2;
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
 * Rank players by when they were knocked out, later first. Survivors at
 * the time limit share the top group; players knocked out on the same
 * tick share a place.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results, with last-second-pass bonuses.
 */
export function buildResults(state, ctx) {
  const byId = {};
  for (const player of state.players) {
    byId[player.id] = player;
  }
  const order = ctx.players.map((player) => player.id);

  const survivors = order.filter((id) => byId[id] && !byId[id].out);
  const knockedOut = order.filter((id) => byId[id] && byId[id].out && byId[id].outTick >= 0);
  const missing = order.filter((id) => !byId[id] || (byId[id].out && byId[id].outTick < 0));

  const ranking = [];
  if (survivors.length > 0) {
    ranking.push(survivors);
  }
  ranking.push(...groupsByKeyDesc(knockedOut, byId, (player) => player.outTick));
  if (missing.length > 0) {
    ranking.push(missing);
  }

  const bonus = {};
  for (const player of state.players) {
    const value = Math.min(MAX_BONUS, (player.latePasses || 0) * LATE_PASS_BONUS);
    if (value > 0) {
      bonus[player.id] = value;
    }
  }

  const highlights = [];
  if (survivors.length === 1) {
    highlights.push(`${playerName(ctx, survivors[0])} was the last one standing.`);
  } else if (survivors.length > 1) {
    highlights.push(`Time ran out with ${survivors.length} players still in.`);
  }
  const byLate = state.players.slice().sort((a, b) => (b.latePasses || 0) - (a.latePasses || 0));
  if (byLate.length > 0 && byLate[0].latePasses > 0) {
    const count = byLate[0].latePasses;
    highlights.push(`${playerName(ctx, byLate[0].id)} made ${count} last-second ${count === 1 ? 'pass' : 'passes'}.`);
  }
  const byPasses = state.players.slice().sort((a, b) => (b.passes || 0) - (a.passes || 0));
  if (byPasses.length > 0 && byPasses[0].passes > 1
    && !(byLate.length > 0 && byLate[0].id === byPasses[0].id && byLate[0].latePasses > 0)) {
    highlights.push(`${playerName(ctx, byPasses[0].id)} passed the bomb ${byPasses[0].passes} times.`);
  }

  const output = { ranking };
  if (Object.keys(bonus).length > 0) {
    output.bonus = bonus;
  }
  if (highlights.length > 0) {
    output.highlights = highlights.slice(0, 3);
  }
  return output;
}

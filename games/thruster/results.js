const TIE_DISTANCE = 6;

/**
 * Display names by player id from a simulation context.
 * @param {object} ctx - The simulation context.
 * @returns {object} A map of id to name.
 */
function namesOf(ctx) {
  const names = {};
  for (const player of (ctx && ctx.players) || []) {
    names[player.id] = player.name || player.id;
  }
  return names;
}

/**
 * Group sorted ships into ranking groups: survivors by distance (near
 * ties shared), then the fallen by elimination tick (later is better,
 * same tick shared).
 * @param {Array<object>} ships - The ship states.
 * @returns {Array<Array<string>>} Ranking groups, best first.
 */
export function rankShips(ships) {
  const alive = ships.filter((ship) => !ship.out)
    .sort((a, b) => b.x - a.x);
  const fallen = ships.filter((ship) => ship.out)
    .sort((a, b) => (b.outTick - a.outTick) || (b.x - a.x));
  const groups = [];
  let leaderX = null;
  for (const ship of alive) {
    if (leaderX === null || Math.abs(ship.x - leaderX) > TIE_DISTANCE) {
      groups.push([]);
      leaderX = ship.x;
    }
    groups[groups.length - 1].push(ship.id);
  }
  let leaderTick = null;
  for (const ship of fallen) {
    if (leaderTick === null || ship.outTick !== leaderTick) {
      groups.push([]);
      leaderTick = ship.outTick;
    }
    groups[groups.length - 1].push(ship.id);
  }
  return groups;
}

/**
 * Rank teams by their last member's fate: surviving teams first (by
 * their leading ship's distance), then teams in order of their final
 * elimination tick (later is better).
 * @param {Array<object>} ships - The ship states.
 * @param {object} ctx - The simulation context.
 * @returns {Array<Array<string>>} Team ranking groups, best first.
 */
function rankTeams(ships, ctx) {
  const byTeam = new Map();
  for (const ship of ships) {
    if (!byTeam.has(ship.team)) {
      byTeam.set(ship.team, []);
    }
    byTeam.get(ship.team).push(ship);
  }
  const rows = ((ctx && ctx.teams) || []).map((team) => {
    const members = byTeam.get(team.id) || [];
    const alive = members.filter((ship) => !ship.out);
    const lastOutTick = members.reduce(
      (best, ship) => (ship.out ? Math.max(best, ship.outTick) : best), -1,
    );
    const bestX = members.reduce((best, ship) => Math.max(best, ship.x), -Infinity);
    return { id: team.id, alive: alive.length > 0, lastOutTick, bestX };
  });
  rows.sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.alive) return b.bestX - a.bestX;
    return (b.lastOutTick - a.lastOutTick) || (b.bestX - a.bestX);
  });
  const groups = [];
  let leader = null;
  for (const row of rows) {
    const tied = leader !== null && leader.alive === row.alive
      && (row.alive
        ? Math.abs(row.bestX - leader.bestX) <= TIE_DISTANCE
        : row.lastOutTick === leader.lastOutTick);
    if (!tied) {
      groups.push([]);
      leader = row;
    }
    groups[groups.length - 1].push(row.id);
  }
  return groups;
}

/**
 * Build the final results: elimination ranking with distance tiebreaks
 * for survivors, team ranking in teams mode, survival bonuses, and up
 * to three highlight lines.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results object.
 */
export function buildResults(state, ctx) {
  const names = namesOf(ctx);
  const ships = state.ships || [];
  const ranking = rankShips(ships);
  const results = { ranking };

  if (ctx && ctx.mode === 'teams') {
    results.teamRanking = rankTeams(ships, ctx);
  }

  const endTime = typeof state.finaleAt === 'number' ? state.finaleAt : (state.time || 0);
  const bonus = {};
  if (typeof state.halfOutAt === 'number') {
    for (const ship of ships) {
      const survivedEnd = ship.out && typeof ship.outTime === 'number' ? ship.outTime : endTime;
      const afterHalf = survivedEnd - state.halfOutAt;
      const value = Math.max(0, Math.min(20, Math.floor(afterHalf / 10)));
      if (value > 0) {
        bonus[ship.id] = value;
      }
    }
  }
  if (Object.keys(bonus).length > 0) {
    results.bonus = bonus;
  }

  const highlights = [];
  const winnerId = ranking.length > 0 ? ranking[0][0] : null;
  if (winnerId && names[winnerId]) {
    if (state.endReason === 'time') {
      const winner = ships.find((ship) => ship.id === winnerId);
      const metres = winner ? Math.round(winner.x / 50) : 0;
      highlights.push(`Time! ${names[winnerId]} flew farthest, ${metres} m.`);
    } else if (state.endReason === 'win') {
      highlights.push(`${names[winnerId]} was the last ship flying.`);
    } else if (winnerId) {
      highlights.push(`${names[winnerId]} flew the farthest.`);
    }
  }
  let mostBumps = null;
  let mostPickups = null;
  for (const ship of ships) {
    if (!mostBumps || ship.stats.bumps > mostBumps.stats.bumps) mostBumps = ship;
    if (!mostPickups || ship.stats.pickups > mostPickups.stats.pickups) mostPickups = ship;
  }
  if (mostBumps && mostBumps.stats.bumps >= 4 && names[mostBumps.id]) {
    highlights.push(`${names[mostBumps.id]} bounced off ${mostBumps.stats.bumps} things.`);
  }
  if (mostPickups && mostPickups.stats.pickups >= 2 && names[mostPickups.id]) {
    highlights.push(`${names[mostPickups.id]} grabbed ${mostPickups.stats.pickups} pickups.`);
  }
  results.highlights = highlights.slice(0, 3);
  return results;
}

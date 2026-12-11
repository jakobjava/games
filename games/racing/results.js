// Race results: rankings, team scores, bonus and highlights. The shared
// ordinal and player-name helpers live here because rules feeds on them.

import { round1, round2 } from '../../src/engine/math.js';

/**
 * Ordinal label for a place ("1st", "2nd", "3rd", ...).
 * @param {number} place - The 1-based place.
 * @returns {string} The ordinal label.
 */
export function ordinal(place) {
  if (place === 11 || place === 12 || place === 13) return `${place}th`;
  const last = place % 10;
  if (last === 1) return `${place}st`;
  if (last === 2) return `${place}nd`;
  if (last === 3) return `${place}rd`;
  return `${place}th`;
}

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
 * Group sorted entries into tie groups by a numeric key.
 * @param {Array<object>} entries - Entries best first.
 * @param {Function} keyOf - Gets the grouping key.
 * @returns {Array<Array<string>>} Ranking groups of kart ids.
 */
function groupsOf(entries, keyOf) {
  const groups = [];
  let lastKey = null;
  for (const entry of entries) {
    const key = keyOf(entry);
    const last = groups[groups.length - 1];
    if (last && lastKey === key) {
      last.push(entry.id);
    } else {
      groups.push([entry.id]);
      lastKey = key;
    }
  }
  return groups;
}

/**
 * Build the final ranking, team ranking, bonus and highlights.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results.
 */
export function buildResults(state, ctx) {
  const byId = {};
  for (const kart of state.karts) byId[kart.id] = kart;
  const order = (ctx.players || state.karts).map((player) => player.id);
  const present = order.filter((id) => byId[id]);
  const missing = order.filter((id) => !byId[id]);

  const finished = present
    .map((id) => byId[id])
    .filter((kart) => kart.finished)
    .sort((a, b) => a.finishTime - b.finishTime);
  const unfinished = present
    .map((id) => byId[id])
    .filter((kart) => !kart.finished)
    .sort((a, b) => b.totalProgress - a.totalProgress);

  const ranking = [
    ...groupsOf(finished, (kart) => kart.finishTick),
    ...groupsOf(unfinished, (kart) => Math.round(kart.totalProgress * 10) / 10),
  ];
  if (missing.length > 0) ranking.push(missing);

  const output = { ranking };

  // Every racer's best lap, so the results can be compared lap by lap.
  const bestLaps = {};
  for (const kart of state.karts) {
    if (kart.bestLapTime !== null && kart.bestLapTime !== undefined) {
      bestLaps[kart.id] = round2(kart.bestLapTime);
    }
  }
  if (Object.keys(bestLaps).length > 0) output.bestLaps = bestLaps;

  const bonus = {};
  for (const kart of state.karts) {
    if (kart.bonus > 0) bonus[kart.id] = kart.bonus;
  }
  if (Object.keys(bonus).length > 0) output.bonus = bonus;

  if (ctx.mode === 'teams' && Array.isArray(ctx.teams)) {
    const placeOf = {};
    ranking.forEach((group, groupIndex) => {
      for (const id of group) placeOf[id] = groupIndex + 1;
    });
    const total = present.length;
    const entries = ctx.teams.map((team) => {
      const members = team.members.map((id) => byId[id]).filter(Boolean);
      const score = members.reduce((sum, member) => sum + (total - (placeOf[member.id] || total) + 1), 0);
      const bestPlace = members.length
        ? Math.min(...members.map((member) => placeOf[member.id] || total))
        : total;
      return { id: team.id, score, bestPlace };
    });
    entries.sort((a, b) => (b.score - a.score) || (a.bestPlace - b.bestPlace));
    const teamRanking = [];
    for (const entry of entries) {
      const last = teamRanking[teamRanking.length - 1];
      const lastEntry = last ? entries.find((item) => item.id === last[0]) : null;
      if (lastEntry && lastEntry.score === entry.score) {
        last.push(entry.id);
      } else {
        teamRanking.push([entry.id]);
      }
    }
    output.teamRanking = teamRanking;
  }

  const highlights = [];
  if (ranking.length > 0 && ranking[0].length > 0) {
    const winner = byId[ranking[0][0]];
    if (winner && winner.finished) {
      highlights.push(`${playerName(ctx, winner.id)} won in ${round1(winner.finishTime)} seconds.`);
    } else if (winner) {
      highlights.push(`${playerName(ctx, winner.id)} finished highest.`);
    }
  }
  let fastest = null;
  for (const kart of state.karts) {
    if (kart.bestLapTime !== null && (!fastest || kart.bestLapTime < fastest.bestLapTime)) {
      fastest = kart;
    }
  }
  if (fastest) {
    highlights.push(`${playerName(ctx, fastest.id)} set the fastest lap at ${round1(fastest.bestLapTime)} seconds.`);
  }
  const bestParts = [];
  for (const group of ranking) {
    for (const id of group) {
      const kart = byId[id];
      if (kart && kart.bestLapTime !== null && kart.bestLapTime !== undefined) {
        bestParts.push(`${playerName(ctx, id)} ${round1(kart.bestLapTime)}s`);
      }
    }
  }
  if (bestParts.length > 1) {
    highlights.push(`Best laps: ${bestParts.join(', ')}.`);
  }
  let mostBumps = null;
  for (const kart of state.karts) {
    if (!mostBumps || kart.bumps > mostBumps.bumps) mostBumps = kart;
  }
  if (mostBumps && mostBumps.bumps >= 3) {
    highlights.push(`${playerName(ctx, mostBumps.id)} bumped rivals ${mostBumps.bumps} times.`);
  }
  if (highlights.length > 0) output.highlights = highlights.slice(0, 3);

  return output;
}

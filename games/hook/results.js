// Hook Rush results: finishing order, progress ranking for the rest,
// team placement points, the fastest-section bonus and highlights.

import { round1 } from '../../src/engine/math.js';

const SECTION_BONUS = 3;
const MAX_BONUS = 20;

/**
 * Ordinal label for a place ("1st", "2nd", "3rd", ...).
 * @param {number} place - The 1-based place.
 * @returns {string} The ordinal label.
 */
export function ordinal(place) {
  const lastTwo = place % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${place}th`;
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
 * @returns {Array<Array<string>>} Ranking groups of racer ids.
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
 * The fastest-section bonus: +3 to whoever set the fastest time in
 * each section, capped at 20 per racer.
 * @param {object} state - The game state.
 * @returns {object} Bonus by racer id (only positive entries).
 */
function sectionBonus(state) {
  const bonus = {};
  const sectionCount = state.racers.length > 0
    ? (state.racers[0].bestSections || []).length : 0;
  for (let section = 0; section < sectionCount; section += 1) {
    let best = null;
    for (const racer of state.racers) {
      const taken = (racer.bestSections || [])[section];
      if (typeof taken === 'number' && (best === null || taken < best)) {
        best = taken;
      }
    }
    if (best === null) continue;
    for (const racer of state.racers) {
      if ((racer.bestSections || [])[section] === best) {
        bonus[racer.id] = Math.min(MAX_BONUS, (bonus[racer.id] || 0) + SECTION_BONUS);
      }
    }
  }
  return bonus;
}

/**
 * Build the final ranking, team ranking, bonus and highlights.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results.
 */
export function buildResults(state, ctx) {
  const byId = {};
  for (const racer of state.racers) byId[racer.id] = racer;
  const order = (ctx.players || state.racers).map((player) => player.id);
  const present = order.filter((id) => byId[id]);
  const missing = order.filter((id) => !byId[id]);

  const finished = present
    .map((id) => byId[id])
    .filter((racer) => racer.finished)
    .sort((a, b) => (a.finishTime - b.finishTime) || (a.id < b.id ? -1 : 1));
  const unfinished = present
    .map((id) => byId[id])
    .filter((racer) => !racer.finished)
    .sort((a, b) => {
      const progressA = Math.max(a.bestX, a.x);
      const progressB = Math.max(b.bestX, b.x);
      if (progressB !== progressA) return progressB - progressA;
      if (a.falls !== b.falls) return a.falls - b.falls;
      return a.id < b.id ? -1 : 1;
    });

  const ranking = [
    ...groupsOf(finished, (racer) => racer.finishTick),
    ...groupsOf(unfinished, (racer) => round1(Math.max(racer.bestX, racer.x))),
  ];
  if (missing.length > 0) ranking.push(missing);

  const output = { ranking };

  const bonus = sectionBonus(state);
  if (Object.keys(bonus).length > 0) output.bonus = bonus;

  if (ctx.mode === 'teams' && Array.isArray(ctx.teams)) {
    const placeOf = {};
    ranking.forEach((group, groupIndex) => {
      for (const id of group) placeOf[id] = groupIndex + 1;
    });
    const total = present.length;
    const entries = ctx.teams.map((team) => {
      const members = team.members.map((id) => byId[id]).filter(Boolean);
      const score = members.reduce(
        (sum, member) => sum + (total - (placeOf[member.id] || total) + 1), 0,
      );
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
  let topStealer = null;
  for (const racer of state.racers) {
    if (!topStealer || racer.steals > topStealer.steals) topStealer = racer;
  }
  if (topStealer && topStealer.steals >= 2) {
    highlights.push(`${playerName(ctx, topStealer.id)} stole ${topStealer.steals} anchors.`);
  }
  let mostFalls = null;
  for (const racer of state.racers) {
    if (!mostFalls || racer.falls > mostFalls.falls) mostFalls = racer;
  }
  if (mostFalls && mostFalls.falls >= 3) {
    highlights.push(`${playerName(ctx, mostFalls.id)} took ${mostFalls.falls} scenic falls.`);
  }
  let fastestBonusId = null;
  let fastestBonus = 0;
  for (const [id, value] of Object.entries(bonus)) {
    if (value > fastestBonus) {
      fastestBonus = value;
      fastestBonusId = id;
    }
  }
  if (fastestBonusId) {
    highlights.push(`${playerName(ctx, fastestBonusId)} owned the fastest sections.`);
  }
  if (highlights.length > 0) output.highlights = highlights.slice(0, 3);

  return output;
}

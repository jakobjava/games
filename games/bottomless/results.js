// Ranking, weigh-in data for the finale, and the results card.
import { SCENERY } from '../../src/props/scenery.js';
import { MENU } from './rules.js';

/**
 * Group holes by points, best first. Equal points share a place.
 * @param {Array<object>} entries - Objects with id and points.
 * @returns {Array<Array<string>>} Ranking groups.
 */
export function rankByPoints(entries) {
  const sorted = entries.slice().sort((a, b) => b.points - a.points);
  const groups = [];
  let last = null;
  for (const entry of sorted) {
    if (last !== null && entry.points === last) groups[groups.length - 1].push(entry.id);
    else groups.push([entry.id]);
    last = entry.points;
  }
  return groups;
}

/**
 * Team totals.
 * @param {object} state - Game state.
 * @param {Array<object>} teams - Teams from the context.
 * @returns {Array<{id: string, points: number}>} One entry per team.
 */
function teamTotals(state, teams) {
  return teams.map((team) => ({
    id: team.id,
    points: state.holes.filter((hole) => hole.team === team.id)
      .reduce((sum, hole) => sum + hole.points, 0),
  }));
}

/**
 * What each player ate, for the jars of the weigh-in: up to six models,
 * the most valuable first, as [model, count] pairs.
 * @param {object} state - Game state.
 * @returns {object} Player id to pairs.
 */
export function weighIn(state) {
  const jars = {};
  for (const hole of state.holes) {
    jars[hole.id] = Object.entries(hole.menu)
      .sort((a, b) => b[1] * MENU[b[0]][1] - a[1] * MENU[a[0]][1])
      .slice(0, 6);
  }
  return jars;
}

/**
 * A plural-safe line about someone's favorite food.
 * @param {object} hole - The hole.
 * @returns {?string} The line, or null when nothing stands out.
 */
function favorite(hole) {
  const [type, count] = Object.entries(hole.menu).sort((a, b) => b[1] - a[1])[0] || [];
  if (!type || count < 12) return null;
  return `${hole.name}'s favorite dish: ${SCENERY[type].label.toLowerCase()}, ${count} times.`;
}

/**
 * Build the results object.
 * @param {object} state - Game state.
 * @param {object} ctx - Simulation context.
 * @returns {object} Results for the framework.
 */
export function buildResults(state, ctx) {
  const highlights = [];
  const most = (key) => state.holes.reduce((a, b) => (b[key] > a[key] ? b : a));
  const hunter = most('meals');
  const tower = state.holes.find((hole) => hole.tower);
  const sick = most('barrels');
  const snack = most('swallowed');
  if (tower) highlights.push(`${tower.name} ate the clock tower and was late for everything.`);
  if (hunter.meals > 0) highlights.push(`${hunter.name} swallowed ${hunter.meals} ${hunter.meals === 1 ? 'rival' : 'rivals'}.`);
  if (snack.swallowed > 2) highlights.push(`${snack.name} was lunch ${snack.swallowed} times.`);
  if (sick.barrels > 1) highlights.push(`${sick.name} ate ${sick.barrels} barrels and regrets most of them.`);
  const dish = favorite(most('items'));
  if (dish) highlights.push(dish);

  const bonus = {};
  for (const hole of state.holes) {
    const value = Math.min(20, hole.meals * 3 + (hole.tower ? 5 : 0) + hole.ducks * 2);
    if (value > 0) bonus[hole.id] = value;
  }
  const results = {
    ranking: rankByPoints(state.holes),
    bonus,
    highlights: highlights.slice(0, 3),
  };
  if (ctx.mode === 'teams') results.teamRanking = rankByPoints(teamTotals(state, ctx.teams));
  return results;
}

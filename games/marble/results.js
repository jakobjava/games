import { round1 } from '../../src/engine/math.js';
import { playerName } from './race.js';

// Results: finished marbles rank by finish time, the rest by progress.
// Teams score the sum of placement points. The fastest time in each
// section earns +3 bonus points, capped at 20 per player.

const POINTS = [12, 10, 8, 7, 6, 5, 4, 3];

/**
 * Whether two marbles tie: same finish time, or same progress rounded.
 * @param {object} a - First marble.
 * @param {object} b - Second marble.
 * @returns {boolean} True when they rank together.
 */
function tied(a, b) {
  if (a.finished && b.finished) return Math.abs(a.finishTime - b.finishTime) < 1e-6;
  if (a.finished !== b.finished) return false;
  return Math.abs(round1(a.progress) - round1(b.progress)) < 1e-9;
}

/**
 * Order marbles best first: finishers by time, then progress descending.
 * @param {object} a - First marble.
 * @param {object} b - Second marble.
 * @returns {number} Negative when a ranks ahead of b.
 */
function compareMarbles(a, b) {
  if (a.finished && b.finished) return a.finishTime - b.finishTime;
  if (a.finished !== b.finished) return a.finished ? -1 : 1;
  return round1(b.progress) - round1(a.progress);
}

/**
 * Group marble ids into ranking groups, best first.
 * @param {Array<object>} marbles - Marble states in participant order.
 * @returns {Array<Array<string>>} Ranking groups.
 */
export function rankingOf(marbles) {
  const sorted = marbles.slice().sort(compareMarbles);
  const groups = [];
  for (const marble of sorted) {
    const last = groups[groups.length - 1];
    if (last && tied(last.first, marble)) {
      last.ids.push(marble.id);
    } else {
      groups.push({ first: marble, ids: [marble.id] });
    }
  }
  return groups.map((group) => group.ids);
}

/**
 * Placement points by player id: tied marbles share their group's place.
 * @param {Array<object>} marbles - Marble states in participant order.
 * @returns {object} Map of player id to points.
 */
export function placementPointsOf(marbles) {
  const ranking = rankingOf(marbles);
  const points = {};
  let place = 1;
  for (const group of ranking) {
    const value = POINTS[Math.min(place - 1, POINTS.length - 1)] || 0;
    for (const id of group) points[id] = value;
    place += group.length;
  }
  return points;
}

/**
 * Bonus for the fastest section time: +3 per section won, capped at 20.
 * @param {Array<object>} marbles - Marble states.
 * @returns {object} Map of player id to bonus points (only winners).
 */
export function sectionBonusOf(marbles) {
  const bonus = {};
  let sections = 0;
  for (const marble of marbles) sections = Math.max(sections, (marble.sectionTimes || []).length);
  for (let section = 0; section < sections; section += 1) {
    let best = Infinity;
    for (const marble of marbles) {
      const time = (marble.sectionTimes || [])[section];
      if (typeof time === 'number' && time > 0 && time < best) best = time;
    }
    if (!Number.isFinite(best)) continue;
    for (const marble of marbles) {
      if ((marble.sectionTimes || [])[section] === best) {
        bonus[marble.id] = Math.min(20, (bonus[marble.id] || 0) + 3);
      }
    }
  }
  return bonus;
}

/**
 * Build the full results object for a finished round.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results object.
 */
export function buildResults(state, ctx) {
  const marbles = state.players;
  const byId = {};
  for (const marble of marbles) byId[marble.id] = marble;
  const ranking = rankingOf(marbles);
  const output = { ranking };

  const bonus = sectionBonusOf(marbles);
  if (Object.keys(bonus).length > 0) output.bonus = bonus;

  if (ctx.mode === 'teams') {
    const points = placementPointsOf(marbles);
    const teamScores = {};
    for (const team of ctx.teams || []) {
      teamScores[team.id] = (team.members || []).reduce(
        (total, id) => total + (points[id] || 0), 0,
      );
    }
    const teamIds = (ctx.teams || []).map((team) => team.id);
    const sorted = teamIds.slice().sort((a, b) => teamScores[b] - teamScores[a]);
    const teamRanking = [];
    for (const id of sorted) {
      const last = teamRanking[teamRanking.length - 1];
      if (last && teamScores[last[0]] === teamScores[id]) last.push(id);
      else teamRanking.push([id]);
    }
    output.teamRanking = teamRanking;
  }

  const highlights = [];
  const sorted = marbles.slice().sort(compareMarbles);
  const winner = sorted[0];
  if (winner && winner.finished) {
    const name = playerName(ctx, winner.id);
    highlights.push(`${name} finished first in ${winner.finishTime.toFixed(1)} seconds.`);
  }
  if (ctx.mode === 'teams' && output.teamRanking && output.teamRanking[0]) {
    if (output.teamRanking[0].length > 1) {
      highlights.push('The leading teams are level on points.');
    } else {
      const teamId = output.teamRanking[0][0];
      const team = (ctx.teams || []).find((entry) => entry.id === teamId);
      if (team) highlights.push(`${team.name} took the team win.`);
    }
  }
  let fastest = null;
  for (const marble of marbles) {
    (marble.sectionTimes || []).forEach((time) => {
      if (typeof time === 'number' && time > 0 && (!fastest || time < fastest.time)) {
        fastest = { id: marble.id, time };
      }
    });
  }
  if (fastest && highlights.length < 3) {
    highlights.push(
      `${playerName(ctx, fastest.id)} set the fastest section time at ${fastest.time.toFixed(1)} seconds.`,
    );
  }
  let mostFalls = null;
  for (const marble of marbles) {
    if (!mostFalls || marble.falls > mostFalls.falls) mostFalls = marble;
  }
  if (mostFalls && mostFalls.falls >= 4 && highlights.length < 3) {
    const name = playerName(ctx, mostFalls.id);
    const tail = mostFalls.finished ? 'and still finished.' : 'and kept rolling.';
    highlights.push(`${name} fell off ${mostFalls.falls} times ${tail}`);
  }
  void byId;
  if (highlights.length > 0) output.highlights = highlights.slice(0, 3);
  return output;
}

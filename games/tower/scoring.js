// Junk Tower scoring: the final ranking, Olympiad bonus, highlights
// and the compact client snapshot built from the state.

import { round1, round2 } from '../../src/engine/math.js';
import { objectById } from './objects.js';

export const MAX_VIEW_OBJECTS = 20;

/**
 * The object that will be previewed next in a lane.
 * @param {object} state - The game state.
 * @param {object} lane - The lane state.
 * @returns {?string} The preview object id, or null.
 */
function previewType(state, lane) {
  const index = lane.heldType ? lane.nextIndex + 1 : lane.nextIndex;
  return state.order[index % state.order.length] || null;
}

/**
 * Group player ids into ranking groups, best first.
 * @param {Array} entries - Entries with id, height and drops.
 * @returns {Array} Ranking groups of ids.
 */
export function rankingFromEntries(entries) {
  const sorted = entries.slice().sort((first, second) => {
    if (second.height !== first.height) return second.height - first.height;
    if (first.drops !== second.drops) return first.drops - second.drops;
    return first.id < second.id ? -1 : 1;
  });
  const groups = [];
  for (const entry of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.height === entry.height && last.drops === entry.drops) {
      last.ids.push(entry.id);
    } else {
      groups.push({ height: entry.height, drops: entry.drops, ids: [entry.id] });
    }
  }
  return groups.map((group) => group.ids);
}

/**
 * Compute the final ranking, team ranking, bonus and highlights.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results in the contract shape.
 */
export function computeResults(state, ctx) {
  const players = ctx.players || [];
  const laneById = new Map(state.lanes.map((lane) => [lane.playerId, lane]));
  const entries = players.map((player) => {
    const lane = laneById.get(player.id);
    return {
      id: player.id,
      // After the settle the measured height is final, even for an
      // object that had not yet rested a full second at the buzzer.
      height: lane ? (lane.finalHeight != null ? lane.finalHeight : lane.height) : 0,
      drops: lane ? lane.drops : 0,
    };
  });
  const output = { ranking: rankingFromEntries(entries) };

  if (ctx.mode === 'teams' && ctx.teams) {
    const teamEntries = ctx.teams.map((team) => {
      let height = 0;
      let drops = 0;
      for (const memberId of team.members || []) {
        const lane = laneById.get(memberId);
        if (lane) {
          height += lane.finalHeight != null ? lane.finalHeight : lane.height;
          drops += lane.drops;
        }
      }
      return { id: team.id, height: round2(height), drops };
    });
    output.teamRanking = rankingFromEntries(teamEntries);
  }

  const winnerHeight = entries.reduce((top, entry) => Math.max(top, entry.height), 0);
  const bonus = {};
  if (winnerHeight > 0) {
    for (const entry of entries) {
      const value = Math.min(20, Math.floor((entry.height / winnerHeight) * 10));
      if (value > 0) bonus[entry.id] = value;
    }
  }
  output.bonus = bonus;

  const highlights = [];
  const sorted = entries.slice().sort((first, second) => second.height - first.height);
  const winner = players.find((player) => sorted.length > 0 && player.id === sorted[0].id);
  if (winner && sorted[0].height > 0) {
    highlights.push(`${winner.name} built a ${sorted[0].height.toFixed(1)} m tower.`);
  }
  let mostLost = null;
  let mostToppled = null;
  for (const player of players) {
    const lane = laneById.get(player.id);
    if (!lane) continue;
    if (!mostLost || lane.lost > mostLost.lost) mostLost = { player, lost: lane.lost };
    if (!mostToppled || lane.topples > mostToppled.topples) {
      mostToppled = { player, topples: lane.topples };
    }
  }
  if (mostLost && mostLost.lost >= 3 && highlights.length < 3) {
    highlights.push(`${mostLost.player.name} lost ${mostLost.lost} objects to the void.`);
  }
  if (mostToppled && mostToppled.topples >= 2 && highlights.length < 3) {
    highlights.push(`${mostToppled.player.name} knocked objects over ${mostToppled.topples} times.`);
  }
  output.highlights = highlights.slice(0, 3);
  return output;
}

/**
 * Pack the highest objects of a lane into the compact view string.
 * Coordinates are integer tenths of a metre and the angle is integer
 * hundredths of a radian (omitted when zero), which keeps an
 * 8-player view comfortably under the size budget.
 * @param {object} lane - The lane state.
 * @returns {string} Objects as code,x10,y10[,angle100] joined by semicolons.
 */
function packObjects(lane) {
  const top = lane.objects.slice()
    .sort((first, second) => second.topY - first.topY)
    .slice(0, MAX_VIEW_OBJECTS);
  return top.map((entry) => {
    const def = objectById(entry.type);
    const angle100 = Math.round(entry.angle * 100);
    const anglePart = angle100 === 0 ? '' : `,${angle100}`;
    return `${def.code}${Math.round(entry.x * 10)},${Math.round(entry.y * 10)}${anglePart}`;
  }).join(';');
}

/**
 * Build the client snapshot with compact per-lane object packs.
 * @param {object} state - The game state.
 * @returns {object} The snapshot for clients.
 */
export function makeView(state) {
  const scores = {};
  for (const lane of state.lanes) {
    scores[lane.playerId] = round1(
      lane.finalHeight != null ? lane.finalHeight : lane.height,
    );
  }
  const finale = state.phase === 'settle' || state.phase === 'reveal'
    || state.phase === 'finished';
  return {
    lanes: state.lanes.map((lane) => {
      const preview = previewType(state, lane);
      const previewDef = preview ? objectById(preview) : null;
      const heldDef = lane.heldType ? objectById(lane.heldType) : null;
      const measured = lane.finalHeight != null ? lane.finalHeight : lane.height;
      return {
        id: lane.playerId,
        h: round1(measured),
        // Places stay out of the snapshot until they are measured,
        // which keeps the build-phase view lean.
        pl: lane.place || undefined,
        tpl: lane.teamPlace || undefined,
        top: round1(lane.topY),
        cx: round1(lane.craneX),
        cy: round1(lane.craneY),
        held: heldDef ? `${heldDef.code}${lane.heldSteps}` : null,
        next: previewDef ? previewDef.code : null,
        spawnIn: lane.heldType ? 0 : round1(lane.spawnIn / 60),
        used: lane.drops,
        n: lane.objects.length,
        objs: packObjects(lane),
      };
    }),
    timeLeft: round1(Math.max(0, state.timeLeft || 0)),
    phase: state.phase,
    finale,
    finished: Boolean(state.finished),
    settleElapsed: finale ? round2(state.settleElapsed || 0) : undefined,
    settleTotal: finale ? round2(state.settleTotal || 0) : undefined,
    revealElapsed: finale ? round2(state.revealElapsed || 0) : undefined,
    revealTotal: finale ? round2(state.revealTotal || 0) : undefined,
    winnerAt: finale ? round2(state.winnerAt || 0) : undefined,
    measure: finale ? (state.measureOrder || []).slice() : undefined,
    best: round1(state.bestHeight || 0),
    bestId: state.bestPlayerId || null,
    scores,
  };
}

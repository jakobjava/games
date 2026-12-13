// Chaos Golf scoring: the final ranking, Olympiad bonus, highlights
// and the client snapshot built from the state.

import { round1, round2 } from '../../src/engine/math.js';
import { getHole } from './holes/index.js';
import {
  REST_SPEED, WIDE_TEE_MIN_PLAYERS, moverCenterAt, prepareHole, windmillAngle,
} from './physics.js';

/**
 * Find a player's display name.
 * @param {object} ctx - The simulation context.
 * @param {string} playerId - The player id.
 * @returns {string} The name, or the id when unknown.
 */
function playerName(ctx, playerId) {
  const player = (ctx.players || []).find((entry) => entry.id === playerId);
  return player ? player.name : playerId;
}


/**
 * Group ids by their ranking keys, best first; exact ties share a group.
 * @param {Array} entries - Entries with total and tiebreak time.
 * @returns {Array} Ranking groups of ids.
 */
function rankingFromEntries(entries) {
  const sorted = entries.slice().sort((a, b) => {
    if (a.total !== b.total) return a.total - b.total;
    return a.time - b.time;
  });
  const ranking = [];
  for (const entry of sorted) {
    const last = ranking[ranking.length - 1];
    if (last && last.total === entry.total && Math.abs(last.time - entry.time) < 1e-9) {
      last.ids.push(entry.id);
    } else {
      ranking.push({ total: entry.total, time: entry.time, ids: [entry.id] });
    }
  }
  return ranking.map((group) => group.ids);
}

/**
 * Compute the final ranking, Olympiad bonus and highlights.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {object} The results in the contract shape.
 */
export function computeResults(state, ctx) {
  const players = ctx.players || [];
  const entries = players.map((player) => ({
    id: player.id,
    total: state.totals[player.id] || 0,
    time: state.sinkTimes[player.id] || 0,
  }));
  const output = { ranking: rankingFromEntries(entries) };

  if (ctx.mode === 'teams' && ctx.teams) {
    const teamEntries = ctx.teams.map((team) => {
      const members = team.members || [];
      const sum = members.reduce((total, memberId) => total + (state.totals[memberId] || 0), 0);
      return {
        id: team.id,
        total: members.length > 0 ? sum / members.length : 0,
        time: 0,
      };
    });
    output.teamRanking = rankingFromEntries(teamEntries);
  }

  const bonus = {};
  for (const player of players) {
    const value = Math.min(
      20,
      (state.holeInOnes[player.id] || 0) * 5 + (state.firstIns[player.id] || 0) * 2,
    );
    if (value > 0) bonus[player.id] = value;
  }
  output.bonus = bonus;

  const highlights = [];
  const holeInOnePlayer = players.find((player) => (state.holeInOnes[player.id] || 0) > 0);
  if (holeInOnePlayer) {
    highlights.push(`${holeInOnePlayer.name} got a hole in one.`);
  }

  let bestBumps = 0;
  let bumpPlayer = null;
  let worstHole = 0;
  let worstPlayer = null;
  for (const player of players) {
    const bumps = state.bumps[player.id] || 0;
    if (bumps > bestBumps) {
      bestBumps = bumps;
      bumpPlayer = player;
    }
    for (const score of state.holeScores[player.id] || []) {
      if (score > worstHole) {
        worstHole = score;
        worstPlayer = player;
      }
    }
  }
  if (bumpPlayer && bestBumps >= 2 && highlights.length < 3) {
    highlights.push(`${bumpPlayer.name} knocked rival balls away ${bestBumps} times.`);
  }
  if (worstPlayer && worstHole >= 8 && highlights.length < 3) {
    highlights.push(`${worstPlayer.name} needed ${worstHole} strokes on one hole.`);
  }
  if (highlights.length === 0 && entries.length > 0) {
    const winner = players.find((player) => player.id === entries.slice()
      .sort((a, b) => a.total - b.total || a.time - b.time)[0].id);
    if (winner) highlights.push(`${winner.name} won with ${state.totals[winner.id] || 0} strokes.`);
  }
  output.highlights = highlights.slice(0, 3);
  return output;
}

/**
 * Build the client snapshot: dynamic data only, rounded per the rules.
 * @param {object} state - The game state.
 * @returns {object} The snapshot for clients.
 */
export function makeView(state) {
  const scores = {};
  for (const ball of state.balls) {
    scores[ball.id] = (state.totals[ball.id] || 0)
      + (state.phase === 'play' ? ball.strokes : 0);
  }
  const holeScores = {};
  for (const id of Object.keys(state.holeScores)) {
    holeScores[id] = state.holeScores[id].slice();
  }
  // Moving obstacles ride along in the snapshot as interpolated entities
  // (see `entities` in game.js): their positions at the snapshot time, so
  // a client draws exactly where the host simulation put them, smoothly
  // between snapshots, instead of recomputing them from a local clock
  // that never advances on clients.
  const hole = getHole(state.holeId);
  const prep = hole ? prepareHole(hole) : { movers: [], windmills: [] };
  const atTime = Number.isFinite(state.time) ? state.time : 0;
  const movers = prep.movers.map((mover, index) => {
    const center = moverCenterAt(mover, atTime);
    return { id: `m${index}`, x: round1(center.x), y: round1(center.y) };
  });
  const windmills = prep.windmills.map((windmill, index) => ({
    id: `w${index}`,
    angle: round2(windmillAngle(windmill, atTime)),
  }));
  return {
    time: round2(atTime),
    movers,
    windmills,
    balls: state.balls.map((ball) => ({
      id: ball.id,
      x: round1(ball.x),
      y: round1(ball.y),
      vx: round1(ball.vx),
      vy: round1(ball.vy),
      state: ball.sunk ? 'sunk' : ball.capped ? 'capped'
        : Math.hypot(ball.vx, ball.vy) < REST_SPEED ? 'rest' : 'rolling',
      aiming: ball.aiming,
      ghost: Boolean(ball.ghost),
      aimX: round1(ball.aimX),
      aimY: round1(ball.aimY),
      strokes: ball.strokes,
    })),
    holeIndex: state.holeIndex,
    holeId: state.holeId,
    wideTee: state.balls.length >= WIDE_TEE_MIN_PLAYERS,
    timeLeft: state.phase === 'play' && !state.finished
      ? round1(Math.max(0, state.timeLeft))
      : 0,
    phase: state.phase,
    scores,
    totals: { ...state.totals },
    holeScores,
    hurryUp: state.hurryUp,
  };
}

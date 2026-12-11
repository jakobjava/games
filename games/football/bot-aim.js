// Bot aim and targeting helpers for Bean Football: difficulty
// settings, ball prediction, pass targets and shot corners.

import { clamp } from '../../src/engine/math.js';
import {
  CENTER_Y, clampPointToPitch, pitchGeomOf,
} from './pitch.js';
import { MAX_SPEED } from './movement.js';

const SETTINGS = {
  easy: {
    reactTicks: 27, aimError: 0.24, passError: 0.18, speedFactor: 0.82,
    shotRange: 330, tackleChance: 0.35, passChance: 0.5, leadFactor: 0.35,
    keeperComeOut: 340, chargeMin: 0.5, chargeMax: 0.75,
  },
  normal: {
    reactTicks: 16, aimError: 0.1, passError: 0.07, speedFactor: 0.93,
    shotRange: 410, tackleChance: 0.65, passChance: 0.75, leadFactor: 0.7,
    keeperComeOut: 290, chargeMin: 0.6, chargeMax: 0.9,
  },
  hard: {
    reactTicks: 9, aimError: 0.045, passError: 0.03, speedFactor: 1,
    shotRange: 500, tackleChance: 0.9, passChance: 0.9, leadFactor: 1,
    keeperComeOut: 245, chargeMin: 0.7, chargeMax: 1,
  },
};

/**
 * Pick the bot settings for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} The settings row.
 */
export function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Distance between two points.
 * @param {object} a - First point.
 * @param {object} b - Second point.
 * @returns {number} The distance.
 */
export function distBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * The goal a bot attacks or defends from its attack direction.
 * @param {object} state - The game state, with its pitch geometry.
 * @param {number} attackDir - +1 attacking east, -1 attacking west.
 * @param {boolean} own - True for the defended goal.
 * @returns {{x: number, y: number}} The goal centre.
 */
export function goalPoint(state, attackDir, own) {
  const geom = pitchGeomOf(state && state.pitchGeom);
  const east = own ? attackDir < 0 : attackDir > 0;
  return { x: east ? geom.right : geom.left, y: CENTER_Y };
}

/**
 * Where the ball will be when this bot gets there, discounted by how
 * far ahead the difficulty leads and by rolling drag.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} settings - The difficulty settings.
 * @returns {{x: number, y: number}} The predicted ball point.
 */
export function predictedBallPoint(state, me, settings) {
  const ball = state.ball;
  const dist = distBetween(me, ball);
  const travelTime = clamp(dist / (MAX_SPEED * settings.speedFactor), 0, 1.15)
    * settings.leadFactor;
  const drag = state.pitchId === 'ice' ? 0.14 : 0.65;
  const effective = drag > 0.01
    ? (1 - Math.exp(-drag * travelTime)) / drag
    : travelTime;
  return clampPointToPitch(
    ball.x + ball.vx * effective,
    ball.y + ball.vy * effective,
    26,
    state.pitchGeom,
  );
}

/**
 * Rotate a direction from the bot by a random aim error.
 * @param {object} me - The bot player.
 * @param {object} point - The point being aimed at.
 * @param {number} error - Max aim error in radians.
 * @param {object} ctx - The bot simulation context (with rng).
 * @returns {{x: number, y: number}} The aim point with error applied.
 */
export function aimWithError(me, point, error, ctx) {
  const base = Math.atan2(point.y - me.y, point.x - me.x);
  const dist = Math.max(1, Math.hypot(point.x - me.x, point.y - me.y));
  const angle = base + ctx.rng.range(-error, error);
  return { x: me.x + Math.cos(angle) * dist, y: me.y + Math.sin(angle) * dist };
}

/**
 * Pick the open teammate worth passing to: openness (room from the
 * nearest opponent) and forward progress beat raw distance.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} settings - The difficulty settings.
 * @returns {?object} {player, point} with the led target point, or null.
 */
export function bestPassTarget(state, me, settings) {
  const opponents = state.players.filter((player) => player.team !== me.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.id === me.id || mate.team !== me.team) {
      continue;
    }
    let nearestOpp = Infinity;
    for (const opp of opponents) {
      nearestOpp = Math.min(nearestOpp, distBetween(mate, opp));
    }
    const dist = distBetween(me, mate);
    const ahead = (mate.x - me.x) * me.attackDir;
    const score = nearestOpp * 1.2 + ahead * 0.35 - dist * 0.15;
    if (score > bestScore) {
      bestScore = score;
      const lead = clamp(dist / 680, 0, 0.7) * settings.leadFactor;
      best = {
        player: mate,
        point: {
          x: mate.x + (mate.vx || 0) * lead,
          y: mate.y + (mate.vy || 0) * lead,
        },
        openness: nearestOpp,
      };
    }
  }
  return best;
}

/**
 * The far corner of the attacked goal: the corner farther from the
 * opponent closest to that goal (usually their keeper).
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @returns {{x: number, y: number}} The corner aim point.
 */
export function farCornerPoint(state, me) {
  const geom = pitchGeomOf(state.pitchGeom);
  const goal = goalPoint(state, me.attackDir, false);
  const beyond = goal.x + me.attackDir * 30;
  const inset = geom.goalWidth * 0.125;
  const corners = [
    { x: beyond, y: geom.goalTop + inset },
    { x: beyond, y: geom.goalBottom - inset },
  ];
  let keeper = null;
  let keeperDist = Infinity;
  for (const player of state.players) {
    if (player.team === me.team) continue;
    const dist = distBetween(player, goal);
    if (dist < keeperDist) {
      keeperDist = dist;
      keeper = player;
    }
  }
  if (!keeper) {
    return corners[0];
  }
  return distBetween(keeper, corners[0]) > distBetween(keeper, corners[1])
    ? corners[0]
    : corners[1];
}


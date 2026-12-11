// One tick of Bean Football match play: open play (charges,
// movement, tackles, kicks, ball, touches, props) and the whistle
// settle. Phase sequencing itself lives in phases.js.

import { round2 } from '../../src/engine/math.js';
import { createProps, stepProps, surfaceAt } from '../../src/props/index.js';
import { buildPitch, clampToPitch } from './pitch.js';
import { PLAYER_R, applyMovement } from './movement.js';
import { collideBallWalls, resolveBallPlayers, stepBallPhysics } from './ball.js';
import {
  executeKicks, resolvePlayerPairs, resolveTackles, updateChargeStates,
} from './actions.js';
import { dampPlayers, registerGoal, updateSettleEnd } from './phases.js';

/**
 * Surface grip factor (1 on grass, slippery on ice) at a point.
 * @param {Array<object>} props - The pitch props.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} The grip factor for movement.
 */
export function gripFactorFor(props, x, y) {
  const surface = surfaceAt(props, x, y, { dimension: '2d' });
  return surface ? 0.22 + 0.78 * surface.grip : 1;
}

/**
 * After props have moved everybody, clamp the ball to the walls and
 * report a goal if the ball crossed a line (for example off a bumper).
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {?string} The goal side, or null.
 */
function goalAfterProps(state, ctx) {
  const side = collideBallWalls(state, ctx);
  if (side && (state.phase === 'play' || state.phase === 'settle')) {
    registerGoal(state, side, ctx);
    return side;
  }
  return null;
}

/**
 * Run one tick of open play: charges, movement, tackles, kicks, ball,
 * body touches and props, in that order.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepPlay(state, inputs, ctx) {
  updateChargeStates(state, inputs, ctx);

  for (const player of state.players) {
    const grip = gripFactorFor(state.props, player.x, player.y);
    const outcome = applyMovement(player, inputs[player.id], ctx.dt, { gripFactor: grip, geom: state.pitchGeom });
    if (outcome.startedDash) {
      ctx.emit('dash', {
        playerId: player.id,
        x: Math.round(player.x),
        y: Math.round(player.y),
        facing: round2(player.facing),
      });
    }
  }

  resolveTackles(state, ctx);
  resolvePlayerPairs(state);
  for (const player of state.players) {
    clampToPitch(player, PLAYER_R, state.pitchGeom);
  }

  executeKicks(state, inputs, ctx);

  const goalSide = stepBallPhysics(state, inputs, ctx.dt, ctx);
  if (goalSide) {
    registerGoal(state, goalSide, ctx);
    return;
  }

  resolveBallPlayers(state, ctx);
  stepProps(state.props, ctx, [...state.players, state.ball], { dimension: '2d' });
  if (goalAfterProps(state, ctx)) {
    return;
  }
  for (const player of state.players) {
    clampToPitch(player, PLAYER_R, state.pitchGeom);
  }
  resolvePlayerPairs(state);
  for (const player of state.players) {
    clampToPitch(player, PLAYER_R, state.pitchGeom);
  }
}

/**
 * Run one tick of the whistle settle: inputs ignored, players slide
 * to a stop, the ball keeps rolling and may still score.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepSettle(state, inputs, ctx) {
  void inputs;
  dampPlayers(state, ctx.dt);
  const goalSide = stepBallPhysics(state, {}, ctx.dt, ctx);
  if (goalSide) {
    registerGoal(state, goalSide, ctx);
  } else {
    resolveBallPlayers(state, ctx);
    stepProps(state.props, ctx, [...state.players, state.ball], { dimension: '2d' });
    goalAfterProps(state, ctx);
  }
  updateSettleEnd(state, ctx);
}

let cachedPredictPitchKey = null;
let cachedPredictProps = null;

/**
 * Props for prediction, rebuilt when the pitch or its size changes.
 * @param {string} pitchId - The pitch id from the view.
 * @param {object} [geom] - The pitch geometry from the view.
 * @returns {Array<object>} The pitch props.
 */
export function predictPropsFor(pitchId, geom) {
  const key = `${pitchId || 'classic'}:${geom ? `${geom.width}x${geom.height}` : 'classic-size'}`;
  if (cachedPredictPitchKey !== key || !cachedPredictProps) {
    cachedPredictPitchKey = key;
    cachedPredictProps = createProps(
      buildPitch(pitchId || 'classic', geom).propDefs,
      { dimension: '2d' },
    );
  }
  return cachedPredictProps;
}


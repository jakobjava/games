// Render-only goal slow-motion for Bean Football: keeps a short
// history of recent views so the first moments of a goal can be
// replayed at reduced speed from the buffered frames, then blends
// smoothly back to the live view. The simulation is untouched.

import { clamp, lerp, lerpAngle } from '../../src/engine/math.js';

let viewBuffer = [];
let goalSlowStartAt = null;

/**
 * Mark the render-clock moment a goal celebration began.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function beginGoalSlowMo(time) {
  goalSlowStartAt = time;
}

/**
 * Remember this frame's view in a short history (render-side only),
 * for the goal slow-motion below.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function rememberView(view, time) {
  viewBuffer.push({ at: time, view });
  while (viewBuffer.length > 180) {
    viewBuffer.shift();
  }
  while (viewBuffer.length > 1 && viewBuffer[0].at < time - 3) {
    viewBuffer.shift();
  }
}

/**
 * Render-only goal slow-motion: for the first moments of the goal
 * phase, show entities from the buffered view at a slowed-down
 * render time (the ball creeping into the net), then blend smoothly
 * back to the live view. The simulation itself is untouched.
 * @param {object} view - The live interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {object} The view to draw entities from.
 */
export function slowMoView(view, time) {
  if (view.phase !== 'goal') {
    goalSlowStartAt = null;
    return view;
  }
  if (goalSlowStartAt === null) {
    return view;
  }
  const elapsed = time - goalSlowStartAt;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 0.95) {
    return view;
  }
  const target = goalSlowStartAt + elapsed * 0.3;
  let lagged = null;
  for (let index = viewBuffer.length - 1; index >= 0; index -= 1) {
    if (viewBuffer[index].at <= target) {
      lagged = viewBuffer[index].view;
      break;
    }
  }
  if (!lagged || lagged === view || !Array.isArray(lagged.players)) {
    return view;
  }
  if (elapsed < 0.45) {
    return { ...view, players: lagged.players, ball: lagged.ball };
  }
  const blendRaw = clamp((elapsed - 0.45) / 0.5, 0, 1);
  const blend = blendRaw * blendRaw * (3 - 2 * blendRaw);
  const byId = new Map(lagged.players.map((player) => [player.id, player]));
  const oldBall = Array.isArray(lagged.ball) ? lagged.ball[0] : lagged.ball;
  return {
    ...view,
    players: view.players.map((player) => {
      const old = byId.get(player.id);
      if (!old) return player;
      return {
        ...player,
        x: lerp(old.x, player.x, blend),
        y: lerp(old.y, player.y, blend),
        facing: lerpAngle(old.facing || 0, player.facing || 0, blend),
      };
    }),
    ball: (view.ball || []).map((ball) => (oldBall
      ? {
        ...ball,
        x: lerp(oldBall.x, ball.x, blend),
        y: lerp(oldBall.y, ball.y, blend),
      }
      : ball)),
  };
}


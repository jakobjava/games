import { createLoop } from '../engine/loop.js';
import { alpha, palette } from '../gfx/palette.js';
import { createRenderer } from '../gfx/renderer.js';

const SPOTS = [
  { slot: 0, x: 250, y: 330, scale: 1.05 },
  { slot: 1, x: 470, y: 250, scale: 0.78 },
  { slot: 2, x: 1450, y: 260, scale: 0.88 },
  { slot: 3, x: 1690, y: 370, scale: 1.12 },
  { slot: 4, x: 180, y: 640, scale: 0.9 },
  { slot: 5, x: 300, y: 910, scale: 1.22 },
  { slot: 6, x: 1620, y: 880, scale: 1.18 },
  { slot: 7, x: 1760, y: 620, scale: 0.84 },
];

let activeSession = null;

/**
 * Work out one backdrop avatar's pose at a moment in time.
 * Motion stays slow: a gentle idle sway, and an occasional happy hop whose
 * period is staggered per slot so only one avatar hops at a time.
 * @param {object} spot - The spot definition (slot, x, y and scale).
 * @param {number} time - Seconds since the backdrop started.
 * @returns {object} The pose: draw position, squash, expression and hop height.
 */
function poseForSpot(spot, time) {
  const phase = spot.slot * 1.37;
  const hopPeriod = 7 + spot.slot * 1.1;
  const hopPhase = ((time + spot.slot * 2.3) % hopPeriod + hopPeriod) % hopPeriod;
  const hopFrac = hopPhase < 0.55 ? hopPhase / 0.55 : -1;
  const hopLift = hopFrac >= 0 ? Math.sin(hopFrac * Math.PI) : 0;
  const hopHeight = hopLift * 30 * spot.scale;
  const sway = Math.sin(time * 1.5 + phase) * 2.5;
  return {
    x: spot.x,
    y: spot.y - hopHeight + sway,
    squash: Math.sin(time * 1.4 + phase) * 0.05 - hopLift * 0.16,
    expression: hopFrac >= 0 && hopFrac < 0.7 ? 'happy' : 'normal',
    facing: Math.atan2(540 - spot.y, 960 - spot.x) + Math.sin(time * 0.35 + phase) * 0.35,
    hopLift,
  };
}

/**
 * Draw the calm backdrop: soft ground spots and shadows, then the eight
 * avatars idling around the edges so the centre panel stays clear.
 * @param {object} r - The renderer drawing kit.
 * @param {number} time - Seconds since the backdrop started.
 * @returns {void}
 */
function drawBackdrop(r, time) {
  r.begin();
  const ctx = r.ctx;
  for (const spot of SPOTS) {
    const pose = poseForSpot(spot, time);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y + 8, 62 * spot.scale, 20 * spot.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = alpha(palette.surface2, 0.5);
    ctx.fill();
    ctx.restore();
    const shadowScale = 1 - pose.hopLift * 0.35;
    r.shadow(spot.x, spot.y + 8, 40 * spot.scale * shadowScale, {
      alpha: 0.28 * (1 - pose.hopLift * 0.5),
    });
  }
  for (const spot of SPOTS) {
    const pose = poseForSpot(spot, time);
    r.avatar(pose.x, pose.y, {
      player: { slot: spot.slot, team: null },
      mode: 'ffa',
      facing: pose.facing,
      expression: pose.expression,
      scale: spot.scale,
      squash: pose.squash,
      alpha: 0.3 + spot.scale * 0.14,
      time,
    });
  }
  r.end();
}

/**
 * Stop the active backdrop session, if any.
 * @returns {void}
 */
function stopSession() {
  if (!activeSession) {
    return;
  }
  const session = activeSession;
  activeSession = null;
  session.destroyed = true;
  if (session.loop) {
    session.loop.stop();
  }
  session.renderer.destroy();
}

/**
 * Start the animated home backdrop on the game canvas.
 * Drawing the eight avatars each frame is all the work, so it stays cheap.
 * @param {HTMLCanvasElement} canvas - The app canvas.
 * @returns {?Function} A stop function, or null when no canvas was given.
 */
export function startHomeBackdrop(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return null;
  }
  stopSession();
  const renderer = createRenderer(canvas);
  const session = {
    renderer, loop: null, elapsed: 0, destroyed: false,
  };
  activeSession = session;
  session.loop = createLoop({
    step() {},
    render(_alpha, frameSeconds) {
      if (session.destroyed) {
        return;
      }
      session.elapsed += frameSeconds || 0;
      drawBackdrop(renderer, session.elapsed);
    },
  });
  drawBackdrop(renderer, 0);
  session.loop.start();
  return () => {
    if (activeSession === session) {
      stopSession();
    }
  };
}

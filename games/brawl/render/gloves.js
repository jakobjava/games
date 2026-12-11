// The boxer's gloves and the block shield. Gloves rest beside the avatar,
// pull back while a smash charges, swing out on the glove phase from the
// view, and guard in front while blocking.

import { alpha, mix, palette, shade } from '../../../src/gfx/palette.js';
import { clamp } from '../../../src/engine/math.js';

const GLOVE_RADIUS = 15;

/**
 * Draw one round glove with a cuff, a thumb bump and a highlight.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The glove center x.
 * @param {number} y - The glove center y.
 * @param {number} radius - The glove radius.
 * @param {string} color - The player's display color.
 * @param {number} facing - The facing angle in radians.
 * @param {number} thumbSide - Which side the thumb sits on, 1 or -1.
 * @param {number} gloveAlpha - Opacity from 0 to 1.
 * @param {number} shoulderX - The shoulder x the sleeve starts at.
 * @param {number} shoulderY - The shoulder y the sleeve starts at.
 * @returns {void}
 */
function drawGlove(r, x, y, radius, color, facing, thumbSide, gloveAlpha, shoulderX, shoulderY) {
  const forwardX = Math.cos(facing);
  const forwardY = Math.sin(facing);
  const perpX = -forwardY * thumbSide;
  const perpY = forwardX * thumbSide;
  const gloveColor = shade(color, 0.2);

  // Sleeve from the shoulder to the wrist, so a swung glove stays attached.
  r.shape.line([
    { x: shoulderX, y: shoulderY },
    { x: x - forwardX * radius * 0.7, y: y - forwardY * radius * 0.7 },
  ], { outline: shade(color, 0.3), width: radius * 0.85, alpha: gloveAlpha });

  // Cuff at the wrist, behind the glove.
  r.shape.circle(x - forwardX * radius * 0.85, y - forwardY * radius * 0.85, radius * 0.62, {
    fill: shade(color, 0.38), width: 3, alpha: gloveAlpha,
  });
  // Thumb bump on the inner side.
  r.shape.circle(
    x + forwardX * radius * 0.3 + perpX * radius * 0.72,
    y + forwardY * radius * 0.3 + perpY * radius * 0.72,
    radius * 0.45,
    { fill: gloveColor, width: 3, alpha: gloveAlpha },
  );
  r.shape.circle(x, y, radius, { fill: gloveColor, width: 5, alpha: gloveAlpha });
  r.shape.circle(x - radius * 0.32, y - radius * 0.36, radius * 0.28, {
    fill: alpha(palette.text, 0.55), outline: null, width: 0, alpha: gloveAlpha,
  });
}

/**
 * Draw both gloves for one player.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {string} color - The player's display color.
 * @param {object} pose - Feet position, scale and alpha for the avatar.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawGloves(r, player, color, pose, time) {
  const scale = pose.scale;
  const facing = player.facing || 0;
  const forwardX = Math.cos(facing);
  const forwardY = Math.sin(facing);
  const perpX = -forwardY;
  const perpY = forwardX;
  const bodyX = pose.feetX;
  // Gloves rest at waist height, beside the belly symbol, not at face height.
  const bodyY = pose.feetY - 30 * scale;
  // The avatar faces the viewer, so the part of the facing that points up
  // or down the screen is foreshortened on the gloves, like the eyes.
  const screenForwardY = forwardY * 0.38;

  const chargeSeconds = typeof player.charge === 'number' ? player.charge : 0;
  const chargeFrac = clamp(chargeSeconds / 1.2, 0, 1);
  const phase = clamp(typeof player.glovePhase === 'number' ? player.glovePhase : 0, 0, 1);
  const extension = phase > 0 ? Math.sin(phase * Math.PI) : 0;
  const slotPhase = typeof pose.slotPhase === 'number' ? pose.slotPhase : 0;

  let leadForward = 18;
  let leadSide = 30;
  let leadUp = 4;
  let trailForward = 14;
  let trailSide = 30;

  if (player.charging) {
    // Wind up: both gloves pull back and out, shaking harder as charge grows.
    const shake = Math.sin(time * 42 + slotPhase) * 2.2 * chargeFrac;
    leadForward -= 6 + 20 * chargeFrac;
    leadSide += 5 * chargeFrac;
    leadUp += 8 * chargeFrac;
    trailForward -= 4 + 16 * chargeFrac;
    trailSide += 3 * chargeFrac;
    leadForward += shake * 0.4;
    leadUp += shake * 0.6;
  }
  if (player.blocking) {
    leadForward = 34;
    leadSide = 24;
    trailForward = 30;
    trailSide = 24;
  }
  if (player.stunned || player.falling) {
    leadForward -= 8;
    trailForward -= 8;
    leadUp -= 10;
  }
  leadForward += 54 * extension;

  const bob = Math.sin(time * 7 + slotPhase) * 1.5;
  const sideY = perpY * 0.38;
  const leadX = bodyX + forwardX * leadForward * scale + perpX * leadSide * scale;
  const leadY = bodyY + screenForwardY * leadForward * scale + sideY * leadSide * scale - leadUp * scale + bob * scale;
  const trailX = bodyX + forwardX * trailForward * scale - perpX * trailSide * scale;
  const trailY = bodyY + screenForwardY * trailForward * scale - sideY * trailSide * scale - leadUp * scale * 0.4 - bob * scale;

  const leadRadius = GLOVE_RADIUS * scale * (1 + 0.28 * extension);
  const trailRadius = GLOVE_RADIUS * 0.92 * scale;
  const leadShoulderX = bodyX + forwardX * 8 * scale + perpX * 18 * scale;
  const leadShoulderY = bodyY + screenForwardY * 8 * scale + sideY * 18 * scale;
  const trailShoulderX = bodyX + forwardX * 8 * scale - perpX * 18 * scale;
  const trailShoulderY = bodyY + screenForwardY * 8 * scale - sideY * 18 * scale;
  drawGlove(r, trailX, trailY, trailRadius, color, facing, -1, pose.alpha, trailShoulderX, trailShoulderY);
  drawGlove(r, leadX, leadY, leadRadius, color, facing, 1, pose.alpha, leadShoulderX, leadShoulderY);
}

/**
 * Draw the translucent block shield arc in front of a blocking player.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {string} color - The player's display color.
 * @param {object} pose - Feet position, scale and alpha for the avatar.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawBlockShield(r, player, color, pose, time) {
  const ctx = r.ctx;
  const scale = pose.scale;
  const centerX = pose.feetX;
  const centerY = pose.feetY - 42 * scale;
  const facing = player.facing || 0;
  const block = clamp(typeof player.block === 'number' ? player.block : 1, 0, 1);
  const halfAngle = 1.12;
  const pulse = Math.sin(time * 6) * 1.5;
  const outerRadius = 64 * scale + pulse;
  const innerRadius = 50 * scale + pulse;
  const shieldColor = mix(color, palette.ice, 0.5);
  const fillAlpha = (0.27 + 0.18 * block) * pose.alpha;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, outerRadius, facing - halfAngle, facing + halfAngle);
  ctx.arc(centerX, centerY, innerRadius, facing + halfAngle, facing - halfAngle, true);
  ctx.closePath();
  ctx.fillStyle = alpha(shieldColor, fillAlpha);
  ctx.fill();

  ctx.lineCap = 'round';
  if (block < 0.35) {
    // A nearly spent shield breaks into flickering segments.
    const segments = 3;
    for (let i = 0; i < segments; i += 1) {
      const start = facing - halfAngle + ((i * 2 * halfAngle) / segments) + 0.08;
      const end = facing - halfAngle + (((i + 1) * 2 * halfAngle) / segments) - 0.08;
      const flicker = 0.55 + 0.35 * Math.max(0, Math.sin(time * 17 + i * 2.1));
      ctx.beginPath();
      ctx.arc(centerX, centerY, outerRadius, start, end);
      ctx.strokeStyle = alpha(palette.ink, flicker * pose.alpha);
      ctx.lineWidth = 6 * scale;
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius, facing - halfAngle, facing + halfAngle);
    ctx.strokeStyle = alpha(palette.ink, 0.78 * pose.alpha);
    ctx.lineWidth = 6 * scale;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(centerX, centerY, innerRadius + 3 * scale, facing - halfAngle * 0.7, facing + halfAngle * 0.45);
  ctx.strokeStyle = alpha(palette.text, 0.55 * pose.alpha);
  ctx.lineWidth = 3 * scale;
  ctx.stroke();
  ctx.restore();
}

// Hook Rush racers: the shared avatars with swing tilt, release
// stretch and landing squash (timestamps from state.js events),
// speed lines at high speed, a small hook hand on the rope, ground
// shadows on the platform below, and the local-player marker.

import { clamp } from '../../../src/engine/math.js';
import { colorFor, palette } from '../../../src/gfx/palette.js';
import { anchorPosition } from '../courses.js';
import { RACER_RADIUS } from '../physics.js';
import { poseOf } from './state.js';

const SPEED_LINES_AT = 760;

/**
 * Participant info for a racer id.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {object} The participant info (slot 0 fallback).
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * The platform top directly below a point, for the ground shadow.
 * @param {object} course - The course definition.
 * @param {number} x - The point x.
 * @param {number} y - The point y (centre).
 * @returns {?number} The nearest platform top below, or null.
 */
function platformBelow(course, x, y) {
  let best = null;
  let bestDist = 560;
  for (const platform of course.platforms) {
    if (x < platform.x - 12 || x > platform.x + platform.w + 12) continue;
    const dist = platform.y - y;
    if (dist > 0 && dist < bestDist) {
      bestDist = dist;
      best = platform.y;
    }
  }
  return best;
}

/**
 * Draw speed lines trailing a fast racer.
 * @param {object} r - The renderer drawing kit.
 * @param {object} racer - The view racer.
 * @param {number} speed - The racer's speed in px/s.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawSpeedLines(r, racer, speed, now) {
  if (speed <= SPEED_LINES_AT) return;
  // Trailing lines read as speed only when moving mostly sideways;
  // a straight fall would turn them into antennae over the head.
  if (Math.abs(racer.vx || 0) < speed * 0.45) return;
  const dirX = (racer.vx || 0) / speed;
  const dirY = (racer.vy || 0) / speed;
  const perpX = -dirY;
  const perpY = dirX;
  const strength = clamp((speed - SPEED_LINES_AT) / 520, 0, 1);
  const pulse = 0.85 + Math.sin(now * 22 + (racer.pos || 0)) * 0.15;
  for (const offset of [-22, 0, 22]) {
    const len = (66 + strength * 80) * (offset === 0 ? 1.15 : 0.85) * pulse;
    const startX = racer.x - dirX * 48 + perpX * offset;
    const startY = racer.y - 10 - dirY * 48 + perpY * offset;
    r.shape.line([
      { x: startX, y: startY },
      { x: startX - dirX * len, y: startY - dirY * len },
    ], { outline: palette.text, width: 4, alpha: strength * 0.65 });
  }
}

/**
 * Draw every racer with the shared avatar, hook hand and you marker.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawRacers(r, view, ctx, course, now) {
  const time = typeof view.time === 'number' ? view.time : 0;
  const racers = (view.racers || []).slice().sort((a, b) => {
    const aMine = ctx && a.id === ctx.myId ? 1 : 0;
    const bMine = ctx && b.id === ctx.myId ? 1 : 0;
    return aMine - bMine;
  });
  let markerTop = null;
  for (const racer of racers) {
    if ((racer.wait || 0) > 0) continue;
    const info = infoOf(ctx, racer.id);
    const mode = (ctx && ctx.mode) || 'ffa';
    const feetY = racer.y + RACER_RADIUS;
    const speed = Math.hypot(racer.vx || 0, racer.vy || 0);
    const anchorIndex = Math.round(typeof racer.a === 'number' ? racer.a : -1);
    const swinging = anchorIndex >= 0 && Boolean(course.anchors[anchorIndex]);
    const grounded = typeof racer.gp === 'number' && racer.gp >= 0;

    const topY = platformBelow(course, racer.x, feetY);
    if (topY !== null) {
      const dist = topY - feetY;
      r.shadow(racer.x, topY + 9, 38 * (1 - dist / 900), {
        alpha: Math.max(0.05, 0.26 - dist * 0.00035),
      });
    }
    const isMine = Boolean(ctx && racer.id === ctx.myId);
    // The ground ring only makes sense underfoot; in the air the
    // chevron above the head (drawn after effects below) marks you.
    if (isMine && grounded && r.youMarker
      && typeof r.youMarker.ground === 'function') {
      r.youMarker.ground(racer.x, feetY + 6, { scale: 1, time: now });
    }

    drawSpeedLines(r, racer, speed, now);

    const pose = poseOf(racer.id);
    let squash = 0;
    if (!grounded) {
      squash = -0.2 * clamp((speed - 480) / 650, 0, 1);
    }
    const releaseAge = now - pose.releaseAt;
    if (releaseAge >= 0 && releaseAge < 0.24) {
      squash = Math.min(squash, -0.3 * (1 - releaseAge / 0.24));
    }
    const landAge = now - pose.landAt;
    if (landAge >= 0 && landAge < 0.3) {
      squash = 0.48 * (1 - landAge / 0.3);
    }

    let tilt = 0;
    let anchorPos = null;
    if (swinging) {
      anchorPos = anchorPosition(course.anchors[anchorIndex], time);
      const angleFromDown = Math.atan2(racer.x - anchorPos.x, racer.y - anchorPos.y);
      tilt = clamp(angleFromDown * 0.5, -0.55, 0.55);
    } else if (!grounded && speed > 60) {
      tilt = clamp((racer.facing || 0) * 0.16, -0.3, 0.3);
    }

    let expression = 'normal';
    if (racer.fin) expression = 'happy';
    else if (now - pose.bumpAt >= 0 && now - pose.bumpAt < 0.32) expression = 'hurt';
    else if (speed > 980 && !grounded) expression = 'happy';
    else if (swinging) expression = 'determined';

    r.avatar(racer.x, feetY, {
      player: { slot: info.slot, team: info.team },
      mode,
      facing: typeof racer.facing === 'number' ? racer.facing : 0,
      expression,
      scale: 1,
      squash,
      tilt,
      time: now,
    });

    // A small hook hand gripping the rope while swinging.
    if (swinging && anchorPos) {
      const ropeX = anchorPos.x - racer.x;
      const ropeY = anchorPos.y - racer.y;
      const ropeLen = Math.hypot(ropeX, ropeY) || 1;
      const handX = racer.x + (ropeX / ropeLen) * 34;
      const handY = racer.y - 14 + (ropeY / ropeLen) * 34;
      r.shape.circle(handX, handY, 10, {
        fill: colorFor(info, mode),
        outline: palette.ink, width: 3,
      });
      r.shape.line([
        { x: handX, y: handY },
        { x: handX - (ropeY / ropeLen) * 14, y: handY + (ropeX / ropeLen) * 14 },
      ], { outline: palette.ink, width: 4 });
    }
    if (isMine) markerTop = { x: racer.x, y: feetY };
  }
  if (markerTop && r.youMarker && typeof r.youMarker.top === 'function') {
    const drawTop = () => {
      r.youMarker.top(markerTop.x, markerTop.y + 10, { scale: 0.85, time: now });
    };
    if (typeof r.afterEffects === 'function') r.afterEffects(drawTop);
    else drawTop();
  }
}

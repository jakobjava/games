// Balls and resting players for Chaos Golf: glossy player-coloured spheres
// drawn only from the view, the avatar standing beside a resting ball with
// a putter, and slingshot aim lines (full strength for the local player,
// faint for everyone else).

import { clamp } from '../../../src/engine/math.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { SLOT_SYMBOLS, alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { BALL_RADIUS, MAX_PULL } from '../geometry.js';
import { moodExpression } from './effects.js';
import * as paint from './paint.js';

const AVATAR_SCALE = 0.5;
// The shared "you" marker is sized for an avatar (ring radius 50 at scale
// 1); at this scale its ring hugs a ball instead (radius about 28).
const YOU_MARKER_SCALE = 0.55;
// The chevron needs a larger scale: the helper's ink outline is a fixed
// 3 px at any scale, which would swallow the accent fill of a small one.
const YOU_TOP_SCALE = 0.75;
// Reused scratch slots for resting avatars, so the frame loop allocates
// nothing: at most eight players can rest at once.
const placements = [];
for (let index = 0; index < 8; index += 1) {
  placements.push({
    ball: null, player: null, color: '',
    avatarX: 0, avatarY: 0, facing: 0, shotDx: 1, shotDy: 0, aiming: false, crowded: false,
  });
}

/**
 * Find a ball's player info.
 * @param {Array} players - The participant list.
 * @param {string} id - The player id.
 * @returns {?object} The player info, or null.
 */
function playerOf(players, id) {
  for (const player of players) {
    if (player.id === id) return player;
  }
  return null;
}

/**
 * The local player's live pull-back point, when they are pulling.
 * @param {object} ball - The ball from the view.
 * @param {object} ctx - The render context.
 * @returns {?object} The aim point, or null when not pulling locally.
 */
function localAim(ball, ctx) {
  if (!ctx || !ctx.input || ctx.myId !== ball.id) return null;
  if (ball.state !== 'rest') return null;
  const input = ctx.input;
  if (!input.down || !input.down.primary) return null;
  if (!input.aim || !Number.isFinite(input.aim.x) || !Number.isFinite(input.aim.y)) return null;
  return input.aim;
}

/**
 * Draw a dotted line along a direction.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The start x.
 * @param {number} y - The start y.
 * @param {number} dx - The unit direction x.
 * @param {number} dy - The unit direction y.
 * @param {number} length - The line length.
 * @param {string} color - The dot color.
 * @param {number} alphaValue - The opacity from 0 to 1.
 * @param {number} spacing - The dot spacing.
 * @param {number} radius - The starting dot radius.
 * @returns {void}
 */
function dottedLine(ctx, x, y, dx, dy, length, color, alphaValue, spacing, radius) {
  const count = Math.floor(length / spacing);
  for (let index = 1; index <= count; index += 1) {
    const along = index * spacing;
    const shrink = 1 - (index / (count + 1)) * 0.45;
    paint.circle(ctx, x + dx * along, y + dy * along, radius * shrink, color, null, 0, alphaValue);
  }
}

/**
 * Draw one player's aim: the pull-back dots to the cursor, the dotted shot
 * line ahead of the ball and a ring on the pull point.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The ball from the view.
 * @param {string} color - The owning player's colour.
 * @param {object} aim - The pull-back point.
 * @param {boolean} isMine - True for the local player.
 * @returns {void}
 */
function drawAim(r, ball, color, aim, isMine) {
  const ctx = r.ctx;
  const pullDx = aim.x - ball.x;
  const pullDy = aim.y - ball.y;
  const pullDist = Math.hypot(pullDx, pullDy);
  if (pullDist < 15) return;
  const ux = pullDx / pullDist;
  const uy = pullDy / pullDist;
  const power = clamp(pullDist, 0, MAX_PULL) / MAX_PULL;

  // Other players' aims stay faint and short: just enough to sense where
  // a shot is going, never a second full aim line crossing the course.
  if (!isMine) {
    dottedLine(
      ctx, ball.x, ball.y, -ux, -uy, 60 + power * 220,
      color, 0.22, 26, 4,
    );
    return;
  }

  const shotLength = 70 + power * 330;
  dottedLine(
    ctx, ball.x, ball.y, -ux, -uy, shotLength,
    color, 0.95, 20, 5.5,
  );
  dottedLine(
    ctx, ball.x, ball.y, ux, uy, Math.min(pullDist, 320),
    palette.text, 0.9, 18, 4,
  );
  ctx.save();
  ctx.beginPath();
  ctx.arc(aim.x, aim.y, 11, 0, Math.PI * 2);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw one ball as a glossy sphere in the player colour.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The ball from the view.
 * @param {object} player - The owning player info.
 * @param {string} color - The ball colour.
 * @returns {void}
 */
function drawBall(r, ball, player, color) {
  const ctx = r.ctx;
  const capped = ball.state === 'capped';
  // Ghost balls (not shot yet on this hole) draw slightly transparent so
  // it reads that other balls pass through them.
  const ballAlpha = capped ? 0.45 : ball.ghost ? 0.55 : 1;
  r.shadow(ball.x + 4, ball.y + 7, BALL_RADIUS + 4, { alpha: ball.ghost ? 0.15 : 0.28 });
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);

  ctx.save();
  ctx.translate(ball.x, ball.y);
  if (speed > 90) {
    const stretch = Math.min(1, speed / 1400) * 0.16;
    ctx.rotate(Math.atan2(ball.vy, ball.vx));
    ctx.scale(1 + stretch, 1 - stretch * 0.55);
    ctx.rotate(-Math.atan2(ball.vy, ball.vx));
  }
  paint.circle(ctx, 0, 0, BALL_RADIUS, color, palette.ink, 3.5, ballAlpha);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, BALL_RADIUS - 1, 0, Math.PI * 2);
  ctx.clip();
  paint.ellipse(ctx, 0, BALL_RADIUS * 0.75, BALL_RADIUS, BALL_RADIUS * 0.55, shade(color, 0.22), 0.35 * ballAlpha);
  ctx.restore();
  paint.ellipse(ctx, -4.5, -5, 4.2, 2.8, palette.text, 0.85 * ballAlpha, -0.6);
  ctx.restore();

  const slot = player && typeof player.slot === 'number' ? player.slot : 0;
  const symbol = SLOT_SYMBOLS[slot] || 'circle';
  drawSymbol(ctx, symbol, ball.x, ball.y, 12.5, alpha(palette.ink, 0.68 * ballAlpha));
}

/**
 * Draw the ground ring of the shared "you" marker around the local
 * player's ball, scaled down from avatar size to ball size. The marker's
 * ground point is the ball's bottom edge, like feet under a body.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The local player's ball from the view.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawYouGround(r, ball, now) {
  if (!r.youMarker || typeof r.youMarker.ground !== 'function') return;
  r.youMarker.ground(ball.x, ball.y + BALL_RADIUS, {
    scale: YOU_MARKER_SCALE,
    time: now,
  });
}

/**
 * Draw the chevron of the shared "you" marker directly above the local
 * player's ball. Only used when no avatar stands by the ball (rolling or
 * capped): a resting ball's avatar carries the accent highlight instead.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The local player's ball from the view.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawYouTop(r, ball, now) {
  if (!r.youMarker || typeof r.youMarker.top !== 'function') return;
  // The ground point sits 20 px below the ball's bottom edge so the larger
  // chevron still ends just above the ball instead of floating far away.
  r.youMarker.top(ball.x, ball.y + BALL_RADIUS + 20, {
    scale: YOU_TOP_SCALE,
    time: now,
  });
}

/**
 * Work out where a resting player's avatar stands.
 * @param {object} slot - The scratch placement to fill.
 * @param {object} ball - The resting ball.
 * @param {Array} balls - All balls in the view.
 * @param {object} hole - The hole definition.
 * @param {?object} aim - The live local pull point, or null.
 * @returns {void}
 */
function placeAvatar(slot, ball, balls, hole, aim) {
  let dirX = 1;
  let dirY = 0;
  const aimX = aim ? aim.x : ball.aimX;
  const aimY = aim ? aim.y : ball.aimY;
  const pullDx = ball.x - aimX;
  const pullDy = ball.y - aimY;
  const pullDist = Math.hypot(pullDx, pullDy);
  const isAiming = Boolean(aim) || Boolean(ball.aiming);
  if (isAiming && pullDist > 15) {
    dirX = pullDx / pullDist;
    dirY = pullDy / pullDist;
  } else if (hole && hole.cup) {
    const cupDx = hole.cup.x - ball.x;
    const cupDy = hole.cup.y - ball.y;
    const cupDist = Math.hypot(cupDx, cupDy);
    if (cupDist > 1) {
      dirX = cupDx / cupDist;
      dirY = cupDy / cupDist;
    }
  }
  slot.ball = ball;
  slot.shotDx = dirX;
  slot.shotDy = dirY;
  slot.facing = Math.atan2(dirY, dirX);
  slot.aiming = isAiming && pullDist > 15;

  // Stand beside the ball at feet level: horizontally clear of it and a
  // little toward the viewer, so the ball rests by the putter head rather
  // than up by the avatar's head. The side comes from the shot direction
  // (behind the ball on the horizontal axis), falling back to the
  // perpendicular for near-vertical shots.
  const perpX = -dirY;
  let sideSign = 1;
  if (dirX > 0.25) sideSign = -1;
  else if (dirX < -0.25) sideSign = 1;
  else if (perpX < 0) sideSign = -1;
  let avatarX = ball.x + sideSign * 34 - dirX * 8;
  let avatarY = ball.y + 30;
  if (avatarY > 985) avatarY = ball.y + 8;

  // Nudge away from neighbouring balls. The tee row is spaced 96 apart,
  // so putters stay holstered there instead of crossing the mat.
  slot.crowded = false;
  for (const other of balls) {
    if (other === ball || other.state === 'sunk') continue;
    if (Math.hypot(other.x - ball.x, other.y - ball.y) < 115) slot.crowded = true;
    const awayX = avatarX - other.x;
    const awayY = avatarY - (other.y + 6);
    const awayDist = Math.hypot(awayX, awayY);
    if (awayDist > 0.01 && awayDist < 56) {
      const push = (56 - awayDist) / awayDist;
      avatarX += awayX * push;
      avatarY += awayY * push;
    }
  }
  slot.avatarX = clamp(avatarX, 96, 1824);
  slot.avatarY = clamp(avatarY, 168, 1000);
}

/**
 * Draw a putter from the avatar's hands down to the ball.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} slot - The scratch placement.
 * @returns {void}
 */
function drawPutter(ctx, slot) {
  const ball = slot.ball;
  const toBallX = ball.x - slot.avatarX;
  const toBallY = (ball.y + 2) - (slot.avatarY - 20);
  const toBallDist = Math.hypot(toBallX, toBallY) || 1;
  const handX = slot.avatarX + (toBallX / toBallDist) * 13;
  const handY = slot.avatarY - 22;
  const headX = ball.x - slot.shotDx * 17;
  const headY = ball.y - slot.shotDy * 17 + 5;

  paint.segment(ctx, handX, handY, headX, headY, 5.5, palette.ink);
  paint.segment(ctx, handX, handY, headX, headY, 2, tint(palette.stone, 0.3));

  ctx.save();
  ctx.translate(headX, headY);
  ctx.rotate(slot.facing);
  paint.roundRect(ctx, -12, -5, 24, 10, 4, tint(palette.stone, 0.35), palette.ink, 3);
  ctx.restore();
}

/**
 * Draw the resting avatars (back to front) with their putters.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ctx - The render context.
 * @param {number} now - The render time in seconds.
 * @param {number} count - How many scratch placements are filled.
 * @returns {void}
 */
function drawAvatars(r, ctx, now, count) {
  // Insertion sort by feet y so lower avatars draw over higher ones.
  for (let i = 1; i < count; i += 1) {
    const held = placements[i];
    let j = i - 1;
    while (j >= 0 && placements[j].avatarY > held.avatarY) {
      placements[j + 1] = placements[j];
      j -= 1;
    }
    placements[j + 1] = held;
  }

  // The local player's avatar draws last, so it is never hidden behind a
  // neighbour's when balls rest close together.
  const myId = ctx && ctx.myId;
  let localIndex = -1;
  for (let index = 0; index < count; index += 1) {
    if (placements[index].ball && placements[index].ball.id === myId) localIndex = index;
  }
  if (localIndex >= 0 && localIndex < count - 1) {
    const held = placements[localIndex];
    for (let index = localIndex; index < count - 1; index += 1) {
      placements[index] = placements[index + 1];
    }
    placements[count - 1] = held;
  }

  for (let index = 0; index < count; index += 1) {
    const slot = placements[index];
    const ball = slot.ball;
    r.shadow(slot.avatarX, slot.avatarY + 3, 26, { alpha: 0.22 });
    // In a crowd (the tee at the start) every putter would cross the mat,
    // so the avatars just stand by their balls until things spread out.
    if (!slot.crowded) drawPutter(r.ctx, slot);
    const mood = moodExpression(ball.id, now);
    let expression = 'normal';
    if (mood) expression = mood;
    else if (slot.aiming) expression = 'determined';
    r.avatar(slot.avatarX, slot.avatarY, {
      player: slot.player,
      mode: ctx.mode,
      facing: slot.facing,
      expression,
      scale: AVATAR_SCALE,
      time: now,
      highlight: ctx && ctx.myId === ball.id ? 'accent' : undefined,
    });
  }
}

/**
 * Draw every ball, its resting avatar and every aim line.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} hole - The hole definition.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawBalls(r, view, ctx, hole, now) {
  const players = (ctx && ctx.players) || [];
  const balls = view.balls || [];
  const mode = ctx && ctx.mode ? ctx.mode : 'ffa';

  // Aim lines first, so balls and avatars draw over their own line origin.
  for (const ball of balls) {
    if (ball.state === 'sunk' || ball.state === 'capped') continue;
    const player = playerOf(players, ball.id);
    const color = player ? colorFor(player, mode) : palette.accent;
    const local = localAim(ball, ctx);
    if (local) {
      drawAim(r, ball, color, local, true);
    } else if (ball.aiming) {
      drawAim(r, ball, color, { x: ball.aimX, y: ball.aimY }, ctx.myId === ball.id);
    }
  }

  const myId = ctx && ctx.myId;
  for (const ball of balls) {
    if (ball.state === 'sunk') continue;
    const player = playerOf(players, ball.id);
    const color = player ? colorFor(player, mode) : palette.accent;
    // The local ball carries the "you" ring on the ground under it;
    // drawn before the ball so the ball sits inside the ring.
    if (ball.id === myId) drawYouGround(r, ball, now);
    drawBall(r, ball, player, color);
  }

  let count = 0;
  for (const ball of balls) {
    if (ball.state !== 'rest' || count >= placements.length) continue;
    const slot = placements[count];
    slot.player = playerOf(players, ball.id);
    slot.color = slot.player ? colorFor(slot.player, mode) : palette.accent;
    // A live local pull counts as aiming for the stance and expression.
    placeAvatar(slot, ball, balls, hole, localAim(ball, ctx));
    count += 1;
  }
  if (count > 0) drawAvatars(r, ctx, now, count);

  // No avatar stands by a rolling or capped ball, so its chevron goes
  // directly above the ball, drawn last so nothing covers it. A resting
  // local ball gets no chevron: its avatar's accent highlight marks it.
  if (myId) {
    const myBall = balls.find((ball) => ball.id === myId);
    if (myBall && myBall.state !== 'sunk' && myBall.state !== 'rest') {
      drawYouTop(r, myBall, now);
    }
  }
}

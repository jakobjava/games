// Players in the arena: the shared avatar with run bob, dash stretch and
// trails, a squash beat while frozen after a pass, a warm glow and the
// held bomb for carriers, and the shared "you" marker on the local player.
// There are no name tags: names live in the top-left HUD list.

import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { clamp } from '../../../src/engine/math.js';
import { notePlayer, passAge, prunePlayers, trailPoints } from './state.js';
import { BOMB_RADIUS, drawBomb } from './bomb.js';

const AVATAR_SCALE = 1.02;
const FEET_OFFSET = 26;
const HEAD_HEIGHT = 84;
const GLOW_RATES = [0.9, 1.3, 1.8, 2.4, 3.0];

/**
 * Find a player's info object from the render context.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {?object} The player info, or null.
 */
function infoOf(ctx, playerId) {
  const players = (ctx && ctx.players) || [];
  for (const info of players) {
    if (info.id === playerId) {
      return info;
    }
  }
  return null;
}

/**
 * Pick the avatar expression for this frame.
 * @param {object} player - The player from the view.
 * @param {number} danger - The carrier danger tier, or 0.
 * @returns {string} The expression name.
 */
function expressionFor(player, danger) {
  if ((player.freeze || 0) > 0) {
    return 'hurt';
  }
  if (player.carrier && danger >= 3) {
    return 'determined';
  }
  return 'normal';
}

/**
 * Compute how an avatar is placed and squashed this frame.
 * @param {object} player - The player from the view.
 * @param {object} info - The player info, or null.
 * @param {number} time - The render time in seconds.
 * @returns {object} The pose: feet position, scale, squash and tilt.
 */
function poseFor(player, info, time) {
  const slotPhase = (info && typeof info.slot === 'number' ? info.slot : 0) * 1.37;
  const scale = AVATAR_SCALE;
  const speed = Math.hypot(player.vx || 0, player.vy || 0);
  const moveFrac = clamp(speed / 336, 0, 1);
  const dashing = (player.dash || 0) > 0;
  const frozen = (player.freeze || 0) > 0;

  let squash = Math.sin(time * 2 + slotPhase) * 0.03;
  if (speed > 30 && !dashing && !frozen) {
    squash += Math.sin(time * 11 + slotPhase) * 0.05 * moveFrac;
  }
  const received = passAge(player.id, time);
  if (received !== null && received < 0.3) {
    squash = Math.max(squash, 0.5 * (1 - received / 0.3));
  }
  if (frozen) {
    squash = Math.max(squash, 0.38);
  }
  if (dashing) {
    squash = -0.38;
  }

  const bob = speed > 30 && !dashing && !frozen
    ? Math.abs(Math.sin(time * 10 + slotPhase)) * 3 * moveFrac
    : 0;
  const feetX = player.x;
  const feetY = player.y + FEET_OFFSET * scale - bob;

  const facing = player.facing || 0;
  const tilt = clamp((
    (player.vx || 0) * Math.cos(facing)
    + (player.vy || 0) * Math.sin(facing)
  ) * 0.00012, -0.14, 0.14);

  return {
    feetX, feetY, scale, squash, tilt, slotPhase, dashing, frozen,
  };
}

/**
 * Draw the soft glow behind a carrier as its fuse heats up. The pulse
 * rate follows the bomb tiers and stays at or under 3 cycles a second.
 * @param {object} r - The renderer drawing kit.
 * @param {number} danger - The danger tier, 0 to 4.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawCarrierGlow(r, danger, pose, time) {
  const tier = clamp(Math.round(danger || 0), 0, 4);
  if (tier < 2) {
    return;
  }
  const color = tier >= 3 ? palette.danger : palette.accent;
  const centerX = pose.feetX;
  const centerY = pose.feetY - 42 * pose.scale;
  const pulse = 1 + 0.07 * Math.sin(
    time * Math.PI * 2 * GLOW_RATES[tier] + pose.slotPhase,
  );
  const outer = (58 + tier * 5) * pose.scale * pulse;
  // Stepped layers fade the glow edge instead of ending in a hard disc.
  const layers = [
    { s: 1.55, a: 0.03 },
    { s: 1.28, a: 0.05 },
    { s: 1.05, a: 0.07 },
    { s: 0.82, a: 0.1 },
  ];
  for (const layer of layers) {
    r.shape.circle(centerX, centerY, outer * layer.s, {
      fill: alpha(color, layer.a + tier * 0.012), outline: null, width: 0,
    });
  }
  r.shape.circle(centerX, centerY, outer * 0.6, {
    fill: alpha(tint(color, 0.25), 0.08 + tier * 0.015), outline: null, width: 0,
  });
}

/**
 * Draw fading ghost silhouettes and speed lines behind a dashing player.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {string} color - The player's display color.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawDashTrail(r, player, color, pose, time) {
  const points = trailPoints(player.id, player.x, player.y, pose.dashing, time);
  const ctx = r.ctx;
  ctx.save();
  for (const point of points) {
    const age = time - point.at;
    if (age < 0) {
      continue;
    }
    const fade = clamp(1 - age / 0.28, 0, 1);
    if (fade <= 0.02) {
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(
      point.x, point.y - 16 * pose.scale,
      24 * pose.scale * fade + 6, 36 * pose.scale * fade + 8,
      0, 0, Math.PI * 2,
    );
    ctx.fillStyle = alpha(shade(color, 0.15), 0.28 * fade);
    ctx.fill();
  }
  ctx.restore();

  if (pose.dashing) {
    const facing = player.facing || 0;
    const backX = pose.feetX - Math.cos(facing) * 34 * pose.scale;
    const backY = pose.feetY - 42 * pose.scale - Math.sin(facing) * 10;
    const perpX = -Math.sin(facing);
    const perpY = Math.cos(facing);
    for (const side of [-1, 0, 1]) {
      const startX = backX + perpX * side * 16 * pose.scale;
      const startY = backY + perpY * side * 16 * pose.scale;
      r.shape.line([
        { x: startX, y: startY },
        {
          x: startX - Math.cos(facing) * 34 * pose.scale,
          y: startY - Math.sin(facing) * 34 * pose.scale,
        },
      ], { outline: alpha(tint(color, 0.25), 0.45), width: 4 });
    }
  }
}

/**
 * Draw the ground ring of the "you" marker, when the renderer offers it.
 * @param {object} r - The renderer drawing kit.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawYouGround(r, pose, time) {
  const opts = { scale: pose.scale, alpha: 1, time };
  if (r.youMarker && typeof r.youMarker.ground === 'function') {
    r.youMarker.ground(pose.feetX, pose.feetY, opts);
  } else if (typeof r.youMarker === 'function') {
    r.youMarker(pose.feetX, pose.feetY, opts);
  }
}

/**
 * Draw the chevron of the "you" marker just above the actual head.
 * @param {object} r - The renderer drawing kit.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawYouTop(r, pose, time) {
  const heightFactor = 1 - clamp(pose.squash, -1, 1) * 0.35;
  const opts = { scale: pose.scale * heightFactor, alpha: 1, time };
  if (r.youMarker && typeof r.youMarker.top === 'function') {
    r.youMarker.top(pose.feetX, pose.feetY, opts);
  } else if (typeof r.youMarker === 'function') {
    r.youMarker(pose.feetX, pose.feetY, opts);
  }
}

/**
 * Draw every player back to front, with the local player last so their
 * avatar is never hidden behind anyone else. Carriers hold the bomb above
 * their head, and the "you" chevron is queued after the particle effects.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
export function drawPlayers(r, view, ctx, time) {
  const players = (view && view.players) || [];
  const ids = [];
  for (const player of players) {
    notePlayer(player);
    ids.push(player.id);
  }
  prunePlayers(ids);

  const bombByCarrier = new Map();
  for (const bomb of (view && view.bombs) || []) {
    if (bomb && bomb.carrierId) {
      bombByCarrier.set(bomb.carrierId, bomb);
    }
  }

  // Trails and shadows first, so bodies always sit on top of them.
  for (const player of players) {
    if (player.out) {
      continue;
    }
    const info = infoOf(ctx, player.id);
    const color = info ? colorFor(info, ctx.mode) : palette.accent;
    const pose = poseFor(player, info, time);
    drawDashTrail(r, player, color, pose, time);
    if (typeof r.shadow === 'function') {
      r.shadow(pose.feetX, pose.feetY + 7, 38 * pose.scale, { alpha: 0.27 });
    }
  }

  const standing = players.filter((player) => !player.out)
    .slice()
    .sort((a, b) => a.y - b.y);
  const localIndex = standing.findIndex((player) => Boolean(ctx) && ctx.myId === player.id);
  if (localIndex >= 0) {
    const [localPlayer] = standing.splice(localIndex, 1);
    standing.push(localPlayer);
  }

  const entries = [];
  for (const player of standing) {
    const info = infoOf(ctx, player.id) || { id: player.id, slot: 0, team: null, name: '' };
    const bomb = bombByCarrier.get(player.id) || null;
    const danger = bomb && typeof bomb.danger === 'number' ? bomb.danger : 0;
    const pose = poseFor(player, info, time);
    const isMe = Boolean(ctx) && ctx.myId === player.id;

    if (player.carrier || bomb) {
      drawCarrierGlow(r, danger, pose, time);
    }
    if (isMe) {
      drawYouGround(r, pose, time);
    }

    r.avatar(pose.feetX, pose.feetY, {
      player: { slot: info.slot, team: info.team },
      mode: ctx ? ctx.mode : 'ffa',
      facing: player.facing,
      expression: expressionFor(player, danger),
      scale: pose.scale,
      squash: pose.squash,
      tilt: pose.tilt,
      alpha: 1,
      time: time + pose.slotPhase,
      highlight: isMe ? 'accent' : undefined,
    });

    if (player.carrier || bomb) {
      const heightFactor = 1 - clamp(pose.squash, -1, 1) * 0.35;
      const headTopY = pose.feetY - HEAD_HEIGHT * pose.scale * heightFactor;
      const bombY = headTopY - BOMB_RADIUS * pose.scale * 0.55 - 3 * pose.scale;
      const bombId = bomb && typeof bomb.id === 'number' ? bomb.id : 0;
      drawBomb(r, pose.feetX, bombY, danger, time, bombId * 2.1 + pose.slotPhase, pose.scale);
    }

    entries.push({ player, pose, isMe });
  }

  const localEntry = entries.find((entry) => entry.isMe);
  if (localEntry) {
    if (typeof r.afterEffects === 'function') {
      r.afterEffects(() => drawYouTop(r, localEntry.pose, time));
    } else {
      drawYouTop(r, localEntry.pose, time);
    }
  }
}

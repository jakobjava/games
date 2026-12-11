// Players on the island: the shared avatar with brawl expressions, gloves,
// the block shield, dash trails, charge and block meters, a small damage
// label under the feet (always for the local player, otherwise only past
// 100%), and the shared "you" marker on the local player. There are no
// name tags: names live in the top-left HUD list.

import { alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { clamp } from '../../../src/engine/math.js';
import { drawBlockShield, drawGloves } from './gloves.js';
import {
  fallProgress, hitAge, notePlayer, prunePlayers, trailPoints,
} from './state.js';

const AVATAR_SCALE = 1.02;
const FEET_OFFSET = 26;
const DAMAGE_LABEL_FONT_SIZE = 24;
const DAMAGE_LABEL_Y = 32;
const METER_Y = 13;
const METER_Y_BELOW_DAMAGE = 48;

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
 * @returns {string} The expression name.
 */
function expressionFor(player) {
  if (player.falling) {
    return 'ko';
  }
  if (player.stunned && player.damage > 100) {
    return 'dizzy';
  }
  if (player.stunned) {
    return 'hurt';
  }
  if (player.charging) {
    return 'determined';
  }
  return 'normal';
}

/**
 * Compute how an avatar is placed and squashed this frame.
 * @param {object} player - The player from the view.
 * @param {object} info - The player info, or null.
 * @param {number} time - The render time in seconds.
 * @returns {object} The pose: feet position, scale, squash, alpha and tilt.
 */
function poseFor(player, info, time) {
  const slotPhase = (info && typeof info.slot === 'number' ? info.slot : 0) * 1.37;
  const fall = fallProgress(player.id, Boolean(player.falling), time);
  const scale = AVATAR_SCALE * (player.falling ? Math.max(0.24, 1 - 0.74 * fall * fall) : 1);
  const speed = Math.hypot(player.vx || 0, player.vy || 0);
  const moveFrac = clamp(speed / 330, 0, 1);

  let squash = Math.sin(time * 2 + slotPhase) * 0.03;
  if (speed > 30 && !player.dashing) {
    squash += Math.sin(time * 11 + slotPhase) * 0.05 * moveFrac;
  }
  const age = hitAge(player.id, time);
  if (age !== null && age < 0.3) {
    squash = Math.max(squash, 0.55 * (1 - age / 0.3));
  }
  if (player.dashing) {
    squash = -0.38;
  }
  const chargeSeconds = typeof player.charge === 'number' ? player.charge : 0;
  const chargeFrac = clamp(chargeSeconds / 1.2, 0, 1);
  if (player.charging) {
    squash = Math.max(squash, 0.24 * chargeFrac);
  }
  if (player.blocking) {
    squash = Math.max(squash, 0.16);
  }

  const phase = clamp(typeof player.glovePhase === 'number' ? player.glovePhase : 0, 0, 1);
  const extension = phase > 0 ? Math.sin(phase * Math.PI) : 0;
  const bob = speed > 30 && !player.dashing && !player.falling
    ? Math.abs(Math.sin(time * 10 + slotPhase)) * 3 * moveFrac
    : 0;
  const feetX = player.x + Math.cos(player.facing || 0) * extension * 7;
  const feetY = player.y + FEET_OFFSET * scale - bob
    + Math.sin(player.facing || 0) * extension * 3;

  let tilt = clamp(((player.vx || 0) * Math.cos(player.facing || 0)
    + (player.vy || 0) * Math.sin(player.facing || 0)) * 0.00012, -0.14, 0.14);
  if (player.stunned && player.damage > 100) {
    tilt += Math.sin(time * 7 + slotPhase) * 0.08;
  }
  if (player.falling) {
    tilt += fall * 1.9;
  }

  return {
    feetX,
    feetY,
    scale,
    squash,
    tilt,
    alpha: player.falling ? 1 - 0.72 * fall : 1,
    fall,
    slotPhase,
  };
}

/**
 * Draw a thin meter (block or charge) centered under a player's feet.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The center x.
 * @param {number} y - The top y.
 * @param {number} width - The meter width.
 * @param {number} frac - The filled fraction from 0 to 1.
 * @param {string} color - The fill color.
 * @param {number} meterAlpha - Opacity from 0 to 1.
 * @returns {void}
 */
function drawMeter(r, x, y, width, frac, color, meterAlpha) {
  const height = 9;
  r.shape.roundRect(x - width / 2, y, width, height, height / 2, {
    fill: alpha(palette.ink, 0.55 * meterAlpha), outline: null, width: 0,
  });
  const fillWidth = Math.max(0, Math.min(width, width * clamp(frac, 0, 1)));
  if (fillWidth > 2) {
    r.shape.roundRect(x - width / 2, y, fillWidth, height, height / 2, {
      fill: color, outline: null, width: 0, alpha: meterAlpha,
    });
  }
}

/**
 * Draw the soft charging glow behind a player winding up a smash.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {string} color - The player's display color.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawChargeGlow(r, player, color, pose, time) {
  const chargeSeconds = typeof player.charge === 'number' ? player.charge : 0;
  const chargeFrac = clamp(chargeSeconds / 1.2, 0, 1);
  const smashFrac = clamp((chargeSeconds - 0.5) / 0.7, 0, 1);
  const centerX = pose.feetX;
  const centerY = pose.feetY - 42 * pose.scale;
  const pulse = 1 + 0.07 * Math.sin(time * 9 + pose.slotPhase);
  const outer = (58 + 30 * chargeFrac) * pose.scale * pulse;
  const glowColor = smashFrac > 0.6 ? palette.danger : color;
  r.shape.circle(centerX, centerY, outer, {
    fill: alpha(glowColor, 0.09 + 0.08 * smashFrac), outline: null, width: 0, alpha: pose.alpha,
  });
  r.shape.circle(centerX, centerY, outer * 0.68, {
    fill: alpha(tint(glowColor, 0.3), 0.12 + 0.1 * smashFrac), outline: null, width: 0, alpha: pose.alpha,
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
  if (player.out) {
    return;
  }
  const points = trailPoints(player.id, player.x, player.y, Boolean(player.dashing), time);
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
    ctx.ellipse(point.x, point.y - 14 * pose.scale, 24 * pose.scale * fade + 6,
      36 * pose.scale * fade + 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = alpha(shade(color, 0.15), 0.3 * fade);
    ctx.fill();
  }
  ctx.restore();

  if (player.dashing && !player.falling) {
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
        { x: startX - Math.cos(facing) * 34 * pose.scale, y: startY - Math.sin(facing) * 34 * pose.scale },
      ], { outline: alpha(tint(color, 0.25), 0.45), width: 4, alpha: pose.alpha });
    }
  }
}

/**
 * The rounded damage percentage of a player from the view.
 * @param {object} player - The player from the view.
 * @returns {number} The damage percentage.
 */
function damageFor(player) {
  return Math.round(typeof player.damage === 'number' ? player.damage : 0);
}

/**
 * Whether the small damage label under the feet should be shown: always for
 * the local player, and for anyone else only once they are in danger.
 * @param {object} player - The player from the view.
 * @param {boolean} isMe - True for the local player.
 * @returns {boolean} True when the label should be drawn.
 */
function showsDamageLabel(player, isMe) {
  return isMe || damageFor(player) > 100;
}

/**
 * Draw the small damage number under a player's feet. The local player is
 * accent colored until they pass 100%, then danger colored like everyone.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {object} pose - The avatar pose.
 * @returns {void}
 */
function drawDamageLabel(r, player, pose) {
  const damage = damageFor(player);
  r.text(`${damage}%`, pose.feetX, pose.feetY + DAMAGE_LABEL_Y, {
    size: DAMAGE_LABEL_FONT_SIZE, weight: 800, align: 'center', baseline: 'middle',
    color: damage > 100 ? palette.danger : palette.accent,
    outline: { color: palette.ink, width: 4 },
    alpha: clamp(pose.alpha, 0, 1),
  });
}

/**
 * Draw the ground ring of the "you" marker, when the renderer offers it.
 * @param {object} r - The renderer drawing kit.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawYouGround(r, pose, time) {
  const opts = { scale: pose.scale, alpha: pose.alpha, time };
  if (r.youMarker && typeof r.youMarker.ground === 'function') {
    r.youMarker.ground(pose.feetX, pose.feetY, opts);
  } else if (typeof r.youMarker === 'function') {
    r.youMarker(pose.feetX, pose.feetY, opts);
  }
}

/**
 * Draw the chevron of the "you" marker, when the renderer offers it.
 * @param {object} r - The renderer drawing kit.
 * @param {object} pose - The avatar pose.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawYouTop(r, pose, time) {
  // The avatar's head rises and falls with squash (height factor
  // 1 - squash * 0.35 in avatar.js); scale the chevron placement by the
  // same factor so its tip stays just above the actual head.
  const heightFactor = 1 - clamp(typeof pose.squash === 'number' ? pose.squash : 0, -1, 1) * 0.35;
  const opts = { scale: pose.scale * heightFactor, alpha: pose.alpha, time };
  if (r.youMarker && typeof r.youMarker.top === 'function') {
    r.youMarker.top(pose.feetX, pose.feetY, opts);
  } else if (typeof r.youMarker === 'function') {
    r.youMarker(pose.feetX, pose.feetY, opts);
  }
}

/**
 * Draw every player back to front, with the local player last so their
 * avatar is never hidden behind anyone else. Damage labels go on in a
 * second pass on top of every avatar, and the "you" chevron is drawn
 * after them, last of all.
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
    notePlayer(player, time);
    ids.push(player.id);
  }
  prunePlayers(ids);

  // Trails and shadows first, so bodies always sit on top of them.
  for (const player of players) {
    if (player.out) {
      continue;
    }
    const info = infoOf(ctx, player.id);
    const color = info ? colorFor(info, ctx.mode) : palette.accent;
    const pose = poseFor(player, info, time);
    drawDashTrail(r, player, color, { ...pose, scale: pose.scale }, time);
    const shadowRadius = 38 * pose.scale * (1 - pose.fall * 0.45);
    if (typeof r.shadow === 'function') {
      r.shadow(pose.feetX, pose.feetY + 7, shadowRadius, { alpha: 0.27 * (1 - pose.fall * 0.6) });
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
    const color = colorFor(info, ctx.mode);
    const pose = poseFor(player, info, time);
    const isMe = Boolean(ctx) && ctx.myId === player.id;

    if (player.charging && !player.falling) {
      drawChargeGlow(r, player, color, pose, time);
    }
    if (isMe) {
      drawYouGround(r, pose, time);
    }

    r.avatar(pose.feetX, pose.feetY, {
      player: { slot: info.slot, team: info.team },
      mode: ctx ? ctx.mode : 'ffa',
      facing: player.facing,
      expression: expressionFor(player),
      scale: pose.scale,
      squash: pose.squash,
      tilt: pose.tilt,
      alpha: pose.alpha,
      time: time + pose.slotPhase,
      highlight: isMe ? 'accent' : undefined,
    });
    drawGloves(r, player, color, { ...pose, slotPhase: pose.slotPhase }, time);
    if (player.blocking && !player.falling) {
      drawBlockShield(r, player, color, pose, time);
    }

    const meterY = pose.feetY + (showsDamageLabel(player, isMe) ? METER_Y_BELOW_DAMAGE : METER_Y);
    if (player.blocking && !player.falling) {
      const block = clamp(typeof player.block === 'number' ? player.block : 1, 0, 1);
      drawMeter(r, pose.feetX, meterY, 66 * pose.scale, block,
        block < 0.3 ? palette.danger : palette.success, pose.alpha);
    } else if (player.charging && !player.falling) {
      const chargeSeconds = typeof player.charge === 'number' ? player.charge : 0;
      if (chargeSeconds >= 0.12) {
        const smashFrac = clamp((chargeSeconds - 0.5) / 0.7, 0, 1);
        drawMeter(r, pose.feetX, meterY, 66 * pose.scale, chargeSeconds / 1.2,
          smashFrac > 0.75 ? palette.danger : palette.accent, pose.alpha);
      }
    }

    entries.push({ player, pose, isMe });
  }

  // Second pass, on top of all avatars: the small damage numbers.
  for (const entry of entries) {
    if (showsDamageLabel(entry.player, entry.isMe)) {
      drawDamageLabel(r, entry.player, entry.pose);
    }
  }

  // The chevron goes after everything: queue it with afterEffects so the
  // framework draws it after the particle bursts too (particles paint
  // after game.render), and nothing in the pile can cover it.
  const localEntry = entries.find((entry) => entry.isMe);
  if (localEntry) {
    if (typeof r.afterEffects === 'function') {
      r.afterEffects(() => drawYouTop(r, localEntry.pose, time));
    } else {
      drawYouTop(r, localEntry.pose, time);
    }
  }
}

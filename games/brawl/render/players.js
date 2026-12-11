// Players on the island: the shared avatar with brawl expressions, gloves,
// the block shield, dash trails, charge and block meters, and name tags
// carrying each player's damage percentage.

import { SLOT_SYMBOLS, alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { clamp } from '../../../src/engine/math.js';
import { drawBlockShield, drawGloves } from './gloves.js';
import {
  fallProgress, hitAge, notePlayer, prunePlayers, trailPoints,
} from './state.js';

const AVATAR_SCALE = 1.02;
const FEET_OFFSET = 26;
const NAME_TAG_HEIGHT = 34;
const NAME_TAG_PADDING = 12;
// Screen-space HUD drawn over the world tags: the standings panel (top
// left, up to 420 wide) and the timer pill (top centre). Displaced tags
// avoid these rects so a lifted tag is not hidden under a panel.
const TAG_HUD_BLOCKERS = [
  { left: 24, right: 444, top: 24, bottom: 344 },
  { left: 850, right: 1070, top: 22, bottom: 86 },
];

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
 * Shorten a display name for a name tag, with an ellipsis when cut.
 * @param {string} name - The full name.
 * @returns {string} The name to show (at most 16 characters).
 */
function shortenName(name) {
  const text = typeof name === 'string' ? name : '';
  if (text.length <= 16) {
    return text;
  }
  return `${text.slice(0, 15)}…`;
}

/**
 * Measure text with the renderer's text helper, tolerating fakes.
 * @param {object} r - The renderer drawing kit.
 * @param {string} text - The text to measure.
 * @param {object} opts - Text size and weight options.
 * @returns {number} The measured width in pixels.
 */
function measureText(r, text, opts) {
  if (r.text && typeof r.text.measure === 'function') {
    return r.text.measure(text, opts);
  }
  return text.length * (opts.size || 22) * 0.52;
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
 * Measure one player's name tag and find its resting bottom edge.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {object} info - The player info.
 * @param {object} pose - The avatar pose.
 * @returns {object} The tag layout: texts, widths and the resting bottom y.
 */
function layoutDamageTag(r, player, info, pose) {
  const name = shortenName(info.name || '');
  const damage = Math.round(typeof player.damage === 'number' ? player.damage : 0);
  const nameWidth = measureText(r, name, { size: 22, weight: 800 });
  const damageWidth = measureText(r, `${damage}%`, { size: 22, weight: 800 });
  const width = NAME_TAG_PADDING * 2 + 13 + 8 + nameWidth + 8 + damageWidth;
  const headY = pose.feetY - 84 * pose.scale * (1 - pose.squash * 0.35);
  return { name, damage, nameWidth, width, bottomY: headY - 12 };
}

/**
 * Draw one player's custom name tag with the damage percentage.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The player from the view.
 * @param {object} info - The player info.
 * @param {object} pose - The avatar pose.
 * @param {boolean} isMe - True for the local player.
 * @param {string} mode - The game mode.
 * @param {object} layout - The measured tag layout.
 * @param {number} bottomY - The pill bottom edge after de-overlapping.
 * @param {number} centerX - The pill center x after de-overlapping.
 * @param {number} [scale=1] - Tag scale for crowded clusters (below 1 shrinks it).
 * @returns {void}
 */
function drawDamageTag(r, player, info, pose, isMe, mode, layout, bottomY, centerX, scale = 1) {
  const tagAlpha = clamp(pose.alpha, 0, 1);
  const { name, damage, nameWidth, width: fullWidth } = layout;
  const damageText = `${damage}%`;
  const width = fullWidth * scale;
  const height = NAME_TAG_HEIGHT * scale;
  const padding = NAME_TAG_PADDING * scale;
  const symbolSize = 13 * scale;
  const gap = 8 * scale;
  const fontSize = 22 * scale;
  const pillX = centerX - width / 2;
  const pillY = bottomY - height;
  const centerY = pillY + height / 2;

  r.shape.roundRect(pillX, pillY, width, height, height / 2, {
    fill: alpha(palette.ink, 0.65), outline: null, width: 0, alpha: tagAlpha,
  });

  const slot = typeof info.slot === 'number' ? info.slot : 0;
  const symbol = SLOT_SYMBOLS[slot] || 'circle';
  const ctx = r.ctx;
  ctx.save();
  ctx.globalAlpha = tagAlpha;
  drawSymbol(ctx, symbol, pillX + padding + symbolSize / 2, centerY, symbolSize, colorFor(info, mode));
  ctx.restore();

  const nameX = pillX + padding + symbolSize + gap;
  r.text(name, nameX, centerY, {
    size: fontSize, weight: 800, align: 'left', baseline: 'middle',
    color: isMe ? palette.accent : palette.text, alpha: tagAlpha,
  });
  r.text(damageText, nameX + nameWidth * scale + gap, centerY, {
    size: fontSize, weight: 800, align: 'left', baseline: 'middle',
    color: damage > 100 ? palette.danger : (isMe ? palette.accent : palette.textMuted),
    alpha: tagAlpha,
  });

  if (isMe) {
    const pointerWidth = 8 * scale;
    r.shape.polygon([
      { x: centerX - pointerWidth, y: bottomY },
      { x: centerX + pointerWidth, y: bottomY },
      { x: centerX, y: bottomY + 9 * scale },
    ], { fill: palette.accent, outline: null, width: 0, alpha: tagAlpha });
  }
}

/**
 * Test whether two tag rects overlap, allowing a small gap between tags.
 * @param {object} a - First rect as {left, right, top, bottom}.
 * @param {object} b - Second rect as {left, right, top, bottom}.
 * @returns {boolean} True when the rects overlap.
 */
function tagsOverlap(a, b) {
  const gap = 4;
  return a.left < b.right + gap && a.right + gap > b.left
    && a.top < b.bottom + gap && a.bottom + gap > b.top;
}

/**
 * Find a readable spot for one name tag near its resting position.
 * Candidates step sideways or upward in a small grid, nearest first; tags
 * that still do not fit are retried smaller, so a tight cluster packs into
 * a short stack beside the heads instead of one tall tower. The resting
 * spot itself is always allowed, even under a HUD panel.
 * @param {object} layout - The measured tag layout.
 * @param {number} baseX - The resting pill center x.
 * @param {number} baseBottomY - The resting pill bottom y.
 * @param {Array} placed - Rects of tags already placed this frame.
 * @returns {object} The placement: centerX, bottomY and scale.
 */
function findTagPlacement(layout, baseX, baseBottomY, placed) {
  const sideStep = layout.width * 0.58 + 6;
  for (const scale of [1, 0.84, 0.7]) {
    const width = layout.width * scale;
    const height = NAME_TAG_HEIGHT * scale;
    const candidates = [];
    for (let level = 0; level <= 4; level += 1) {
      for (const sideSteps of [-1, 0, 1]) {
        const dx = sideSteps * sideStep;
        const dy = -level * (height + 4);
        candidates.push({
          centerX: baseX + dx,
          bottomY: baseBottomY + dy,
          cost: Math.hypot(dx, dy * 1.4),
        });
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    for (const candidate of candidates) {
      const rect = {
        left: candidate.centerX - width / 2,
        right: candidate.centerX + width / 2,
        top: candidate.bottomY - height,
        bottom: candidate.bottomY,
      };
      if (rect.left < 6 || rect.right > 1914 || rect.top < 6 || rect.bottom > 1074) {
        continue;
      }
      if (placed.some((other) => tagsOverlap(rect, other))) {
        continue;
      }
      const displaced = candidate.centerX !== baseX || candidate.bottomY !== baseBottomY;
      if (displaced && TAG_HUD_BLOCKERS.some((blocker) => tagsOverlap(rect, blocker))) {
        continue;
      }
      return { centerX: candidate.centerX, bottomY: candidate.bottomY, scale, rect };
    }
  }
  return {
    centerX: baseX,
    bottomY: baseBottomY,
    scale: 0.7,
    rect: {
      left: baseX - (layout.width * 0.7) / 2,
      right: baseX + (layout.width * 0.7) / 2,
      top: baseBottomY - NAME_TAG_HEIGHT * 0.7,
      bottom: baseBottomY,
    },
  };
}

/**
 * Draw every player, back to front, then their name tags on top.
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
  const tags = [];

  for (const player of standing) {
    const info = infoOf(ctx, player.id) || { id: player.id, slot: 0, team: null, name: '' };
    const color = colorFor(info, ctx.mode);
    const pose = poseFor(player, info, time);
    const isMe = Boolean(ctx) && ctx.myId === player.id;

    if (player.charging && !player.falling) {
      drawChargeGlow(r, player, color, pose, time);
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
    });
    drawGloves(r, player, color, { ...pose, slotPhase: pose.slotPhase }, time);
    if (player.blocking && !player.falling) {
      drawBlockShield(r, player, color, pose, time);
    }

    const meterY = pose.feetY + 13;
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

    tags.push({ player, info, pose, isMe });
  }

  // Place tags nearest-first (local player, then the front of the pile) so
  // the tags closest to the action keep their resting spots, and later tags
  // step sideways or up into free spots instead of printing on top of them.
  const orderedTags = tags.slice().sort((a, b) => {
    if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
    return b.pose.feetY - a.pose.feetY;
  });
  const placed = [];
  for (const tag of orderedTags) {
    const layout = layoutDamageTag(r, tag.player, tag.info, tag.pose);
    const placement = findTagPlacement(layout, tag.pose.feetX, layout.bottomY, placed);
    placed.push(placement.rect);
    drawDamageTag(
      r, tag.player, tag.info, tag.pose, tag.isMe,
      ctx ? ctx.mode : 'ffa', layout, placement.bottomY, placement.centerX, placement.scale,
    );
  }
}

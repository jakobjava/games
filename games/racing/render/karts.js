// Kart drawing for Drift Derby: chunky top-down karts in the player
// color with the driver avatar on top, front wheels that follow the
// steering, body lean in drifts, boost flames and drift sparks.
// Per-kart poses and skid marks live in skids.js.

import { clamp } from '../../../src/engine/math.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { SLOT_SYMBOLS, alpha, colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { HOP_TIME, driftBoostLevel } from '../kart.js';
import { boostLevelColor } from './track.js';
import { ITEM_COLORS, ITEM_LABELS } from './pads.js';
import { updatePose } from './skids.js';

const KART_LENGTH = 92;
const KART_WIDTH = 54;
const WHEEL_X = 28;
const WHEEL_Y = 29;
const REAR_X = -27;
const AVATAR_SCALE = 0.5;
const AVATAR_FEET_DROP = 18;
const AVATAR_BACK = 13;

/**
 * The kart the camera and HUD follow: the local kart when there is one,
 * otherwise the current race leader (the bots-only preview case).
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {?object} The focus kart, or null.
 */
export function focusKart(view, ctx) {
  const karts = (view && view.karts) || [];
  if (karts.length === 0) return null;
  const mine = karts.find((kart) => ctx && kart.id === ctx.myId);
  if (mine) return mine;
  let leader = karts[0];
  for (const kart of karts) {
    if ((kart.pos || 99) < (leader.pos || 99)) leader = kart;
  }
  return leader;
}

/**
 * The palette color of dust thrown up by a surface.
 * @param {string} surface - The kart surface name.
 * @returns {string} A palette color.
 */
function dustColor(surface) {
  if (surface === 'grass') return shade(palette.grass, 0.18);
  if (surface === 'sand' || surface === 'dirt') return shade(palette.sand, 0.08);
  if (surface === 'snow') return palette.text;
  return palette.stone;
}


/**
 * Emit drift sparks, boost exhaust sparks or off-road dust for a kart,
 * throttled so the particle pool stays small.
 * @param {object} r - The renderer drawing kit.
 * @param {object} kart - The view kart.
 * @param {object} pose - The refreshed pose.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function emitKartEffects(r, kart, pose, now) {
  if (!r.particles || typeof r.particles.burst !== 'function') return;
  if (now < pose.nextSparkAt || pose.speed < 120) return;
  const fx = Math.cos(pose.a);
  const fy = Math.sin(pose.a);
  const nx = -fy;
  const ny = fx;
  const rearX = kart.x - fx * 27;
  const rearY = kart.y - fy * 27;
  const backward = pose.a + Math.PI;
  if (kart.drift && pose.speed > 170 && !pose.airborne) {
    pose.nextSparkAt = now + 0.06;
    const level = Math.max(1, driftBoostLevel(kart.d || 0));
    const color = boostLevelColor(level);
    const side = Math.floor(now * 16) % 2 === 0 ? 1 : -1;
    r.particles.burst(rearX + nx * side * 19, rearY + ny * side * 19, {
      count: 2,
      colors: [color, tint(color, 0.45)],
      shape: 'spark',
      direction: backward + side * 0.5,
      spread: 0.9,
      speed: [70, 190],
      size: [3, 6],
      life: [0.22, 0.45],
    });
    return;
  }
  if ((kart.b || 0) > 0 && pose.speed > 120) {
    pose.nextSparkAt = now + 0.11;
    const color = boostLevelColor(clamp(kart.bl || 1, 1, 3));
    r.particles.burst(rearX, rearY, {
      count: 2,
      colors: [color, tint(color, 0.4)],
      shape: 'spark',
      direction: backward,
      spread: 0.55,
      speed: [90, 220],
      size: [3, 6],
      life: [0.2, 0.4],
    });
    return;
  }
  const offRoad = kart.surf && kart.surf !== 'road' && kart.surf !== 'ice';
  if (offRoad && pose.speed > 270 && !pose.airborne) {
    pose.nextSparkAt = now + 0.16;
    r.particles.burst(rearX, rearY, {
      count: 2,
      colors: [dustColor(kart.surf), shade(dustColor(kart.surf), 0.15)],
      shape: 'circle',
      direction: backward,
      spread: 1.1,
      speed: [40, 130],
      size: [5, 9],
      life: [0.3, 0.55],
    });
  }
}

/**
 * One teardrop boost flame pointing backward from an exhaust.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The exhaust x in kart space.
 * @param {number} y - The exhaust y in kart space.
 * @param {number} length - The flame length.
 * @param {string} color - The flame color.
 * @param {number} flicker - The flicker amount in pixels.
 * @returns {void}
 */
function drawFlame(ctx, x, y, length, color, flicker) {
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.moveTo(x, y - 8);
  ctx.quadraticCurveTo(x - length * 0.55, y - 5 - flicker, x - length, y);
  ctx.quadraticCurveTo(x - length * 0.55, y + 5 + flicker, x, y + 8);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.moveTo(x, y - 4.5);
  ctx.quadraticCurveTo(x - length * 0.3, y - 3 - flicker * 0.5, x - length * 0.55, y);
  ctx.quadraticCurveTo(x - length * 0.3, y + 3 + flicker * 0.5, x, y + 4.5);
  ctx.closePath();
  ctx.fillStyle = tint(color, 0.55);
  ctx.fill();
  ctx.restore();
}

/**
 * One chunky wheel, optionally turned with the steering.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The wheel centre in kart space.
 * @param {number} y - The wheel centre in kart space.
 * @param {number} turn - The wheel turning angle in radians.
 * @returns {void}
 */
function drawWheel(r, x, y, turn) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  r.shape.roundRect(-12, -7, 24, 14, 6, { fill: palette.ink, outline: null, width: 0 });
  r.shape.circle(0, 0, 3.5, { fill: palette.textMuted, outline: null, width: 0 });
  ctx.restore();
}

/**
 * Participant info for a kart id, with a slot 0 fallback.
 * @param {object} ctx - The render context.
 * @param {string} id - The kart id.
 * @returns {object} The player info.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * Status dressing drawn over a kart: the shield bubble while a
 * shield holds, a pulsing magnet icon while magnetised, and a
 * badge showing the item currently carried.
 * @param {object} r - The renderer drawing kit.
 * @param {object} kart - The view kart.
 * @param {number} avatarX - Driver x.
 * @param {number} feetY - Driver feet y.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawKartStatus(r, kart, avatarX, feetY, now) {
  if ((kart.sh || 0) > 0) {
    const pulse = 0.65 + 0.2 * Math.sin(now * 5 + kart.x * 0.01);
    r.shape.circle(kart.x, kart.y - 12, 62, {
      fill: alpha(palette.p6, 0.14), outline: palette.p6, width: 4, alpha: pulse,
    });
  }
  if ((kart.mg || 0) > 0) {
    const bob = Math.sin(now * 6) * 3;
    const mx = kart.x;
    const my = kart.y - 86 + bob;
    r.shape.roundRect(mx - 17, my - 14, 34, 15, 7, {
      fill: palette.danger, outline: palette.ink, width: 3,
    });
    r.shape.roundRect(mx - 17, my - 14, 12, 28, 5, {
      fill: palette.danger, outline: palette.ink, width: 3,
    });
    r.shape.roundRect(mx + 5, my - 14, 12, 28, 5, {
      fill: tint(palette.danger, 0.25), outline: palette.ink, width: 3,
    });
  }
  const code = typeof kart.it === 'string' ? kart.it : null;
  if (code && ITEM_LABELS[code]) {
    const bx = avatarX + 40;
    const by = feetY - 72;
    const scalePulse = 1 + Math.sin(now * 4 + avatarX * 0.02) * 0.06;
    r.shape.circle(bx, by, 17 * scalePulse, {
      fill: ITEM_COLORS[code] || palette.accent, outline: palette.ink, width: 3.5,
    });
    r.text(ITEM_LABELS[code].charAt(0), bx, by + 1, {
      size: 20, font: 'display', weight: 700, align: 'center', baseline: 'middle',
      color: palette.ink,
    });
  }
}

/**
 * Draw one kart with its driver, and return where the local player's
 * you-marker top belongs when this is the local kart.
 * @param {object} r - The renderer drawing kit.
 * @param {object} kart - The view kart.
 * @param {object} ctx - The render context.
 * @param {number} now - The render time in seconds.
 * @returns {?object} The marker top point, or null.
 */
function drawKart(r, kart, ctx, now) {
  const info = infoOf(ctx, kart.id);
  const pose = updatePose(kart, now);
  const color = colorFor(info, ctx.mode);
  const isMine = Boolean(ctx && kart.id === ctx.myId);
  const hopSpan = pose.maxHop && pose.maxHop > 0.05 ? pose.maxHop : HOP_TIME;
  const hopProgress = (kart.h || 0) > 0 ? clamp(1 - (kart.h || 0) / hopSpan, 0, 1) : 0;
  const lift = Math.sin(hopProgress * Math.PI) * 22;
  const headingX = Math.cos(pose.a);
  const headingY = Math.sin(pose.a);
  // The upright driver sits toward the rear of the kart, so the nose,
  // steering wheel and slot symbol stay visible ahead of the avatar.
  const avatarBaseX = kart.x - headingX * AVATAR_BACK;
  const feetY = kart.y - headingY * AVATAR_BACK + AVATAR_FEET_DROP - lift;

  r.shadow(kart.x, kart.y + 14, 47 * (1 - lift * 0.01), {
    alpha: Math.max(0.08, 0.26 - lift * 0.007),
  });
  if (isMine && r.youMarker && typeof r.youMarker.ground === 'function') {
    r.youMarker.ground(kart.x, kart.y + 14 - lift * 0.5, { scale: 1.28, time: now });
  }

  // Slipstream wind lines: streaks trailing the kart grow as the
  // draft charge builds toward the boost payout.
  const slip = typeof kart.ss === 'number' ? kart.ss : 0;
  if (slip > 0.04 && !pose.airborne) {
    const px = -headingY;
    const py = headingX;
    for (const side of [-1, 0, 1]) {
      const off = side * 30;
      const back = 52 + slip * 46;
      r.shape.line([
        {
          x: kart.x - headingX * back + px * off,
          y: kart.y - headingY * back + py * off,
        },
        {
          x: kart.x - headingX * (back + 60 + slip * 90) + px * off * 1.5,
          y: kart.y - headingY * (back + 60 + slip * 90) + py * off * 1.5,
        },
      ], {
        outline: palette.ice, width: 4, alpha: 0.22 + slip * 0.55,
      });
    }
  }

  emitKartEffects(r, kart, pose, now);

  const ctx2d = r.ctx;
  ctx2d.save();
  ctx2d.translate(kart.x, kart.y - lift * 0.55);
  // Air trick: the kart spins fully around while the trick runs;
  // a completed trick (tr 2) lands back at rest orientation.
  const trickRot = typeof kart.tr === 'number' && kart.tr > 0 && kart.tr < 2
    ? kart.tr * Math.PI * 2
    : 0;
  ctx2d.rotate(pose.a + trickRot);
  const bodySquash = 1 + Math.abs(pose.slip) * 0.07;
  ctx2d.scale(1, bodySquash);

  if ((kart.b || 0) > 0) {
    const level = clamp(kart.bl || 1, 1, 3);
    const flameColor = boostLevelColor(level);
    const flameLength = 30 + level * 15;
    for (const side of [-1, 1]) {
      const flicker = 2.5 * Math.sin(now * 28 + side * 2 + (info.slot || 0));
      drawFlame(ctx2d, -KART_LENGTH / 2 + 2, side * 13, flameLength + flicker * 2, flameColor, flicker);
    }
  }

  const steerTurn = clamp(pose.steer, -0.5, 0.5);

  r.shape.roundRect(-KART_LENGTH / 2, -KART_WIDTH / 2, KART_LENGTH, KART_WIDTH, 18, {
    fill: shade(color, 0.16), outline: palette.ink, width: 5,
  });
  drawWheel(r, WHEEL_X, -WHEEL_Y, steerTurn);
  drawWheel(r, WHEEL_X, WHEEL_Y, steerTurn);
  drawWheel(r, REAR_X, -WHEEL_Y, 0);
  drawWheel(r, REAR_X, WHEEL_Y, 0);
  r.shape.roundRect(-KART_LENGTH / 2 + 4, -5, KART_LENGTH - 8, 10, 5, {
    fill: shade(color, 0.34), outline: null, width: 0, alpha: 0.55,
  });
  r.shape.roundRect(10, -19, 34, 38, 14, {
    fill: tint(color, 0.22), outline: null, width: 0, alpha: 0.9,
  });
  r.shape.roundRect(-27, -20, 42, 40, 15, {
    fill: shade(color, 0.38), outline: palette.ink, width: 4,
  });
  r.shape.roundRect(-29, -13, 13, 26, 6, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.85,
  });
  ctx2d.save();
  ctx2d.translate(17, 0);
  ctx2d.rotate(steerTurn * 1.5);
  r.shape.circle(0, 0, 9, { fill: palette.ink, outline: tint(color, 0.3), width: 2.5 });
  r.shape.circle(0, 0, 3.4, { fill: tint(color, 0.4), outline: null, width: 0 });
  ctx2d.restore();
  const symbol = SLOT_SYMBOLS[info.slot] || 'circle';
  drawSymbol(ctx2d, symbol, 31, 0, 19, alpha(palette.ink, 0.72));
  ctx2d.restore();

  // Squash from bumps and landings; a stretch while airborne.
  let squash = 0;
  const bumpAge = now - pose.bumpAt;
  const wallAge = now - pose.wallAt;
  const landAge = now - pose.landAt;
  if (pose.airborne) squash = -0.22;
  if (bumpAge < 0.22) squash = Math.max(squash, (1 - bumpAge / 0.22) * 0.55);
  if (wallAge < 0.2) squash = Math.max(squash, (1 - wallAge / 0.2) * 0.45);
  if (landAge < 0.25) squash = Math.max(squash, (1 - landAge / 0.25) * 0.5);
  let expression = 'normal';
  if (kart.fin || kart.tr === 2) expression = 'happy';
  else if (bumpAge < 0.3 || wallAge < 0.25) expression = 'hurt';
  else if (kart.drift) expression = 'determined';

  const perpX = -Math.sin(pose.a);
  const perpY = Math.cos(pose.a);
  const leanOut = clamp(pose.steer, -0.5, 0.5) * 7;
  const tilt = clamp(-pose.steer * 0.22 - pose.slip * 0.08, -0.28, 0.28);
  const avatarX = avatarBaseX - perpX * leanOut;
  r.avatar(avatarX, feetY, {
    player: { slot: info.slot, team: info.team },
    mode: ctx.mode,
    facing: pose.a,
    expression,
    scale: AVATAR_SCALE,
    squash,
    tilt,
    highlight: isMine ? 'accent' : undefined,
    time: now,
  });

  drawKartStatus(r, kart, avatarX, feetY, now);

  if (!isMine) return null;
  return { x: avatarX, feetY };
}

/**
 * Whether a ground-level kart sits beneath a raised segment, so the
 * bridge ribbon covers it.
 * @param {object} kart - The view kart.
 * @param {object} extras - The track extras.
 * @returns {boolean} True when a raised segment passes over the kart.
 */
export function isUnderElevated(kart, extras) {
  if (!kart || !extras || !Array.isArray(extras.elevatedSegments)) return false;
  if (Math.round(typeof kart.lvl === 'number' ? kart.lvl : 0) !== 0) return false;
  for (const segment of extras.elevatedSegments) {
    for (const point of segment.points) {
      const reach = (point.w || 160) + 70;
      if (Math.hypot(kart.x - point.x, kart.y - point.y) <= reach) return true;
    }
  }
  return false;
}

/**
 * Draw a faint silhouette of the local kart where a bridge hides it, so
 * its driver can still follow their own kart through the crossing.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} extras - The track extras.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawUnderBridgeSilhouette(r, view, ctx, extras, now) {
  if (!r || !view || !ctx || !ctx.myId) return;
  const mine = (view.karts || []).find((kart) => kart.id === ctx.myId);
  if (!mine || !isUnderElevated(mine, extras)) return;
  const pulse = 0.55 + 0.2 * Math.sin(now * 5);
  const ctx2d = r.ctx;
  ctx2d.save();
  ctx2d.translate(mine.x, mine.y);
  ctx2d.rotate(typeof mine.a === 'number' ? mine.a : 0);
  r.shape.roundRect(-46, -27, 92, 54, 18, {
    fill: palette.ink, outline: palette.accent, width: 4, alpha: 0.42,
  });
  r.shape.line([
    { x: 18, y: 0 },
    { x: 58, y: 0 },
  ], { outline: palette.accent, width: 6, alpha: pulse });
  ctx2d.restore();
  r.shape.circle(mine.x, mine.y, 56, {
    fill: null, outline: palette.accent, width: 4, alpha: pulse * 0.8,
  });
}

/**
 * Draw every kart back to front with the local kart last, then the top
 * half of its you-marker above the particle effects when possible.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {number} now - The render time in seconds.
 * @param {number} [level] - Driving level to draw; omitted draws all.
 * @returns {void}
 */
export function drawKarts(r, view, ctx, now, level) {
  const allKarts = (view && view.karts) || [];
  const karts = (level === undefined || level === null)
    ? allKarts
    : allKarts.filter((kart) => Math.round(typeof kart.lvl === 'number' ? kart.lvl : 0) === level);
  const others = karts
    .filter((kart) => !ctx || kart.id !== ctx.myId)
    .sort((first, second) => first.y - second.y);
  const mine = karts.find((kart) => ctx && kart.id === ctx.myId) || null;
  let markerTop = null;
  for (const kart of others) drawKart(r, kart, ctx, now);
  if (mine) markerTop = drawKart(r, mine, ctx, now);
  if (!markerTop || !r.youMarker || typeof r.youMarker.top !== 'function') return;
  const drawTop = () => {
    r.youMarker.top(markerTop.x, markerTop.feetY + 26, { scale: 0.85, time: now });
  };
  if (typeof r.afterEffects === 'function') r.afterEffects(drawTop);
  else drawTop();
}

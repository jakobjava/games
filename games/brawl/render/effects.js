// One-shot event effects: sounds, particle bursts and camera shake for
// punches, blocks, dashes, crumbling tiles and knockouts. Feed lines are
// handled by the framework and ignored here.

import { colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { clamp } from '../../../src/engine/math.js';
import { damageOf, markHit, snapshotOf } from './state.js';

const LOGICAL_WIDTH = 1920;

/**
 * Stereo pan from a world x position, -1 at the left edge to 1 at the right.
 * @param {number} x - The world x.
 * @returns {number} The pan value.
 */
function panFor(x) {
  const value = typeof x === 'number' && Number.isFinite(x) ? x : LOGICAL_WIDTH / 2;
  return clamp((value - LOGICAL_WIDTH / 2) / (LOGICAL_WIDTH / 2), -1, 1);
}

/**
 * Play a sound quietly and safely at a world position.
 * @param {string} name - The sound name from sfx.names.
 * @param {number} x - The world x, for panning.
 * @param {object} [opts={}] - Volume and pitch options.
 * @returns {void}
 */
function playAt(name, x, opts = {}) {
  if (!sfx || typeof sfx.play !== 'function') {
    return;
  }
  sfx.play(name, { pan: panFor(x), ...opts });
}

/**
 * Emit a particle burst when the renderer supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The burst center x.
 * @param {number} y - The burst center y.
 * @param {object} opts - The burst options.
 * @returns {void}
 */
function burstAt(r, x, y, opts) {
  if (r.particles && typeof r.particles.burst === 'function') {
    r.particles.burst(x, y, opts);
  }
}

/**
 * Add camera shake when the renderer supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} amount - The shake amount from 0 to 1.
 * @returns {void}
 */
function shakeBy(r, amount) {
  if (r.camera && typeof r.camera.shake === 'function') {
    r.camera.shake(amount);
  }
}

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
 * The display color for a player id, accent when unknown.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {string} The player color.
 */
function colorOf(ctx, playerId) {
  const info = infoOf(ctx, playerId);
  return info ? colorFor(info, ctx.mode) : palette.accent;
}

/**
 * The point where a punch lands: in front of the attacker, at glove height.
 * @param {object} data - The event data with x, y and facing.
 * @returns {{x: number, y: number}} The hit point.
 */
function punchPoint(data) {
  const facing = typeof data.facing === 'number' ? data.facing : 0;
  return {
    x: data.x + Math.cos(facing) * 62,
    y: data.y - 18 + Math.sin(facing) * 20,
  };
}

/**
 * Whether a nearby player (not the attacker) is over 100% damage, judged
 * from the last rendered snapshots. Used for the smash launch stars.
 * @param {string} attackerId - The attacking player id.
 * @param {number} x - The hit point x.
 * @param {number} y - The hit point y.
 * @param {object} ctx - The render context.
 * @returns {boolean} True when a launched target is nearby.
 */
function launchedTargetNear(attackerId, x, y, ctx) {
  const players = (ctx && ctx.players) || [];
  for (const info of players) {
    if (!info || info.id === attackerId) {
      continue;
    }
    const damage = damageOf(info.id);
    if (damage === null || damage <= 100) {
      continue;
    }
    const snap = snapshotOf(info.id);
    if (snap && Math.hypot(snap.x - x, snap.y - y) < 150) {
      return true;
    }
  }
  return false;
}

/**
 * React to one simulation event with sound, particles and shake.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context, with time and players.
 * @returns {void}
 */
export function onBrawlEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;

  if (event.type === 'jab') {
    const point = punchPoint(data);
    const color = colorOf(ctx, data.playerId);
    playAt('hit', data.x, { volume: 0.85 });
    burstAt(r, point.x, point.y, {
      count: 9,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [140, 330],
      size: [4, 8],
      life: [0.25, 0.45],
      direction: typeof data.facing === 'number' ? data.facing : 0,
      spread: 1.7,
    });
    shakeBy(r, 0.15);
    return;
  }

  if (event.type === 'smash') {
    const point = punchPoint(data);
    const color = colorOf(ctx, data.playerId);
    const charge = clamp(typeof data.charge === 'number' ? data.charge : 0, 0, 1);
    playAt('bigHit', data.x, { volume: 1, pitch: 0.9 + charge * 0.2 });
    burstAt(r, point.x, point.y, {
      count: Math.round(16 + charge * 14),
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [220, 520],
      size: [5, 11],
      life: [0.3, 0.6],
      direction: typeof data.facing === 'number' ? data.facing : 0,
      spread: 2.2,
    });
    if (launchedTargetNear(data.playerId, point.x, point.y, ctx)) {
      burstAt(r, point.x, point.y - 24, {
        count: 14,
        colors: [palette.accent, palette.text],
        shape: 'star',
        speed: [180, 420],
        size: [5, 10],
        life: [0.4, 0.75],
        direction: -Math.PI / 2,
        spread: Math.PI,
        gravity: 320,
      });
    }
    shakeBy(r, 0.4);
    return;
  }

  if (event.type === 'block') {
    const targetId = data.targetId;
    const attackerSnap = snapshotOf(data.attackerId);
    let shieldX = data.x;
    let shieldY = typeof data.y === 'number' ? data.y - 18 : 0;
    let direction = 0;
    if (attackerSnap && typeof data.x === 'number' && typeof data.y === 'number') {
      const dx = attackerSnap.x - data.x;
      const dy = attackerSnap.y - data.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        direction = Math.atan2(dy, dx);
        shieldX = data.x + (dx / len) * 56;
        shieldY = data.y - 18 + (dy / len) * 18;
      }
    }
    playAt('bounce', data.x, { volume: 0.55, pitch: 1.15 });
    burstAt(r, shieldX, shieldY, {
      count: 8,
      colors: [palette.ice, palette.text],
      shape: 'spark',
      speed: [200, 430],
      size: [4, 7],
      life: [0.2, 0.4],
      direction,
      spread: 1.3,
    });
    if (targetId !== undefined) {
      markHit(targetId, time, 0.4);
    }
    return;
  }

  if (event.type === 'blockBreak') {
    const color = colorOf(ctx, data.playerId);
    playAt('putt', data.x, { volume: 0.9, pitch: 1.7 });
    playAt('bounce', data.x, { volume: 0.6, pitch: 0.6 });
    burstAt(r, data.x, data.y - 52, {
      count: 16,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [160, 380],
      size: [5, 10],
      life: [0.35, 0.65],
      gravity: 260,
    });
    if (data.playerId !== undefined) {
      markHit(data.playerId, time, 1);
    }
    shakeBy(r, 0.2);
    return;
  }

  if (event.type === 'dash') {
    playAt('whoosh', data.x, { volume: 0.7 });
    const facing = typeof data.facing === 'number' ? data.facing : 0;
    burstAt(r, data.x, data.y + 16, {
      count: 6,
      colors: [shade(palette.stone, 0.1), palette.text],
      shape: 'circle',
      speed: [60, 170],
      size: [3, 6],
      life: [0.3, 0.55],
      direction: facing + Math.PI,
      spread: 1.2,
    });
    return;
  }

  if (event.type === 'crack') {
    playAt('putt', data.x, { volume: 0.4, pitch: 0.85 });
    burstAt(r, data.x, data.y, {
      count: 7,
      colors: [shade(palette.stone, 0.18), tint(palette.stone, 0.2)],
      shape: 'circle',
      speed: [70, 190],
      size: [3, 6],
      life: [0.35, 0.65],
      gravity: 240,
    });
    return;
  }

  if (event.type === 'tileFall') {
    playAt('splash', data.x, { volume: 0.5, pitch: 0.55 });
    burstAt(r, data.x, data.y + 6, {
      count: 12,
      colors: [shade(palette.stone, 0.24), tint(palette.stone, 0.12)],
      shape: 'circle',
      speed: [80, 230],
      size: [3, 7],
      life: [0.4, 0.75],
      gravity: 300,
    });
    shakeBy(r, 0.05);
    return;
  }

  if (event.type === 'fall') {
    playAt('whoosh', data.x, { volume: 0.45, pitch: 0.65 });
    const color = colorOf(ctx, data.playerId);
    burstAt(r, data.x, data.y - 20, {
      count: 7,
      colors: [palette.text, color],
      shape: 'star',
      speed: [90, 220],
      size: [4, 7],
      life: [0.3, 0.55],
      direction: Math.PI / 2,
      spread: 1.6,
    });
    return;
  }

  if (event.type === 'ko') {
    const color = colorOf(ctx, data.playerId);
    playAt('knockout', data.x, { volume: 1 });
    burstAt(r, data.x, data.y - 10, {
      count: 26,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [260, 560],
      size: [5, 11],
      life: [0.45, 0.85],
      gravity: 500,
    });
    shakeBy(r, 0.35);
  }
}

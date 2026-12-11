// One-shot event effects: sounds, particle bursts and camera shake for
// dashes, passes, the urgent last seconds, fresh fuses and explosions.
// Feed lines are handled by the framework and ignored here.

import { colorFor, palette, shade, tint } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { clamp } from '../../../src/engine/math.js';
import { markPass } from './state.js';

const LOGICAL_WIDTH = 1920;
// Events carry player centers; the bomb sits about this far above.
const BOMB_LIFT = 70;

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
 * React to one simulation event with sound, particles and shake.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context, with time and players.
 * @returns {void}
 */
export function onFuseEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;

  if (event.type === 'dash') {
    playAt('whoosh', data.x, { volume: 0.55 });
    const facing = typeof data.facing === 'number' ? data.facing : 0;
    burstAt(r, data.x, (data.y || 0) + 18, {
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

  if (event.type === 'pass') {
    const late = Boolean(data.late);
    const color = colorOf(ctx, data.toId);
    playAt('pickup', data.x, { volume: late ? 1 : 0.75, pitch: late ? 1.3 : 1 });
    if (late) {
      playAt('hit', data.x, { volume: 0.5, pitch: 1.3 });
    }
    burstAt(r, data.x, (data.y || 0) - BOMB_LIFT, {
      count: late ? 16 : 10,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: late ? [220, 460] : [160, 340],
      size: [4, 8],
      life: [0.3, 0.55],
      gravity: 180,
    });
    if (data.toId !== undefined) {
      markPass(data.toId, time);
    }
    shakeBy(r, late ? 0.22 : 0.07);
    return;
  }

  if (event.type === 'urgent') {
    const isMine = Boolean(ctx) && ctx.myId !== undefined && ctx.myId === data.playerId;
    playAt('tick', data.x, { volume: isMine ? 1 : 0.7, pitch: isMine ? 1 : 0.85 });
    burstAt(r, data.x, (data.y || 0) - BOMB_LIFT, {
      count: 8,
      colors: [palette.danger, palette.accent],
      shape: 'spark',
      speed: [180, 380],
      size: [4, 7],
      life: [0.25, 0.45],
    });
    if (isMine) {
      shakeBy(r, 0.18);
    }
    return;
  }

  if (event.type === 'fuseStart') {
    playAt('pickup', data.x, { volume: 0.5, pitch: 0.8 });
    burstAt(r, data.x, (data.y || 0) - BOMB_LIFT, {
      count: 9,
      colors: [palette.accent, palette.sand],
      shape: 'star',
      speed: [140, 300],
      size: [4, 7],
      life: [0.3, 0.5],
      direction: -Math.PI / 2,
      spread: 1.8,
    });
    return;
  }

  if (event.type === 'explode') {
    const color = colorOf(ctx, data.playerId);
    playAt('bigHit', data.x, { volume: 1 });
    playAt('knockout', data.x, { volume: 0.9 });
    const boomY = (data.y || 0) - 24;
    // Cartoon poof: bright stars, soft smoke puffs and a fast ring.
    burstAt(r, data.x, boomY, {
      count: 26,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [260, 560],
      size: [5, 11],
      life: [0.4, 0.8],
      gravity: 420,
    });
    burstAt(r, data.x, boomY, {
      count: 14,
      colors: [tint(palette.stone, 0.25), palette.text],
      shape: 'circle',
      speed: [90, 260],
      size: [8, 16],
      life: [0.5, 0.9],
      gravity: -60,
    });
    burstAt(r, data.x, boomY, {
      count: 18,
      colors: [palette.lava, palette.accent],
      shape: 'circle',
      speed: [430, 480],
      size: [4, 7],
      life: [0.3, 0.42],
    });
    shakeBy(r, 0.5);
  }
}

// Hook Rush placeholder event effects (part A): small bursts and soft
// sounds for hooks, releases, steals, falls and finishes. Own routine
// sounds play fully; other racers' play only when close to the camera
// focus or for shared moments, per the style guide's sound policy.

import { sfx } from '../../../src/audio/sfx.js';
import { colorFor, palette } from '../../../src/gfx/palette.js';
import { propEventFx } from '../../../src/gfx/props/index.js';

/**
 * Participant info for a racer id.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {?object} The participant info, or null.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || null;
}

/**
 * The display color for a racer id, accent when unknown.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {string} The racer color.
 */
function colorOf(ctx, id) {
  const info = infoOf(ctx, id);
  return info ? colorFor(info, ctx.mode) : palette.accent;
}

/**
 * Emit a particle burst when the renderer supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The burst centre x.
 * @param {number} y - The burst centre y.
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
 * Whether a racer's routine sound should play for the local player:
 * always for the local racer, quietly for nobody else (shared moments
 * like steals and finishes are handled by their own cases below).
 * @param {object} ctx - The render context.
 * @param {object} data - The event data with playerId.
 * @returns {boolean} True when the sound may play.
 */
function ownSound(ctx, data) {
  if (!ctx || !ctx.myId) return true;
  return data.playerId === ctx.myId;
}

/**
 * React to one simulation event with particles, sound and shake.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context, with time and players.
 * @returns {void}
 */
export function onHookEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') return;
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const mine = ctx && data.playerId === ctx.myId;

  if (['propHit', 'teleport', 'explode', 'switch', 'plate', 'gate', 'break', 'respawnProp', 'pickupReady', 'pedestalTaken', 'capture', 'spikeHit', 'pitFall'].includes(event.type)) {
    const sound = propEventFx(r, { type: event.type, ...data });
    if (sound && ownSound(ctx, data)) {
      sfx.play(sound, { volume: mine ? 0.8 : 0.35 });
    }
    return;
  }

  switch (event.type) {
    case 'hook': {
      burstAt(r, data.anchorX, data.anchorY, {
        count: 6,
        colors: [palette.accent, palette.text],
        shape: 'spark',
        speed: [80, 200],
        size: [3, 6],
        life: [0.2, 0.35],
      });
      if (mine) sfx.play('putt', { volume: 0.5, pitch: 1.3 });
      break;
    }
    case 'release': {
      if (mine) sfx.play('whoosh', { volume: 0.55 });
      burstAt(r, data.x, data.y, {
        count: 5,
        colors: [colorOf(ctx, data.playerId), palette.text],
        speed: [60, 160],
        size: [3, 6],
        life: [0.2, 0.4],
      });
      break;
    }
    case 'steal':
      burstAt(r, data.x, data.y, {
        count: 14,
        colors: [palette.accent, palette.text, colorOf(ctx, data.playerId)],
        shape: 'star',
        speed: [160, 360],
        size: [4, 8],
        life: [0.3, 0.55],
      });
      sfx.play(mine ? 'bigHit' : 'hit', { volume: mine ? 0.7 : 0.3, pitch: 1.1 });
      shakeBy(r, mine ? 0.18 : 0.08);
      break;
    case 'bump':
      burstAt(r, data.x, data.y, {
        count: 8,
        colors: [palette.text, colorOf(ctx, data.playerId)],
        shape: 'spark',
        speed: [120, 300],
        size: [3, 6],
        life: [0.2, 0.4],
      });
      if (mine || data.otherId === (ctx && ctx.myId)) {
        sfx.play('hit', { volume: 0.5 });
        shakeBy(r, 0.12);
      }
      break;
    case 'land':
      burstAt(r, data.x, data.y + 26, {
        count: 6,
        colors: [palette.textMuted, palette.text],
        speed: [50, 140],
        size: [3, 6],
        life: [0.2, 0.35],
      });
      if (mine) sfx.play('putt', { volume: 0.35, pitch: 0.8 });
      break;
    case 'fall':
      burstAt(r, data.x, data.y, {
        count: 12,
        colors: [palette.water, palette.text],
        speed: [120, 300],
        size: [4, 8],
        life: [0.3, 0.55],
        direction: -Math.PI / 2,
        spread: 1.4,
      });
      sfx.play('splash', { volume: mine ? 0.7 : 0.25 });
      break;
    case 'checkpoint':
      burstAt(r, data.x, data.y, {
        count: 10,
        colors: [palette.success, palette.accent],
        shape: 'star',
        speed: [100, 240],
        size: [4, 7],
        life: [0.3, 0.5],
      });
      if (mine) sfx.play('pickup', { volume: 0.5 });
      break;
    case 'respawn':
      burstAt(r, data.x, data.y, {
        count: 10,
        colors: [palette.text, colorOf(ctx, data.playerId)],
        speed: [80, 200],
        size: [3, 7],
        life: [0.25, 0.45],
      });
      if (mine) sfx.play('whoosh', { volume: 0.5, pitch: 1.25 });
      break;
    case 'finish':
      burstAt(r, data.x, data.y, {
        count: 26,
        colors: [palette.accent, palette.success, palette.text, colorOf(ctx, data.playerId)],
        shape: 'star',
        speed: [220, 520],
        size: [5, 10],
        life: [0.45, 0.8],
        gravity: 420,
      });
      sfx.play(data.place === 1 ? 'win' : 'cheer', { volume: 0.75 });
      shakeBy(r, 0.2);
      break;
    case 'settle':
      shakeBy(r, 0.15);
      break;
    default:
      break;
  }
}

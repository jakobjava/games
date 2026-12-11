// Hook Rush event effects: particles, camera shake and sounds.
// Sound policy (style guide): your own routine actions play full;
// other racers' routine sounds play only when near the local racer,
// much quieter, panned toward them, and throttled in total. Big
// shared moments (steals involving you, finishes, the finale cues in
// finale.js) play for everyone. Pose timestamps for stretch and
// squash are noted in state.js.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import { colorFor, palette } from '../../../src/gfx/palette.js';
import { propEventFx } from '../../../src/gfx/props/index.js';
import {
  getLastView, noteBump, noteFinish, noteLand, noteRelease,
} from './state.js';

const NEAR_DIST = 1050;
const OTHER_SOUND_GAP = 0.34;

let lastOtherSoundAt = -99;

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
 * The local racer's last rendered position, for distance checks.
 * @param {object} ctx - The render context.
 * @returns {?{x: number, y: number}} The local position, or null.
 */
function localPos(ctx) {
  const view = getLastView();
  if (!view || !ctx || !ctx.myId) return null;
  const mine = (view.racers || []).find((racer) => racer.id === ctx.myId);
  return mine ? { x: mine.x, y: mine.y } : null;
}

/**
 * Whether an event point is near the local racer (or no local racer
 * is known, in which case effects play quietly for all).
 * @param {object} ctx - The render context.
 * @param {object} data - The event data with x and y.
 * @returns {boolean} True when near.
 */
function isNear(ctx, data) {
  const mine = localPos(ctx);
  if (!mine || typeof data.x !== 'number') return true;
  return Math.hypot(data.x - mine.x, (data.y || mine.y) - mine.y) <= NEAR_DIST;
}

/**
 * Stereo pan toward an event point from the local racer.
 * @param {object} ctx - The render context.
 * @param {object} data - The event data with x.
 * @returns {number} Pan from -1 (left) to 1 (right).
 */
function panFor(ctx, data) {
  const mine = localPos(ctx);
  if (!mine || typeof data.x !== 'number') return 0;
  return clamp((data.x - mine.x) / 900, -1, 1);
}

/**
 * Play a routine sound under the near/throttle policy for other
 * racers; the local racer's own sounds always play at full voice.
 * @param {object} ctx - The render context.
 * @param {object} data - The event data (playerId, x, y).
 * @param {string} name - The sfx name.
 * @param {object} [opts] - Volume and pitch options.
 * @returns {void}
 */
function playRoutine(ctx, data, name, opts = {}) {
  const now = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
  if (ctx && ctx.myId && data.playerId === ctx.myId) {
    sfx.play(name, { ...opts, pan: 0 });
    return;
  }
  if (!isNear(ctx, data)) return;
  if (now - lastOtherSoundAt < OTHER_SOUND_GAP) return;
  lastOtherSoundAt = now;
  sfx.play(name, {
    volume: (opts.volume ?? 1) * 0.35,
    pitch: opts.pitch,
    pan: panFor(ctx, data),
  });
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
  const now = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
  const mine = Boolean(ctx && data.playerId === ctx.myId);
  const near = mine || isNear(ctx, data);
  const propTypes = [
    'propHit', 'teleport', 'explode', 'switch', 'plate', 'gate', 'break',
    'pickupReady', 'pedestalTaken', 'capture', 'spikeHit', 'pitFall',
  ];
  if (propTypes.includes(event.type)) {
    const sound = propEventFx(r, { type: event.type, ...data });
    if (sound) playRoutine(ctx, data, sound, { volume: 0.8 });
    return;
  }

  switch (event.type) {
    case 'hook':
      burstAt(r, data.anchorX, data.anchorY, {
        count: 6,
        colors: [palette.accent, palette.text],
        shape: 'spark',
        speed: [80, 200],
        size: [3, 6],
        life: [0.2, 0.35],
      });
      playRoutine(ctx, data, 'tick', { volume: 0.32, pitch: 1.25 });
      break;
    case 'release': {
      if (data.playerId) noteRelease(data.playerId, now);
      const speed = Math.hypot(data.vx || 0, data.vy || 0);
      playRoutine(ctx, data, 'whoosh', {
        volume: clamp(0.3 + speed / 2400, 0.3, 0.6),
        pitch: clamp(0.85 + speed / 1800, 0.85, 1.4),
      });
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 6,
          colors: [colorOf(ctx, data.playerId), palette.text],
          speed: [70, 180],
          size: [3, 6],
          life: [0.2, 0.4],
          direction: Math.atan2(data.vy || 0, data.vx || 0) + Math.PI,
          spread: 0.8,
        });
      }
      break;
    }
    case 'steal':
      if (data.victimId) noteBump(data.victimId, now);
      if (data.playerId) noteBump(data.playerId, now);
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 14,
          colors: [palette.accent, palette.text, colorOf(ctx, data.playerId)],
          shape: 'star',
          speed: [160, 360],
          size: [4, 8],
          life: [0.3, 0.55],
        });
      }
      if (mine || (ctx && data.victimId === ctx.myId)) {
        sfx.play('bigHit', { volume: 0.65, pitch: 1.1, pan: panFor(ctx, data) });
        shakeBy(r, 0.18);
      } else {
        playRoutine(ctx, data, 'hit', { volume: 0.5, pitch: 1.1 });
      }
      break;
    case 'bump':
      if (data.playerId) noteBump(data.playerId, now);
      if (data.otherId) noteBump(data.otherId, now);
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 8,
          colors: [palette.text, colorOf(ctx, data.playerId)],
          shape: 'spark',
          speed: [120, 300],
          size: [3, 6],
          life: [0.2, 0.4],
        });
      }
      if (mine || (ctx && data.otherId === ctx.myId)) {
        sfx.play('hit', { volume: 0.5, pan: panFor(ctx, data) });
        shakeBy(r, 0.12);
      } else {
        playRoutine(ctx, data, 'hit', { volume: 0.45 });
      }
      break;
    case 'land':
      if (data.playerId) noteLand(data.playerId, now);
      playRoutine(ctx, data, 'putt', { volume: 0.3, pitch: 0.8 });
      if (near) {
        burstAt(r, data.x, data.y + 26, {
          count: 6,
          colors: [palette.textMuted, palette.text],
          speed: [50, 140],
          size: [3, 6],
          life: [0.2, 0.35],
        });
      }
      break;
    case 'fall':
      sfx.play('splash', {
        volume: mine ? 0.65 : 0.22, pan: panFor(ctx, data),
      });
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 12,
          colors: [palette.water, palette.text],
          speed: [120, 300],
          size: [4, 8],
          life: [0.3, 0.55],
          direction: -Math.PI / 2,
          spread: 1.4,
        });
      }
      break;
    case 'checkpoint':
      playRoutine(ctx, data, 'pickup', { volume: 0.45 });
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 10,
          colors: [palette.success, palette.accent],
          shape: 'star',
          speed: [100, 240],
          size: [4, 7],
          life: [0.3, 0.5],
        });
      }
      break;
    case 'respawn':
      playRoutine(ctx, data, 'whoosh', { volume: 0.4, pitch: 1.25 });
      if (near) {
        burstAt(r, data.x, data.y, {
          count: 10,
          colors: [palette.text, colorOf(ctx, data.playerId)],
          speed: [80, 200],
          size: [3, 7],
          life: [0.25, 0.45],
        });
      }
      break;
    case 'finish':
      noteFinish(now);
      burstAt(r, data.x, data.y, {
        count: 26,
        colors: [palette.accent, palette.success, palette.text, colorOf(ctx, data.playerId)],
        shape: 'star',
        speed: [220, 520],
        size: [5, 10],
        life: [0.45, 0.8],
        gravity: 420,
      });
      sfx.play(data.place === 1 && mine ? 'win' : 'cheer', { volume: 0.7, pan: 0 });
      shakeBy(r, 0.16);
      break;
    case 'settle':
      shakeBy(r, 0.12);
      break;
    default:
      break;
  }
}

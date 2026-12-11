// One-shot event effects: sounds, particle bursts and camera shake for
// firing, bounces, knockouts, mines and round changes. Feed lines are
// handled by the framework and ignored here.

import { propEventFx } from '../../../src/gfx/props/index.js';
import { colorFor, palette } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { clamp } from '../../../src/engine/math.js';
import { markFire, markHit, markLoaded, tankSnapshot } from './state.js';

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
 * Play a sound at a world position, softer when far from the local tank.
 * @param {string} name - The sound name from sfx.names.
 * @param {number} x - The world x, for panning.
 * @param {number} y - The world y, for distance to the local tank.
 * @param {object} ctx - The render context.
 * @param {object} [opts={}] - Volume and pitch options.
 * @returns {void}
 */
function playAt(name, x, y, ctx, opts = {}) {
  if (!sfx || typeof sfx.play !== 'function') {
    return;
  }
  let volume = typeof opts.volume === 'number' ? opts.volume : 1;
  const mine = ctx && ctx.myId ? tankSnapshot(ctx.myId) : null;
  if (mine && typeof x === 'number' && typeof y === 'number') {
    const dist = Math.hypot(x - mine.x, y - mine.y);
    volume *= clamp(1.15 - dist / 1900, 0.35, 1);
  }
  sfx.play(name, { pan: panFor(x), volume, pitch: opts.pitch });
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
export function onTanksEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
  const involvesMe = Boolean(ctx && ctx.myId
    && (data.playerId === ctx.myId || data.byId === ctx.myId));

  const PROP_EVENT_TYPES = new Set([
    'teleport', 'explode', 'break', 'respawn', 'switch', 'plate', 'gate',
    'propHit', 'pickupReady', 'pedestalTaken', 'capture', 'spikeHit', 'pitFall',
  ]);
  if (PROP_EVENT_TYPES.has(event.type)) {
    const sound = propEventFx(r, { type: event.type, ...data });
    if (sound) {
      playAt(sound, data.x, data.y, ctx, { volume: 0.8 });
    }
    return;
  }

  if (event.type === 'powerup') {
    playAt('pickup', data.x, data.y, ctx, { volume: 0.9 });
    burstAt(r, data.x, data.y, {
      count: 14,
      colors: [palette.props.reward, palette.success, palette.text],
      shape: 'star',
      speed: [120, 300],
      size: [4, 8],
      life: [0.3, 0.55],
    });
    return;
  }

  if (event.type === 'shieldHit') {
    playAt('bounce', data.x, data.y, ctx, { volume: 0.85, pitch: 1.2 });
    burstAt(r, data.x, data.y, {
      count: 14,
      colors: [palette.props.bounce, palette.text],
      shape: 'spark',
      speed: [180, 380],
      size: [3, 7],
      life: [0.2, 0.4],
    });
    return;
  }

  if (event.type === 'shrinkWarn') {
    playAt('tick', 960, 540, ctx, { volume: 0.9, pitch: 0.7 });
    shakeBy(r, 0.15);
    return;
  }

  if (event.type === 'fire') {
    const color = colorOf(ctx, data.playerId);
    playAt('putt', data.x, data.y, ctx, { volume: 0.55, pitch: 1.05 });
    markFire(data.playerId, time);
    burstAt(r, data.x, data.y, {
      count: 5,
      colors: [palette.accent, palette.text, color],
      shape: 'spark',
      speed: [130, 290],
      size: [3, 6],
      life: [0.14, 0.3],
      direction: typeof data.angle === 'number' ? data.angle : 0,
      spread: 0.85,
    });
    return;
  }

  if (event.type === 'loaded') {
    markLoaded(data.playerId, time);
    // The ready click is your own barrel only, never other tanks'.
    if (ctx && ctx.myId && data.playerId === ctx.myId) {
      playAt('reloadDone', data.x, data.y, ctx, { volume: 0.55, pitch: 1.1 });
    }
    return;
  }

  if (event.type === 'bounce') {
    const bouncesLeft = typeof data.bouncesLeft === 'number' ? clamp(data.bouncesLeft, 0, 3) : 1;
    playAt('bounce', data.x, data.y, ctx, {
      volume: 0.32,
      pitch: 0.95 + bouncesLeft * 0.12,
    });
    burstAt(r, data.x, data.y, {
      count: 6,
      colors: [palette.accent, palette.text],
      shape: 'spark',
      speed: [150, 320],
      size: [3, 6],
      life: [0.15, 0.3],
    });
    return;
  }

  if (event.type === 'fizzle') {
    playAt('whoosh', data.x, data.y, ctx, { volume: 0.3, pitch: 0.7 });
    burstAt(r, data.x, data.y, {
      count: 5,
      colors: [palette.textMuted, palette.accent],
      shape: 'circle',
      speed: [40, 120],
      size: [3, 6],
      life: [0.25, 0.45],
    });
    return;
  }

  if (event.type === 'shellClash') {
    playAt('hit', data.x, data.y, ctx, { volume: 0.75, pitch: 1.25 });
    burstAt(r, data.x, data.y, {
      count: 12,
      colors: [palette.accent, palette.text, palette.lava],
      shape: 'star',
      speed: [200, 420],
      size: [4, 8],
      life: [0.25, 0.45],
    });
    shakeBy(r, 0.12);
    return;
  }

  if (event.type === 'blocked') {
    playAt('bounce', data.x, data.y, ctx, { volume: 0.4, pitch: 1.3 });
    burstAt(r, data.x, data.y, {
      count: 6,
      colors: [palette.text, palette.props.bounce],
      shape: 'spark',
      speed: [120, 260],
      size: [3, 6],
      life: [0.15, 0.3],
    });
    return;
  }

  if (event.type === 'hit') {
    const color = colorOf(ctx, data.byId);
    if (ctx && ctx.myId && data.playerId === ctx.myId) {
      playAt('hit', data.x, data.y, ctx, {
        volume: 0.6, pitch: (data.damage || 1) >= 2 ? 0.8 : 1.1,
      });
    } else if (ctx && ctx.myId && data.byId === ctx.myId) {
      playAt('hitConfirm', data.x, data.y, ctx, { volume: 0.35 });
    }
    burstAt(r, data.x, data.y, {
      count: 10,
      colors: [palette.accent, palette.text, color],
      shape: 'spark',
      speed: [160, 360],
      size: [3, 7],
      life: [0.2, 0.4],
    });
    if (data.playerId !== undefined) {
      markHit(data.playerId, time, (data.cause === 'mine' || data.cause === 'barrel') ? 1 : 0.8);
    }
    return;
  }

  if (event.type === 'ko') {
    const color = colorOf(ctx, data.playerId);
    const isMe = Boolean(ctx && ctx.myId === data.playerId);
    playAt('knockout', data.x, data.y, ctx, {
      volume: 1,
      pitch: isMe ? 0.85 : 1,
    });
    burstAt(r, data.x, data.y, {
      count: 26,
      colors: [palette.accent, palette.text, color],
      shape: 'star',
      speed: [260, 560],
      size: [5, 11],
      life: [0.45, 0.85],
      gravity: 500,
    });
    burstAt(r, data.x, data.y, {
      count: 10,
      colors: [palette.stone, palette.textMuted],
      shape: 'circle',
      speed: [80, 200],
      size: [5, 10],
      life: [0.5, 0.9],
      gravity: -80,
    });
    if (data.playerId !== undefined) {
      markHit(data.playerId, time, 1);
    }
    shakeBy(r, involvesMe ? 0.45 : 0.3);
    return;
  }

  if (event.type === 'mineLay') {
    playAt('click', data.x, data.y, ctx, { volume: 0.45, pitch: 0.8 });
    burstAt(r, data.x, data.y, {
      count: 6,
      colors: [palette.stone, palette.text],
      shape: 'circle',
      speed: [50, 140],
      size: [3, 6],
      life: [0.3, 0.55],
    });
    return;
  }

  if (event.type === 'mineExplode') {
    playAt('bigHit', data.x, data.y, ctx, { volume: 0.95, pitch: 0.9 });
    burstAt(r, data.x, data.y, {
      count: 28,
      colors: [palette.lava, palette.accent, palette.danger, palette.text],
      shape: 'star',
      speed: [280, 620],
      size: [5, 11],
      life: [0.4, 0.8],
      gravity: 350,
    });
    burstAt(r, data.x, data.y, {
      count: 12,
      colors: [palette.stone, palette.textMuted],
      shape: 'circle',
      speed: [90, 230],
      size: [6, 12],
      life: [0.55, 1],
      gravity: -70,
    });
    shakeBy(r, 0.5);
    return;
  }

  if (event.type === 'roundStart') {
    playAt('go', 960, 540, ctx, { volume: 0.6 });
    return;
  }

  if (event.type === 'roundEnd') {
    const winners = Array.isArray(data.winners) ? data.winners : [];
    const myInfo = ctx && ctx.myId ? infoOf(ctx, ctx.myId) : null;
    const localWon = Boolean(ctx && ctx.myId && (winners.includes(ctx.myId)
      || (data.winnerTeam !== null && data.winnerTeam !== undefined
        && myInfo && myInfo.team === data.winnerTeam)));
    if (localWon) {
      playAt('cheer', 960, 540, ctx, { volume: 0.85 });
    } else if (ctx && ctx.myId) {
      playAt('lose', 960, 540, ctx, { volume: 0.35 });
    } else {
      playAt('tick', 960, 540, ctx, { volume: 0.4 });
    }
    for (const winnerId of winners) {
      const spot = tankSnapshot(winnerId);
      if (!spot) {
        continue;
      }
      burstAt(r, spot.x, spot.y - 10, {
        count: 16,
        colors: [palette.accent, palette.text, colorOf(ctx, winnerId)],
        shape: 'star',
        speed: [180, 420],
        size: [5, 10],
        life: [0.45, 0.85],
        gravity: 420,
      });
    }
    shakeBy(r, localWon ? 0.2 : 0.08);
  }
}

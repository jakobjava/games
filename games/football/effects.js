// One-shot event effects for Bean Football: particle bursts, camera
// shake and sounds. Sound follows the style guide: your own kicks
// and tackles are clear, other players' routine actions play only
// when near you, much quieter, panned by position and rate limited;
// big shared moments (goals, posts, tackles, the whistle) play for
// everyone. The local player's position is fed in by the renderer
// (noteLocalPosition) so distance and pan can be computed here.

import { colorFor, palette, teamColor } from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { sfx } from '../../src/audio/sfx.js';
import { propEventFx } from '../../src/gfx/props/index.js';

const PROP_EVENT_TYPES = new Set([
  'propHit', 'teleport', 'explode', 'break', 'respawn', 'switch', 'plate',
  'gate', 'pickupReady', 'pedestalTaken', 'capture', 'spikeHit', 'pitFall',
]);

let localX = 960;
let localY = 540;
let localKnown = false;
const lastPlayAt = new Map();

/**
 * Record the local player's position for this frame (sound distance).
 * @param {number} x - The local player's x.
 * @param {number} y - The local player's y.
 * @returns {void}
 */
export function noteLocalPosition(x, y) {
  if (typeof x === 'number' && typeof y === 'number'
    && Number.isFinite(x) && Number.isFinite(y)) {
    localX = x;
    localY = y;
    localKnown = true;
  }
}

/**
 * Distance from the local player to a world point.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} The distance (large when unknown).
 */
function distanceTo(x, y) {
  if (!localKnown || typeof x !== 'number' || typeof y !== 'number') {
    return 900;
  }
  return Math.hypot(x - localX, y - localY);
}

/**
 * Stereo pan for a world x position, -1 at the left edge to 1 at the right.
 * @param {number} x - The world x.
 * @returns {number} The pan value.
 */
function panFor(x) {
  const value = typeof x === 'number' && Number.isFinite(x) ? x : 960;
  return clamp((value - 960) / 960, -1, 1);
}

/**
 * Play a sound with an optional rate limit (seconds between plays of
 * the same name). Returns true when the sound was started.
 * @param {string} name - The sound name.
 * @param {object} ctx - The render context (for its clock).
 * @param {object} [opts] - {x, y, volume, pitch, minInterval} options.
 * @returns {boolean} True when played.
 */
function playSound(name, ctx, opts = {}) {
  const now = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
  const minInterval = opts.minInterval || 0;
  if (minInterval > 0 && lastPlayAt.has(name)) {
    const last = lastPlayAt.get(name);
    if (now >= last && now - last < minInterval) {
      return false;
    }
  }
  const played = sfx.play(name, {
    volume: clamp(typeof opts.volume === 'number' ? opts.volume : 1, 0, 1),
    pitch: opts.pitch || 1,
    pan: panFor(opts.x),
  });
  if (played) {
    lastPlayAt.set(name, now);
  }
  return played;
}

/**
 * Volume for a routine sound from somebody else: full near the local
 * player, fading to silence at the given range.
 * @param {number} x - The sound x.
 * @param {number} y - The sound y.
 * @param {number} base - The volume at zero distance.
 * @param {number} range - Distance where it reaches silence.
 * @returns {number} The volume.
 */
function nearbyVolume(x, y, base, range) {
  return base * clamp(1.05 - distanceTo(x, y) / range, 0, 1);
}

/**
 * Find a player's info object from the render context.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {?object} The player info, or null.
 */
function infoOf(ctx, playerId) {
  return ((ctx && ctx.players) || []).find((entry) => entry.id === playerId) || null;
}

/**
 * Emit a particle burst when the renderer supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The burst centre x.
 * @param {number} y - The burst centre y.
 * @param {object} opts - The burst options.
 * @returns {void}
 */
function burst(r, x, y, opts) {
  if (r.particles && typeof r.particles.burst === 'function'
    && typeof x === 'number' && typeof y === 'number') {
    r.particles.burst(x, y, opts);
  }
}

/**
 * Add camera shake when the renderer supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} amount - The shake amount.
 * @returns {void}
 */
function shake(r, amount) {
  if (r.camera && typeof r.camera.shake === 'function') {
    r.camera.shake(amount);
  }
}

/**
 * React to one simulation event with particles, shake and sound.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onFootballEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const myId = ctx ? ctx.myId : null;

  if (PROP_EVENT_TYPES.has(event.type)) {
    const sound = propEventFx(r, { type: event.type, ...data });
    if (sound) {
      playSound(sound, ctx, {
        x: data.x,
        y: data.y,
        volume: nearbyVolume(data.x, data.y, 0.6, 1100),
        minInterval: 0.3,
      });
    }
    return;
  }

  switch (event.type) {
    case 'kick': {
      const info = infoOf(ctx, data.playerId);
      const color = info ? colorFor(info, (ctx && ctx.mode) || 'teams') : palette.accent;
      const mine = data.playerId === myId;
      burst(r, data.x, data.y, {
        count: data.kind === 'shot' ? 12 : 7,
        colors: [color, palette.text, palette.accent],
        shape: 'spark',
        speed: [160, 380],
        size: [3, 7],
        life: [0.2, 0.4],
      });
      if (data.kind === 'shot') {
        playSound('shootLongshot', ctx, {
          x: data.x,
          volume: mine ? 0.9 : nearbyVolume(data.x, data.y, 0.45, 1150),
          pitch: 0.9 + (data.power || 0) * 0.25,
          minInterval: mine ? 0.15 : 0.3,
        });
      } else {
        playSound('putt', ctx, {
          x: data.x,
          volume: mine ? 0.75 : nearbyVolume(data.x, data.y, 0.32, 900),
          pitch: 1.1,
          minInterval: mine ? 0.15 : 0.25,
        });
      }
      break;
    }
    case 'touch': {
      const mine = data.playerId === myId;
      if (data.kind === 'block') {
        burst(r, data.x, data.y, {
          count: 4,
          colors: [palette.text, palette.textMuted],
          speed: [80, 200],
          size: [3, 6],
          life: [0.15, 0.3],
        });
        playSound('bounce', ctx, {
          x: data.x,
          volume: mine ? 0.4 : nearbyVolume(data.x, data.y, 0.22, 650),
          pitch: 1.15,
          minInterval: 0.3,
        });
      } else if (mine) {
        playSound('footstep', ctx, {
          x: data.x, volume: 0.14, pitch: 1.1, minInterval: 0.3,
        });
      }
      break;
    }
    case 'dash': {
      const mine = data.playerId === myId;
      playSound('whoosh', ctx, {
        x: data.x,
        volume: mine ? 0.45 : nearbyVolume(data.x, data.y, 0.22, 750),
        pitch: 1.05,
        minInterval: mine ? 0.2 : 0.3,
      });
      break;
    }
    case 'tackle': {
      const involved = data.byId === myId || data.victimId === myId;
      burst(r, data.x, data.y, {
        count: data.success ? 14 : 8,
        colors: data.success
          ? [palette.accent, palette.text, palette.danger]
          : [palette.textMuted, palette.text],
        shape: data.success ? 'star' : 'spark',
        speed: [160, 380],
        size: [4, 8],
        life: [0.25, 0.5],
      });
      shake(r, data.success ? 0.22 : 0.12);
      playSound('hit', ctx, {
        x: data.x,
        volume: involved
          ? (data.success ? 0.9 : 0.6)
          : nearbyVolume(data.x, data.y, data.success ? 0.55 : 0.35, 1200),
        pitch: data.success ? 1 : 0.9,
      });
      break;
    }
    case 'tackleMiss': {
      const mine = data.playerId === myId;
      burst(r, data.x, data.y, {
        count: 5,
        colors: [palette.textMuted, palette.text],
        speed: [60, 160],
        size: [3, 6],
        life: [0.2, 0.35],
      });
      playSound('whoosh', ctx, {
        x: data.x,
        volume: mine ? 0.4 : nearbyVolume(data.x, data.y, 0.16, 650),
        pitch: 0.8,
        minInterval: 0.25,
      });
      break;
    }
    case 'bounce': {
      burst(r, data.x, data.y, {
        count: 4,
        colors: [palette.text, palette.textMuted],
        speed: [80, 200],
        size: [3, 6],
        life: [0.15, 0.3],
      });
      playSound('bounce', ctx, {
        x: data.x,
        volume: nearbyVolume(data.x, data.y, 0.3, 900),
        pitch: 0.95,
        minInterval: 0.3,
      });
      break;
    }
    case 'post': {
      burst(r, data.x, data.y, {
        count: 12,
        colors: [palette.accent, palette.text],
        shape: 'spark',
        speed: [180, 400],
        size: [3, 7],
        life: [0.2, 0.4],
      });
      shake(r, 0.14);
      playSound('bounce', ctx, {
        x: data.x,
        volume: nearbyVolume(data.x, data.y, 0.7, 1500),
        pitch: 1.55,
      });
      break;
    }
    case 'goal': {
      const teamIndex = typeof data.teamId === 'string'
        ? Number.parseInt(data.teamId.replace(/^t/, ''), 10)
        : 0;
      const color = teamColor(Number.isFinite(teamIndex) ? teamIndex : 0);
      burst(r, data.x, data.y, {
        count: 44,
        colors: [color, palette.text, palette.accent],
        shape: 'star',
        speed: [240, 560],
        size: [5, 11],
        life: [0.5, 1],
        gravity: 420,
      });
      burst(r, data.x, data.y, {
        count: 16,
        colors: [color, palette.text],
        shape: 'circle',
        speed: [90, 260],
        size: [3, 7],
        life: [0.35, 0.7],
      });
      shake(r, 0.3);
      playSound(data.goldenGoal ? 'win' : 'cheer', ctx, { volume: 0.95 });
      if (data.goldenGoal) {
        playSound('revealHit', ctx, { volume: 0.7 });
      }
      break;
    }
    case 'whistle': {
      playSound('bounce', ctx, { volume: 0.5, pitch: 1.7 });
      playSound('tick', ctx, { volume: 0.4, pitch: 0.6 });
      break;
    }
    case 'goldenGoalStart': {
      playSound('tick', ctx, { volume: 0.6, pitch: 1.3 });
      break;
    }
    case 'kickoff': {
      playSound('go', ctx, { volume: 0.35, pitch: 1.05 });
      break;
    }
    default:
      break;
  }
}

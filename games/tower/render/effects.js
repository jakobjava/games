// Junk Tower effect events: whooshes, thuds, dust and little star
// bursts for drops, landings, topples, losses and new records, plus the
// short-lived squash, wobble and record-flash state the lane renderer
// reads back. Event positions arrive in lane-local metres and are
// placed through the layout remembered by the last rendered frame.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import { palette, tint } from '../../../src/gfx/palette.js';
import { HEIGHT, layoutForPlayer, toScreen } from './layout.js';

const SQUASH_SECONDS = 0.3;
const WOBBLE_SECONDS = 0.5;
const RECORD_FLASH_SECONDS = 1.1;

let landings = [];
let wobbles = [];
const recordFlashes = new Map();
const recordSoundHeight = new Map();

/**
 * Drop expired effect entries.
 * @param {number} now - The current render time in seconds.
 * @returns {void}
 */
function prune(now) {
  landings = landings.filter((entry) => now - entry.at < SQUASH_SECONDS);
  wobbles = wobbles.filter((entry) => now - entry.at < WOBBLE_SECONDS);
  for (const [playerId, flash] of recordFlashes) {
    if (now - flash.at >= RECORD_FLASH_SECONDS) recordFlashes.delete(playerId);
  }
}

/**
 * The landing squash amount for an object at a spot, 0 when no fresh
 * landing matches. Matched by place because the view packs objects
 * without instance ids.
 * @param {string} playerId - The lane owner.
 * @param {number} x - The object centre x in metres.
 * @param {number} y - The object centre y in metres.
 * @param {number} now - The current render time in seconds.
 * @returns {number} The squash amount from 0 to 1.
 */
export function squashFor(playerId, x, y, now) {
  prune(now);
  let amount = 0;
  for (const entry of landings) {
    if (entry.playerId !== playerId) continue;
    if (Math.abs(entry.x - x) > 0.6 || Math.abs(entry.y - y) > 0.8) continue;
    const fade = Math.max(0, 1 - (now - entry.at) / SQUASH_SECONDS);
    amount = Math.max(amount, entry.strength * fade);
  }
  return amount;
}

/**
 * The cosmetic wobble angle offset for a recently toppled object.
 * @param {string} playerId - The lane owner.
 * @param {number} x - The object centre x in metres.
 * @param {number} y - The object centre y in metres.
 * @param {number} now - The current render time in seconds.
 * @returns {number} The extra rotation in radians.
 */
export function wobbleFor(playerId, x, y, now) {
  prune(now);
  for (const entry of wobbles) {
    if (entry.playerId !== playerId) continue;
    if (Math.abs(entry.x - x) > 0.6 || Math.abs(entry.y - y) > 0.8) continue;
    const age = now - entry.at;
    if (age < 0) continue;
    return 0.055 * Math.sin(age * 26) * Math.max(0, 1 - age / WOBBLE_SECONDS);
  }
  return 0;
}

/**
 * The active new-record flash for a lane, if one is still fresh.
 * @param {string} playerId - The lane owner.
 * @param {number} now - The current render time in seconds.
 * @returns {?{remaining: number, height: number}} The flash state.
 */
export function recordFlashFor(playerId, now) {
  prune(now);
  const flash = recordFlashes.get(playerId);
  if (!flash) return null;
  const remaining = 1 - (now - flash.at) / RECORD_FLASH_SECONDS;
  return remaining > 0 ? { remaining, height: flash.height } : null;
}

/**
 * Stereo pan from a screen x position.
 * @param {number} screenX - The screen x in logical pixels.
 * @returns {number} The pan value from -1 to 1.
 */
function panFor(screenX) {
  return clamp(((screenX - 960) / 960) * 0.8, -0.8, 0.8);
}

/**
 * How loud a lane's effects should be: the local lane full, others
 * tucked back so eight lanes of noise stay readable.
 * @param {string} playerId - The lane owner.
 * @param {object} ctx - The render context.
 * @returns {number} The volume factor from 0 to 1.
 */
function laneVolume(playerId, ctx) {
  if (!ctx || !ctx.myId) return 0.7;
  return ctx.myId === playerId ? 1 : 0.45;
}

/**
 * React to one simulation event with sound, particles and shake.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onTowerEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') return;
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;
  prune(now);
  const playerId = data.playerId;
  const geometry = playerId ? layoutForPlayer(playerId, ctx) : null;
  const volume = playerId ? laneVolume(playerId, ctx) : 0.7;
  const burst = r.particles && typeof r.particles.burst === 'function'
    ? (x, y, opts) => r.particles.burst(x, y, opts)
    : null;
  const shake = r.camera && typeof r.camera.shake === 'function'
    ? (amount) => r.camera.shake(amount)
    : null;

  if (event.type === 'timeUp') {
    sfx.play('drumroll', { volume: 0.85 });
    return;
  }

  if (event.type === 'winner') {
    const point = geometry ? { x: geometry.centreX, y: geometry.groundY } : { x: 960, y: 540 };
    sfx.play('revealHit', { pan: panFor(point.x), volume: 0.9 });
    return;
  }

  if (event.type === 'countTick') {
    const pitch = Number.isFinite(data.pitch) ? data.pitch : 1;
    sfx.play('tick', { pitch, volume: 0.4 });
    return;
  }

  if (event.type === 'drop') {
    const point = geometry && Number.isFinite(data.x) && Number.isFinite(data.y)
      ? toScreen(geometry, data.x, data.y)
      : { x: geometry ? geometry.centreX : 960, y: 300 };
    const wobblePitch = 0.95 + ((Number(data.instanceId) || 0) % 5) * 0.04;
    sfx.play('whoosh', { pan: panFor(point.x), volume: 0.55 * volume, pitch: wobblePitch });
    if (burst) {
      burst(point.x, point.y - 20, {
        count: 5, colors: [palette.textMuted, tint(palette.textMuted, 0.2)],
        speed: [30, 90], size: [3, 6], life: [0.25, 0.45], gravity: 120,
      });
    }
    return;
  }

  if (event.type === 'land') {
    const strength = Number.isFinite(data.strength) ? data.strength : 3;
    if (playerId && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      landings.push({
        playerId, x: data.x, y: data.y, at: now,
        strength: clamp(strength / 7, 0.25, 1),
      });
    }
    const point = geometry && Number.isFinite(data.x) && Number.isFinite(data.y)
      ? toScreen(geometry, data.x, data.y)
      : { x: geometry ? geometry.centreX : 960, y: 540 };
    sfx.play('bounce', {
      pan: panFor(point.x),
      volume: clamp(0.3 + strength * 0.09, 0.3, 1) * volume,
      pitch: clamp(1.18 - strength * 0.06, 0.75, 1.15),
    });
    if (burst) {
      burst(point.x, point.y + 14, {
        count: Math.round(clamp(4 + strength, 4, 12)),
        colors: [tint(palette.stone, 0.15), palette.textMuted],
        direction: -Math.PI / 2, spread: 1.7,
        speed: [50, 170], size: [3, 6], life: [0.3, 0.55], gravity: 320,
      });
    }
    if (shake && ctx && ctx.myId === playerId && strength > 5.5) shake(0.1);
    return;
  }

  if (event.type === 'topple') {
    if (playerId && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      wobbles.push({ playerId, x: data.x, y: data.y, at: now });
    }
    const point = geometry && Number.isFinite(data.x) && Number.isFinite(data.y)
      ? toScreen(geometry, data.x, data.y)
      : { x: geometry ? geometry.centreX : 960, y: 540 };
    // A short low rumble: the big thud pitched well down.
    sfx.play('bigHit', { pan: panFor(point.x), volume: 0.45 * volume, pitch: 0.55 });
    if (burst) {
      burst(point.x, point.y + 10, {
        count: 8, colors: [palette.textMuted, tint(palette.stone, 0.1)],
        direction: -Math.PI / 2, spread: 1.8,
        speed: [60, 190], size: [3, 7], life: [0.35, 0.6], gravity: 340,
      });
    }
    if (shake && ctx && ctx.myId === playerId) shake(0.08);
    return;
  }

  if (event.type === 'lost') {
    const point = geometry && Number.isFinite(data.x) && Number.isFinite(data.y)
      ? toScreen(geometry, data.x, data.y)
      : { x: geometry ? geometry.centreX : 960, y: HEIGHT - 40 };
    let dustY = Math.min(point.y, HEIGHT - 30);
    if (geometry && geometry.groundY < HEIGHT - 10) {
      dustY = Math.max(dustY, Math.min(geometry.groundY + 16, HEIGHT - 30));
    }
    sfx.play('splash', { pan: panFor(point.x), volume: 0.7 * volume, pitch: 0.65 });
    if (burst) {
      burst(point.x, dustY, {
        count: 10, colors: [palette.textMuted, tint(palette.stone, 0.2)],
        direction: -Math.PI / 2, spread: 1.8,
        speed: [90, 260], size: [3, 7], life: [0.35, 0.65], gravity: 520,
      });
    }
    return;
  }

  if (event.type === 'newRecord') {
    const height = Number.isFinite(data.height) ? data.height : 0;
    if (playerId) recordFlashes.set(playerId, { at: now, height });
    const point = geometry
      ? toScreen(geometry, 0, height)
      : { x: 960, y: 300 };
    const lastHeight = recordSoundHeight.get(playerId) ?? -Infinity;
    if (height - lastHeight >= 0.4 || lastHeight === -Infinity) {
      recordSoundHeight.set(playerId, height);
      sfx.play('pickup', { pan: panFor(point.x), volume: 0.7 * volume });
    }
    if (burst) {
      burst(point.x, point.y - 10, {
        count: 14, colors: [palette.accent, palette.text, tint(palette.accent, 0.3)],
        shape: 'star', speed: [90, 280], size: [4, 9], life: [0.5, 0.9],
        gravity: 260, spin: 10,
      });
    }
  }
}

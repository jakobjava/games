// One-shot race effects for Drift Derby: the sound, particle and shake
// reactions to boost, bump, wall and finish events, plus the banner
// state (final lap, finishing) that the HUD draws. The render clock
// lives here so banners and event reactions share one timeline.

import { clamp } from '../../../src/engine/math.js';
import { palette, tint } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { noteKartBump, noteKartWall } from './skids.js';
import { boostLevelColor } from './track.js';

const BANNER_LIFE = 2.8;
let effectNow = 0;
const banner = { text: '', sub: '', color: palette.accent, born: -99 };

/**
 * Advance the shared render clock by one frame.
 * @param {number} dt - The frame time in seconds.
 * @returns {number} The render time in seconds.
 */
export function advanceEffectClock(dt) {
  const step = typeof dt === 'number' && Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  effectNow += step;
  return effectNow;
}

/**
 * The shared render time in seconds.
 * @returns {number} The render time.
 */
export function effectTime() {
  return effectNow;
}

/**
 * Show a center banner for a few seconds.
 * @param {string} text - The main banner line.
 * @param {string} sub - The smaller line under it.
 * @param {string} color - The title color token.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function showBanner(text, sub, color, now) {
  banner.text = text;
  banner.sub = sub || '';
  banner.color = color || palette.accent;
  banner.born = typeof now === 'number' ? now : effectNow;
}

/**
 * The banner to draw right now, or null when none is showing.
 * @param {number} now - The render time in seconds.
 * @returns {?object} The banner with its age, or null.
 */
export function activeBanner(now) {
  if (!banner.text) return null;
  const age = now - banner.born;
  if (age < 0 || age > BANNER_LIFE) return null;
  return { text: banner.text, sub: banner.sub, color: banner.color, age };
}

/**
 * Hide any showing banner.
 * @returns {void}
 */
export function clearBanner() {
  banner.text = '';
  banner.born = -99;
}

/**
 * Ordinal label for a place.
 * @param {number} place - The 1-based place.
 * @returns {string} The ordinal label.
 */
export function ordinal(place) {
  const value = Math.max(1, Math.round(place || 1));
  if (value % 100 >= 11 && value % 100 <= 13) return `${value}th`;
  if (value % 10 === 1) return `${value}st`;
  if (value % 10 === 2) return `${value}nd`;
  if (value % 10 === 3) return `${value}rd`;
  return `${value}th`;
}

/**
 * React to a race event with particles, sound and a light shake. Boosts
 * whoosh, bumps and walls bounce, finishes cheer; the countdown tick
 * and go sounds come from the framework.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onRaceEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') return;
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const myId = ctx && ctx.myId;
  const mine = data.playerId === myId || data.otherId === myId;
  const burst = (x, y, opts) => {
    if (r.particles && typeof r.particles.burst === 'function'
      && typeof x === 'number' && typeof y === 'number') {
      r.particles.burst(x, y, opts);
    }
  };
  const shake = (amount) => {
    if (mine && r.camera && typeof r.camera.shake === 'function') r.camera.shake(amount);
  };
  if (event.type === 'boost') {
    const level = clamp(Math.round(data.level || 1), 1, 3);
    const color = boostLevelColor(level);
    sfx.play('whoosh', { volume: mine ? 0.85 : 0.32 });
    burst(data.x, data.y, {
      count: 7 + level * 4,
      colors: [color, tint(color, 0.4), palette.text],
      shape: 'spark',
      speed: [150, 360],
      size: [4, 8],
      life: [0.3, 0.55],
    });
    shake(0.08 + level * 0.045);
  } else if (event.type === 'bump') {
    sfx.play('bounce', { volume: mine ? 0.75 : 0.28 });
    noteKartBump(data.playerId, effectNow);
    noteKartBump(data.otherId, effectNow);
    burst(data.x, data.y, {
      count: 9, colors: [palette.text, palette.accent], shape: 'star',
      speed: [150, 320], size: [4, 8], life: [0.25, 0.45],
    });
    shake(0.15);
  } else if (event.type === 'wallHit') {
    sfx.play('bounce', { volume: mine ? 0.6 : 0.22 });
    noteKartWall(data.playerId, effectNow);
    burst(data.x, data.y, {
      count: 6, colors: [palette.stone, palette.text], shape: 'spark',
      speed: [110, 260], size: [3, 6], life: [0.2, 0.4],
    });
    shake(0.11);
  } else if (event.type === 'lap') {
    if (mine) {
      sfx.play('pickup', { volume: 0.5 });
      shake(0.06);
    }
  } else if (event.type === 'finish') {
    sfx.play('cheer', { volume: mine ? 0.9 : 0.45 });
    burst(data.x, data.y, {
      count: 26,
      colors: [palette.accent, palette.success, palette.p6, palette.p5, palette.text],
      shape: 'star',
      speed: [200, 460],
      size: [5, 10],
      life: [0.45, 0.85],
      gravity: 320,
    });
    if (data.playerId === myId) {
      shake(0.22);
      const place = clamp(Math.round(data.place || 1), 1, 8);
      showBanner(
        `Finished ${ordinal(place)}`,
        place === 1 ? 'You win' : 'Race complete',
        place === 1 ? palette.accent : palette.success,
        effectNow,
      );
    }
  }
}

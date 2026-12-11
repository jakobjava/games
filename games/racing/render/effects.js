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
const OTHER_SOUND_RANGE = 1500;
const OTHER_SOUND_GAP = 0.34;
let effectNow = 0;
const banner = { text: '', sub: '', color: palette.accent, born: -99 };
let localKartPos = null;
let lastOtherAt = -99;
let lastPlace = null;
let lastPlaceKartId = null;
let lastOvertakeAt = -99;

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
 * Remember where the local kart is, so other karts' routine sounds can
 * fade with distance instead of playing everywhere at once.
 * @param {number} x - Local kart x, or null when there is none.
 * @param {number} y - Local kart y.
 * @returns {void}
 */
export function noteLocalKart(x, y) {
  localKartPos = (typeof x === 'number' && typeof y === 'number'
    && Number.isFinite(x) && Number.isFinite(y)) ? { x, y } : null;
}

/**
 * Forget the local-kart position and the sound memories (new race).
 * @returns {void}
 */
export function resetSoundMemory() {
  localKartPos = null;
  lastOtherAt = -99;
  lastPlace = null;
  lastPlaceKartId = null;
  lastOvertakeAt = -99;
}

/**
 * Sound options for another kart's routine action heard from a
 * distance: much quieter than the same sound for your own kart, panned
 * toward the other kart, and silent beyond earshot.
 * @param {number} distance - Distance to the other kart in px.
 * @param {number} baseVolume - Volume of the sound for your own kart.
 * @param {number} dx - Signed x offset to the other kart, for pan.
 * @returns {?object} Play options, or null when out of earshot.
 */
export function otherSoundPlan(distance, baseVolume, dx) {
  if (typeof distance !== 'number' || !Number.isFinite(distance)
    || distance < 0 || distance >= OTHER_SOUND_RANGE) return null;
  const falloff = clamp(1 - distance / OTHER_SOUND_RANGE, 0, 1);
  const base = clamp(typeof baseVolume === 'number' ? baseVolume : 0.5, 0, 1);
  const volume = Math.min(0.26, base * 0.35) * (0.3 + 0.7 * falloff);
  if (volume <= 0.001) return null;
  return { volume, pan: clamp((typeof dx === 'number' ? dx : 0) / 900, -1, 1) };
}

/**
 * Play a routine race sound under the house rules: your own actions at
 * full voice, other karts' only when near, quieter, panned, and
 * globally throttled so rivals never machine-gun your ears.
 * @param {string} name - The sfx sound name.
 * @param {object} opts - Mine flag, event position, volume and pitch.
 * @returns {boolean} True when the sound was started.
 */
function playRoutine(name, opts) {
  if (opts.mine) {
    return sfx.play(name, { volume: opts.volume, pitch: opts.pitch || 1 });
  }
  if (!localKartPos || typeof opts.x !== 'number' || typeof opts.y !== 'number') return false;
  const dx = opts.x - localKartPos.x;
  const distance = Math.hypot(dx, opts.y - localKartPos.y);
  const plan = otherSoundPlan(distance, opts.volume, dx);
  if (!plan) return false;
  if (effectNow - lastOtherAt < OTHER_SOUND_GAP) return false;
  lastOtherAt = effectNow;
  return sfx.play(name, {
    volume: plan.volume, pan: plan.pan, pitch: opts.pitch || 1,
  });
}

/**
 * Note the local kart's live place each frame; gaining a place earns a
 * short, satisfying blip (throttled, and never on the opening grid).
 * @param {object} kart - The local kart from the view, or null.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function noteLocalProgress(kart, now) {
  if (!kart) {
    lastPlace = null;
    lastPlaceKartId = null;
    return;
  }
  const place = Math.round(typeof kart.pos === 'number' ? kart.pos : 0);
  if (lastPlaceKartId !== kart.id) {
    lastPlaceKartId = kart.id;
    lastPlace = place > 0 ? place : null;
    return;
  }
  if (place > 0 && lastPlace !== null && place < lastPlace && !kart.fin) {
    if (now - lastOvertakeAt >= 1.2) {
      lastOvertakeAt = now;
      sfx.play('pickup', { volume: 0.45, pitch: 1.22 });
    }
  }
  if (place > 0) lastPlace = place;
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
  const mine = data.playerId === myId || data.otherId === myId || data.bodyId === myId;
  const burst = (x, y, opts) => {
    if (r.particles && typeof r.particles.burst === 'function'
      && typeof x === 'number' && typeof y === 'number') {
      r.particles.burst(x, y, opts);
    }
  };
  const shake = (amount) => {
    if (mine && r.camera && typeof r.camera.shake === 'function') r.camera.shake(amount);
  };
  if (event.type === 'driftStart') {
    playRoutine('whoosh', {
      mine, x: data.x, y: data.y, volume: 0.3, pitch: 0.62,
    });
  } else if (event.type === 'boost') {
    const level = clamp(Math.round(data.level || 1), 1, 3);
    const color = boostLevelColor(level);
    const pitch = level >= 3 ? 1.32 : (level === 2 ? 1.12 : 0.95);
    playRoutine('whoosh', {
      mine, x: data.x, y: data.y, volume: 0.85, pitch,
    });
    if (mine && level >= 3) {
      sfx.play('pickup', { volume: 0.5, pitch: 1.25 });
    }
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
    playRoutine('bounce', { mine, x: data.x, y: data.y, volume: 0.75 });
    noteKartBump(data.playerId, effectNow);
    noteKartBump(data.otherId, effectNow);
    burst(data.x, data.y, {
      count: 9, colors: [palette.text, palette.accent], shape: 'star',
      speed: [150, 320], size: [4, 8], life: [0.25, 0.45],
    });
    shake(0.15);
  } else if (event.type === 'wallHit') {
    playRoutine('bounce', {
      mine, x: data.x, y: data.y, volume: 0.6, pitch: 0.85,
    });
    noteKartWall(data.playerId, effectNow);
    burst(data.x, data.y, {
      count: 6, colors: [palette.stone, palette.text], shape: 'spark',
      speed: [110, 260], size: [3, 6], life: [0.2, 0.4],
    });
    shake(0.11);
  } else if (event.type === 'explode') {
    playRoutine('propBoom', { mine, x: data.x, y: data.y, volume: 0.9 });
    burst(data.x, data.y, {
      count: 26,
      colors: [palette.lava, palette.accent, palette.text, palette.props.danger],
      shape: 'spark',
      speed: [220, 560],
      size: [4, 9],
      life: [0.3, 0.6],
    });
    shake(0.28);
  } else if (event.type === 'teleport') {
    playRoutine('propTeleport', { mine, x: data.x, y: data.y, volume: 0.7 });
    burst(data.x, data.y, {
      count: 16,
      colors: [palette.props.travel, palette.text],
      shape: 'star',
      speed: [120, 320],
      size: [4, 8],
      life: [0.25, 0.45],
    });
    if (data.bodyId) noteKartBump(data.bodyId, effectNow);
  } else if (event.type === 'propHit') {
    if (data.kind === 'fuse') {
      playRoutine('propFuse', { mine, x: data.x, y: data.y, volume: 0.5 });
    } else if (data.kind === 'bumper') {
      playRoutine('propBoing', { mine, x: data.x, y: data.y, volume: 0.65 });
      if (data.bodyId) noteKartBump(data.bodyId, effectNow);
    } else if (data.kind === 'spinner') {
      playRoutine('propClunk', { mine, x: data.x, y: data.y, volume: 0.6 });
      if (data.bodyId) noteKartBump(data.bodyId, effectNow);
    }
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

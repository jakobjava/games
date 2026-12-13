// One-shot event effects: particles, camera shake and sounds for
// thrust taps, bumps, boosts, wormholes, pickups and explosions.
// Sound follows the style guide: your own routine actions are clear,
// other ships' routine sounds are quiet, only nearby (measured from
// the last rendered local ship), and throttled to under ~3 per second
// per sound family. Big shared moments (explosions, the finale)
// still reach everyone.

import { palette } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { distanceFromMine, fx, markHit, playThrottled, shipFx } from './state.js';

const SCREEN_W = 1920;

/**
 * Play a sound with stereo pan and a proximity-scaled volume.
 * @param {string} name - The sfx name.
 * @param {number} screenX - Screen x for panning.
 * @param {number} volume - Base volume (0..1).
 * @param {object} [opts] - Extra sfx options (e.g. pitch).
 * @returns {void}
 */
function playAt(name, screenX, volume, opts = {}) {
  if (!sfx || typeof sfx.play !== 'function') {
    return;
  }
  const pan = Math.max(-1, Math.min(1, (screenX / SCREEN_W) * 2 - 1));
  sfx.play(name, { pan, volume, ...opts });
}

/**
 * Emit a particle burst when the kit supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Screen x.
 * @param {number} y - Screen y.
 * @param {object} opts - Burst options.
 * @returns {void}
 */
function burstAt(r, x, y, opts) {
  if (r.particles && typeof r.particles.burst === 'function') {
    r.particles.burst(x, y, opts);
  }
}

/**
 * Add camera shake when the kit supports it.
 * @param {object} r - The renderer drawing kit.
 * @param {number} amount - Shake amount (0..1).
 * @returns {void}
 */
function shakeBy(r, amount) {
  if (r.camera && typeof r.camera.shake === 'function') {
    r.camera.shake(amount);
  }
}

/**
 * Volume scale for another ship's routine sound based on how near the
 * local ship it happened: full near, fading to a murmur by ~1300 px.
 * @param {number} dist - Screen distance from the local ship.
 * @returns {number} The scale (0 outside earshot).
 */
function nearScale(dist) {
  if (dist > 1300) {
    return 0;
  }
  return Math.max(0.12, 1.15 - dist / 1100);
}

/**
 * React to one simulation event. Event positions arrive in world
 * coordinates and are converted to screen space with the last camera
 * offset; particles are short-lived screen-space bursts.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context, with myId.
 * @returns {void}
 */
export function onThrusterEvent(r, event, ctx) {
  if (!r || !event || typeof event.type !== 'string') {
    return;
  }
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  const myId = ctx && ctx.myId ? ctx.myId : null;
  const eventX = typeof data.x === 'number' ? data.x - fx.camX : SCREEN_W / 2;
  const eventY = typeof data.y === 'number' ? data.y : 540;
  const dist = distanceFromMine(eventX, eventY);
  const onScreen = eventX > -180 && eventX < SCREEN_W + 180;

  if (event.type === 'thrust') {
    const mine = myId && data.playerId === myId;
    // Light the flame from the event itself as well as from the cooldown
    // in snapshots, so every tap shows a flame the same instant it fires.
    if (data.playerId) {
      shipFx(data.playerId).flame = 1;
    }
    if (mine) {
      // Your own tap is the sound you steer by: clear, but still soft.
      playAt('putt', eventX, 0.38, { pitch: 1.35 });
    } else {
      const scale = nearScale(dist);
      if (scale > 0 && playThrottled('thrust-other', 0.33)) {
        playAt('putt', eventX, 0.07 * scale, { pitch: 1.35 });
      }
    }
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: mine ? 10 : 4,
        colors: [palette.accent, palette.lava, palette.text],
        shape: 'circle',
        speed: [80, 220],
        size: [4, 8],
        life: [0.25, 0.5],
        direction: Math.PI * 0.78,
        spread: 0.9,
      });
    }
    return;
  }
  if (event.type === 'bump' || event.type === 'shieldPop') {
    const mine = myId && (data.playerId === myId || data.otherId === myId);
    markHit(data.playerId);
    if (data.otherId) {
      markHit(data.otherId);
    }
    const isPop = event.type === 'shieldPop';
    if (mine) {
      playAt(isPop ? 'bounce' : 'propClunk', eventX, isPop ? 0.55 : 0.5,
        isPop ? { pitch: 1.25 } : {});
      shakeBy(r, isPop ? 0.2 : 0.13);
    } else {
      const scale = nearScale(dist);
      if (scale > 0 && playThrottled('bump-other', 0.33)) {
        playAt(isPop ? 'bounce' : 'propClunk', eventX, 0.16 * scale,
          isPop ? { pitch: 1.25 } : {});
      }
      if (dist < 700) {
        shakeBy(r, 0.05);
      }
    }
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: isPop ? 14 : 9,
        colors: isPop
          ? [palette.ice, palette.success, palette.text]
          : [palette.accent, palette.text, palette.stone],
        shape: 'star',
        speed: [130, 320],
        size: [4, 8],
        life: [0.22, 0.45],
        direction: Math.PI,
        spread: 2.6,
      });
    }
    return;
  }
  if (event.type === 'boost') {
    const mine = myId && data.playerId === myId;
    if (mine) {
      playAt('whoosh', eventX, 0.5);
    } else {
      const scale = nearScale(dist);
      if (scale > 0 && playThrottled('boost-other', 0.35)) {
        playAt('whoosh', eventX, 0.14 * scale);
      }
    }
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: 12,
        colors: [palette.props.movement, palette.text],
        shape: 'circle',
        speed: [130, 310],
        size: [4, 8],
        life: [0.3, 0.55],
        direction: 0,
        spread: 1.1,
      });
    }
    return;
  }
  if (event.type === 'teleport') {
    const mine = myId && data.bodyId === myId;
    if (mine) {
      playAt('propTeleport', eventX, 0.65);
    } else {
      const scale = nearScale(dist);
      if (scale > 0 && playThrottled('teleport-other', 0.4)) {
        playAt('propTeleport', eventX, 0.16 * scale);
      }
    }
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: 16,
        colors: [palette.props.travel, palette.text],
        shape: 'star',
        speed: [fx.camVel * 0.5 + 90, fx.camVel * 1.05 + 90],
        size: [4, 9],
        life: [0.3, 0.6],
        direction: Math.PI,
        spread: 2.8,
      });
    }
    return;
  }
  if (event.type === 'pickup') {
    const mine = myId && data.playerId === myId;
    if (mine) {
      playAt('pickup', eventX, 0.75);
    } else {
      const scale = nearScale(dist);
      if (scale > 0 && playThrottled('pickup-other', 0.4)) {
        playAt('pickup', eventX, 0.15 * scale);
      }
    }
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: 13,
        colors: [palette.success, palette.text],
        shape: 'star',
        speed: [110, 280],
        size: [4, 8],
        life: [0.3, 0.55],
      });
    }
    return;
  }
  if (event.type === 'explode') {
    const involvesMine = myId && (data.playerId === myId || data.byId === myId);
    const scale = involvesMine ? 1 : nearScale(dist);
    playAt('knockout', eventX, involvesMine ? 0.95 : Math.max(0.22, 0.6 * scale));
    shakeBy(r, involvesMine || dist < 800 ? 0.32 : 0.1);
    markHit(data.playerId);
    if (onScreen) {
      burstAt(r, eventX, eventY, {
        count: 24,
        colors: [palette.danger, palette.lava, palette.accent, palette.text],
        shape: 'star',
        speed: [fx.camVel * 0.45 + 120, fx.camVel * 1.15 + 160],
        size: [5, 11],
        life: [0.4, 0.85],
        direction: Math.PI,
        spread: 3.1,
        gravity: 380,
      });
      burstAt(r, eventX, eventY, {
        count: 8,
        colors: [palette.stone, palette.surface2],
        shape: 'circle',
        speed: [40, 130],
        size: [7, 13],
        life: [0.45, 0.8],
        direction: Math.PI,
        spread: 2.4,
      });
    }
  }
}


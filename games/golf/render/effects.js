// Effect events for Chaos Golf: sounds, particles, camera shake and the
// short-lived avatar moods (dizzy after a bump, hurt after a splash) that
// the ball renderer reads back while a ball rests again.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import { colorFor, palette, tint } from '../../../src/gfx/palette.js';

const moods = new Map();

/**
 * The current mood expression for a player, if one is still fresh.
 * @param {string} playerId - The player id.
 * @param {number} now - The render time in seconds.
 * @returns {?string} The expression name, or null.
 */
export function moodExpression(playerId, now) {
  const mood = moods.get(playerId);
  if (!mood) return null;
  if (now > mood.until) {
    moods.delete(playerId);
    return null;
  }
  return mood.expression;
}

/**
 * Remember a short mood for a player.
 * @param {string} playerId - The player id.
 * @param {string} expression - The avatar expression.
 * @param {number} now - The render time in seconds.
 * @param {number} duration - How long the mood lasts.
 * @returns {void}
 */
function rememberMood(playerId, expression, now, duration) {
  if (!playerId) return;
  moods.set(playerId, { expression, until: now + duration });
}

/**
 * Stereo pan from a world x position, centred in the middle of the course.
 * @param {number} x - The world x.
 * @returns {number} The pan from -1 to 1.
 */
function panFromX(x) {
  const value = typeof x === 'number' && Number.isFinite(x) ? x : 960;
  return clamp(((value - 960) / 960) * 0.75, -0.75, 0.75);
}

/**
 * The display colour for a player id.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {string} The colour token value.
 */
function playerDisplayColor(ctx, playerId) {
  const players = (ctx && ctx.players) || [];
  const player = players.find((entry) => entry.id === playerId);
  return player ? colorFor(player, ctx.mode) : palette.accent;
}

/**
 * Handle one effect event from the simulation.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onGolfEvent(r, event, ctx) {
  if (!event || !r) return;
  const data = event.data || {};
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;
  const x = Number.isFinite(data.x) ? data.x : 960;
  const y = Number.isFinite(data.y) ? data.y : 540;
  const pan = panFromX(data.x);
  const burst = r.particles && typeof r.particles.burst === 'function'
    ? (bx, by, opts) => r.particles.burst(bx, by, opts)
    : null;

  if (event.type === 'shot') {
    const speed = Math.hypot(data.vx || 0, data.vy || 0);
    sfx.play('putt', {
      pan,
      pitch: clamp(1.05 + speed / 6000, 0.9, 1.3),
      volume: clamp(0.75 + speed / 4000, 0.75, 1),
    });
    if (burst) {
      burst(x, y, {
        count: 7, colors: [palette.text, tint(palette.text, 0.1), palette.accent],
        speed: [40, 150], size: [3, 6], life: [0.25, 0.5], gravity: -160,
      });
    }
    moods.delete(data.playerId);
  } else if (event.type === 'wallHit') {
    const speed = typeof data.speed === 'number' ? data.speed : 300;
    const pitchBase = data.kind === 'bumper' ? 0.45 : 0;
    sfx.play('bounce', {
      pan,
      pitch: clamp(pitchBase + 0.72 + speed / 650, 0.72, 2),
      volume: clamp(0.3 + speed / 1300, 0.3, 1),
    });
    if (burst) {
      burst(x, y, {
        count: Math.round(clamp(4 + speed / 180, 4, 10)),
        colors: [palette.accent, palette.text],
        shape: 'spark', speed: [120, 360], size: [4, 8], life: [0.18, 0.42], drag: 3,
      });
    }
  } else if (event.type === 'bump') {
    const speed = typeof data.speed === 'number' ? data.speed : 300;
    sfx.play('bounce', { pan, pitch: 0.85, volume: clamp(0.5 + speed / 1800, 0.5, 0.95) });
    if (burst) {
      burst(x, y, {
        count: 9,
        colors: [palette.accent, playerDisplayColor(ctx, data.otherId)],
        shape: 'star', speed: [80, 260], size: [5, 9], life: [0.35, 0.6],
        gravity: 320, spin: 9,
      });
    }
    rememberMood(data.otherId, 'dizzy', now, 1.6);
  } else if (event.type === 'splash') {
    sfx.play('splash', { pan, volume: 1 });
    if (burst) {
      burst(x, y, {
        count: 16,
        colors: [palette.water, tint(palette.water, 0.4), palette.text],
        direction: -Math.PI / 2, spread: 2,
        speed: [120, 340], size: [3, 7], life: [0.4, 0.75], gravity: 900,
      });
    }
    rememberMood(data.playerId, 'hurt', now, 1.6);
  } else if (event.type === 'sink') {
    sfx.play('cup', { pan });
    const color = playerDisplayColor(ctx, data.playerId);
    if (burst) {
      burst(x, y, {
        count: 24, colors: [color, palette.accent, palette.text],
        shape: 'star', speed: [120, 380], size: [5, 10], life: [0.6, 1.1],
        gravity: 650, spin: 10,
      });
    }
    rememberMood(data.playerId, 'happy', now, 2);
  } else if (event.type === 'holeInOne') {
    sfx.play('cheer', { pan });
    const color = playerDisplayColor(ctx, data.playerId);
    if (burst) {
      burst(x, y, {
        count: 30, colors: [color, palette.accent, palette.success, palette.text],
        shape: 'star', speed: [160, 520], size: [5, 11], life: [0.8, 1.4],
        gravity: 700, spin: 14,
      });
      burst(x, y, {
        count: 18, colors: [color, palette.accent],
        shape: 'square', speed: [120, 420], size: [4, 8], life: [0.7, 1.2],
        gravity: 700, spin: 12,
      });
    }
    if (r.camera && typeof r.camera.shake === 'function') r.camera.shake(0.35);
  } else if (event.type === 'teleport') {
    sfx.play('whoosh', { pan });
    if (burst) {
      burst(x, y, {
        count: 12, colors: [palette.p5, tint(palette.p5, 0.4)],
        shape: 'circle', speed: [60, 220], size: [3, 7], life: [0.3, 0.6], drag: 1,
      });
    }
  }
}

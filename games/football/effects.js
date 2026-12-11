// One-shot event effects for Bean Football (placeholder bursts in
// part A; sounds and the full goal treatment arrive in part B).

import { colorFor, palette, teamColor } from '../../src/gfx/palette.js';
import { propEventFx } from '../../src/gfx/props/index.js';

const PROP_EVENT_TYPES = new Set([
  'propHit', 'teleport', 'explode', 'break', 'respawn', 'switch', 'plate',
  'gate', 'pickupReady', 'pedestalTaken', 'capture', 'spikeHit', 'pitFall',
]);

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
 * Emit a small particle burst when the renderer supports it.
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
 * React to one simulation event with placeholder particle bursts and
 * light camera shake. Sounds arrive in part B.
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
  if (PROP_EVENT_TYPES.has(event.type)) {
    propEventFx(r, { type: event.type, ...data });
    return;
  }
  switch (event.type) {
    case 'kick': {
      const info = infoOf(ctx, data.playerId);
      const color = info ? colorFor(info, (ctx && ctx.mode) || 'teams') : palette.accent;
      burst(r, data.x, data.y, {
        count: data.kind === 'shot' ? 12 : 7,
        colors: [color, palette.text, palette.accent],
        shape: 'spark',
        speed: [160, 380],
        size: [3, 7],
        life: [0.2, 0.4],
      });
      break;
    }
    case 'touch': {
      if (data.kind === 'block') {
        burst(r, data.x, data.y, {
          count: 4,
          colors: [palette.text, palette.textMuted],
          speed: [80, 200],
          size: [3, 6],
          life: [0.15, 0.3],
        });
      }
      break;
    }
    case 'tackle': {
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
      if (r.camera && typeof r.camera.shake === 'function') {
        r.camera.shake(data.success ? 0.22 : 0.12);
      }
      break;
    }
    case 'tackleMiss': {
      burst(r, data.x, data.y, {
        count: 5,
        colors: [palette.textMuted, palette.text],
        speed: [60, 160],
        size: [3, 6],
        life: [0.2, 0.35],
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
      if (r.camera && typeof r.camera.shake === 'function') {
        r.camera.shake(0.14);
      }
      break;
    }
    case 'goal': {
      const teamIndex = typeof data.teamId === 'string'
        ? Number.parseInt(data.teamId.replace(/^t/, ''), 10)
        : 0;
      const color = teamColor(Number.isFinite(teamIndex) ? teamIndex : 0);
      burst(r, data.x, data.y, {
        count: 34,
        colors: [color, palette.text, palette.accent],
        shape: 'star',
        speed: [240, 560],
        size: [5, 11],
        life: [0.45, 0.9],
        gravity: 420,
      });
      if (r.camera && typeof r.camera.shake === 'function') {
        r.camera.shake(0.3);
      }
      break;
    }
    default:
      break;
  }
}

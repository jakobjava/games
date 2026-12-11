import { clamp } from '../../../src/engine/math.js';
import { colorFor } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { reactMarble } from './marbles.js';
import { ordinal } from '../race.js';

// Event reactions: pooled 3D bursts and rings at the world position,
// rider squash/expression kicks, camera shake for the local marble,
// distance-scaled sounds, and HUD flash messages. A null rig (no 3D
// layer) still plays local sounds and sets HUD feedback.

/**
 * Participant info by id.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @returns {?object} The info, or null.
 */
function infoFor(ctx, id) {
  return (ctx.players || []).find((info) => info.id === id) || null;
}

/**
 * Display colour hex for a player in this match.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @param {object} r - The renderer drawing kit.
 * @returns {string} Hex colour.
 */
function colorOfPlayer(ctx, id, r) {
  const info = infoFor(ctx, id);
  return info ? colorFor(info, ctx.mode || 'ffa') : r.palette.p0;
}

/**
 * Play a sound scaled by distance from the camera, panned by the local
 * marble's heading when known.
 * @param {object} rig - The render rig, or null.
 * @param {string} name - The sfx sound name.
 * @param {number} x - Sound world x.
 * @param {number} z - Sound world z.
 * @param {object} [opts] - Base volume and pitch.
 * @returns {void}
 */
function playAt(rig, name, x, z, opts = {}) {
  let volume = opts.volume === undefined ? 0.9 : opts.volume;
  let pan = 0;
  if (rig) {
    const dist = Math.hypot(x - rig.camX, z - rig.camZ);
    volume *= clamp(1.15 - dist / 55, 0.08, 1);
    if (dist > 0.5) {
      const rightX = Math.cos(rig.localYaw);
      const rightZ = -Math.sin(rig.localYaw);
      pan = clamp(((x - rig.localX) * rightX + (z - rig.localZ) * rightZ) / dist * 0.8, -0.85, 0.85);
    }
  }
  sfx.play(name, { volume: clamp(volume, 0, 1), pitch: opts.pitch || 1, pan });
}

/**
 * Project a world point to logical screen coordinates.
 * @param {object} rig - The render rig.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - World x.
 * @param {number} y - World y.
 * @param {number} z - World z.
 * @returns {?{x: number, y: number}} Screen point, or null behind the camera.
 */
function projectToScreen(rig, r, x, y, z) {
  if (!rig || !rig.camera) return null;
  rig.scratch.set(x, y, z).project(rig.camera);
  if (rig.scratch.z > 1 || rig.scratch.z < -1) return null;
  return {
    x: (rig.scratch.x * 0.5 + 0.5) * r.width,
    y: (-rig.scratch.y * 0.5 + 0.5) * r.height,
  };
}

/**
 * React to one simulation event.
 * @param {object} rig - The render rig, or null without a 3D layer.
 * @param {object} hudState - HUD feedback state (flash messages).
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function handleMarbleEvent(rig, hudState, r, event, ctx) {
  if (!event || !event.type || !ctx) return;
  const data = event.data || {};
  const type = event.type;
  const mine = ctx.myId || null;
  const time = rig ? rig.time : 0;

  const recordOf = (id) => (rig && id ? rig.marbles.get(id) || null : null);
  const burstAt = (x, y, z, opts) => {
    if (rig && rig.effects) rig.effects.spawnBurst(x, y, z, opts);
  };
  const ringAt = (x, y, z, color, radius) => {
    if (rig && rig.effects) rig.effects.spawnRing(x, y, z, color, radius);
  };
  const shake = (amount) => {
    if (rig) rig.shake = Math.min(0.7, rig.shake + amount);
  };

  if (type === 'jumpLaunch') {
    reactMarble(recordOf(data.playerId), 'jump', time);
    if (data.playerId === mine) {
      sfx.play('propLaunch', { volume: 0.5, pitch: 1.1 });
      ringAt(data.x || 0, data.y || 0, data.z || 0, 'text', 1.4);
    } else {
      playAt(rig, 'propLaunch', data.x || 0, data.z || 0, { volume: 0.35 });
    }
    return;
  }

  if (type === 'jump') {
    reactMarble(recordOf(data.playerId), 'jump', time);
    if (data.playerId === mine) {
      sfx.play('bounce', { volume: 0.45, pitch: 1.5 });
      ringAt(data.x || 0, data.y || 0, data.z || 0, 'text', 1.1);
    }
    return;
  }

  if (type === 'land') {
    reactMarble(recordOf(data.playerId), 'land', time);
    burstAt(data.x || 0, (data.y || 0) - 0.3, data.z || 0, {
      color: 'sand', count: 5, speed: [0.6, 1.8], life: [0.2, 0.4], size: [0.04, 0.08], gravity: 1.5, up: 0.8,
    });
    if (data.playerId === mine) {
      sfx.play('hit', { volume: 0.38, pitch: 0.75 });
      shake(0.08);
    } else {
      playAt(rig, 'hit', data.x || 0, data.z || 0, { volume: 0.28, pitch: 0.8 });
    }
    return;
  }

  if (type === 'dash') {
    reactMarble(recordOf(data.playerId), 'dash', time);
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: colorOfPlayer(ctx, data.playerId, r),
      count: 6, speed: [0.5, 1.6], life: [0.2, 0.4], size: [0.05, 0.09], gravity: 0.4, up: 0.6,
    });
    if (data.playerId === mine) {
      sfx.play('whoosh', { volume: 0.65, pitch: 1.15 });
    } else {
      playAt(rig, 'whoosh', data.x || 0, data.z || 0, { volume: 0.45 });
    }
    return;
  }

  if (type === 'bounce') {
    reactMarble(recordOf(data.playerId), 'bounce', time);
    const strength = data.strength || 5;
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: 'text', count: 4, speed: [0.8, 2], life: [0.18, 0.35], size: [0.035, 0.07], gravity: 1.5,
    });
    const pitch = clamp(0.9 + strength * 0.04, 1, 1.7);
    if (data.playerId === mine) {
      sfx.play('tick', { volume: 0.6, pitch });
    } else {
      playAt(rig, 'tick', data.x || 0, data.z || 0, { volume: 0.45, pitch });
    }
    return;
  }

  if (type === 'bump') {
    reactMarble(recordOf(data.aId), 'bump', time);
    reactMarble(recordOf(data.bId), 'bump', time);
    const otherId = data.aId === mine ? data.bId : data.aId;
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: colorOfPlayer(ctx, otherId, r),
      count: 7, shape: 'star', speed: [1, 3], life: [0.25, 0.5], size: [0.05, 0.1], gravity: 2,
    });
    if (data.aId === mine || data.bId === mine) {
      sfx.play('hit', { volume: 0.85, pitch: 0.95 });
      shake(0.3);
    } else {
      playAt(rig, 'hit', data.x || 0, data.z || 0, { volume: 0.5 });
    }
    return;
  }

  if (type === 'spinnerHit') {
    reactMarble(recordOf(data.playerId), 'spinner', time);
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: 'danger', count: 8, shape: 'star', speed: [1.5, 3.5], life: [0.25, 0.5], size: [0.05, 0.11], gravity: 2.5,
    });
    if (data.playerId === mine) {
      sfx.play('bigHit', { volume: 0.9, pitch: 0.85 });
      shake(0.45);
    } else {
      playAt(rig, 'bigHit', data.x || 0, data.z || 0, { volume: 0.5, pitch: 0.9 });
    }
    return;
  }

  if (type === 'bumperHit') {
    reactMarble(recordOf(data.playerId), 'bumper', time);
    ringAt(data.x || 0, data.y || 0, data.z || 0, 'danger', 1.6);
    burstAt(data.x || 0, (data.y || 0) + 0.6, data.z || 0, {
      color: 'accent', count: 6, speed: [1, 2.6], life: [0.2, 0.45], size: [0.04, 0.09], gravity: 2,
    });
    if (data.playerId === mine) {
      sfx.play('bounce', { volume: 0.8, pitch: 1.35 });
      shake(0.14);
    } else {
      playAt(rig, 'bounce', data.x || 0, data.z || 0, { volume: 0.5, pitch: 1.3 });
    }
    return;
  }

  if (type === 'boost') {
    reactMarble(recordOf(data.playerId), 'boost', time);
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: 'accent', count: 8, speed: [1, 2.4], life: [0.25, 0.5], size: [0.04, 0.09], gravity: 0.5, up: 1.2,
    });
    if (data.playerId === mine) {
      sfx.play('whoosh', { volume: 0.8, pitch: 1.3 });
      shake(0.1);
    } else {
      playAt(rig, 'whoosh', data.x || 0, data.z || 0, { volume: 0.4, pitch: 1.2 });
    }
    return;
  }

  if (type === 'checkpoint') {
    if (data.playerId === mine) {
      sfx.play('pickup', { volume: 0.8 });
      ringAt(data.x || 0, data.y || 0, data.z || 0, 'success', 2.6);
      hudState.flashText = `Checkpoint ${data.index}`;
      hudState.flashUntil = (ctx.time || 0) + 1.6;
    }
    return;
  }

  if (type === 'fall') {
    reactMarble(recordOf(data.playerId), 'fall', time);
    if (data.playerId === mine) {
      sfx.play('whoosh', { volume: 0.75, pitch: 0.55 });
      shake(0.2);
    }
    return;
  }

  if (type === 'respawn') {
    reactMarble(recordOf(data.playerId), 'land', time);
    ringAt(data.x || 0, data.y || 0, data.z || 0, colorOfPlayer(ctx, data.playerId, r), 2.2);
    burstAt(data.x || 0, data.y || 0, data.z || 0, {
      color: colorOfPlayer(ctx, data.playerId, r),
      count: 8, speed: [0.6, 1.8], life: [0.3, 0.55], size: [0.05, 0.1], gravity: 0.5, up: 1.4,
    });
    if (data.playerId === mine) {
      sfx.play('go', { volume: 0.7, pitch: 1.25 });
    } else {
      playAt(rig, 'go', data.x || 0, data.z || 0, { volume: 0.35, pitch: 1.2 });
    }
    return;
  }

  if (type === 'finaleStart') {
    burstAt(data.x || 0, (data.y || 0) + 1.2, data.z || 0, {
      color: 'accent', count: 16, shape: 'star', speed: [2, 5], life: [0.5, 0.9], size: [0.06, 0.12], gravity: 2.5, up: 2,
    });
    ringAt(data.x || 0, data.y || 0, data.z || 0, 'accent', 3.2);
    sfx.play('drumroll', { volume: 0.7 });
    return;
  }

  if (type === 'finish') {
    const color = colorOfPlayer(ctx, data.playerId, r);
    burstAt(data.x || 0, (data.y || 0) + 1.2, data.z || 0, {
      color, count: 14, shape: 'star', speed: [2, 5], life: [0.5, 0.9], size: [0.06, 0.12], gravity: 2.5, up: 1.8,
    });
    burstAt(data.x || 0, (data.y || 0) + 1.6, data.z || 0, {
      color: 'accent', count: 10, speed: [1.5, 4], life: [0.5, 0.9], size: [0.05, 0.1], gravity: 2, up: 2.4,
    });
    ringAt(data.x || 0, data.y || 0, data.z || 0, 'accent', 3.4);
    const screen = projectToScreen(rig, r, data.x || 0, (data.y || 0) + 1, data.z || 0);
    if (screen) {
      r.particles.burst(screen.x, screen.y, {
        count: 26,
        colors: [r.palette.accent, r.palette.success, r.palette.text, color],
        shape: 'rect',
        speed: [140, 420],
        size: [6, 12],
        life: [0.6, 1.1],
        gravity: 500,
        spin: 6,
      });
    }
    if (data.playerId === mine) {
      sfx.play('cheer', { volume: 0.9 });
      shake(0.25);
      hudState.flashText = `Finished ${ordinal(data.place || 1)}`;
      hudState.flashUntil = (ctx.time || 0) + 2.4;
    } else {
      playAt(rig, 'cheer', data.x || 0, data.z || 0, { volume: 0.5 });
    }
  }
}

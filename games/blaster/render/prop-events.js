import { clamp } from '../../../src/engine/math.js';
import { palette } from '../../../src/gfx/palette.js';
import { propSoundForEvent } from '../../../src/props/index.js';
import { sfx } from '../../../src/audio/sfx.js';
import { playAt } from './events.js';

// Effects and sounds for shared-library prop events (barrel blasts,
// portals, launches, breaks, switches, gates and pedestals), split
// from events.js so each file stays one concern. Positions come from
// the live snapshot props by id where the event omits its z.

/**
 * Position of a library prop for event effects: the live snapshot prop
 * by id when known (events omit z for several prop types), else the
 * event's own coordinates.
 * @param {?object} rig - The render rig, or null.
 * @param {object} data - The event data.
 * @param {string} [idField] - Data field holding the prop id.
 * @returns {{x: number, y: number, z: number}} The prop position.
 */
export function propPos(rig, data, idField = 'propId') {
  const id = data[idField];
  const prop = rig && id && rig.propById ? rig.propById.get(id) : null;
  if (prop) {
    return { x: prop.x || 0, y: prop.y || 0, z: prop.z || 0 };
  }
  return { x: data.x || 0, y: data.y || 0, z: data.z || 0 };
}

/**
 * Play a library prop sound at its position, distance-scaled like shots.
 * @param {?object} rig - The render rig, or null.
 * @param {string} type - The prop event type.
 * @param {object} data - The event data.
 * @param {object} pos - Sound position {x, z}.
 * @param {number} [volume] - Base volume.
 * @returns {void}
 */
function playPropSound(rig, type, data, pos, volume = 0.6) {
  const name = propSoundForEvent({ type, ...data });
  if (name) {
    playAt(rig, name, pos.x, pos.z, { volume });
  }
}

/**
 * React to one library prop event with bursts, rings, shake and sound.
 * @param {?object} rig - The render rig, or null without a 3D layer.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {boolean} True when the event was a prop event.
 */
export function handlePropEvent(rig, event, ctx) {
  const data = event.data || {};
  const type = event.type;
  const mine = ctx.myId || null;
  // Shared library prop events (see src/props/README.md).
  if (type === 'explode') {
    const pos = propPos(rig, data);
    if (rig) {
      rig.effects.spawnBurst(pos.x, pos.y + 0.6, pos.z, {
        color: 'lava',
        count: 16,
        speed: [2, 6],
        life: [0.4, 0.8],
        size: [0.07, 0.14],
        gravity: 2,
        up: 2,
      });
      rig.effects.spawnBurst(pos.x, pos.y + 0.6, pos.z, {
        color: 'accent',
        count: 8,
        shape: 'star',
        speed: [1.5, 4],
        life: [0.3, 0.6],
        size: [0.05, 0.11],
        gravity: 1.5,
        up: 2.5,
      });
      rig.effects.spawnRing(pos.x, pos.y, pos.z, 'lava', data.radius || 4.4);
      if (rig.hasLocalPose) {
        const dist = Math.hypot(pos.x - rig.localX, pos.z - rig.localZ);
        if (dist < 14) {
          rig.shake = Math.min(0.8, rig.shake + clamp(1 - dist / 14, 0, 1) * 0.5);
        }
      }
    }
    playPropSound(rig, type, data, pos, 1);
    return true;
  }

  if (type === 'teleport') {
    const pos = propPos(rig, data, 'toPropId');
    if (rig) {
      rig.effects.spawnBurst(pos.x, pos.y + 0.5, pos.z, {
        color: palette.props.travel,
        count: 8,
        speed: [0.8, 2],
        life: [0.3, 0.55],
        size: [0.04, 0.09],
        gravity: -0.5,
        up: 1,
      });
      rig.effects.spawnRing(pos.x, pos.y, pos.z, palette.props.travel, 2);
    }
    playPropSound(rig, type, data, pos, data.bodyId === mine ? 0.8 : 0.5);
    return true;
  }

  if (type === 'propHit') {
    const pos = propPos(rig, data);
    if (data.kind === 'jump') {
      if (rig) {
        rig.effects.spawnRing(pos.x, pos.y, pos.z, palette.props.movement, 2.2);
        rig.effects.spawnBurst(pos.x, pos.y + 0.3, pos.z, {
          color: palette.props.movement,
          count: 6,
          speed: [0.8, 2],
          life: [0.25, 0.45],
          size: [0.04, 0.09],
          gravity: 0.5,
          up: 1.5,
        });
        if (data.bodyId === mine) {
          rig.shake = Math.min(0.4, rig.shake + 0.12);
        }
      }
      if (data.bodyId === mine) {
        sfx.play('propLaunch', { volume: 0.6 });
      } else {
        playPropSound(rig, type, data, pos, 0.45);
      }
    } else if (data.kind === 'fuse' || data.kind === 'chain') {
      if (rig) {
        rig.effects.spawnBurst(pos.x, pos.y + 1.2, pos.z, {
          color: 'accent',
          count: 5,
          speed: [0.5, 1.5],
          life: [0.2, 0.4],
          size: [0.035, 0.07],
          gravity: 1,
        });
      }
      playPropSound(rig, type, data, pos, 0.55);
    } else if (data.kind === 'crate' || data.kind === 'glass' || data.kind === 'shot') {
      if (rig) {
        rig.effects.spawnBurst(pos.x, pos.y + 0.6, pos.z, {
          color: 'wood',
          count: 4,
          speed: [0.6, 1.8],
          life: [0.2, 0.4],
          size: [0.04, 0.08],
          gravity: 1.5,
        });
      }
      playPropSound(rig, type, data, pos, 0.45);
    } else {
      playPropSound(rig, type, data, pos, 0.45);
    }
    return true;
  }

  if (type === 'break') {
    const pos = propPos(rig, data);
    if (rig) {
      rig.effects.spawnBurst(pos.x, pos.y + 0.6, pos.z, {
        color: 'wood',
        count: 10,
        shape: 'star',
        speed: [1, 3],
        life: [0.3, 0.6],
        size: [0.05, 0.1],
        gravity: 2.5,
      });
      rig.effects.spawnRing(pos.x, pos.y, pos.z, 'wood', 1.6);
    }
    playPropSound(rig, type, data, pos, 0.6);
    return true;
  }

  if (type === 'switch' || type === 'gate') {
    const pos = propPos(rig, data);
    if (rig) {
      rig.effects.spawnBurst(pos.x, pos.y + 0.6, pos.z, {
        color: 'accent',
        count: 4,
        speed: [0.4, 1.2],
        life: [0.2, 0.4],
        size: [0.035, 0.07],
        gravity: 0.5,
        up: 0.8,
      });
    }
    if (data.bodyId && data.bodyId === mine) {
      sfx.play('propClunk', { volume: 0.6 });
    } else {
      playPropSound(rig, type, data, pos, 0.45);
    }
    return true;
  }

  if (type === 'pedestalTaken') {
    const pos = propPos(rig, data);
    if (rig) {
      const overcharged = data.item === 'overcharge';
      rig.effects.spawnBurst(pos.x, pos.y + 1, pos.z, {
        color: overcharged ? 'accent' : 'success',
        count: 8,
        speed: [0.5, 1.6],
        life: [0.3, 0.55],
        size: [0.04, 0.09],
        gravity: -1,
        up: 1.4,
      });
    }
    return true;
  }

  if (type === 'pickupReady') {
    const pos = propPos(rig, data);
    if (rig) {
      rig.effects.spawnRing(pos.x, pos.y, pos.z, 'success', 1.5);
    }
    playPropSound(rig, type, data, pos, 0.3);
  }  return false;
}

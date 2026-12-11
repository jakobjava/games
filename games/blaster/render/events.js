import { clamp, wrapAngle } from '../../../src/engine/math.js';
import { colorFor } from '../../../src/gfx/palette.js';
import { sfx } from '../../../src/audio/sfx.js';
import { kickAvatarBlaster } from './avatars.js';
import { handlePropEvent, propPos } from './prop-events.js';

// One soft, low-to-mid sound per blaster, played well below the old levels
// so minutes of eight-bot combat stay listenable; distant shots are scaled
// quieter and duller again in playAt.
const SHOT_SOUNDS = {
  zapper: { name: 'shootZapper', volume: 0.5 },
  boomer: { name: 'shootBoomer', volume: 0.55 },
  longshot: { name: 'shootLongshot', volume: 0.5 },
  pop: { name: 'shootPop', volume: 0.5 },
};

const WEAPON_LABELS = {
  zapper: 'Zapper',
  boomer: 'Boomer',
  longshot: 'Longshot',
  pop: 'Pop pistol',
  barrel: 'Explosive barrel',
};

/**
 * Find participant info by id.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @returns {?object} The info, or null.
 */
function infoFor(ctx, id) {
  return (ctx.players || []).find((info) => info.id === id) || null;
}

/**
 * The display color of a player in this match.
 * @param {object} ctx - The render context.
 * @param {string} id - The player id.
 * @param {object} r - The renderer drawing kit.
 * @returns {string} The hex color.
 */
export function colorOfPlayer(ctx, id, r) {
  const info = infoFor(ctx, id);
  return info ? colorFor(info, ctx.mode || 'ffa') : r.palette.p0;
}

/**
 * Play a sound scaled by distance from the camera and panned by the local
 * player's heading when known. With opts.dull, distance also lowers the
 * pitch (and with it every filter cutoff), so far shots sound muffled.
 * @param {string} name - The sfx sound name.
 * @param {number} x - Sound world x.
 * @param {number} z - Sound world z.
 * @param {object} [opts] - Base volume, pitch and dull flag.
 * @returns {void}
 */
export function playAt(rig, name, x, z, opts = {}) {
  let volume = opts.volume === undefined ? 0.9 : opts.volume;
  let pitch = opts.pitch || 1;
  let pan = 0;
  if (rig) {
    const dist = Math.hypot(x - rig.camX, z - rig.camZ);
    volume *= clamp(1.15 - dist / 60, 0.08, 1);
    if (opts.dull) {
      pitch *= clamp(1.05 - dist / 75, 0.5, 1);
    }
    if (rig.hasLocalPose && dist > 0.5) {
      const rightX = Math.cos(rig.localYaw);
      const rightZ = -Math.sin(rig.localYaw);
      pan = clamp(((x - rig.localX) * rightX + (z - rig.localZ) * rightZ) / dist * 0.8, -0.85, 0.85);
    }
  }
  sfx.play(name, { volume: clamp(volume, 0, 1), pitch, pan });
}

/**
 * Play a quiet footstep for a nearby enemy, throttled across all enemies so
 * a cluster of runners stays a soft patter instead of a drum solo.
 * @param {?object} rig - The render rig, or null without a 3D layer.
 * @param {number} x - Enemy world x.
 * @param {number} z - Enemy world z.
 * @returns {void}
 */
export function playFootstepAt(rig, x, z) {
  if (!rig) {
    return;
  }
  const dist = Math.hypot(x - rig.camX, z - rig.camZ);
  if (dist > 16) {
    return;
  }
  if (rig.time - (typeof rig.lastFootstepAt === 'number' ? rig.lastFootstepAt : -1) < 0.07) {
    return;
  }
  let pan = 0;
  if (rig.hasLocalPose && dist > 0.5) {
    const rightX = Math.cos(rig.localYaw);
    const rightZ = -Math.sin(rig.localYaw);
    pan = clamp(((x - rig.localX) * rightX + (z - rig.localZ) * rightZ) / dist * 0.8, -0.85, 0.85);
  }
  const volume = clamp(1 - dist / 16, 0, 1) * 0.45;
  if (volume < 0.03) {
    return;
  }
  rig.lastFootstepAt = rig.time;
  sfx.play('footstep', { volume, pitch: 1, pan });
}

/**
 * The muzzle point a tracer should start from for one shot event.
 * @param {object} data - The shot event data.
 * @param {object} ctx - The render context.
 * @param {?object} rig - The render rig, or null without a 3D layer.
 * @returns {object} The start point {x, y, z}.
 */
function muzzleFor(data, ctx, rig) {
  const from = data.from || { x: 0, y: 0, z: 0 };
  const to = data.to || from;
  if (rig && data.playerId === ctx.myId && rig.hasMuzzle) {
    return { x: rig.muzzleVector.x, y: rig.muzzleVector.y, z: rig.muzzleVector.z };
  }
  const entry = rig ? rig.lastPlayers.get(data.playerId) : null;
  const yaw = entry ? entry.yawAngle || 0 : 0;
  const dx = (to.x || 0) - (from.x || 0);
  const dy = (to.y || 0) - (from.y || 0);
  const dz = (to.z || 0) - (from.z || 0);
  const length = Math.hypot(dx, dy, dz) || 1;
  const forwardX = dx / length;
  const forwardY = dy / length;
  const forwardZ = dz / length;
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const isLocal = data.playerId === ctx.myId;
  const side = isLocal ? 0.28 : 0.5;
  const forward = isLocal ? 0.85 : 0.75;
  const down = isLocal ? 0.18 : 0.55;
  return {
    x: (from.x || 0) + forwardX * forward + rightX * side,
    y: (from.y || 0) + forwardY * forward - down,
    z: (from.z || 0) + forwardZ * forward + rightZ * side,
  };
}

/**
 * Record damage taken by the local player for the direction indicator.
 * @param {object} data - The hit event data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function recordDamage(rig, hudState, data, ctx) {
  let angle = 0;
  const me = rig ? rig.lastPlayers.get(ctx.myId) : null;
  if (me) {
    const attacker = data.byId ? rig.lastPlayers.get(data.byId) : null;
    const targetX = attacker ? attacker.x : (data.x || me.x);
    const targetZ = attacker ? attacker.z : (data.z || me.z);
    const dx = targetX - me.x;
    const dz = targetZ - me.z;
    if (Math.hypot(dx, dz) > 0.01) {
      const targetYaw = Math.atan2(-dx, -dz);
      angle = -wrapAngle(targetYaw - (me.yawAngle || 0));
    }
  }
  hudState.damageT = 0.9;
  hudState.damageAngle = angle;
  hudState.hurtT = 0.55;
  if (rig) {
    rig.shake = Math.min(0.6, rig.shake + clamp((data.damage || 10) / 140, 0.12, 0.4));
  }
}

/**
 * React to one simulation event: tracers, bursts and rings in 3D, the
 * viewmodel feel, hitmarker and damage direction state, and sounds.
 * A null rig (no 3D layer) still records HUD feedback and plays sounds.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function handleBlasterEvent(rig, hudState, r, event, ctx) {
  if (!event || !event.type || !ctx) {
    return;
  }
  const data = event.data || {};
  const type = event.type;
  const mine = ctx.myId || null;

  if (type === 'shot') {
    const color = colorOfPlayer(ctx, data.playerId, r);
    if (rig) {
      rig.effects.spawnTracer(muzzleFor(data, ctx, rig), data.to, color);
      const to = data.to || {};
      if (Math.abs(to.x || 0) < 31 && Math.abs(to.z || 0) < 31
        && (to.y || 0) > -1.5 && (to.y || 0) < 8) {
        rig.effects.spawnBurst(to.x, to.y, to.z, {
          color: 'stone',
          count: 3,
          speed: [0.4, 1.2],
          life: [0.18, 0.38],
          size: [0.035, 0.07],
          gravity: 1.2,
        });
      }
      if (data.playerId === mine) {
        rig.viewmodel.trigger(data.weapon);
      } else {
        const record = rig.avatars.get(data.playerId);
        kickAvatarBlaster(record, data.weapon === 'boomer' ? 1 : 0.5);
      }
    }
    const sound = SHOT_SOUNDS[data.weapon] || SHOT_SOUNDS.zapper;
    const from = data.from || {};
    let pitch = sound.pitch || 1;
    let volume = sound.volume;
    if (data.weapon === 'longshot') {
      const charge = clamp(typeof data.charge === 'number' ? data.charge : 1, 0, 1);
      pitch *= 0.82 + charge * 0.23;
      volume *= 0.65 + charge * 0.45;
    }
    // Slight per-shot pitch variation (the sfx layer detunes a little too),
    // hashed from the shot so the client stays deterministic.
    pitch *= 1 + Math.sin((from.x || 0) * 12.9 + (from.z || 0) * 78.2 + (rig ? rig.time * 43.7 : 0)) * 0.035;
    playAt(rig, sound.name, from.x || 0, from.z || 0, { volume, pitch, dull: true });
    return;
  }

  if (type === 'hit' || type === 'headshot') {
    const headshot = type === 'headshot' || data.headshot === true;
    const victimColor = colorOfPlayer(ctx, data.playerId, r);
    if (rig) {
      const record = rig.avatars.get(data.playerId);
      if (record) {
        record.hurtUntil = rig.time + (headshot ? 0.35 : 0.22);
      }
      rig.effects.spawnBurst(data.x || 0, data.y || 0, data.z || 0, {
        color: headshot ? 'accent' : victimColor,
        count: headshot ? 6 : 4,
        shape: headshot ? 'star' : 'sphere',
        speed: [1, 3],
        life: [0.2, 0.45],
        size: [0.05, 0.1],
        gravity: 2,
      });
    }
    if (data.byId && data.byId === mine) {
      hudState.hitmarkT = headshot ? 0.26 : 0.16;
      hudState.hitmarkHead = headshot;
      hudState.hitmarkKo = false;
      if (!Array.isArray(hudState.dmgNumbers)) {
        hudState.dmgNumbers = [];
      }
      const shown = Math.round(data.damage || 0);
      if (shown > 0) {
        hudState.dmgNumbers.push({ value: shown, head: headshot, t: 0.7 });
        if (hudState.dmgNumbers.length > 6) {
          hudState.dmgNumbers.shift();
        }
      }
      sfx.play(headshot ? 'headshotConfirm' : 'hitConfirm', { volume: 0.75 });
    }
    if (data.playerId === mine) {
      recordDamage(rig, hudState, data, ctx);
      sfx.play('hit', { volume: 0.5, pitch: 0.85 });
    }
    return;
  }

  if (type === 'ko') {
    const victimColor = colorOfPlayer(ctx, data.playerId, r);
    if (rig) {
      const cx = data.x || 0;
      const cy = (data.y || 0) + 0.95;
      const cz = data.z || 0;
      rig.effects.spawnBurst(cx, cy, cz, {
        color: victimColor,
        count: 14,
        shape: 'star',
        speed: [2, 5],
        life: [0.5, 0.9],
        size: [0.07, 0.13],
        gravity: 3,
        up: 1.5,
      });
      rig.effects.spawnBurst(cx, cy, cz, {
        color: 'text',
        count: 8,
        speed: [1, 3],
        life: [0.4, 0.7],
        size: [0.06, 0.12],
        gravity: 0.6,
        up: 1,
      });
      rig.effects.spawnRing(data.x || 0, data.y || 0, data.z || 0, victimColor, 3);
      if (data.playerId === mine) {
        rig.shake = Math.min(0.7, rig.shake + 0.45);
      }
    }
    if (data.playerId === mine) {
      if (data.byId) {
        const killer = infoFor(ctx, data.byId);
        hudState.eliminated = {
          name: data.byName || (killer ? killer.name : 'Someone'),
          weapon: data.weapon || 'zapper',
          label: WEAPON_LABELS[data.weapon] || 'a blaster',
          hp: typeof data.remainingHp === 'number' ? data.remainingHp : null,
          headshot: Boolean(data.headshot),
        };
      } else {
        hudState.eliminated = { fall: true };
      }
    }
    if (data.byId && data.byId === mine) {
      hudState.hitmarkT = 0.45;
      hudState.hitmarkHead = false;
      hudState.hitmarkKo = true;
      sfx.play('koConfirm', { volume: 0.8 });
    }
    playAt(rig, 'knockout', data.x || 0, data.z || 0, { volume: 0.75 });
    return;
  }

  if (type === 'pickup') {
    const overcharged = data.item === 'overcharge';
    if (rig) {
      rig.effects.spawnBurst(data.x || 0, (data.y || 0) + 0.8, data.z || 0, {
        color: overcharged ? 'accent' : 'success',
        count: overcharged ? 12 : 8,
        speed: [0.5, 1.6],
        life: [0.35, 0.6],
        size: [0.05, 0.1],
        gravity: -1,
        up: 1.6,
      });
      rig.effects.spawnRing(
        data.x || 0, data.y || 0, data.z || 0,
        overcharged ? 'accent' : 'success', overcharged ? 2.4 : 1.6,
      );
    }
    if (data.playerId === mine) {
      sfx.play('pickup', { volume: 0.75 });
    }
    return;
  }

  if (type === 'respawn') {
    // Library props reuse this event name for crate/barrel respawns.
    if (data.propId && data.propType) {
      const pos = propPos(rig, data);
      if (rig) {
        rig.effects.spawnRing(pos.x, pos.y, pos.z, 'success', 1.4);
      }
      return;
    }
    if (rig) {
      rig.effects.spawnRing(data.x || 0, data.y || 0, data.z || 0, colorOfPlayer(ctx, data.playerId, r), 2);
    }
    if (data.playerId === mine) {
      hudState.eliminated = null;
      sfx.play('go', { volume: 0.55, pitch: 1.1 });
    }
    return;
  }

  if (type === 'reload') {
    if (data.playerId === mine) {
      sfx.play(data.done ? 'reloadDone' : 'reloadStart', { volume: 0.55 });
    }
    return;
  }

  if (type === 'emptyClick') {
    if (data.playerId === mine) {
      sfx.play('emptyClick', { volume: 0.5 });
    }
    return;
  }

  if (type === 'swap') {
    if (data.playerId === mine) {
      if (rig) {
        rig.viewmodel.triggerSwap();
      }
      sfx.play('click', { volume: 0.45, pitch: 0.95 });
    }
    return;
  }

  if (type === 'throwPad') {
    if (rig) {
      rig.effects.spawnBurst(data.x || 0, data.y || 0, data.z || 0, {
        color: 'accent',
        count: 5,
        speed: [0.5, 1.4],
        life: [0.25, 0.45],
        size: [0.04, 0.08],
        gravity: 1,
      });
    }
    if (data.playerId === mine) {
      sfx.play('whoosh', { volume: 0.45 });
    }
    return;
  }

  if (type === 'padLaunch') {
    if (rig) {
      rig.effects.spawnRing(data.x || 0, data.y || 0, data.z || 0, 'accent', 2.2);
      rig.effects.spawnBurst(data.x || 0, (data.y || 0) + 0.3, data.z || 0, {
        color: 'accent',
        count: 6,
        speed: [0.8, 2],
        life: [0.25, 0.45],
        size: [0.04, 0.09],
        gravity: 0.5,
        up: 1.5,
      });
      if (data.playerId === mine) {
        rig.shake = Math.min(0.4, rig.shake + 0.12);
      }
    }
    if (data.playerId === mine) {
      sfx.play('bounce', { volume: 0.6, pitch: 1.1 });
    }
    return;
  }

  handlePropEvent(rig, event, ctx);
}

import { clamp } from '../../../src/engine/math.js';
import { colorFor } from '../../../src/gfx/palette.js';
import { createAvatar3d } from '../../../src/gfx3d/avatar3d.js';
import { blobShadow } from '../../../src/gfx3d/helpers.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { LONGSHOT_CHARGE_TIME } from '../weapons.js';
import { buildBlaster, disposeBlasterBuilt } from './blaster.js';

// Shared geometries for the team chevron and the spawn-protection bubble.
let sharedGeometries = null;

/**
 * Get the shared avatar-prop geometries, creating them on first use.
 * @param {object} three - The three.js namespace.
 * @returns {{cone: object, sphere: object}} The geometries.
 */
function geometries(three) {
  if (!sharedGeometries) {
    sharedGeometries = {
      cone: new three.ConeGeometry(0.24, 0.34, 4),
      sphere: new three.SphereGeometry(0.95, 18, 12),
    };
  }
  return sharedGeometries;
}

/**
 * Release the shared avatar-prop geometries at teardown.
 * @returns {void}
 */
export function disposeAvatarGeometries() {
  if (!sharedGeometries) {
    return;
  }
  sharedGeometries.cone.dispose();
  sharedGeometries.sphere.dispose();
  sharedGeometries = null;
}

/**
 * Create one player's 3D rig: the bean avatar on a holder, a hand blaster
 * in the hand slot, a team chevron, a spawn bubble and a ground shadow
 * (the shadow lives in its own group so it can stay on the floor while the
 * player is airborne).
 * @param {object} three - The three.js namespace.
 * @param {object} info - Participant info ({id, slot, team}).
 * @param {string} mode - 'ffa' or 'teams'.
 * @param {object} holderParent - Group to add the holder to.
 * @param {object} shadowParent - Group to add the shadow to.
 * @returns {object} The avatar record.
 */
export function createAvatarRecord(three, info, mode, holderParent, shadowParent) {
  const holder = new three.Group();
  holder.name = `avatar-${info.id}`;
  holder.rotation.order = 'YXZ';
  const avatar = createAvatar3d({ player: info, mode });
  holder.add(avatar.object);

  const hand = avatar.object.userData.hand;
  const blasterMount = new three.Group();
  blasterMount.name = 'hand-blaster';
  blasterMount.position.set(0.1, -0.06, 0.24);
  blasterMount.scale.setScalar(0.62);
  if (hand) {
    hand.add(blasterMount);
  }

  const chevronMat = new three.MeshBasicMaterial({
    color: toThreeColor(colorFor(info, 'teams')),
  });
  const chevron = new three.Mesh(geometries(three).cone, chevronMat);
  chevron.name = 'team-chevron';
  chevron.rotation.x = Math.PI;
  chevron.rotation.y = Math.PI / 4;
  chevron.scale.set(1, 1, 0.45);
  chevron.position.y = 2.05;
  chevron.visible = false;
  chevron.raycast = () => undefined;
  holder.add(chevron);

  const bubbleMat = new three.MeshBasicMaterial({
    color: toThreeColor(colorFor(info, mode)),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const bubble = new three.Mesh(geometries(three).sphere, bubbleMat);
  bubble.name = 'spawn-bubble';
  bubble.position.y = 0.9;
  bubble.visible = false;
  bubble.raycast = () => undefined;
  holder.add(bubble);

  const shadow = blobShadow(0.9);
  shadowParent.add(shadow);
  holderParent.add(holder);

  return {
    id: info.id,
    info,
    holder,
    avatar,
    shadow,
    chevron,
    bubble,
    blasterMount,
    built: null,
    weaponId: '',
    colorHex: colorFor(info, mode),
    hurtUntil: -1,
    recoil: 0,
    landTimer: 0,
    wasGrounded: true,
    bobPhase: (info.slot || 0) * 1.7,
    lean: 0,
    disposed: false,
  };
}

/**
 * Swap the hand blaster of an avatar record when its weapon changed.
 * @param {object} record - The avatar record.
 * @param {object} three - The three.js namespace.
 * @param {string} weaponId - The current weapon id.
 * @returns {void}
 */
export function setAvatarWeapon(record, three, weaponId) {
  if (!record || record.weaponId === weaponId) {
    return;
  }
  if (record.built) {
    record.blasterMount.remove(record.built.group);
    disposeBlasterBuilt(record.built);
    record.built = null;
  }
  record.weaponId = weaponId || 'zapper';
  record.built = buildBlaster(three, record.weaponId, record.colorHex);
  record.blasterMount.add(record.built.group);
}

/**
 * Kick an avatar's hand blaster after it fires.
 * @param {object} record - The avatar record.
 * @param {number} amount - Kick strength 0 to 1.
 * @returns {void}
 */
export function kickAvatarBlaster(record, amount) {
  if (record) {
    record.recoil = Math.max(record.recoil, amount);
  }
}

/**
 * Pose one avatar from its view entry: facing, walk bob, jump stretch,
 * landing squash, crouch and slide poses, hurt expression, hand blaster
 * aim, team chevron and spawn bubble.
 * @param {object} record - The avatar record.
 * @param {object} entry - The view player entry.
 * @param {object} frame - Render frame info {time, dt, mode, isLocal, isTeammate}.
 * @param {?number} groundY - Ground height under the player, or null.
 * @returns {void}
 */
export function updateAvatar(record, entry, frame, groundY) {
  const holder = record.holder;
  holder.position.set(entry.x || 0, entry.y || 0, entry.z || 0);
  holder.rotation.y = (entry.yawAngle || 0) + Math.PI;
  holder.visible = Boolean(entry.alive) && !frame.isLocal;

  if (frame.isLocal) {
    record.shadow.visible = false;
    return;
  }

  const dt = frame.dt;
  const time = frame.time;
  const speed = Math.hypot(entry.vx || 0, entry.vz || 0);
  const grounded = Boolean(entry.grounded);

  if (grounded && !record.wasGrounded) {
    record.landTimer = 0.22;
  }
  record.wasGrounded = grounded;
  record.landTimer = Math.max(0, record.landTimer - dt);
  record.recoil = Math.max(0, record.recoil - dt * 5);

  if (grounded && speed > 0.4) {
    record.bobPhase += dt * speed * 1.5;
  }
  const bob = grounded && speed > 0.4 ? Math.abs(Math.sin(record.bobPhase)) * 0.05 : 0;
  holder.position.y += bob;

  // Forward lean when sprinting or sliding; the holder turns about the feet.
  let leanTarget = 0;
  if (entry.slide) leanTarget = 0.38;
  else if (entry.sprint) leanTarget = 0.14;
  record.lean += (leanTarget - record.lean) * Math.min(1, dt * 8);
  holder.rotation.x = record.lean;

  let squash = 0;
  if (entry.crouch) squash = 0.5;
  if (entry.slide) squash = 0.62;
  if (record.landTimer > 0) {
    squash = Math.max(squash, (record.landTimer / 0.22) * 0.55);
  }
  if (!grounded) {
    squash = Math.max(squash - 0.35, clamp(-(entry.vy || 0) * 0.02, -0.35, 0.2));
    if (entry.vy > 0) {
      squash = -clamp(entry.vy * 0.035, 0, 0.35);
    }
  }
  const hurt = time < record.hurtUntil;
  const expression = frame.expression || (hurt ? 'hurt' : (entry.sprint ? 'determined' : 'normal'));
  const tilt = grounded && speed > 0.4 ? Math.sin(record.bobPhase) * 0.05 : 0;
  record.avatar.update({
    expression,
    look: { x: 0, y: clamp((entry.pitch || 0) * 1.3, -1, 1) },
    squash,
    tilt,
    time,
    blink: true,
  });

  if (record.built) {
    record.blasterMount.rotation.x = -(entry.pitch || 0) - record.recoil * 0.22;
    if (entry.weapon === 'longshot' && record.built.glowMat) {
      const frac = clamp((entry.charge || 0) / LONGSHOT_CHARGE_TIME, 0, 1);
      record.built.glowMat.opacity = 0.3 + frac * 0.7;
    }
  }

  record.chevron.visible = Boolean(entry.alive) && frame.mode === 'teams' && frame.isTeammate;
  if (record.chevron.visible) {
    record.chevron.position.y = 2.05 + Math.sin(time * 3 + record.bobPhase) * 0.07;
  }
  record.bubble.visible = Boolean(entry.alive) && Boolean(entry.prot);
  if (record.bubble.visible) {
    const pulse = 1 + Math.sin(time * 6) * 0.04;
    record.bubble.scale.setScalar(pulse);
  }

  record.shadow.visible = Boolean(entry.alive) && groundY !== null && groundY !== undefined;
  if (record.shadow.visible) {
    const heightAbove = Math.max(0, (entry.y || 0) - groundY);
    const scaleValue = clamp(1 - heightAbove * 0.055, 0.4, 1) * 0.9;
    record.shadow.position.set(entry.x || 0, groundY + 0.03, entry.z || 0);
    record.shadow.scale.set(scaleValue, scaleValue, 1);
  }
}

/**
 * Dispose one avatar record: avatar textures, owned materials and the
 * hand blaster's glow material. Parents are already detached by the caller.
 * @param {object} record - The avatar record.
 * @returns {void}
 */
export function disposeAvatarRecord(record) {
  if (!record || record.disposed) {
    return;
  }
  record.disposed = true;
  record.avatar.dispose();
  if (record.built) {
    disposeBlasterBuilt(record.built);
  }
  record.chevron.material.dispose();
  record.bubble.material.dispose();
}

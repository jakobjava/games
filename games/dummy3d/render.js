import { createAvatar3d } from '../../src/gfx3d/avatar3d.js';
import { blobShadow, toonMesh } from '../../src/gfx3d/helpers.js';
import { ARENA_BLOCKS } from './arena.js';
import { EYE_HEIGHT } from './kit.js';

// The live 3D rig for the current match: arena meshes and one avatar per
// player. Module-level because the framework calls setup3d once and then
// render every frame; only one match runs at a time.
let rig = null;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Create (or reuse) one player's avatar rig: the 3D bean on a holder with
 * its blob shadow, added to the arena group.
 * @param {object} rigState - The current rig.
 * @param {object} player - The participant info ({id, slot, team}).
 * @param {string} mode - The match mode.
 * @returns {{holder: object, avatar: object}} The avatar entry.
 */
function addAvatar(rigState, player, mode) {
  const holder = new rigState.three.Group();
  const avatar = createAvatar3d({ player, mode });
  holder.add(avatar.object);
  const shadow = blobShadow(0.85);
  shadow.position.set(0, 0.02, 0);
  holder.add(shadow);
  rigState.group.add(holder);
  const entry = { holder, avatar };
  rigState.avatars.set(player.id, entry);
  return entry;
}

/**
 * Remove one player's avatar rig and dispose its textures.
 * @param {object} rigState - The current rig.
 * @param {string} playerId - The player to remove.
 * @returns {void}
 */
function removeAvatar(rigState, playerId) {
  const entry = rigState.avatars.get(playerId);
  if (!entry) {
    return;
  }
  rigState.group.remove(entry.holder);
  entry.avatar.dispose();
  rigState.avatars.delete(playerId);
}

/**
 * Build the arena meshes and player avatars into the 3D scene. Called by
 * the framework through setup3d once per match, and lazily from render
 * when a preview never called it.
 * @param {object} r3d - The framework 3D renderer kit.
 * @param {object} ctx - The render context (players, mode).
 * @returns {void}
 */
export function buildScene3d(r3d, ctx) {
  disposeScene3d();
  const { three, scene } = r3d;
  const group = new three.Group();
  group.name = 'dummy3d-arena';
  scene.add(group);
  const unitBox = new three.BoxGeometry(1, 1, 1);
  for (const block of ARENA_BLOCKS) {
    const mesh = toonMesh(unitBox, block.color, {
      outline: block.outline === false ? false : (block.outline ?? 5),
    });
    mesh.scale.set(
      block.max.x - block.min.x,
      block.max.y - block.min.y,
      block.max.z - block.min.z,
    );
    mesh.position.set(
      (block.min.x + block.max.x) / 2,
      (block.min.y + block.max.y) / 2,
      (block.min.z + block.max.z) / 2,
    );
    group.add(mesh);
  }
  rig = {
    three,
    scene,
    group,
    unitBox,
    avatars: new Map(),
  };
  r3d.camera.rotation.order = 'YXZ';
  for (const player of (ctx && ctx.players) || []) {
    addAvatar(rig, player, (ctx && ctx.mode) || 'ffa');
  }
}

/**
 * Tear the arena and avatars down: dispose avatar textures and the shared
 * box geometry, and take the group out of the scene.
 * @returns {void}
 */
export function disposeScene3d() {
  if (!rig) {
    return;
  }
  for (const playerId of [...rig.avatars.keys()]) {
    removeAvatar(rig, playerId);
  }
  if (rig.scene && rig.group) {
    rig.scene.remove(rig.group);
  }
  if (rig.unitBox && typeof rig.unitBox.dispose === 'function') {
    rig.unitBox.dispose();
  }
  rig = null;
}

/**
 * Pose the camera in first person at the local player, place every avatar
 * from the view (hiding the local one inside its own head), then draw the
 * 2D crosshair and tag counter over the 3D picture.
 * @param {object} r - The renderer drawing kit, with `r3d` attached.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context (myId, players, time).
 * @returns {void}
 */
export function renderDummy3d(r, view, ctx) {
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const centreY = rect.y + rect.h / 2;
  if (!r.r3d) {
    r.text('3D view unavailable', centreX, centreY, {
      size: 56,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: r.palette.text,
    });
    return;
  }
  if (!rig || rig.scene !== r.r3d.scene) {
    buildScene3d(r.r3d, ctx);
  }
  const mode = ctx.mode || 'ffa';
  const known = new Set();
  for (const player of ctx.players || []) {
    known.add(player.id);
    if (!rig.avatars.has(player.id)) {
      addAvatar(rig, player, mode);
    }
  }
  for (const playerId of [...rig.avatars.keys()]) {
    if (!known.has(playerId)) {
      removeAvatar(rig, playerId);
    }
  }

  const camera = r.r3d.camera;
  const players = (view && view.players) || [];
  const local = players.find((player) => player.id === ctx.myId) || null;
  if (local) {
    camera.position.set(local.x, local.y + EYE_HEIGHT, local.z);
    camera.rotation.set(local.pitchAngle || 0, local.yawAngle || 0, 0);
  } else {
    const orbit = (ctx.time || 0) * 0.15;
    camera.position.set(Math.sin(orbit) * 16, 9, Math.cos(orbit) * 16);
    camera.lookAt(0, 1, 0);
  }

  for (const player of players) {
    const entry = rig.avatars.get(player.id);
    if (!entry) {
      continue;
    }
    entry.holder.position.set(player.x, player.y, player.z);
    // The bean model faces +Z; yaw 0 looks down -Z, hence the half turn.
    entry.holder.rotation.y = (player.yawAngle || 0) + Math.PI;
    entry.holder.visible = player.id !== ctx.myId;
    entry.avatar.update({ expression: 'normal', time: ctx.time || 0 });
  }

  r.shape.circle(centreX, centreY, 10, {
    fill: null,
    outline: r.palette.accent,
    width: 3,
  });
  r.shape.circle(centreX, centreY, 3, {
    fill: r.palette.accent,
    outline: null,
    width: 0,
  });
  r.text(`Tags: ${local ? local.score : 0}`, centreX, rect.y + rect.h - 52, {
    size: 32,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: r.palette.text,
    outline: { color: r.palette.ink, width: 6 },
  });
}

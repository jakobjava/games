import { mapById } from './maps/index.js';
import { WEAPONS } from './weapons.js';

let builtMapId = null;
let builtGroup = null;
let playerMeshes = new Map();

/**
 * Remove the placeholder scene built for a previous map.
 * @param {object} r3d - The 3D renderer kit.
 * @returns {void}
 */
function clearBuiltScene(r3d) {
  const disposeGroup = (group) => {
    group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
  };
  if (builtGroup) {
    r3d.scene.remove(builtGroup);
    disposeGroup(builtGroup);
    builtGroup = null;
  }
  for (const entry of playerMeshes.values()) {
    r3d.scene.remove(entry.group);
    disposeGroup(entry.group);
  }
  playerMeshes = new Map();
  builtMapId = null;
}

/**
 * Build flat boxes for the map blocks (placeholder until the full 3D art).
 * @param {object} r3d - The 3D renderer kit.
 * @param {object} map - The map definition.
 * @param {object} palette - Color tokens from the 2D kit.
 * @returns {void}
 */
function buildMap(r3d, map, palette) {
  clearBuiltScene(r3d);
  const { three } = r3d;
  builtGroup = new three.Group();
  builtGroup.name = 'blaster-placeholder-map';
  const floorMat = new three.MeshBasicMaterial({ color: palette[map.floorColor] || palette.stone });
  const blockMat = new three.MeshBasicMaterial({ color: palette[map.blockColor] || palette.stone });
  const accentMat = new three.MeshBasicMaterial({ color: palette[map.accentColor] || palette.stone });
  map.blocks.forEach((block, index) => {
    const sizeX = block.max.x - block.min.x;
    const sizeY = block.max.y - block.min.y;
    const sizeZ = block.max.z - block.min.z;
    const geometry = new three.BoxGeometry(sizeX, sizeY, sizeZ);
    const material = index === 0 ? floorMat : (index % 3 === 0 ? accentMat : blockMat);
    const mesh = new three.Mesh(geometry, material);
    mesh.position.set(
      (block.min.x + block.max.x) / 2,
      (block.min.y + block.max.y) / 2,
      (block.min.z + block.max.z) / 2,
    );
    builtGroup.add(mesh);
  });
  r3d.scene.add(builtGroup);
  builtMapId = map.id;
}

/**
 * Get or create the capsule placeholder for a player.
 * @param {object} r3d - The 3D renderer kit.
 * @param {object} entry - The view player entry.
 * @param {object} info - Participant info (slot and team).
 * @param {object} ctx - The render context.
 * @param {object} palette - Color tokens from the 2D kit.
 * @returns {object} The mesh group with meshes to update.
 */
function playerMesh(r3d, entry, info, ctx, palette) {
  let record = playerMeshes.get(entry.id);
  if (record) return record;
  const { three } = r3d;
  let colorToken = `p${info ? info.slot : 0}`;
  if (ctx.mode === 'teams' && info && info.team) {
    colorToken = `team${String(info.team).replace(/^t/, '')}`;
  }
  const color = palette[colorToken] || palette.p0;
  const group = new three.Group();
  const body = new three.Mesh(
    new three.CapsuleGeometry(0.4, 0.9, 6, 12),
    new three.MeshBasicMaterial({ color }),
  );
  body.position.y = 0.95;
  group.add(body);
  const head = new three.Mesh(
    new three.SphereGeometry(0.32, 12, 10),
    new three.MeshBasicMaterial({ color }),
  );
  head.position.y = 1.55;
  group.add(head);
  r3d.scene.add(group);
  record = { group, body, head };
  playerMeshes.set(entry.id, record);
  return record;
}

/**
 * Draw the placeholder scene: flat map boxes and player capsules in 3D when
 * available, plus a compact 2D HUD (score race, health, ammo, loadout cards
 * while dead). Full first-person art lands in the follow-up render task.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderBlaster(r, view, ctx) {
  if (!view) return;
  const me = ctx.myId
    ? (view.players || []).find((player) => player.id === ctx.myId)
    : null;

  if (r.r3d) {
    const map = mapById(view.map);
    if (builtMapId !== map.id) {
      buildMap(r.r3d, map, r.palette);
    }
    const infos = {};
    for (const info of ctx.players || []) infos[info.id] = info;
    for (const entry of view.players || []) {
      const record = playerMesh(r.r3d, entry, infos[entry.id], ctx, r.palette);
      record.group.position.set(entry.x, entry.y, entry.z);
      record.group.rotation.y = entry.yawAngle || 0;
      record.group.visible = Boolean(entry.alive);
      const squash = entry.crouch ? 0.75 : 1;
      record.group.scale.set(1, squash, 1);
    }
    const { camera } = r.r3d;
    const zoomed = Boolean(me && me.zoom);
    const wantedFov = zoomed ? 35 : 70;
    if (camera.fov !== wantedFov) {
      camera.fov = wantedFov;
      camera.updateProjectionMatrix();
    }
    if (me && me.alive) {
      const eyeY = me.y + (me.crouch ? 1.0 : 1.55);
      camera.position.set(me.x, eyeY, me.z);
      const yaw = me.yawAngle || 0;
      const pitch = me.pitch || 0;
      camera.lookAt(
        me.x - Math.sin(yaw) * Math.cos(pitch),
        eyeY + Math.sin(pitch),
        me.z - Math.cos(yaw) * Math.cos(pitch),
      );
    } else {
      camera.position.set(0, 34, 34);
      camera.lookAt(0, 0, 0);
    }
  }

  // 2D HUD on top of the 3D layer.
  const scores = view.scores || {};
  const parts = Object.keys(scores).map((id) => `${id}: ${scores[id]}`);
  const scoreLine = parts.length > 0 ? parts.join('  ') : '';
  const target = view.target ? `First to ${view.target}` : '';
  const header = `${target}   ${scoreLine}`.trim();
  if (header) {
    r.text(header, 960, 54, { size: 32, align: 'center', color: r.palette.text });
  }
  if (view.timeLeft !== undefined) {
    const minutes = Math.floor(view.timeLeft / 60);
    const seconds = Math.floor(view.timeLeft % 60);
    r.text(`${minutes}:${String(seconds).padStart(2, '0')}`, 960, 100, {
      size: 28, align: 'center', color: r.palette.textMuted,
    });
  }

  if (me) {
    const weaponLabel = (WEAPONS[me.weapon] && WEAPONS[me.weapon].label) || me.weapon || '';
    if (!me.alive) {
      r.text('Popped! Pick a blaster with A and D.', 960, 470, {
        size: 40, align: 'center', color: r.palette.text,
      });
      const cards = ['zapper', 'boomer', 'longshot'];
      cards.forEach((id, index) => {
        const selected = me.loadout === id;
        const x = 660 + index * 300;
        r.shape.roundRect(x - 130, 520, 260, 110, 16, {
          fill: selected ? r.palette.accent : r.palette.surface2,
          outline: null,
        });
        r.text(WEAPONS[id].label, x, 585, {
          size: 36, align: 'center', color: selected ? r.palette.ink : r.palette.text,
        });
      });
      r.text(`Respawn in ${Math.ceil(me.respawn || 0)}...`, 960, 680, {
        size: 32, align: 'center', color: r.palette.textMuted,
      });
    } else {
      const reloadNote = me.reload > 0 ? 'Reloading...' : '';
      const mag = WEAPONS[me.weapon] ? WEAPONS[me.weapon].magazine : 0;
      r.text(`Health ${me.hp}   ${weaponLabel} ${me.ammo}/${mag} ${reloadNote}`.trim(), 960, 1010, {
        size: 36, align: 'center', color: r.palette.text,
      });
    }
  } else {
    r.text('Blaster Arena', 960, 54, { size: 40, align: 'center', color: r.palette.text });
  }
}

/**
 * Placeholder event handler: effects and sounds belong to the render task.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onBlasterEvent(r, event, ctx) {
  void r;
  void event;
  void ctx;
}

/**
 * Clean up the placeholder meshes built in the 3D scene.
 * @param {object} r3d - The 3D renderer kit.
 * @returns {void}
 */
export function disposeBlaster3d(r3d) {
  if (r3d) {
    clearBuiltScene(r3d);
  }
}

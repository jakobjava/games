import { surfaceYAt } from '../../src/engine/world3d.js';
import { blobShadow, toonMesh } from '../../src/gfx3d/helpers.js';
import { courseById } from './courses/index.js';
import { ferryCenterAt, spinnerAngleAt } from './elements.js';
import { RADIUS } from './movement.js';

// Placeholder render (Part A): flat toon blocks and spheres with a chase
// camera, plus a minimal position HUD. The real look lands in Part B.

let rig = null;

/**
 * Wedge geometry for a ramp block, as flat-shaded triangles.
 * @param {object} three - The three.js namespace.
 * @param {object} block - Course block {min, max, ramp}.
 * @returns {object} The wedge BufferGeometry.
 */
function wedgeGeometry(three, block) {
  const { min, max } = block;
  const surf = (x, z) => surfaceYAt(block, x, z) ?? min.y;
  const v = [
    [min.x, min.y, min.z], [max.x, min.y, min.z],
    [max.x, min.y, max.z], [min.x, min.y, max.z],
    [min.x, surf(min.x, min.z), min.z], [max.x, surf(max.x, min.z), min.z],
    [max.x, surf(max.x, max.z), max.z], [min.x, surf(min.x, max.z), max.z],
  ];
  const tris = [
    4, 5, 6, 4, 6, 7, // slope
    0, 1, 5, 0, 5, 4, // near end
    3, 2, 6, 3, 6, 7, // far end
    0, 3, 7, 0, 7, 4, // left side
    1, 2, 6, 1, 6, 5, // right side
    0, 2, 1, 0, 3, 2, // bottom
  ];
  const positions = [];
  for (const index of tris) positions.push(...v[index]);
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Colour token for a player in this mode.
 * @param {object} player - Participant info {slot, team}.
 * @param {string} mode - Match mode.
 * @returns {string} Palette token.
 */
function playerToken(player, mode) {
  if (mode === 'teams' && player.team !== null && player.team !== undefined) {
    const index = typeof player.team === 'string'
      ? Number.parseInt(player.team.replace(/^t/, ''), 10)
      : player.team;
    if (Number.isFinite(index)) return `team${index}`;
  }
  return `p${player.slot || 0}`;
}

/**
 * Tear down the current scene rig.
 * @returns {void}
 */
export function disposeScene3d() {
  if (!rig) return;
  if (rig.scene && rig.group) rig.scene.remove(rig.group);
  for (const geometry of rig.geometries) geometry.dispose();
  rig = null;
}

/**
 * Build the course meshes and one sphere per player for a course.
 * @param {object} r3d - The framework 3D renderer kit.
 * @param {object} ctx - The render context (players, mode).
 * @param {string} courseId - Course id.
 * @returns {void}
 */
export function buildScene3d(r3d, ctx, courseId) {
  disposeScene3d();
  const { three, scene } = r3d;
  const course = courseById(courseId);
  const group = new three.Group();
  group.name = 'marble-course';
  scene.add(group);
  // Lighting and sky come from the framework's 3D layer.
  const geometries = [];

  const boxGeometry = new three.BoxGeometry(1, 1, 1);
  geometries.push(boxGeometry);
  for (const block of course.blocks) {
    let mesh;
    if (block.ramp) {
      const geometry = wedgeGeometry(three, block);
      geometries.push(geometry);
      mesh = toonMesh(geometry, block.color || 'stone', { outline: 3 });
      mesh.material.side = three.DoubleSide;
    } else {
      mesh = toonMesh(boxGeometry, block.color || 'stone', { outline: 3 });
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
    }
    group.add(mesh);
  }

  // Boost strips as flat pads slightly above the surface.
  const padGeometry = new three.BoxGeometry(1, 0.08, 1);
  geometries.push(padGeometry);
  for (const strip of course.boosts) {
    const pad = toonMesh(padGeometry, 'accent', { outline: false });
    pad.scale.set(strip.hw * 2, 1, strip.hd * 2);
    pad.position.set(strip.x, strip.topY + 0.05, strip.z);
    group.add(pad);
  }

  // Checkpoint and finish arches.
  const postGeometry = new three.BoxGeometry(0.45, 3.4, 0.45);
  const barGeometry = new three.BoxGeometry(7.4, 0.5, 0.45);
  geometries.push(postGeometry, barGeometry);
  const addArch = (point, token) => {
    for (const side of [-1, 1]) {
      const post = toonMesh(postGeometry, token, { outline: 3 });
      post.position.set(point.x + side * 3.4, point.y + 1.7, point.z);
      group.add(post);
    }
    const bar = toonMesh(barGeometry, token, { outline: 3 });
    bar.position.set(point.x, point.y + 3.5, point.z);
    group.add(bar);
  };
  course.checkpoints.forEach((point, index) => {
    if (index > 0) addArch(point, 'success');
  });
  if (course.finish) addArch(course.finish, 'accent');

  // Bumper poles.
  const bumperGeometry = new three.CylinderGeometry(0.45, 0.5, 1.2, 14);
  geometries.push(bumperGeometry);
  for (const bumper of course.bumpers) {
    const mesh = toonMesh(bumperGeometry, 'danger', { outline: 3 });
    mesh.position.set(bumper.x, bumper.baseY + 0.8, bumper.z);
    group.add(mesh);
  }

  // Moving ferries and spinning bars, posed every frame.
  const ferryMeshes = course.movers.map((mover) => {
    const mesh = toonMesh(boxGeometry, 'wood', { outline: 3 });
    mesh.scale.set(mover.w, 1.2, mover.d);
    group.add(mesh);
    return { mesh, mover };
  });
  const spinnerMeshes = course.spinners.map((spinner) => {
    const holder = new three.Group();
    holder.position.set(spinner.x, spinner.y, spinner.z);
    const bar = toonMesh(new three.BoxGeometry(1, 1, 1), 'danger', { outline: 3 });
    geometries.push(bar.geometry);
    bar.scale.set(spinner.halfLen * 2, spinner.radius * 2, spinner.radius * 2);
    holder.add(bar);
    group.add(holder);
    return { holder, spinner };
  });

  // One glossy sphere per player, with a blob shadow.
  const sphereGeometry = new three.SphereGeometry(RADIUS, 22, 16);
  geometries.push(sphereGeometry);
  const marbles = new Map();
  const mode = (ctx && ctx.mode) || 'ffa';
  for (const player of (ctx && ctx.players) || []) {
    const holder = new three.Group();
    const ball = toonMesh(sphereGeometry, playerToken(player, mode), { outline: 3 });
    holder.add(ball);
    const shadow = blobShadow(RADIUS * 1.5);
    shadow.position.set(0, -RADIUS + 0.03, 0);
    holder.add(shadow);
    group.add(holder);
    marbles.set(player.id, holder);
  }

  rig = {
    three, scene, group, courseId: course.id, course, geometries, marbles, ferryMeshes, spinnerMeshes,
  };
}

/**
 * Pose the chase camera behind the local marble, place every marble and
 * moving element from the view, then draw the position line.
 * @param {object} r - The renderer drawing kit, with r3d attached.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context (myId, players).
 * @returns {void}
 */
export function renderMarble(r, view, ctx) {
  if (!r.r3d) {
    r.text('3D view unavailable', r.width / 2, r.height / 2, {
      size: 56, weight: 700, align: 'center', baseline: 'middle', color: r.palette.text,
    });
    return;
  }
  const courseId = (view && view.course) || 'candy-cliffs';
  if (!rig || rig.scene !== r.r3d.scene || rig.courseId !== courseId) {
    buildScene3d(r.r3d, ctx, courseId);
  }
  const marbles = (view && view.marbles) || [];
  const time = (view && typeof view.time === 'number') ? view.time : (ctx.time || 0);

  for (const entry of rig.ferryMeshes) {
    const centre = ferryCenterAt(entry.mover, time);
    entry.mesh.position.set(centre.x, centre.y - 0.6, centre.z);
  }
  for (const entry of rig.spinnerMeshes) {
    entry.holder.rotation.y = -spinnerAngleAt(entry.spinner, time);
  }
  for (const marble of marbles) {
    const holder = rig.marbles.get(marble.id);
    if (holder) holder.position.set(marble.x, marble.y, marble.z);
  }

  const local = marbles.find((marble) => marble.id === ctx.myId) || marbles[0] || null;
  const camera = r.r3d.camera;
  if (local) {
    const yaw = local.yawAngle || 0;
    const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    camera.position.set(
      local.x - forward.x * 8,
      local.y + 3.4,
      local.z - forward.z * 8,
    );
    camera.lookAt(local.x + forward.x * 6, local.y + 0.7, local.z + forward.z * 6);
  } else {
    camera.position.set(10, 8, 16);
    camera.lookAt(0, 0, 0);
  }

  if (local) {
    const ranked = marbles.slice().sort((a, b) => {
      if (a.fin && b.fin) return a.fin - b.fin;
      if (a.fin !== b.fin) return a.fin ? -1 : 1;
      return (b.prog || 0) - (a.prog || 0);
    });
    const place = ranked.findIndex((marble) => marble.id === local.id) + 1;
    r.text(`Position ${place} of ${marbles.length}`, r.width / 2, r.height - 52, {
      size: 32, weight: 700, align: 'center', baseline: 'middle',
      color: r.palette.text, outline: { color: r.palette.ink, width: 6 },
    });
  }
}

/**
 * Placeholder event hook: effects land in Part B.
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onMarbleEvent(r, event, ctx) {
  void r;
  void event;
  void ctx;
}

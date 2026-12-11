import { clamp } from '../../../src/engine/math.js';
import { courseById, getCourseWorld } from '../courses/index.js';
import { buildCourse } from './course.js';
import {
  createMarbleRecord, updateMarbleRecord, createYouMarker, updateYouMarker,
  disposeMarbleRecord,
} from './marbles.js';
import { createEffects } from './effects.js';
import { createHudState, drawHud, rankedMarbles } from './hud.js';
import { handleMarbleEvent } from './events.js';
import { addSkyAndFog } from '../../../src/gfx3d/index.js';
import { RADIUS } from '../movement.js';

// Render rig: one course build per match (lazily, when the snapshot names
// the course), marble records created a few per frame so match start never
// stalls on avatar creation, a smoothed chase camera, and the 2D HUD.
// Marble riders are created at most 3 per frame; the sphere alone shows
// until its rider arrives during the countdown.

let rig = null;
let hudState = createHudState();

/**
 * Create empty rig groups and shared resources for a match.
 * @param {object} r3d - The framework 3D renderer kit.
 * @returns {object} The rig.
 */
function createRig(r3d) {
  const { three, scene, camera } = r3d;
  camera.rotation.order = 'YXZ';
  camera.fov = 62;
  camera.updateProjectionMatrix();
  if (camera.parent !== scene) scene.add(camera);
  // Bright daytime sky for the sky courses (the framework preset is a
  // darker night gradient); fog pushed far so islands stay readable.
  addSkyAndFog(scene, { top: 'water', bottom: 'ice', fogColor: 'ice', near: 80, far: 300 });
  const courseGroup = new three.Group();
  courseGroup.name = 'marble-courses';
  const actorGroup = new three.Group();
  actorGroup.name = 'marble-actors';
  const shadowGroup = new three.Group();
  shadowGroup.name = 'marble-shadows';
  const markerGroup = new three.Group();
  markerGroup.name = 'marble-markers';
  scene.add(courseGroup, actorGroup, shadowGroup, markerGroup);
  const effects = createEffects(three, scene);
  const shared = {
    sphere: new three.SphereGeometry(RADIUS, 24, 18),
    highlight: new three.CircleGeometry(RADIUS * 0.34, 20),
  };
  const youMarker = createYouMarker(three, markerGroup);
  return {
    r3d,
    three,
    scene,
    camera,
    courseGroup,
    actorGroup,
    shadowGroup,
    markerGroup,
    effects,
    shared,
    youMarker,
    courseId: null,
    courseRecord: null,
    courseData: null,
    world: null,
    marbles: new Map(),
    time: 0,
    shake: 0,
    camInit: false,
    subjectId: null,
    camTarget: new three.Vector3(),
    scratch: new three.Vector3(),
    camX: 0,
    camY: 0,
    camZ: 0,
    localX: 0,
    localZ: 0,
    localYaw: 0,
  };
}

/**
 * Build the 3D scene shell once per match. The course itself is built on
 * the first render, when the snapshot names it.
 * @param {object} r3d - The framework 3D renderer kit.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function setupMarble3d(r3d, ctx) {
  void ctx;
  if (!r3d) return;
  if (rig) disposeMarble3d();
  rig = createRig(r3d);
  hudState = createHudState();
}

/**
 * Tear the rig down: riders, course meshes, effects and shared geometry.
 * @returns {void}
 */
export function disposeMarble3d() {
  if (!rig) return;
  const old = rig;
  rig = null;
  hudState = createHudState();
  for (const record of old.marbles.values()) disposeMarbleRecord(record);
  old.marbles.clear();
  if (old.courseRecord) old.courseRecord.dispose();
  old.effects.dispose();
  old.youMarker.dispose();
  old.shared.sphere.dispose();
  old.shared.highlight.dispose();
  old.scene.remove(old.courseGroup, old.actorGroup, old.shadowGroup, old.markerGroup);
}

/**
 * Build the course meshes when the snapshot's course changed.
 * @param {string} courseId - Course id from the view.
 * @returns {void}
 */
function ensureCourse(courseId) {
  const course = courseById(courseId);
  if (rig.courseId === course.id) return;
  if (rig.courseRecord) {
    rig.courseGroup.remove(rig.courseRecord.group);
    rig.courseRecord.dispose();
  }
  rig.courseRecord = buildCourse(rig.three, course);
  rig.courseGroup.add(rig.courseRecord.group);
  rig.courseId = course.id;
  rig.courseData = course;
  rig.world = getCourseWorld(course);
  rig.camInit = false;
}

/**
 * Create missing marble records, a few per frame, and drop stale ones.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function syncMarbles(ctx) {
  const known = new Set();
  let budget = 3;
  for (const info of ctx.players || []) {
    known.add(info.id);
    if (!rig.marbles.has(info.id) && budget > 0) {
      budget -= 1;
      const record = createMarbleRecord(
        rig.three, info, ctx.mode || 'ffa', rig.shared, rig.actorGroup, rig.shadowGroup,
      );
      rig.marbles.set(info.id, record);
    }
  }
  for (const [id, record] of [...rig.marbles.entries()]) {
    if (known.has(id)) continue;
    disposeMarbleRecord(record);
    rig.marbles.delete(id);
  }
}

/**
 * Camera subject position: the local marble, or a falling marble's
 * respawn checkpoint while it waits.
 * @param {object} subject - The subject view entry.
 * @param {object} course - The course definition.
 * @returns {{x: number, y: number, z: number}} Subject position.
 */
function subjectPosition(subject, course) {
  if ((subject.wait || 0) > 0 && course) {
    const point = course.checkpoints[subject.cp || 0] || course.startLine;
    if (point) return { x: point.x, y: point.y + 1.2, z: point.z };
  }
  return { x: subject.x || 0, y: subject.y || 0, z: subject.z || 0 };
}

/**
 * Pose marbles, course movers, you-marker, camera and effects.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {number} dt - Frame time in seconds.
 * @returns {?object} The local view entry.
 */
function updateScene(view, ctx, dt) {
  ensureCourse(view.course || 'candy-cliffs');
  syncMarbles(ctx);
  const simTime = typeof view.time === 'number' ? view.time : rig.time;
  if (rig.courseRecord) rig.courseRecord.update(simTime);
  rig.effects.update(dt);

  const marbles = view.marbles || [];
  const ranked = rankedMarbles(marbles);
  const local = ctx.myId ? marbles.find((entry) => entry.id === ctx.myId) || null : null;
  const camera = rig.camera;
  const cameraPos = camera.position;

  const fadeFocus = local || ranked[0] || null;
  const fadeFocusPos = fadeFocus ? subjectPosition(fadeFocus, rig.courseData) : null;
  for (const entry of marbles) {
    const record = rig.marbles.get(entry.id);
    if (!record) continue;
    updateMarbleRecord(record, entry, {
      dt,
      time: rig.time,
      world: rig.world,
      cameraPos,
      isLocal: entry.id === ctx.myId,
      localPos: fadeFocusPos,
    });
  }

  // You-marker under the local marble.
  const localRecord = local ? rig.marbles.get(local.id) || null : null;
  if (local && localRecord) {
    updateYouMarker(rig.youMarker, local, localRecord.groundY, rig.time);
  } else {
    rig.youMarker.group.visible = false;
  }

  // Smoothed chase camera behind the subject's look yaw.
  const subject = local || ranked[0] || null;
  if (subject) {
    const course = rig.courseData;
    const pos = subjectPosition(subject, course);
    const yaw = subject.yawAngle || 0;
    const speed = Math.hypot(subject.vx || 0, subject.vz || 0);
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const dist = clamp(6.2 + speed * 0.22, 6.2, 9);
    const height = 3.0 + speed * 0.06;
    rig.scratch.set(
      pos.x - forwardX * dist,
      pos.y + height,
      pos.z - forwardZ * dist,
    );
    const jumped = rig.subjectId !== subject.id
      || (rig.camInit && rig.scratch.distanceTo(cameraPos) > 45);
    if (!rig.camInit || jumped) {
      cameraPos.copy(rig.scratch);
      rig.camTarget.set(pos.x + forwardX * 4.5, pos.y + 0.7, pos.z + forwardZ * 4.5);
      rig.camInit = true;
    } else {
      const posK = 1 - Math.exp(-dt * 7);
      cameraPos.lerp(rig.scratch, posK);
      rig.scratch.set(pos.x + forwardX * 4.5, pos.y + 0.7, pos.z + forwardZ * 4.5);
      rig.camTarget.lerp(rig.scratch, 1 - Math.exp(-dt * 10));
    }
    rig.subjectId = subject.id;
    const shakeX = Math.sin(rig.time * 47) * rig.shake * 0.06;
    const shakeY = Math.cos(rig.time * 53) * rig.shake * 0.05;
    camera.position.set(
      cameraPos.x + shakeX,
      cameraPos.y + shakeY,
      cameraPos.z,
    );
    camera.lookAt(rig.camTarget);
    const wantedFov = clamp(62 + speed * 0.7, 62, 74);
    if (Math.abs(camera.fov - wantedFov) > 0.1) {
      camera.fov += (wantedFov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }
  }
  rig.shake *= Math.exp(-dt * 6);
  rig.camX = camera.position.x;
  rig.camY = camera.position.y;
  rig.camZ = camera.position.z;
  const localEntry = local || ranked[0] || null;
  if (localEntry) {
    rig.localX = localEntry.x || 0;
    rig.localZ = localEntry.z || 0;
    rig.localYaw = localEntry.yawAngle || 0;
  }
  rig.lastRanked = ranked;
  return local;
}

/**
 * Render Marble Run: the 3D course and marbles when available, then HUD.
 * @param {object} r - The renderer drawing kit (with an optional r3d).
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderMarble(r, view, ctx) {
  if (!view || !ctx) return;
  const dt = clamp(typeof ctx.dt === 'number' && ctx.dt > 0 ? ctx.dt : 1 / 60, 0.001, 0.05);
  let local = null;
  if (r.r3d) {
    if (!rig || rig.scene !== r.r3d.scene) setupMarble3d(r.r3d, ctx);
    rig.time += dt;
    local = updateScene(view, ctx, dt);
  } else {
    local = ctx.myId
      ? (view.marbles || []).find((entry) => entry.id === ctx.myId) || null
      : null;
  }
  const course = (rig && rig.courseData) || courseById(view.course || 'candy-cliffs');
  const ranked = rig && rig.lastRanked ? rig.lastRanked : rankedMarbles(view.marbles || []);
  drawHud(r, view, ctx, course, ranked, hudState);
  void local;
}

/**
 * React to simulation events (see events.js for the full handling).
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onMarbleEvent(r, event, ctx) {
  handleMarbleEvent(rig, hudState, r, event, ctx);
}

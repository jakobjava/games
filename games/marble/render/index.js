import { clamp } from '../../../src/engine/math.js';
import { courseById } from '../courses/index.js';
import { createChaseState, chasePose } from './camera.js';
import { sfx } from '../../../src/audio/sfx.js';
import {
  drawFinaleBanner, drawSpotlight, drawWinnerBanner, drawConfetti, drawRankBadge,
} from '../../../src/gfx/finale.js';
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
    camState: createChaseState(),
    camSubjectPos: null,
    windAcc: 0,
    rollAcc: 0,
    rollX: 0,
    rollZ: 0,
    rollReady: false,
    wasWaiting: false,
    fadeT: -1,
    finaleBadges: 0,
    finaleWinnerPlayed: false,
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
  rig.camInit = false;
  rig.camState = createChaseState();
  rig.camSubjectPos = null;
  rig.rollReady = false;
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
  rig.effects.update(dt);

  const marbles = view.marbles || [];
  const ranked = rankedMarbles(marbles);
  const local = ctx.myId ? marbles.find((entry) => entry.id === ctx.myId) || null : null;
  const camera = rig.camera;
  const cameraPos = camera.position;

  const fadeFocus = local || ranked[0] || null;
  const fadeFocusPos = fadeFocus ? subjectPosition(fadeFocus, rig.courseData) : null;
  if (rig.courseRecord) {
    rig.courseRecord.update(simTime, view.props, dt, {
      camPos: { x: cameraPos.x, y: cameraPos.y, z: cameraPos.z },
      localPos: fadeFocusPos,
    });
  }
  for (const entry of marbles) {
    const record = rig.marbles.get(entry.id);
    if (!record) continue;
    updateMarbleRecord(record, entry, {
      dt,
      time: rig.time,
      course: rig.courseData,
      cameraPos,
      camera,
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

  // Smoothed chase camera: mouse yaw through the pure damped chase state
  // (see camera.js), so snapshot quantization and refresh-rate differences
  // never reach the camera raw. Shake only ever comes from impact events.
  // During the finale the camera glides to the winner for the replay.
  const inFinale = typeof view.finaleT === 'number';
  const winnerEntry = inFinale && view.win
    ? marbles.find((entry) => entry.id === view.win) || null
    : null;
  const subject = winnerEntry || local || ranked[0] || null;
  if (subject) {
    const course = rig.courseData;
    const pos = subjectPosition(subject, course);
    // Snap (no damped swing) on the first frame, on a subject change, when
    // the subject teleports (respawn), and when the local marble finishes
    // waiting out a fall. Course heading anchors the snap yaw below.
    let teleported = false;
    if (rig.camSubjectPos && rig.subjectId === subject.id) {
      const moved = Math.hypot(
        pos.x - rig.camSubjectPos.x,
        pos.y - rig.camSubjectPos.y,
        pos.z - rig.camSubjectPos.z,
      );
      teleported = moved > 6;
    }
    const respawned = subject.id === ctx.myId && rig.wasWaiting && !((subject.wait || 0) > 0);
    const jumped = (!inFinale && rig.subjectId !== subject.id)
      || teleported || respawned
      || (rig.camInit && Math.hypot(pos.x - cameraPos.x, pos.z - cameraPos.z) > 45);
    rig.camSubjectPos = { x: pos.x, y: pos.y, z: pos.z };
    let tight = false;
    if (course && course.samples) {
      const idx = Math.round(subject.mi || 0);
      const a = course.samples[Math.max(0, idx - 2)];
      const b = course.samples[Math.min(course.samples.length - 1, idx + 2)];
      if (a && b) {
        const turn = Math.abs(Math.atan2(a.hx * b.hz - a.hz * b.hx, a.hx * b.hx + a.hz * b.hz));
        tight = turn > 0.45;
      }
    }
    let lookDrop = 0;
    if (course && course.samples) {
      const idx = Math.min(course.samples.length - 1, Math.max(0, Math.round(subject.mi || 0)));
      const hereS = course.samples[idx];
      const aheadS = course.samples[Math.min(course.samples.length - 1, idx + 7)];
      if (hereS && aheadS) lookDrop = clamp(hereS.y - aheadS.y, 0, 7);
    }
    // Course heading at the subject (main sample `mi`; the checkpoint
    // sample while waiting out a fall): snaps face down the course.
    let courseYaw = subject.yawAngle || 0;
    if (course && course.samples && course.samples.length > 0) {
      let sampleIdx = Math.round(subject.mi || 0);
      if ((subject.wait || 0) > 0) {
        const cp = course.checkpoints[Math.round(subject.cp || 0)];
        if (cp) sampleIdx = cp.index;
      }
      sampleIdx = clamp(sampleIdx, 0, course.samples.length - 1);
      const sample = course.samples[sampleIdx];
      if (sample && typeof sample.yaw === 'number') courseYaw = sample.yaw;
    }
    const pose = chasePose(rig.camState, {
      x: pos.x, y: pos.y, z: pos.z,
      vx: subject.vx || 0, vz: subject.vz || 0,
      yaw: subject.yawAngle || 0,
      lookDrop,
    }, dt, jumped || !rig.camInit, tight, courseYaw);
    rig.camInit = true;
    rig.subjectId = subject.id;
    // Impact shake plus a fine tremble that only appears near top speed.
    const topSpeed = clamp((rig.camState.speed - 16) / 9, 0, 1);
    const shakeX = Math.sin(rig.time * 47) * rig.shake * 0.06
      + Math.sin(rig.time * 43.7) * 0.045 * topSpeed;
    const shakeY = Math.cos(rig.time * 53) * rig.shake * 0.05
      + Math.cos(rig.time * 49.3) * 0.038 * topSpeed;
    camera.position.set(
      pose.pos.x + shakeX,
      pose.pos.y + shakeY,
      pose.pos.z,
    );
    rig.scratch.set(pose.target.x, pose.target.y, pose.target.z);
    camera.lookAt(rig.scratch);
    if (Math.abs(camera.fov - pose.fov) > 0.1) {
      camera.fov += (pose.fov - camera.fov) * Math.min(1, dt * 5);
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
  // Quiet rolling sound: a soft tick every couple of metres on the ground.
  if (local && local.g === 1 && !(local.wait > 0)) {
    if (rig.rollReady) {
      rig.rollAcc += Math.hypot((local.x || 0) - rig.rollX, (local.z || 0) - rig.rollZ);
      if (rig.rollAcc > 2.4) {
        rig.rollAcc = 0;
        const speed = Math.hypot(local.vx || 0, local.vz || 0);
        sfx.play('tick', { volume: 0.1, pitch: 0.65 + Math.min(speed, 18) * 0.02 });
      }
    }
    rig.rollX = local.x || 0;
    rig.rollZ = local.z || 0;
    rig.rollReady = true;
  } else {
    rig.rollReady = false;
    rig.rollAcc = 0;
  }
  // Wind rush at speed: a soft whoosh every few metres, growing with speed.
  if (local && local.g === 1 && !(local.wait > 0)) {
    const windSpeed = Math.hypot(local.vx || 0, local.vz || 0);
    if (windSpeed > 15) {
      rig.windAcc += windSpeed * dt;
      if (rig.windAcc > 15) {
        rig.windAcc = 0;
        sfx.play('whoosh', {
          volume: clamp((windSpeed - 15) / 10, 0, 1) * 0.22,
          pitch: 0.75 + windSpeed * 0.012,
        });
      }
    } else {
      rig.windAcc = 0;
    }
  } else {
    rig.windAcc = 0;
  }
  const waitingNow = Boolean(local && (local.wait || 0) > 0);
  if (rig.wasWaiting && !waitingNow) rig.fadeT = rig.time;
  rig.wasWaiting = waitingNow;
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
  // Respawn fade: darken as the fall ends, then ease back in at the
  // checkpoint so the teleport never pops.
  if (rig && local) {
    let alpha = 0;
    const wait = local.wait || 0;
    if (wait > 0) alpha = Math.max(alpha, 0.5 * (1 - clamp(wait, 0, 1)));
    if (rig.fadeT >= 0) {
      const age = rig.time - rig.fadeT;
      if (age < 0.35) alpha = Math.max(alpha, 0.5 * (1 - age / 0.35));
      else rig.fadeT = -1;
    }
    if (alpha > 0.01) {
      r.shape.rect(0, 0, r.width || 1920, r.height || 1080, {
        fill: r.palette.ink, outline: null, width: 0, alpha,
      });
    }
  }
  if (typeof view.finaleT === 'number') {
    drawFinaleOverlay(r, view, ctx, ranked);
  } else {
    if (rig) {
      rig.finaleBadges = 0;
      rig.finaleWinnerPlayed = false;
    }
    drawHud(r, view, ctx, course, ranked, hudState);
  }
  void local;
}

/**
 * Visible logical rectangle for overlay drawing.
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
 * Project a world point to logical screen coordinates.
 * @param {object} r - The renderer drawing kit.
 * @param {object} point - World point {x,y,z}.
 * @returns {?{x: number, y: number}} Screen point, or null behind the camera.
 */
function projectPoint(r, point) {
  if (!rig || !rig.camera) return null;
  rig.scratch.set(point.x, point.y, point.z).project(rig.camera);
  if (rig.scratch.z > 1 || rig.scratch.z < -1) return null;
  const rect = visibleRect(r);
  return {
    x: rect.x + (rig.scratch.x * 0.5 + 0.5) * rect.w,
    y: rect.y + (-rig.scratch.y * 0.5 + 0.5) * rect.h,
  };
}

/**
 * Draw the finale over the 3D scene: banner, spotlight on the winner,
 * rank badges revealed last to first, then the winner banner and
 * confetti. Timeline (seconds since the finale started): banner and
 * settle glide 0-2.2, badges from 2.2, winner crowned at 4.4.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot (with finaleT and win).
 * @param {object} ctx - The render context.
 * @param {Array<object>} ranked - Marbles ranked best first.
 * @returns {void}
 */
function drawFinaleOverlay(r, view, ctx, ranked) {
  const elapsed = Math.max(0, view.finaleT || 0);
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const infos = {};
  for (const info of ctx.players || []) infos[info.id] = info;
  const winnerEntry = view.win
    ? (view.marbles || []).find((entry) => entry.id === view.win) || null
    : null;
  const winnerInfo = view.win ? infos[view.win] || null : null;

  const spot = winnerEntry
    ? projectPoint(r, { x: winnerEntry.x || 0, y: (winnerEntry.y || 0) + 0.4, z: winnerEntry.z || 0 })
    : null;
  if (spot && elapsed >= 0.4) {
    drawSpotlight(r, { x: spot.x, y: spot.y, radius: 310, elapsed: elapsed - 0.4 });
  }
  if (elapsed < 2.2) {
    drawFinaleBanner(r, {
      variant: 'finish', x: centreX, y: rect.y + 210, elapsed, duration: 2.0,
    });
  }

  // Reveal badges from last place to first, up the right side.
  const order = ranked.slice().reverse();
  let shown = 0;
  if (elapsed >= 2.2) {
    order.forEach((entry, index) => {
      const local = elapsed - (2.2 + index * 0.28);
      if (local < 0) return;
      shown += 1;
      const place = ranked.findIndex((candidate) => candidate.id === entry.id) + 1;
      const badgeX = rect.x + rect.w - 330;
      const badgeY = rect.y + 320 + index * 72;
      drawRankBadge(r, {
        place, x: badgeX, y: badgeY, elapsed: local, radius: 34,
      });
      const info = infos[entry.id];
      if (info) {
        r.text(info.name || info.id, badgeX + 56, badgeY + 2, {
          size: 30, weight: 700, align: 'left', baseline: 'middle', color: r.palette.text,
          outline: { color: r.palette.ink, width: 6 },
        });
      }
    });
  }
  if (rig && shown > rig.finaleBadges) {
    rig.finaleBadges = shown;
    sfx.play('tick', { volume: 0.5 });
  }

  if (elapsed >= 4.4 && winnerInfo) {
    if (rig && !rig.finaleWinnerPlayed) {
      rig.finaleWinnerPlayed = true;
      sfx.play('revealHit', { volume: 0.8 });
      sfx.play('cheer', { volume: 0.85 });
    }
    drawConfetti(r, { elapsed: elapsed - 4.4, seed: 11, area: rect });
    drawWinnerBanner(r, {
      player: winnerInfo, mode: ctx.mode || 'ffa',
      x: centreX, y: rect.y + 330, elapsed: elapsed - 4.4,
    });
  }
}

/**
 * Pose the high oblique overview camera over the whole course (used by
 * the dev preview with camera=overview). The course is rebuilt lazily
 * like a normal first frame if needed.
 * @param {object} r3d - The framework 3D renderer kit.
 * @param {object} view - The latest snapshot.
 * @returns {void}
 */
export function overviewMarbleCamera(r3d, view) {
  if (!r3d || !rig) return;
  ensureCourse((view && view.course) || rig.courseId || 'candy-cliffs');
  const course = rig.courseData;
  if (!course || !course.samples || course.samples.length === 0) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sample of course.samples) {
    minX = Math.min(minX, sample.x);
    maxX = Math.max(maxX, sample.x);
    minY = Math.min(minY, sample.y);
    maxY = Math.max(maxY, sample.y);
    minZ = Math.min(minZ, sample.z);
    maxZ = Math.max(maxZ, sample.z);
  }
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;
  const centreZ = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX, maxZ - minZ, 40);
  const camera = rig.camera;
  camera.fov = 58;
  // The framework camera's far plane (300) would clip the far half of the
  // course from up here; stretch it for the overview (preview-only mode).
  camera.far = Math.max(300, span * 3);
  camera.updateProjectionMatrix();
  // The chase fog (far 300) would white out a whole-course view: push it
  // out for the overview (the preview's overview mode lasts all session).
  if (rig.scene && rig.scene.fog) {
    rig.scene.fog.near = span * 0.7;
    rig.scene.fog.far = span * 2.4;
  }
  camera.position.set(
    centreX + span * 0.48,
    centreY + span * 0.58 + (maxY - minY) * 0.3,
    centreZ + span * 0.3,
  );
  camera.lookAt(centreX, centreY, centreZ);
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

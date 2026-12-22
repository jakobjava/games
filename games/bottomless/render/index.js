// Rendering of Bottomless: the 3D rig (town, items, holes, golden duck),
// the follow camera, sounds, and the 2D layer on top.
import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import { palette, tint } from '../../../src/gfx/palette.js';
import { addSkyAndFog } from '../../../src/gfx3d/index.js';
import { createProp3d } from '../../../src/gfx3d/props/index.js';
import { createProps } from '../../../src/props/index.js';
import { comboMultiplier } from '../rules.js';
import { buildTown } from '../town.js';
import { createCutUniforms } from './cut.js';
import { createFinale, drawFinale } from './finale.js';
import { buildGround } from './ground.js';
import { createHoles } from './holes.js';
import {
  addPoints, createHud, drawHud, showBanner, sizeBanner,
} from './hud.js';
import { createItems } from './items.js';

const FOV = 42;
// Looking down at about 57 degrees: the holes read as round and the fronts
// of the buildings stay visible.
const TILT = { up: 0.84, back: 0.54 };

let rig = null;

/**
 * Build the 3D shell once per match. The town follows with the first
 * snapshot, which names its seed.
 * @param {object} r3d - The framework's 3D kit.
 * @param {object} ctx - Render context.
 * @returns {void}
 */
export function setupBottomless(r3d, ctx) {
  if (!r3d) return;
  if (rig) disposeBottomless();
  const { three, scene, camera } = r3d;
  addSkyAndFog(scene, {
    top: 'water', bottom: 'ice', fogColor: tint(palette.water, 0.3), near: 90, far: 260,
  });
  camera.fov = FOV;
  camera.near = 1;
  camera.far = 420;
  camera.updateProjectionMatrix();
  rig = {
    r3d,
    three,
    scene,
    camera,
    uniforms: createCutUniforms(three),
    holes: createHoles(three, scene, ctx),
    hud: createHud(),
    finale: createFinale(),
    town: null,
    ground: null,
    items: null,
    duck: null,
    duckFall: null,
    lastDuck: null,
    time: 0,
    simTime: null,
    cam: null,
    overview: false,
    shake: 0,
    myPoints: null,
    lastGulp: -1,
    lastTick: null,
    point: new three.Vector3(),
  };
}

/**
 * Tear the rig down.
 * @returns {void}
 */
export function disposeBottomless() {
  if (!rig) return;
  const old = rig;
  rig = null;
  old.holes.dispose();
  if (old.items) old.items.dispose();
  if (old.ground) {
    old.scene.remove(old.ground);
    old.ground.geometry.dispose();
    old.ground.material.dispose();
  }
  if (old.duck) {
    old.scene.remove(old.duck.object);
    old.duck.dispose();
  }
}

function loadTown(view) {
  const town = buildTown(view.town[0], view.town[1]);
  if (rig.town === town) return;
  if (rig.items) rig.items.dispose();
  if (rig.ground) {
    rig.scene.remove(rig.ground);
    rig.ground.geometry.dispose();
    rig.ground.material.dispose();
  }
  rig.town = town;
  rig.ground = buildGround(rig.three, town, rig.uniforms);
  rig.scene.add(rig.ground);
  rig.items = createItems(rig.three, rig.scene, town, rig.uniforms);
  if (!rig.duck) {
    rig.duck = createProp3d(createProps([{ type: 'scenery', model: 'goldenDuck' }], { dimension: '3d' })[0]);
    rig.scene.add(rig.duck.object);
  }
}

function visibleRect(r) {
  if (r.view && Number.isFinite(r.view.w)) return r.view;
  return { x: 0, y: 0, w: r.width || 1920, h: r.height || 1080 };
}

/**
 * Who the camera follows: the local hole, its eater while it is out, or
 * the leader for spectators.
 * @param {object} view - The snapshot.
 * @param {object} ctx - Render context.
 * @returns {object} A hole.
 */
function subjectOf(view, ctx) {
  const me = view.holes.find((hole) => hole.id === ctx.myId);
  if (me && !(me.out > 0)) return me;
  if (me) return view.holes.find((hole) => hole.id === me.by) || me;
  return view.holes.reduce((a, b) => (b.p > a.p ? b : a));
}

function poseCamera(view, ctx, dt) {
  const subject = subjectOf(view, ctx);
  const goal = 15 + subject.r * 6.6;
  if (!rig.cam) rig.cam = { x: subject.x, y: subject.y, d: goal * 1.25, id: subject.id, glide: 0 };
  const cam = rig.cam;
  if (cam.id !== subject.id || Math.hypot(subject.x - cam.x, subject.y - cam.y) > 14) {
    cam.id = subject.id;
    cam.glide = 0.6;
  }
  cam.glide = Math.max(0, cam.glide - dt);
  // Tight while following (the mouse steers from the screen centre), soft
  // only while gliding to another hole.
  const rate = cam.glide > 0 ? 1 - Math.exp(-dt * 7) : 1;
  cam.x += (subject.x - cam.x) * rate;
  cam.y += (subject.y - cam.y) * rate;
  const zoom = view.finaleT !== undefined ? goal + 8 : goal;
  cam.d += (zoom - cam.d) * (1 - Math.exp(-dt * 2.2));
  rig.shake = Math.max(0, rig.shake - dt * 2.6);
  const wobble = rig.shake ** 2 * cam.d * 0.02;
  const [sx, sy] = [Math.sin(rig.time * 61) * wobble, Math.cos(rig.time * 53) * wobble];
  rig.camera.position.set(cam.x + sx, cam.d * TILT.up + sy, cam.y + cam.d * TILT.back);
  rig.camera.lookAt(cam.x + sx, 0, cam.y);
  rig.camera.updateMatrixWorld();
  rig.uniforms.uFocus.value.set(subject.x, 0, subject.y, subject.out > 0 ? 0 : subject.r * 1.25 + 0.7);
  return subject;
}

/**
 * Create the world-to-screen function of this frame.
 * @param {object} rect - Visible rectangle.
 * @returns {Function} (x, height, y) to {x, y} or null when off screen.
 */
function projector(rect) {
  return (x, height, y) => {
    const point = rig.point.set(x, height, y).project(rig.camera);
    if (point.z > 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.05) return null;
    return { x: rect.x + (point.x * 0.5 + 0.5) * rect.w, y: rect.y + (0.5 - point.y * 0.5) * rect.h };
  };
}

/**
 * Sounds, dust and squash for the bites of this frame.
 * @param {object} r - The renderer kit.
 * @param {Array<object>} bites - From the item renderer.
 * @param {object} ctx - Render context.
 * @param {Function} project - World to screen.
 * @returns {void}
 */
function serve(r, bites, ctx, project) {
  let mine = null;
  for (const { item, hole } of bites) {
    rig.holes.bite(hole.id, item.size);
    if (hole.id === ctx.myId && (!mine || item.size > mine.item.size)) mine = { item, hole };
    if (item.size >= 5) {
      const spot = project(hole.x, 0, hole.y);
      if (spot) {
        r.particles.burst(spot.x, spot.y, {
          count: 6 + item.size * 2,
          colors: [palette.text, palette.sand, tint(palette.stone, 0.4)],
          speed: [140, 260 + item.size * 26],
          size: [5, 9 + item.size],
          life: [0.3, 0.6],
        });
      }
    }
  }
  if (!mine) return;
  const { item, hole } = mine;
  const pitch = comboMultiplier(hole.combo || 0) * (1 + ((hole.combo || 0) % 7) * 0.035);
  if (item.size >= 7) {
    sfx.play('gulpBig', { pitch: 1.35 - item.size * 0.05 });
    rig.shake = Math.min(1, rig.shake + 0.3 + (item.size - 6) * 0.13);
  } else if (rig.time - rig.lastGulp > 0.07) {
    rig.lastGulp = rig.time;
    sfx.play('gulp', { volume: 0.55 + item.size * 0.07, pitch: pitch * (1.12 - item.size * 0.05) });
    if (item.size >= 5) rig.shake = Math.min(1, rig.shake + 0.24);
  }
}

function updateDuck(view, dt) {
  const { duck } = rig;
  if (!duck) return;
  const { object } = duck;
  if (view.duck) {
    rig.lastDuck = view.duck;
    rig.duckFall = null;
    object.visible = true;
    object.position.set(view.duck[0], 0.1 + Math.abs(Math.sin(rig.time * 2.4)) * 0.35, view.duck[1]);
    object.rotation.set(0, rig.time * 1.6, 0);
    object.scale.setScalar(1.15);
    return;
  }
  if (rig.lastDuck && !rig.duckFall) rig.duckFall = 0.001;
  if (rig.duckFall) {
    rig.duckFall += dt;
    object.position.y = -((rig.duckFall * 3.4) ** 2);
    object.rotation.x += dt * 6;
    if (rig.duckFall > 0.7) {
      rig.duckFall = null;
      rig.lastDuck = null;
    }
  } else object.visible = false;
}

/**
 * Draw one frame.
 * @param {object} r - The renderer kit with r3d.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - Render context.
 * @returns {void}
 */
export function renderBottomless(r, view, ctx) {
  const rect = visibleRect(r);
  if (!r.r3d) {
    r.text('3D view unavailable', rect.x + rect.w / 2, rect.y + rect.h / 2, { size: 56, weight: 700, align: 'center' });
    return;
  }
  if (!view || !view.town || !Array.isArray(view.holes) || view.holes.length === 0) return;
  if (!rig || rig.r3d !== r.r3d) setupBottomless(r.r3d, ctx);
  loadTown(view);
  const dt = clamp(ctx.dt || 1 / 60, 0, 0.1);
  rig.time += dt;
  // Snapshots step in time; the traffic runs on a smoothed copy.
  if (rig.simTime === null || Math.abs(view.time - rig.simTime) > 0.5) rig.simTime = view.time;
  else rig.simTime += dt + (view.time - rig.simTime - dt) * 0.12;
  if (view.finaleT === undefined && view.time <= 0) rig.simTime = 0;

  const subject = poseCamera(view, ctx, dt);
  const project = projector(rect);
  const winner = view.finaleT !== undefined && view.ranking ? view.ranking[0][0] : null;
  rig.holes.update(view, {
    time: rig.time, dt, uniforms: rig.uniforms, winner,
  });
  const canvas = r.ctx.canvas;
  const bites = rig.items.update(view, {
    time: rig.time,
    simTime: rig.simTime,
    x: rig.cam.x,
    y: rig.cam.y,
    range: rig.overview ? 999 : rig.cam.d * 0.9 + 8,
    lineScale: clamp(34 / rig.cam.d, 0.5, 1) * (canvas.height / 1080),
    mySize: subject.z,
    viewport: [canvas.width, canvas.height],
  });
  serve(r, bites, ctx, project);
  updateDuck(view, dt);

  const me = view.holes.find((hole) => hole.id === ctx.myId);
  if (me && view.finaleT === undefined) {
    if (rig.myPoints !== null && me.p !== rig.myPoints && !(me.out > 0)) {
      addPoints(rig.hud, me.p - rig.myPoints, me.combo || 0, rig.time);
    }
    rig.myPoints = me.p;
    if (view.timeLeft <= 5 && view.timeLeft > 0 && view.timeLeft !== rig.lastTick) {
      rig.lastTick = view.timeLeft;
      sfx.play('tick', { volume: 0.8 });
    }
  }
  if (view.finaleT !== undefined) drawFinale(r, view, ctx, rig.finale, rect);
  else {
    drawHud(r, view, ctx, {
      hud: rig.hud, town: rig.town, rect, time: rig.time, project, records: rig.holes.records,
    });
  }
}

/**
 * React to one-shot events.
 * @param {object} r - The renderer kit.
 * @param {object} event - type and data.
 * @param {object} ctx - Render context.
 * @returns {void}
 */
export function onBottomlessEvent(r, event, ctx) {
  if (!rig) return;
  const data = event.data || event;
  const mine = data.id !== undefined && data.id === ctx.myId;
  if (event.type === 'grow' && mine) {
    sfx.play('sizeUp', { pitch: 0.86 + data.z * 0.03 });
    showBanner(rig.hud, sizeBanner(data.z), rig.time);
    rig.hud.shown = 0;
  } else if (event.type === 'lunge' && mine) {
    sfx.play('whoosh', { volume: 0.5, pitch: 0.8 });
  } else if (event.type === 'barrel' && mine) {
    sfx.play('propBoom', { volume: 0.6 });
    sfx.play('burp');
    rig.shake = 1;
    showBanner(rig.hud, { text: 'Indigestion', sub: 'Barrels are not food', color: palette.danger, seconds: 1.5 }, rig.time);
  } else if (event.type === 'swallow') {
    rig.holes.bite(data.id, 9);
    if (mine) {
      sfx.play('gulpBig', { pitch: 1.1 });
      sfx.play('koConfirm');
      rig.shake = Math.min(1, rig.shake + 0.6);
      const victim = (ctx.players || []).find((player) => player.id === data.victim);
      showBanner(rig.hud, { text: `Swallowed ${victim ? victim.name : 'a rival'}`, color: palette.success, seconds: 1.5 }, rig.time);
    } else if (data.victim === ctx.myId) {
      sfx.play('knockout', { volume: 0.7 });
      rig.shake = 1;
    }
  } else if (event.type === 'duck') {
    sfx.play('pickup', { volume: 0.8, pitch: 0.8 });
    showBanner(rig.hud, { text: 'Golden duck', sub: 'Any size can eat it. See the map.', seconds: 2 }, rig.time);
  } else if (event.type === 'duckEaten') {
    sfx.play(mine ? 'cheer' : 'pickup', { volume: mine ? 0.9 : 0.4 });
  } else if (event.type === 'rush') {
    sfx.play('go');
    showBanner(rig.hud, { text: 'Double points', sub: 'Last 20 seconds', seconds: 2.2 }, rig.time);
  } else if (event.type === 'finaleStart') {
    sfx.play('go', { pitch: 0.7 });
  }
}

/**
 * Pose a high camera over the whole town (dev preview).
 * @param {object} r3d - The framework's 3D kit.
 * @returns {void}
 */
export function overviewBottomless(r3d) {
  if (!rig || !rig.town) return;
  const reach = rig.town.edge * 2.35;
  rig.overview = true;
  rig.scene.fog.near = 9000;
  rig.scene.fog.far = 9999;
  r3d.camera.position.set(reach * 0.12, reach * 0.8, reach * 0.72);
  r3d.camera.far = 900;
  r3d.camera.updateProjectionMatrix();
  r3d.camera.lookAt(0, 0, 0);
}

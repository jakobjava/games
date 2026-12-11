// The 3D half of the props showcase: stations for every prop (mirror
// walls are 2D-only and noted in the caption), a gravity-driven tester
// with the shared avatar, and test shells. Created by dev/props.js and
// built lazily on first use.
import { palette } from '../src/gfx/palette.js';
import { blobShadow, toonMesh } from '../src/gfx3d/helpers.js';
import { createAvatar3d } from '../src/gfx3d/avatar3d.js';
import { sfx } from '../src/audio/sfx.js';
import {
  createProps, damageProp, pointInProp, propSoundForEvent, stepProps,
  surfaceAt, takePedestal,
} from '../src/props/index.js';
import { createProps3d } from '../src/gfx3d/props/index.js';

const DT = 1 / 60;

const props3d = createProps([
  { type: 'jumpPad', x: -12, z: -9, angle: -Math.PI / 2 },
  { type: 'boost', x: -6, z: -9 },
  { type: 'conveyor', x: 0, z: -9 },
  { type: 'teleporter', id: 'tpA', x: 6, z: -9, link: 'pair' },
  { type: 'teleporter', id: 'tpB', x: 12, z: -9, link: 'pair' },
  { type: 'crate', id: 'crateA', x: -12.8, z: -3 },
  { type: 'crate', id: 'crateB', x: -11.2, z: -3 },
  { type: 'barrel', id: 'barrelA', x: -6.8, z: -3, respawn: 2.5, blastRadius: 3.2 },
  { type: 'barrel', id: 'barrelB', x: -5.2, z: -3, respawn: 2.5, blastRadius: 3.2 },
  { type: 'bumper', x: 0, z: -3 },
  { type: 'spinner', x: 6, z: -3 },
  { type: 'mirror', x: 9, z: -3, angle: Math.PI / 2 },
  { type: 'capture', id: 'cap1', x: 12, z: -3 },
  { type: 'switch', id: 'sw1', x: -12.4, z: 3, link: 'gateA' },
  { type: 'gate', id: 'gateA', x: -10.6, z: 3, angle: Math.PI / 2, link: 'gateA' },
  { type: 'plate', id: 'plate1', x: -6.4, z: 3, link: 'gateB' },
  { type: 'gate', id: 'gateB', x: -4.6, z: 3, angle: Math.PI / 2, link: 'gateB' },
  { type: 'movingBlock', x: -1.2, z: 3, x2: 1.8, z2: 3, period: 5 },
  { type: 'glass', x: 6, z: 3, angle: 0.7 },
  { type: 'pedestal', id: 'pedestal1', x: 12, z: 3, item: 'health' },
  { type: 'ice', x: -12, z: 9 },
  { type: 'mud', x: -6, z: 9 },
  { type: 'water', x: 0, z: 9 },
  { type: 'spikes', x: 6, z: 9 },
  { type: 'pit', x: 12, z: 9 },
], { dimension: '3d' });

const LABELS_3D = [
  ['Jump pad', -12, -9], ['Boost strip', -6, -9], ['Conveyor', 0, -9],
  ['Teleporter pair', 9, -9], ['Crates', -12, -3], ['Explosive barrels', -6, -3],
  ['Bumper', 0, -3], ['Spinner', 6, -3], ['Mirror wall', 9, -3, 3.9], ['Capture zone', 12, -3],
  ['Switch + gate', -11.5, 3], ['Plate + gate', -5.5, 3],
  ['Moving block', 0.3, 3], ['Glass panel', 6, 3], ['Pickup pedestal', 12, 3],
  ['Ice', -12, 9], ['Mud', -6, 9], ['Water', 0, 9], ['Spike strip', 6, 9], ['Pit', 12, 9],
];

/**
 * Create the 3D showcase half.
 * @param {object} deps - {three, scene, camera, renderer3d, r2, canvas2d,
 *   keys, setFeed, makeCtx, describeEvent, startTick}.
 * @returns {{stepOnce: Function, render: Function, fire: Function,
 *   flushEvents: Function, ensureBuilt: Function, ctx: object}} The half.
 */
export function createShowcase3d(deps) {
  const {
    three, scene, camera, renderer3d, r2, canvas2d, keys, setFeed,
    makeCtx, describeEvent, startTick,
  } = deps;
  const ctx3 = makeCtx();
  ctx3.tick = startTick || 0;
  const body3d = {
    id: 'tester',
    pos: { x: 3.2, y: 0, z: 8.2 },
    vel: { x: 0, y: 0, z: 0 },
    radius: 0.4,
    grounded: true,
  };
  const shells3d = [];
  let shellSeq3d = 0;
  let facing3d = { x: 0.29, z: 0.96 };
  let built = false;
  let props3dKit = null;
  let avatarKit = null;
  let testerShadow = null;
  let groundY3d = 0;
  let nextBoomAt3d = 4.5;
  const basis3d = { fx: 0, fz: -1, rx: 1, rz: 0 };

  /**
   * Build the 3D floor, props and tester avatar (once).
   * @returns {void}
   */
  function ensureBuilt() {
    if (built) {
      return;
    }
    built = true;
    const addSlab = (w, h, d, token, x, y, z) => {
      const mesh = toonMesh(new three.BoxGeometry(w, h, d), token, { outline: false });
      mesh.position.set(x, y, z);
      scene.add(mesh);
    };
    addSlab(34, 1.2, 34, 'stone', 0, -1.1, 0);
    addSlab(31, 0.5, 31, 'surface2', 0, -0.25, 0);
    props3dKit = createProps3d(props3d);
    scene.add(props3dKit.object);
    avatarKit = createAvatar3d({ player: { slot: 0 } });
    scene.add(avatarKit.object);
    testerShadow = blobShadow(0.75);
    scene.add(testerShadow);
    window.__propsShowcase = {
      scene,
      camera,
      get body() { return body3d; },
      get avatar() { return avatarKit ? avatarKit.object : null; },
    };
  }

  /**
   * Refresh the camera-relative movement basis for the fixed camera.
   * @returns {void}
   */
  function updateBasis3d() {
    const forward = new three.Vector3(0, 0, -1);
    const target = new three.Vector3(0, 0, 0.5);
    forward.subVectors(target, camera.position);
    forward.y = 0;
    forward.normalize();
    basis3d.fx = forward.x;
    basis3d.fz = forward.z;
    basis3d.rx = -forward.z;
    basis3d.rz = forward.x;
  }

  /**
   * Drive the 3D tester: camera-relative WASD, gravity, simple ground
   * support on the floor, crates and moving blocks (the carry itself is
   * in stepProps).
   * @param {number} dt - Tick length.
   * @returns {void}
   */
  function drive3d(dt) {
    const inputX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
      - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const inputY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
      - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let wishX = basis3d.fx * inputY + basis3d.rx * inputX;
    let wishZ = basis3d.fz * inputY + basis3d.rz * inputX;
    const len = Math.hypot(wishX, wishZ);
    if (len > 0) {
      wishX /= len;
      wishZ /= len;
      facing3d = { x: wishX, z: wishZ };
    }
    const surf = surfaceAt(props3d, body3d.pos.x, body3d.pos.z, { dimension: '3d' });
    const speed = 7 * (surf ? surf.speedMul : 1);
    const rate = surf && surf.type === 'ice' ? 2.2 : body3d.grounded ? 9 : 2;
    const blend = Math.min(1, rate * dt);
    body3d.vel.x += (wishX * speed - body3d.vel.x) * blend;
    body3d.vel.z += (wishZ * speed - body3d.vel.z) * blend;
    body3d.vel.y -= 24 * dt;
    body3d.pos.x += body3d.vel.x * dt;
    body3d.pos.y += body3d.vel.y * dt;
    body3d.pos.z += body3d.vel.z * dt;
    groundY3d = 0;
    for (const prop of props3d) {
      if (prop.type !== 'movingBlock' && prop.type !== 'crate') continue;
      if (prop.hidden) continue;
      const top = prop.y + prop.h;
      if (pointInProp(prop, body3d.pos.x, body3d.pos.z, true, 0.1)
        && body3d.pos.y >= top - 0.7 && body3d.pos.y <= top + 0.7) {
        groundY3d = Math.max(groundY3d, top);
      }
    }
    if (body3d.pos.y <= groundY3d && body3d.vel.y <= 0) {
      body3d.pos.y = groundY3d;
      body3d.vel.y = 0;
      body3d.grounded = true;
    } else {
      body3d.grounded = body3d.pos.y <= groundY3d + 0.01;
    }
    body3d.pos.x = Math.max(-14.5, Math.min(14.5, body3d.pos.x));
    body3d.pos.z = Math.max(-14.5, Math.min(14.5, body3d.pos.z));
  }

  /**
   * Fire a 3D test shell along the facing.
   * @returns {void}
   */
  function fire() {
    if (shells3d.length > 14) return;
    shellSeq3d += 1;
    shells3d.push({
      id: `shell${shellSeq3d}`,
      pos: {
        x: body3d.pos.x + facing3d.x * 0.9,
        y: body3d.pos.y + 1,
        z: body3d.pos.z + facing3d.z * 0.9,
      },
      vel: { x: facing3d.x * 16, y: 0, z: facing3d.z * 16 },
      radius: 0.18,
      projectile: true,
      age: 0,
    });
  }

  /**
   * One 3D sim tick.
   * @returns {void}
   */
  function stepOnce() {
    ctx3.time = ctx3.tick * DT;
    drive3d(DT);
    for (let i = shells3d.length - 1; i >= 0; i--) {
      const shell = shells3d[i];
      shell.age += DT;
      shell.pos.x += shell.vel.x * DT;
      shell.pos.y += shell.vel.y * DT;
      shell.pos.z += shell.vel.z * DT;
      if (shell.age > 4 || shell.pos.y < 0.05
        || Math.abs(shell.pos.x) > 15 || Math.abs(shell.pos.z) > 15) {
        shells3d.splice(i, 1);
      }
    }
    const barrel = props3d.find((p) => p.id === 'barrelA');
    if (ctx3.time >= nextBoomAt3d && barrel && !barrel.hidden && !barrel.fusing) {
      damageProp(props3d, ctx3, 'barrelA', 1, { kind: 'hit' });
      nextBoomAt3d = ctx3.time + 8;
    }
    stepProps(props3d, ctx3, [body3d, ...shells3d], { dimension: '3d' });
    const pedestal = props3d.find((p) => p.id === 'pedestal1');
    if (pedestal && pedestal.ready
      && Math.hypot(body3d.pos.x - pedestal.x, body3d.pos.z - pedestal.z) < 1.2) {
      takePedestal(props3d, ctx3, pedestal, { bodyId: 'tester' });
    }
    ctx3.tick += 1;
  }

  /**
   * Drain queued events: sound and the HUD feed line.
   * @returns {void}
   */
  function flushEvents() {
    const queued = ctx3.queue.splice(0, ctx3.queue.length);
    for (const event of queued) {
      const sound = propSoundForEvent(event);
      if (sound) {
        try {
          sfx.play(sound);
        } catch {
          // Sound is decoration; never break the showcase over it.
        }
      }
      setFeed(describeEvent(event));
    }
  }

  /**
   * Draw the station labels over the 3D view (projected to logical coords),
   * each on the ground just south (below on screen) of its prop.
   * @param {object} [labelTarget] - {r, canvas} overlay to draw on;
   *   defaults to the main 2D overlay (split mode passes its own canvas).
   * @returns {void}
   */
  function drawLabels3d(labelTarget) {
    const targetR = (labelTarget && labelTarget.r) || r2;
    const targetCanvas = (labelTarget && labelTarget.canvas) || canvas2d;
    const ctx = targetR.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    const scale = Math.min(targetCanvas.width / targetR.width, targetCanvas.height / targetR.height);
    const offsetX = (targetCanvas.width - targetR.width * scale) / 2;
    const offsetY = (targetCanvas.height - targetR.height * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    ctx.beginPath();
    ctx.rect(0, 0, targetR.width, targetR.height);
    ctx.clip();
    const v = new three.Vector3();
    for (const [text, lx, lz, dz] of LABELS_3D) {
      v.set(lx, 0.5, lz + (dz === undefined ? 2.4 : dz)).project(camera);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * targetR.width;
      const sy = (-v.y * 0.5 + 0.5) * targetR.height;
      targetR.text(text, sx, sy, { size: 24, align: 'center', color: palette.text });
    }
    ctx.restore();
  }

  /**
   * Draw the 3D showcase.
   * @param {number} frameDt - Real frame seconds (for builder easing).
   * @param {object} [labelTarget] - Overlay for labels (split mode).
   * @returns {void}
   */
  function render(frameDt, labelTarget) {
    ensureBuilt();
    if (labelTarget) {
      // Split view: pull back and widen so the narrow half still frames
      // the whole arena instead of cropping its sides.
      camera.position.set(0, 27, 24);
      camera.fov = 66;
    } else {
      camera.position.set(0, 19, 16.5);
      camera.fov = 55;
    }
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0.5);
    updateBasis3d();
    props3dKit.update(props3d, ctx3.time, frameDt || DT);
    avatarKit.object.position.copy(body3d.pos);
    avatarKit.object.rotation.y = Math.atan2(facing3d.x, facing3d.z);
    avatarKit.update({
      time: ctx3.time,
      look: { x: facing3d.x, y: 0 },
      squash: body3d.grounded ? 0 : Math.max(-0.4, Math.min(0.3, -body3d.vel.y * 0.02)),
    });
    testerShadow.position.set(body3d.pos.x, groundY3d + 0.03, body3d.pos.z);
    renderer3d.render();
    drawLabels3d(labelTarget);
  }

  return { stepOnce, render, fire, flushEvents, ensureBuilt, ctx: ctx3 };
}

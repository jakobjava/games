import { clamp } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';

const TRACER_COUNT = 96;
const BURST_COUNT = 150;
const RING_COUNT = 10;
const UP = { x: 0, y: 1, z: 0 };

/**
 * Build the shared star geometry used by knockout bursts.
 * @param {object} three - The three.js namespace.
 * @returns {object} The star geometry.
 */
function starGeometry(three) {
  const shape = new three.Shape();
  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 === 0 ? 0.5 : 0.21;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const geometry = new three.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  geometry.translate(0, 0, -0.06);
  return geometry;
}

/**
 * Create the pooled 3D effects: travelling bolt tracers, burst particles
 * (spheres and stars) and expanding ground rings. Everything is allocated
 * once up front, so spawning effects never allocates per frame.
 * @param {object} three - The three.js namespace.
 * @param {object} scene - The scene to add the effects group to.
 * @returns {object} The effects kit.
 */
export function createEffects(three, scene) {
  const group = new three.Group();
  group.name = 'blaster-effects';
  scene.add(group);
  const rng = createRng('blaster-effects');
  const disposables = [];

  const sphereGeometry = new three.SphereGeometry(1, 10, 8);
  const starGeo = starGeometry(three);
  disposables.push(sphereGeometry, starGeo);
  const scratchA = new three.Vector3();
  const scratchB = new three.Vector3();
  const scratchDir = new three.Vector3();
  const upVector = new three.Vector3(UP.x, UP.y, UP.z);

  const tracers = [];
  const tracerGeometry = new three.CylinderGeometry(1, 1, 1, 8, 1, true);
  disposables.push(tracerGeometry);
  for (let index = 0; index < TRACER_COUNT; index += 1) {
    const material = new three.MeshBasicMaterial({
      color: toThreeColor('accent'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(material);
    const mesh = new three.Mesh(tracerGeometry, material);
    mesh.name = 'tracer';
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    group.add(mesh);
    tracers.push({
      mesh,
      material,
      active: false,
      age: 0,
      duration: 0.08,
      from: new three.Vector3(),
      to: new three.Vector3(),
      distance: 1,
      tailLength: 2,
    });
  }
  let tracerCursor = 0;

  const bursts = [];
  for (let index = 0; index < BURST_COUNT; index += 1) {
    const material = new three.MeshBasicMaterial({
      color: toThreeColor('accent'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(material);
    const mesh = new three.Mesh(sphereGeometry, material);
    mesh.name = 'burst-particle';
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    group.add(mesh);
    bursts.push({
      mesh,
      material,
      active: false,
      age: 0,
      life: 0.5,
      size: 0.1,
      gravity: 0,
      spinSpeed: 0,
      velocity: new three.Vector3(),
    });
  }
  let burstCursor = 0;

  const rings = [];
  const ringGeometry = new three.RingGeometry(0.82, 1, 40);
  disposables.push(ringGeometry);
  for (let index = 0; index < RING_COUNT; index += 1) {
    const material = new three.MeshBasicMaterial({
      color: toThreeColor('accent'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: three.DoubleSide,
    });
    disposables.push(material);
    const mesh = new three.Mesh(ringGeometry, material);
    mesh.name = 'effect-ring';
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    group.add(mesh);
    rings.push({ mesh, material, active: false, age: 0, duration: 0.5, maxRadius: 2.5 });
  }
  let ringCursor = 0;

  /**
   * Spawn one travelling bolt from the muzzle to the hit point.
   * @param {object} from - Start point {x, y, z}.
   * @param {object} to - End point {x, y, z}.
   * @param {string} colorHex - Shooter color.
   * @returns {void}
   */
  function spawnTracer(from, to, colorHex) {
    if (!from || !to) {
      return;
    }
    const item = tracers[tracerCursor];
    tracerCursor = (tracerCursor + 1) % tracers.length;
    item.from.set(from.x || 0, from.y || 0, from.z || 0);
    item.to.set(to.x || 0, to.y || 0, to.z || 0);
    item.distance = Math.max(0.1, item.from.distanceTo(item.to));
    item.duration = clamp(item.distance / 240, 0.045, 0.16);
    item.tailLength = Math.min(3.2, item.distance * 0.35 + 0.8);
    item.age = 0;
    item.active = true;
    item.material.color = toThreeColor(colorHex);
    item.material.opacity = 0.95;
    item.mesh.visible = true;
  }

  /**
   * Spawn a burst of small spheres or stars flying outward.
   * @param {number} x - Burst centre x.
   * @param {number} y - Burst centre y.
   * @param {number} z - Burst centre z.
   * @param {object} opts - Color, count, speed, life, size, shape, gravity, upward bias.
   * @returns {void}
   */
  function spawnBurst(x, y, z, opts = {}) {
    const count = Math.max(1, Math.round(opts.count || 8));
    const color = opts.color || 'accent';
    const shape = opts.shape === 'star' ? starGeo : sphereGeometry;
    for (let particleIndex = 0; particleIndex < count; particleIndex += 1) {
      const item = bursts[burstCursor];
      burstCursor = (burstCursor + 1) % bursts.length;
      const cosZ = rng.range(-1, 1);
      const angle = rng.range(0, Math.PI * 2);
      const ring = Math.sqrt(Math.max(0, 1 - cosZ * cosZ));
      const speed = rng.range(opts.speed?.[0] ?? 1.2, opts.speed?.[1] ?? 3);
      item.velocity.set(
        Math.cos(angle) * ring * speed,
        cosZ * speed + (opts.up || 0),
        Math.sin(angle) * ring * speed,
      );
      item.mesh.geometry = shape;
      item.mesh.position.set(x, y, z);
      item.mesh.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
      item.material.color = toThreeColor(color);
      item.material.opacity = 0.95;
      item.active = true;
      item.age = 0;
      item.life = rng.range(opts.life?.[0] ?? 0.35, opts.life?.[1] ?? 0.7);
      item.size = rng.range(opts.size?.[0] ?? 0.06, opts.size?.[1] ?? 0.12);
      item.gravity = opts.gravity ?? 2.5;
      item.spinSpeed = rng.range(-6, 6);
      item.mesh.visible = true;
    }
  }

  /**
   * Spawn an expanding flat ring on the ground.
   * @param {number} x - Ring centre x.
   * @param {number} y - Ring height.
   * @param {number} z - Ring centre z.
   * @param {string} colorHex - Ring color.
   * @param {number} [maxRadius] - Final radius.
   * @returns {void}
   */
  function spawnRing(x, y, z, colorHex, maxRadius) {
    const item = rings[ringCursor];
    ringCursor = (ringCursor + 1) % rings.length;
    item.mesh.position.set(x, y + 0.06, z);
    item.material.color = toThreeColor(colorHex);
    item.material.opacity = 0.85;
    item.active = true;
    item.age = 0;
    item.duration = 0.5;
    item.maxRadius = maxRadius || 2.5;
    item.mesh.visible = true;
  }

  /**
   * Advance every pooled effect by dt seconds.
   * @param {number} dt - Frame time in seconds.
   * @returns {void}
   */
  function update(dt) {
    const step = clamp(dt, 0, 0.05);
    if (step <= 0) {
      return;
    }
    for (const item of tracers) {
      if (!item.active) continue;
      item.age += step;
      const frac = item.age / item.duration;
      if (frac >= 1) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }
      const headFrac = frac;
      scratchA.lerpVectors(item.from, item.to, headFrac);
      const tailFrac = Math.max(0, headFrac - item.tailLength / item.distance);
      scratchB.lerpVectors(item.from, item.to, tailFrac);
      scratchDir.subVectors(scratchA, scratchB);
      const segmentLength = Math.max(0.05, scratchDir.length());
      scratchDir.normalize();
      item.mesh.quaternion.setFromUnitVectors(upVector, scratchDir);
      item.mesh.position.copy(scratchA).add(scratchB).multiplyScalar(0.5);
      const radius = 0.035 * (1 - frac * 0.35);
      item.mesh.scale.set(radius, segmentLength, radius);
      item.material.opacity = Math.sin(Math.min(1, frac) * Math.PI) * 0.95;
    }
    for (const item of bursts) {
      if (!item.active) continue;
      item.age += step;
      const frac = item.age / item.life;
      if (frac >= 1) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }
      item.velocity.y -= item.gravity * step;
      const drag = Math.exp(-2.2 * step);
      item.velocity.multiplyScalar(drag);
      item.mesh.position.addScaledVector(item.velocity, step);
      item.mesh.rotation.x += item.spinSpeed * step;
      item.mesh.rotation.z += item.spinSpeed * 0.7 * step;
      const popIn = Math.min(1, item.age / 0.05);
      const scaleValue = item.size * popIn * (1 - frac * 0.45);
      item.mesh.scale.setScalar(Math.max(0.001, scaleValue));
      item.material.opacity = (1 - frac) * 0.95;
    }
    for (const item of rings) {
      if (!item.active) continue;
      item.age += step;
      const frac = item.age / item.duration;
      if (frac >= 1) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }
      const radius = 0.3 + (item.maxRadius - 0.3) * frac;
      item.mesh.scale.set(radius, radius, radius);
      item.material.opacity = (1 - frac) * 0.85;
    }
  }

  /**
   * Remove the effects group and release pooled resources.
   * @returns {void}
   */
  function dispose() {
    if (group.parent) {
      group.parent.remove(group);
    }
    for (const item of disposables) {
      item.dispose();
    }
  }

  return { group, spawnTracer, spawnBurst, spawnRing, update, dispose };
}

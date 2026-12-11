import { clamp } from '../../../src/engine/math.js';
import { createRng } from '../../../src/engine/rng.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';

// Pooled 3D effects in world space: burst particles (spheres and stars)
// and expanding ground rings. Everything is allocated once up front, so
// spawning effects during play never allocates per frame.

const BURST_COUNT = 130;
const RING_COUNT = 12;

/**
 * Build the shared star geometry used by celebration bursts.
 * @param {object} three - The three.js namespace.
 * @returns {object} The star geometry.
 */
function starGeometry(three) {
  const shape = new three.Shape();
  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 === 0 ? 0.5 : 0.21;
    shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  shape.closePath();
  const geometry = new three.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  geometry.translate(0, 0, -0.06);
  return geometry;
}

/**
 * Create the pooled marble effects.
 * @param {object} three - The three.js namespace.
 * @param {object} scene - The scene to add the effects group to.
 * @returns {object} The effects kit {group, spawnBurst, spawnRing, update, dispose}.
 */
export function createEffects(three, scene) {
  const group = new three.Group();
  group.name = 'marble-effects';
  scene.add(group);
  const rng = createRng('marble-effects');
  const disposables = [];

  const sphereGeometry = new three.SphereGeometry(1, 10, 8);
  const starGeo = starGeometry(three);
  disposables.push(sphereGeometry, starGeo);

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
  const ringGeometry = new three.RingGeometry(0.8, 1, 40);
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
   * Spawn a burst of small spheres or stars flying outward.
   * @param {number} x - Burst centre x.
   * @param {number} y - Burst centre y.
   * @param {number} z - Burst centre z.
   * @param {object} [opts] - Colour, count, speed, life, size, shape, gravity, upward bias.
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
      const ringR = Math.sqrt(Math.max(0, 1 - cosZ * cosZ));
      const speed = rng.range(opts.speed?.[0] ?? 1.2, opts.speed?.[1] ?? 3);
      item.velocity.set(
        Math.cos(angle) * ringR * speed,
        cosZ * speed + (opts.up || 0),
        Math.sin(angle) * ringR * speed,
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
   * @param {string} colorToken - Ring colour token or hex.
   * @param {number} [maxRadius] - Final radius.
   * @returns {void}
   */
  function spawnRing(x, y, z, colorToken, maxRadius) {
    const item = rings[ringCursor];
    ringCursor = (ringCursor + 1) % rings.length;
    item.mesh.position.set(x, y + 0.07, z);
    item.material.color = toThreeColor(colorToken);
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
    if (step <= 0) return;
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
      item.velocity.multiplyScalar(Math.exp(-2.2 * step));
      item.mesh.position.addScaledVector(item.velocity, step);
      item.mesh.rotation.x += item.spinSpeed * step;
      item.mesh.rotation.z += item.spinSpeed * 0.7 * step;
      const popIn = Math.min(1, item.age / 0.05);
      item.mesh.scale.setScalar(Math.max(0.001, item.size * popIn * (1 - frac * 0.45)));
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
    if (group.parent) group.parent.remove(group);
    for (const item of disposables) item.dispose();
  }

  return { group, spawnBurst, spawnRing, update, dispose };
}

// Everything edible: instanced models (one pool per model and variant),
// with items leaning over an edge, tipping into the hole that ate them,
// and popping up again when they grow back. All of it is derived from the
// snapshot's eaten flags, so nothing about single bites needs the network.
import { clamp, ease } from '../../../src/engine/math.js';
import { SCENERY } from '../../../src/props/scenery.js';
import { createProps } from '../../../src/props/index.js';
import { createProp3d, sceneryGeometry, sceneryOutlineGeometry } from '../../../src/gfx3d/props/index.js';
import { toThreeColor, toonMaterial } from '../../../src/gfx3d/index.js';
import { itemPosition } from '../town.js';
import { unpackBits } from '../bits.js';
import { cutMaterial, outlineCutMaterial } from './cut.js';

const GROW_SECONDS = 0.45;

/**
 * Create the item renderer for a town.
 * @param {object} three - three.js.
 * @param {object} scene - The scene.
 * @param {object} town - From buildTown().
 * @param {object} uniforms - Hole uniforms.
 * @returns {object} update(view, info) and dispose().
 */
export function createItems(three, scene, town, uniforms) {
  const group = new three.Group();
  group.name = 'bottomless-items';
  scene.add(group);

  const toon = () => {
    const material = toonMaterial('text').clone();
    material.color.set(1, 1, 1);
    material.vertexColors = true;
    return material;
  };
  const solid = toon();
  const seeThrough = cutMaterial(toon(), uniforms, 'building');
  const ink = toThreeColor('ink');
  const lines = {
    thin: outlineCutMaterial(three, uniforms, ink, 2.6, false),
    thick: outlineCutMaterial(three, uniforms, ink, 3.6, false),
    cut: outlineCutMaterial(three, uniforms, ink, 3.6, true),
  };

  // Count how many of each model and variant exist to size the pools.
  const pools = new Map();
  const barrels = new Map();
  for (const item of town.items) {
    if (item.type === 'barrel') {
      const kit = createProp3d(createProps([{ type: 'barrel', x: 0, z: 0 }], { dimension: '3d' })[0]);
      group.add(kit.object);
      barrels.set(item.i, kit);
      continue;
    }
    const key = `${item.type}:${item.variant}`;
    if (!pools.has(key)) pools.set(key, { type: item.type, variant: item.variant, total: 0, size: item.size });
    pools.get(key).total += 1;
  }
  for (const pool of pools.values()) {
    pool.mesh = new three.InstancedMesh(sceneryGeometry(pool.type, pool.variant), solid, pool.total);
    pool.rim = new three.InstancedMesh(sceneryOutlineGeometry(pool.type, pool.variant), lines.thin, pool.total);
    // Both meshes share one buffer, so matrices are written once.
    pool.rim.instanceMatrix = pool.mesh.instanceMatrix;
    pool.mesh.instanceMatrix.setUsage(three.DynamicDrawUsage);
    pool.mesh.frustumCulled = false;
    pool.rim.frustumCulled = false;
    group.add(pool.mesh, pool.rim);
  }

  // Soft ground shadows, cut open by the holes like the ground itself.
  const shadowMaterial = cutMaterial(new three.MeshBasicMaterial({
    color: ink, transparent: true, opacity: 0.2, depthWrite: false,
  }), uniforms, 'ground');
  const shadowGeometry = new three.CircleGeometry(1, 18).rotateX(-Math.PI / 2);
  const shadows = new three.InstancedMesh(shadowGeometry, shadowMaterial, town.items.length);
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  group.add(shadows);

  const count = town.items.length;
  const flags = new Uint8Array(count);
  const next = new Uint8Array(count);
  const grown = new Float32Array(count).fill(-9);
  const falls = new Map();
  let first = true;

  const position = new three.Vector3();
  const scale = new three.Vector3();
  const turn = new three.Quaternion();
  const lean = new three.Quaternion();
  const axis = new three.Vector3();
  const matrix = new three.Matrix4();
  const up = new three.Vector3(0, 1, 0);

  /**
   * Start the fall of an item that was just eaten.
   * @param {object} item - The town item.
   * @param {object} view - The snapshot.
   * @param {object} info - time and simTime.
   * @returns {?{item: object, hole: object}} What was eaten by whom, if known.
   */
  function startFall(item, view, info) {
    const place = itemPosition(item, info.simTime);
    let eater = null;
    let best = Infinity;
    for (const hole of view.holes) {
      if (hole.out > 0) continue;
      const d = Math.hypot(place.x - hole.x, place.y - hole.y) - hole.r;
      if (d < best) {
        best = d;
        eater = hole;
      }
    }
    if (!eater || best > 3) return null;
    falls.set(item.i, {
      item,
      id: eater.id,
      hx: eater.x,
      hy: eater.y,
      hr: eater.r,
      ox: place.x - eater.x,
      oy: place.y - eater.y,
      a: place.a,
      start: info.time,
      length: 0.42 + Math.min(0.75, item.size * 0.085),
      roll: ((item.i * 37) % 11) / 11 - 0.5,
    });
    return { item, hole: eater };
  }

  /**
   * Write one instance.
   * @param {object} item - The town item.
   * @param {number} x - World x.
   * @param {number} y - World height.
   * @param {number} z - World z.
   * @param {number} a - Heading.
   * @param {number} size - Scale.
   * @returns {void}
   */
  function write(item, x, y, z, a, size) {
    position.set(x, y, z);
    turn.setFromAxisAngle(up, a).premultiply(lean);
    if (item.type === 'barrel') {
      const { object } = barrels.get(item.i);
      object.visible = true;
      object.position.copy(position);
      object.quaternion.copy(turn);
      object.scale.setScalar(Math.max(0.001, size));
      return;
    }
    const pool = pools.get(`${item.type}:${item.variant}`);
    scale.setScalar(Math.max(0.001, size));
    matrix.compose(position, turn, scale);
    matrix.toArray(pool.mesh.instanceMatrix.array, pool.used * 16);
    pool.used += 1;
  }

  return {
    /**
     * Update every item for this frame.
     * @param {object} view - The snapshot.
     * @param {object} info - time, simTime, x, y (camera target), range,
     *   mySize (what the local hole can eat), lineScale and viewport (width, height).
     * @returns {Array<object>} Bites since the last frame ({item, hole}).
     */
    update(view, info) {
      const bites = [];
      unpackBits(view.eaten, next);
      for (let index = 0; index < count; index += 1) {
        if (next[index] === flags[index]) continue;
        flags[index] = next[index];
        if (first) continue;
        if (next[index]) {
          const bite = startFall(town.items[index], view, info);
          if (bite) bites.push(bite);
        } else {
          grown[index] = info.time;
          falls.delete(index);
        }
      }
      first = false;

      for (const pool of pools.values()) {
        pool.used = 0;
        // Only buildings the local hole cannot eat turn see-through.
        const big = pool.size > info.mySize && SCENERY[pool.type].h > 2;
        pool.mesh.material = big ? seeThrough : solid;
        pool.rim.material = big ? lines.cut : (pool.size >= 5 ? lines.thick : lines.thin);
      }
      for (const kit of barrels.values()) kit.object.visible = false;
      let shadowCount = 0;

      for (let index = 0; index < count; index += 1) {
        if (flags[index]) continue;
        const item = town.items[index];
        const place = itemPosition(item, info.simTime);
        if (Math.abs(place.x - info.x) > info.range + item.r
          || place.y - info.y > info.range * 0.75 + item.r
          || info.y - place.y > info.range + item.r) continue;
        lean.identity();
        let sink = 0;
        for (const hole of view.holes) {
          if (hole.out > 0) continue;
          const [dx, dy] = [hole.x - place.x, hole.y - place.y];
          const d = Math.hypot(dx, dy);
          const over = (hole.r + item.r * 0.7 - d) / (item.r * 1.4);
          if (over <= 0 || d < 0.01) continue;
          // Food leans in; what is too big only trembles.
          const fits = item.size <= hole.z;
          const amount = fits ? Math.min(0.5, over * 0.55)
            : Math.min(0.045, over * 0.05) + Math.sin(info.time * 34 + index) * 0.008;
          axis.set(dy / d, 0, -dx / d);
          lean.setFromAxisAngle(axis, amount);
          if (fits) sink = Math.min(0.3, over * 0.25) * item.r;
        }
        const age = info.time - grown[index];
        const size = age < GROW_SECONDS ? ease.outBack(clamp(age / GROW_SECONDS, 0, 1)) : 1;
        // Animals waddle, everything else on a path just rolls along.
        const hop = item.type === 'duck' || item.type === 'sheep' ? Math.abs(Math.sin(info.time * 7 + index)) * 0.07 : 0;
        write(item, place.x, hop - sink, place.y, place.a, size);
        const spread = item.r * 1.12 * Math.min(1, size);
        matrix.makeScale(spread, 1, spread).setPosition(place.x + item.r * 0.12, 0.075, place.y + item.r * 0.06);
        matrix.toArray(shadows.instanceMatrix.array, shadowCount * 16);
        shadowCount += 1;
      }

      for (const [index, fall] of falls) {
        const k = (info.time - fall.start) / fall.length;
        if (k >= 1) {
          falls.delete(index);
          continue;
        }
        const hole = view.holes.find((entry) => entry.id === fall.id);
        if (hole && !(hole.out > 0)) {
          fall.hx = hole.x;
          fall.hy = hole.y;
          fall.hr = hole.r;
        }
        const { item } = fall;
        const height = SCENERY[item.type]?.h ?? 1.1;
        const d = Math.hypot(fall.ox, fall.oy) || 0.001;
        const room = Math.max(0, fall.hr - item.r * 0.85);
        const pull = Math.min(d, room + Math.max(0, d - room) * Math.max(0, 1 - k * 3)) * (1 - k * 0.45);
        const [ux, uy] = [fall.ox / d, fall.oy / d];
        // Tip toward the middle first, then drop faster and faster.
        const tip = (item.size >= 8 ? 0.38 : 1.25) * ease.outCubic(clamp(k * 1.25, 0, 1)) + k * k * 0.5;
        axis.set(-uy, 0, ux).normalize();
        lean.setFromAxisAngle(axis, tip);
        const drop = (fall.hr * 1.5 + height * 1.05) * k ** 2.3 + item.r * 0.35 * k;
        const shake = item.size >= 7 ? Math.sin(info.time * 46) * 0.07 * (1 - k) : 0;
        write(item, fall.hx + ux * pull + shake, -drop, fall.hy + uy * pull,
          fall.a + fall.roll * k * 2.4, 1 - k * 0.22);
      }

      for (const pool of pools.values()) {
        pool.mesh.count = pool.used;
        pool.rim.count = pool.used;
        pool.mesh.visible = pool.used > 0;
        pool.rim.visible = pool.used > 0;
        pool.mesh.instanceMatrix.needsUpdate = true;
      }
      shadows.count = shadowCount;
      shadows.instanceMatrix.needsUpdate = true;
      for (const material of Object.values(lines)) {
        material.uniforms.uViewport.value.set(info.viewport[0], info.viewport[1]);
        // Slimmer ink when zoomed out, so small things do not turn black.
        material.uniforms.uWidth.value = (material === lines.thin ? 2.6 : 3.6) * info.lineScale;
      }
      return bites;
    },

    /**
     * Free everything this renderer owns.
     * @returns {void}
     */
    dispose() {
      scene.remove(group);
      for (const pool of pools.values()) {
        pool.mesh.geometry.dispose();
        pool.rim.geometry.dispose();
        pool.mesh.dispose();
        pool.rim.dispose();
      }
      for (const kit of barrels.values()) kit.dispose();
      shadows.dispose();
      shadowGeometry.dispose();
      for (const material of [solid, seeThrough, shadowMaterial, ...Object.values(lines)]) material.dispose();
    },
  };
}

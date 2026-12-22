// 3D scenery: turns the shared model faces (src/gfx/scenery/) into one
// vertex-colored geometry per model, plus a hull geometry for the ink
// outline. Games that show hundreds of objects instance these geometries;
// buildScenery3d wraps one of them as an ordinary prop.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { sceneryMesh, sceneryVariants } from '../../gfx/scenery/index.js';
import { toThreeColor, toonMaterial } from '../toon.js';
import { outline } from '../outlines.js';
import { addShadow, propGroup, syncGroup } from './helpers3d.js';

let sharedMaterial = null;

/**
 * Triangulate faces (fans, all faces are convex) into a buffer geometry.
 * @param {Array<object>} faces - Faces from sceneryMesh().
 * @param {boolean} colored - Whether to write vertex colors.
 * @returns {THREE.BufferGeometry} The geometry.
 */
function geometryFrom(faces, colored) {
  const positions = [];
  const normals = [];
  const colors = [];
  const rgb = new Map();
  for (const face of faces) {
    if (colored && !rgb.has(face.color)) {
      rgb.set(face.color, toThreeColor(face.color).toArray());
    }
    for (let i = 1; i < face.pts.length - 1; i += 1) {
      for (const corner of [0, i, i + 1]) {
        positions.push(...face.pts[corner]);
        normals.push(...face.normals[corner]);
        if (colored) colors.push(...rgb.get(face.color));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (colored) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/**
 * The vertex-colored geometry of a scenery model. The caller owns it.
 * @param {string} model - Scenery model name.
 * @param {number} [variant] - Variant index.
 * @returns {THREE.BufferGeometry} The geometry, standing on y = 0.
 */
export function sceneryGeometry(model, variant = 0) {
  return geometryFrom(sceneryMesh(model, variant), true);
}

/**
 * The outline hull of a model: only the main parts (no windows or trim),
 * with corner normals averaged per part so the ink rim closes at corners.
 * @param {string} model - Scenery model name.
 * @param {number} [variant] - Variant index.
 * @returns {THREE.BufferGeometry} The geometry. The caller owns it.
 */
export function sceneryOutlineGeometry(model, variant = 0) {
  const faces = sceneryMesh(model, variant).filter((face) => !face.detail);
  const sums = new Map();
  const keyOf = (face, point) => `${face.part}:${point.map((v) => v.toFixed(3)).join(',')}`;
  for (const face of faces) {
    for (const point of face.pts) {
      const key = keyOf(face, point);
      const sum = sums.get(key) || [0, 0, 0];
      sums.set(key, sum.map((value, axis) => value + face.flat[axis]));
    }
  }
  return geometryFrom(faces.map((face) => ({
    ...face,
    normals: face.pts.map((point) => {
      const sum = sums.get(keyOf(face, point));
      const len = Math.hypot(...sum) || 1;
      return sum.map((value) => value / len);
    }),
  })), false);
}

/**
 * The shared vertex-color toon material of single scenery props.
 * @returns {THREE.MeshToonMaterial} The material.
 */
function sceneryMaterial() {
  if (!sharedMaterial) {
    sharedMaterial = toonMaterial('text').clone();
    sharedMaterial.color.set(1, 1, 1);
    sharedMaterial.vertexColors = true;
  }
  return sharedMaterial;
}

/**
 * Build a scenery prop.
 * @param {object} prop - The prop: model, variant, r, position.
 * @returns {{object: THREE.Group, update: Function}} The builder kit.
 */
export function buildScenery3d(prop) {
  const group = propGroup(prop);
  const variant = (prop.variant || 0) % sceneryVariants(prop.model);
  const mesh = new THREE.Mesh(sceneryGeometry(prop.model, variant), sceneryMaterial());
  const hull = new THREE.Mesh(sceneryOutlineGeometry(prop.model, variant));
  const rim = outline(hull, 4);
  rim.removeFromParent();
  mesh.add(rim);
  group.add(mesh);
  addShadow(group, prop.r * 1.15);
  return {
    object: group,
    update(state) {
      syncGroup(group, state);
      group.visible = !state.hidden;
    },
  };
}

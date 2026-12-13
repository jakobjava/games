import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette, shade } from '../gfx/palette.js';
import { toonMesh } from './helpers.js';

// 3D hats and worn accessories for the shared 3D avatar, matching the 2D
// outfits in src/gfx/avatar-clothes.js: chunky toon shapes with ink
// outlines in palette colours, sized for a 1.6-unit tall body whose head
// top is at y=1.6. Glasses, blush and the mustache need no meshes here:
// they are ink and colour marks that the face decal painter already
// copies from the 2D avatar, so only the bow tie and scarf (which wrap
// or hang off the body) are built as geometry.
const outline = { outline: 3 };

/**
 * Track the geometries a built outfit created, so dispose() releases
 * exactly its own (materials are shared caches and stay alive).
 * @param {THREE.Group} group - The outfit group to collect from.
 * @returns {THREE.BufferGeometry[]} The geometries used under the group.
 */
function geometriesOf(group) {
  const geometries = [];
  group.traverse((object) => {
    if (object.isMesh && object.geometry) geometries.push(object.geometry);
  });
  return geometries;
}

/**
 * Make a small toon mesh and add it to a group.
 * @param {THREE.Group} group - The parent group.
 * @param {THREE.BufferGeometry} geometry - The mesh geometry.
 * @param {string} color - A palette token or derived hex colour.
 * @param {Array<number>} position - The [x, y, z] position.
 * @returns {THREE.Mesh} The mesh.
 */
function addMesh(group, geometry, color, position) {
  const mesh = toonMesh(geometry, color, outline);
  mesh.position.set(position[0], position[1], position[2]);
  group.add(mesh);
  return mesh;
}

/**
 * Build the 3D hat for an outfit id ('none' builds an empty group).
 * @param {string} hat - The hat id from the look.
 * @returns {{group: THREE.Group, dispose: Function}} The hat group (add
 *   it to the avatar's squash group) and its geometry cleanup.
 */
export function createHat3d(hat) {
  const group = new THREE.Group();
  group.name = `hat-${hat || 'none'}`;
  switch (hat) {
    case 'wizard': {
      group.position.set(0, 1.5, 0);
      group.rotation.z = 0.13;
      addMesh(group, new THREE.CylinderGeometry(0.56, 0.6, 0.07, 28), palette.text, [0, 0.02, 0]);
      addMesh(group, new THREE.CylinderGeometry(0.42, 0.46, 0.13, 24), palette.accent, [0.02, 0.12, 0]);
      const cone = addMesh(group, new THREE.ConeGeometry(0.4, 1.05, 28), palette.text, [0.1, 0.68, 0]);
      cone.rotation.z = 0.26;
      break;
    }
    case 'cap': {
      const dome = addMesh(
        group,
        new THREE.SphereGeometry(0.47, 28, 14, 0, Math.PI * 2, 0, 1.35),
        palette.danger,
        [0, 1.4, 0],
      );
      dome.scale.set(1, 0.8, 1);
      const brim = addMesh(
        group,
        new THREE.CylinderGeometry(0.36, 0.38, 0.05, 22),
        shade(palette.danger, 0.2),
        [0, 1.42, 0.36],
      );
      brim.scale.set(1.15, 1, 0.85);
      break;
    }
    case 'crown': {
      const band = addMesh(group, new THREE.CylinderGeometry(0.4, 0.45, 0.3, 10), palette.accent, [0, 1.58, 0]);
      band.rotation.y = Math.PI / 10;
      for (let index = 0; index < 5; index += 1) {
        const angle = (index * Math.PI * 2) / 5;
        addMesh(
          group,
          new THREE.ConeGeometry(0.1, 0.24, 10),
          palette.accent,
          [Math.cos(angle) * 0.37, 1.82, Math.sin(angle) * 0.37],
        );
      }
      break;
    }
    case 'party': {
      const cone = addMesh(group, new THREE.ConeGeometry(0.33, 0.78, 22), palette.p7, [0, 1.84, 0]);
      cone.rotation.z = 0.12;
      addMesh(group, new THREE.SphereGeometry(0.12, 16, 12), palette.text, [-0.05, 2.25, 0]);
      break;
    }
    case 'flower': {
      const flower = new THREE.Group();
      flower.position.set(0.36, 1.58, 0.2);
      flower.rotation.x = -0.45;
      group.add(flower);
      for (let index = 0; index < 5; index += 1) {
        const angle = (index * Math.PI * 2) / 5 - Math.PI / 2;
        const petal = addMesh(
          flower,
          new THREE.SphereGeometry(0.115, 14, 10),
          palette.p7,
          [Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, 0],
        );
        petal.scale.set(1, 1, 0.5);
      }
      addMesh(flower, new THREE.SphereGeometry(0.09, 14, 10), palette.accent, [0, 0, 0.07]);
      break;
    }
    case 'headphones': {
      addMesh(group, new THREE.TorusGeometry(0.56, 0.07, 10, 28, Math.PI), palette.ink, [0, 1.2, 0]);
      for (const side of [-1, 1]) {
        const cup = addMesh(
          group,
          new THREE.CylinderGeometry(0.17, 0.17, 0.16, 18),
          palette.danger,
          [side * 0.56, 1.2, 0],
        );
        cup.rotation.z = Math.PI / 2;
      }
      break;
    }
    case 'propeller': {
      addMesh(group, new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), palette.ink, [0, 1.74, 0]);
      const rotor = addMesh(group, new THREE.BoxGeometry(1.0, 0.05, 0.17), palette.accent, [0, 1.93, 0]);
      rotor.rotation.y = 0.5;
      addMesh(group, new THREE.SphereGeometry(0.095, 14, 10), palette.danger, [0, 1.93, 0]);
      break;
    }
    case 'halo': {
      const ring = addMesh(group, new THREE.TorusGeometry(0.32, 0.045, 10, 28), palette.accent, [0, 1.82, 0]);
      ring.rotation.x = Math.PI / 2;
      break;
    }
    default:
      break;
  }
  const geometries = geometriesOf(group);
  return {
    group,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
    },
  };
}

/**
 * Build the wearable 3D accessory for an outfit id. Glasses, blush and
 * the mustache return an empty group (the face decal paints them);
 * 'none' is empty too.
 * @param {string} accessory - The accessory id from the look.
 * @returns {{group: THREE.Group, dispose: Function}} The group and cleanup.
 */
export function createAccessory3d(accessory) {
  const group = new THREE.Group();
  group.name = `accessory-${accessory || 'none'}`;
  if (accessory === 'bowtie') {
    for (const side of [-1, 1]) {
      const wing = addMesh(
        group,
        new THREE.ConeGeometry(0.12, 0.26, 14),
        palette.accent,
        [side * 0.14, 0.3, 0.5],
      );
      wing.rotation.z = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    addMesh(group, new THREE.SphereGeometry(0.065, 12, 10), shade(palette.accent, 0.25), [0, 0.3, 0.54]);
  } else if (accessory === 'scarf') {
    const band = addMesh(group, new THREE.TorusGeometry(0.5, 0.11, 10, 26), palette.danger, [0, 0.34, 0]);
    band.rotation.x = Math.PI / 2;
    const tail = addMesh(group, new THREE.BoxGeometry(0.2, 0.36, 0.07), shade(palette.danger, 0.2), [0.32, 0.18, 0.42]);
    tail.rotation.x = 0.12;
  }
  const geometries = geometriesOf(group);
  return {
    group,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
    },
  };
}

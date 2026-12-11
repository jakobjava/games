import { shade, tint } from '../../../src/gfx/palette.js';
import { toonMesh } from '../../../src/gfx3d/helpers.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';

// Shared unit geometries for every blaster part. Meshes scale them, so all
// eight players and four blaster kinds share a handful of geometries.
let sharedGeometries = null;

/**
 * Get the shared blaster geometries, creating them on first use.
 * @param {object} three - The three.js namespace from the renderer kit.
 * @returns {{box: object, cylinder: object, sphere: object}} The geometries.
 */
function geometries(three) {
  if (!sharedGeometries) {
    sharedGeometries = {
      box: new three.BoxGeometry(1, 1, 1),
      cylinder: new three.CylinderGeometry(1, 1, 1, 20),
      sphere: new three.SphereGeometry(1, 20, 14),
    };
  }
  return sharedGeometries;
}

/**
 * Release the shared blaster geometries. Called at teardown; the next match
 * recreates them on demand.
 * @returns {void}
 */
export function disposeBlasterGeometries() {
  if (!sharedGeometries) {
    return;
  }
  for (const geometry of Object.values(sharedGeometries)) {
    geometry.dispose();
  }
  sharedGeometries = null;
}

/**
 * Add one scaled unit-geometry part to a blaster group.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The group to add the part to.
 * @param {string} kind - 'box', 'cylinder' or 'sphere'.
 * @param {string} color - A palette token or palette-derived hex string.
 * @param {number[]} size - Scale: box size, or [radius, height, radius].
 * @param {number[]} position - Centre position [x, y, z].
 * @param {number[]} [rotation] - Euler rotation [x, y, z] in radians.
 * @param {number|false} [outlineWidth] - Outline rim width, or false for none.
 * @returns {object} The part mesh.
 */
function addPart(three, group, kind, color, size, position, rotation, outlineWidth) {
  const mesh = toonMesh(geometries(three)[kind], color, {
    outline: outlineWidth === undefined ? 3 : outlineWidth,
  });
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) {
    mesh.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
  }
  group.add(mesh);
  return mesh;
}

/**
 * Add a glowing energy cell made with the blaster's shared glow material.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The group to add the cell to.
 * @param {object} material - The glow material to use.
 * @param {number[]} size - Box size of the cell.
 * @param {number[]} position - Centre position [x, y, z].
 * @returns {object} The cell mesh.
 */
function addGlowCell(three, group, material, size, position) {
  const mesh = new three.Mesh(geometries(three).box, material);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.raycast = () => undefined;
  group.add(mesh);
  return mesh;
}

/**
 * Add the angled grip shared by every blaster.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The blaster group.
 * @param {number} y - Grip centre height.
 * @param {number} z - Grip centre depth.
 * @returns {void}
 */
function addGrip(three, group, y, z) {
  addPart(three, group, 'box', 'surface2', [0.16, 0.36, 0.2], [0, y, z], [-0.45, 0, 0], 3);
}

/**
 * Build one chunky toy blaster pointing along +Z, in the owner's color.
 * The returned muzzle is an empty object at the barrel tip, and glowMat is
 * the one material owned by this build (dispose it to release the build).
 * @param {object} three - The three.js namespace from the renderer kit.
 * @param {string} weaponId - 'zapper', 'boomer', 'longshot' or 'pop'.
 * @param {string} colorHex - The owner's palette-derived hex color.
 * @returns {{group: object, muzzle: object, glowMat: object}} The blaster.
 */
export function buildBlaster(three, weaponId, colorHex) {
  const group = new three.Group();
  group.name = `blaster-${weaponId}`;
  const main = colorHex;
  const darkMain = shade(colorHex, 0.25);
  const glowMat = new three.MeshBasicMaterial({
    color: toThreeColor(tint(colorHex, 0.4)),
    transparent: true,
    opacity: 0.85,
  });
  const muzzle = new three.Object3D();
  muzzle.name = 'muzzle';

  if (weaponId === 'boomer') {
    addPart(three, group, 'box', main, [0.28, 0.3, 0.52], [0, 0.03, -0.04], null, 4);
    for (const side of [-1, 1]) {
      addPart(three, group, 'cylinder', 'surface2', [0.088, 0.58, 0.088], [side * 0.095, 0.09, 0.48], [Math.PI / 2, 0, 0], 3);
      addPart(three, group, 'cylinder', 'accent', [0.105, 0.1, 0.105], [side * 0.095, 0.09, 0.78], [Math.PI / 2, 0, 0], 3);
      addPart(three, group, 'cylinder', 'ink', [0.055, 0.04, 0.055], [side * 0.095, 0.09, 0.84], [Math.PI / 2, 0, 0], false);
    }
    addPart(three, group, 'box', 'wood', [0.24, 0.15, 0.32], [0, -0.1, 0.38], null, 3);
    addPart(three, group, 'cylinder', 'surface2', [0.17, 0.22, 0.17], [0, -0.16, 0.02], [0, 0, Math.PI / 2], 3);
    addPart(three, group, 'cylinder', main, [0.12, 0.27, 0.12], [0, -0.16, 0.02], [0, 0, Math.PI / 2], false);
    addPart(three, group, 'box', darkMain, [0.2, 0.22, 0.3], [0, 0, -0.42], null, 3);
    addPart(three, group, 'box', 'ink', [0.22, 0.26, 0.08], [0, 0, -0.58], null, 3);
    addGrip(three, group, -0.26, -0.2);
    muzzle.position.set(0, 0.09, 0.9);
  } else if (weaponId === 'longshot') {
    addPart(three, group, 'box', main, [0.2, 0.24, 0.52], [0, 0.02, -0.08], null, 4);
    addPart(three, group, 'cylinder', 'surface2', [0.045, 0.9, 0.045], [0, 0.09, 0.66], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'box', darkMain, [0.16, 0.16, 0.4], [0, 0.07, 0.28], null, 3);
    addPart(three, group, 'cylinder', 'surface2', [0.075, 0.18, 0.075], [0, 0.09, 1.06], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'accent', [0.085, 0.07, 0.085], [0, 0.09, 1.17], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'ink', [0.04, 0.04, 0.04], [0, 0.09, 1.21], [Math.PI / 2, 0, 0], false);
    addPart(three, group, 'box', 'ink', [0.08, 0.1, 0.08], [0, 0.2, 0.05], null, false);
    addPart(three, group, 'cylinder', 'ink', [0.07, 0.36, 0.07], [0, 0.3, 0], [Math.PI / 2, 0, 0], 3);
    const lens = new three.Mesh(geometries(three).cylinder, glowMat);
    lens.scale.set(0.052, 0.04, 0.052);
    lens.position.set(0, 0.3, 0.2);
    lens.rotation.x = Math.PI / 2;
    lens.raycast = () => undefined;
    group.add(lens);
    addGlowCell(three, group, glowMat, [0.06, 0.09, 0.44], [0.14, 0.02, 0.18]);
    addGlowCell(three, group, glowMat, [0.06, 0.09, 0.44], [-0.14, 0.02, 0.18]);
    for (const side of [-1, 1]) {
      addPart(three, group, 'cylinder', 'surface2', [0.028, 0.3, 0.028], [side * 0.09, -0.1, 0.55], [0, 0, side * 0.45], false);
    }
    addPart(three, group, 'box', darkMain, [0.15, 0.2, 0.42], [0, -0.01, -0.5], null, 3);
    addPart(three, group, 'box', 'surface2', [0.16, 0.26, 0.09], [0, -0.02, -0.73], null, 3);
    addGrip(three, group, -0.24, -0.24);
    muzzle.position.set(0, 0.09, 1.24);
  } else if (weaponId === 'pop') {
    addPart(three, group, 'box', main, [0.19, 0.22, 0.36], [0, 0.04, 0], null, 4);
    addPart(three, group, 'cylinder', darkMain, [0.065, 0.26, 0.065], [0, 0.07, 0.3], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'accent', [0.09, 0.08, 0.09], [0, 0.07, 0.44], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'ink', [0.04, 0.04, 0.04], [0, 0.07, 0.49], [Math.PI / 2, 0, 0], false);
    addPart(three, group, 'box', 'surface2', [0.14, 0.08, 0.3], [0, 0.19, 0.02], null, 3);
    addPart(three, group, 'box', 'ink', [0.06, 0.1, 0.08], [0, 0.2, -0.22], [-0.4, 0, 0], false);
    addGlowCell(three, group, glowMat, [0.04, 0.1, 0.16], [0.11, 0.02, 0.05]);
    addGlowCell(three, group, glowMat, [0.04, 0.1, 0.16], [-0.11, 0.02, 0.05]);
    addGrip(three, group, -0.22, -0.14);
    muzzle.position.set(0, 0.07, 0.54);
  } else {
    // Zapper (and the fallback for unknown ids).
    addPart(three, group, 'box', main, [0.24, 0.28, 0.56], [0, 0.04, 0.02], null, 4);
    addPart(three, group, 'box', darkMain, [0.26, 0.12, 0.3], [0, -0.08, 0.18], null, 3);
    addPart(three, group, 'cylinder', darkMain, [0.075, 0.44, 0.075], [0, 0.07, 0.52], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'accent', [0.115, 0.1, 0.115], [0, 0.07, 0.73], [Math.PI / 2, 0, 0], 3);
    addPart(three, group, 'cylinder', 'ink', [0.07, 0.04, 0.07], [0, 0.07, 0.79], [Math.PI / 2, 0, 0], false);
    addPart(three, group, 'box', 'surface2', [0.09, 0.1, 0.36], [0, 0.23, -0.05], null, 3);
    addPart(three, group, 'box', 'ink', [0.05, 0.09, 0.06], [0, 0.2, 0.34], null, false);
    for (const side of [-1, 1]) {
      const cell = new three.Mesh(geometries(three).cylinder, glowMat);
      cell.scale.set(0.085, 0.06, 0.085);
      cell.position.set(side * 0.15, 0.03, 0.14);
      cell.rotation.z = Math.PI / 2;
      cell.raycast = () => undefined;
      group.add(cell);
    }
    addGrip(three, group, -0.24, -0.18);
    muzzle.position.set(0, 0.07, 0.84);
  }

  group.add(muzzle);
  return { group, muzzle, glowMat };
}

/**
 * Release the one owned material of a built blaster. Shared geometries and
 * cached toon materials stay for other blasters.
 * @param {?object} built - The value returned by buildBlaster.
 * @returns {void}
 */
export function disposeBlasterBuilt(built) {
  if (built && built.glowMat) {
    built.glowMat.dispose();
  }
}

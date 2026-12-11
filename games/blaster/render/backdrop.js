import { palette, shade, tint } from '../../../src/gfx/palette.js';
import { toonMaterial, toThreeColor } from '../../../src/gfx3d/toon.js';
import { createRng } from '../../../src/engine/rng.js';

// Distant backdrop silhouettes beyond the arena walls: a city skyline for
// Rooftops, factory blocks with chimneys for Toy Factory, and snowfield
// blocks with pine trees for Frost Yard. All decoration only.

const backdropMaterials = new Map();

/**
 * Get a shared dark toon material for backdrop silhouettes of one theme.
 * @param {object} theme - The map theme.
 * @returns {object} The material.
 */
function backdropMaterial(theme) {
  if (!backdropMaterials.has(theme.backdrop)) {
    backdropMaterials.set(theme.backdrop, toonMaterial(theme.backdrop));
  }
  return backdropMaterials.get(theme.backdrop);
}

/**
 * Add one stacked pine (trunk plus three cones and a snow cap) to a group.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The group to add to.
 * @param {object} geos - The shared backdrop geometries.
 * @param {number} x - Tree centre x.
 * @param {number} z - Tree centre z.
 * @param {object} material - The shared silhouette material.
 * @returns {void}
 */
function addBackdropPine(three, group, geos, x, z, material) {
  const trunk = new three.Mesh(geos.cylinder, material);
  trunk.scale.set(0.35, 1.4, 0.35);
  trunk.position.set(x, -0.3, z);
  trunk.name = 'backdrop-pine-trunk';
  trunk.raycast = () => undefined;
  group.add(trunk);
  const layers = [
    [2.4, 3.4, 0.6],
    [1.9, 2.8, 2.2],
    [1.35, 2.2, 3.8],
  ];
  for (const [radius, height, centreY] of layers) {
    const cone = new three.Mesh(geos.cone, toonMaterial(shade(palette.grass, 0.45)));
    cone.scale.set(radius, height, radius);
    cone.position.set(x, centreY, z);
    cone.name = 'backdrop-pine';
    cone.raycast = () => undefined;
    group.add(cone);
  }
  const cap = new three.Mesh(geos.cone, toonMaterial(tint(palette.ice, 0.2)));
  cap.scale.set(0.7, 0.7, 0.7);
  cap.position.set(x, 4.9, z);
  cap.name = 'backdrop-pine-snow';
  cap.raycast = () => undefined;
  group.add(cap);
}

/**
 * Collect lit-window instances for one skyline building, on the face that
 * looks toward the arena centre.
 * @param {Array} matrices - Matrix4 list to push into.
 * @param {object} three - The three.js namespace.
 * @param {object} rng - The seeded backdrop rng.
 * @param {number} x - Building centre x.
 * @param {number} z - Building centre z.
 * @param {number} width - Building width (local x).
 * @param {number} height - Building height.
 * @param {number} depth - Building depth (local z).
 * @param {number} yaw - Building rotation around y.
 * @returns {void}
 */
function collectWindows(matrices, three, rng, x, z, width, height, depth, yaw) {
  // Face normals after the building's y-rotation, with their half extents.
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const faces = [
    { nx: sin, nz: cos, half: depth / 2, lat: width / 2 },
    { nx: -sin, nz: -cos, half: depth / 2, lat: width / 2 },
    { nx: cos, nz: -sin, half: width / 2, lat: depth / 2 },
    { nx: -cos, nz: sin, half: width / 2, lat: depth / 2 },
  ];
  const toCentreLen = Math.hypot(x, z) || 1;
  const tox = -x / toCentreLen;
  const toz = -z / toCentreLen;
  let face = faces[0];
  let bestDot = -Infinity;
  for (const candidate of faces) {
    const dot = candidate.nx * tox + candidate.nz * toz;
    if (dot > bestDot) {
      bestDot = dot;
      face = candidate;
    }
  }
  const latX = face.nz;
  const latZ = -face.nx;
  const faceYaw = Math.atan2(face.nx, face.nz);
  const quaternion = new three.Quaternion().setFromEuler(new three.Euler(0, faceYaw, 0));
  const scale = new three.Vector3(0.8, 1.05, 0.12);
  for (let rowY = 0.8; rowY < height - 1.8; rowY += 1.7) {
    for (let offset = -face.lat + 0.9; offset <= face.lat - 0.9; offset += 1.5) {
      if (rng.next() < 0.35) {
        continue;
      }
      const pos = new three.Vector3(
        x + face.nx * (face.half + 0.07) + latX * offset,
        rowY,
        z + face.nz * (face.half + 0.07) + latZ * offset,
      );
      matrices.push(new three.Matrix4().compose(pos, quaternion, scale));
    }
  }
}

/**
 * Add distant backdrop blocks beyond the arena walls for skyline depth,
 * with rooftops lit windows and antennas, factory chimneys, or pines.
 * @param {object} three - The three.js namespace.
 * @param {object} group - The map group.
 * @param {object} theme - The map theme.
 * @param {string} mapId - The map id.
 * @param {Array} disposables - Collects owned geometries and materials.
 * @returns {void}
 */
export function addBackdrop(three, group, theme, mapId, disposables) {
  const rng = createRng(`backdrop-${mapId}`);
  const geos = {
    box: new three.BoxGeometry(1, 1, 1),
    cylinder: new three.CylinderGeometry(1, 1, 1, 20),
    cone: new three.ConeGeometry(1, 1, 20),
    sphere: new three.SphereGeometry(1, 12, 10),
  };
  disposables.push(geos.box, geos.cylinder, geos.cone, geos.sphere);
  const material = backdropMaterial(theme);
  const windowMatrices = [];

  for (let index = 0; index < 14; index += 1) {
    const angle = (index / 14) * Math.PI * 2 + rng.range(-0.06, 0.06);
    const distance = rng.range(58, 80);
    const width = rng.range(6, 11);
    const height = rng.range(5, 11);
    const depth = width * rng.range(0.7, 1);
    const x = Math.sin(angle) * distance;
    const z = Math.cos(angle) * distance;
    const yaw = rng.range(0, Math.PI);
    const mesh = new three.Mesh(geos.box, material);
    mesh.scale.set(width, height, depth);
    mesh.position.set(x, height / 2 - 1.2, z);
    mesh.rotation.y = yaw;
    mesh.name = 'backdrop-block';
    mesh.raycast = () => undefined;
    group.add(mesh);
    const topY = height - 1.2;

    if (mapId === 'rooftops') {
      collectWindows(windowMatrices, three, rng, x, z, width, height, depth, yaw);
      if (index % 4 === 0) {
        const tank = new three.Mesh(geos.cylinder, material);
        tank.scale.set(1.6, 2.6, 1.6);
        tank.position.set(x, topY + 1.1, z);
        tank.name = 'backdrop-tank';
        tank.raycast = () => undefined;
        group.add(tank);
      }
      if (index % 3 === 0) {
        const antenna = new three.Mesh(geos.cylinder, material);
        antenna.scale.set(0.09, 2.4, 0.09);
        antenna.position.set(x + width * 0.25, topY + 1.2, z);
        antenna.name = 'backdrop-antenna';
        antenna.raycast = () => undefined;
        group.add(antenna);
        const tip = new three.Mesh(geos.sphere, toonMaterial('danger'));
        tip.scale.set(0.22, 0.22, 0.22);
        tip.position.set(x + width * 0.25, topY + 2.5, z);
        tip.name = 'backdrop-antenna-tip';
        tip.raycast = () => undefined;
        group.add(tip);
      }
    }
    if (mapId === 'toy-factory' && index % 3 === 0) {
      const chimneyHeight = height * 0.45;
      const chimney = new three.Mesh(geos.cylinder, material);
      chimney.scale.set(1.1, chimneyHeight, 1.1);
      chimney.position.set(x, topY + chimneyHeight / 2 - 0.3, z);
      chimney.name = 'backdrop-chimney';
      chimney.raycast = () => undefined;
      group.add(chimney);
    }
    if (mapId === 'frost-yard' && index % 2 === 0) {
      const sideAngle = angle + 0.16;
      addBackdropPine(
        three, group, geos,
        Math.sin(sideAngle) * distance, Math.cos(sideAngle) * distance, material,
      );
    }
  }

  if (windowMatrices.length > 0) {
    const windowMaterial = new three.MeshBasicMaterial({ color: toThreeColor('accent') });
    disposables.push(windowMaterial);
    const windows = new three.InstancedMesh(geos.box, windowMaterial, windowMatrices.length);
    windowMatrices.forEach((matrix, index) => windows.setMatrixAt(index, matrix));
    windows.instanceMatrix.needsUpdate = true;
    windows.name = 'skyline-windows';
    windows.frustumCulled = false;
    windows.raycast = () => undefined;
    group.add(windows);
  }
}

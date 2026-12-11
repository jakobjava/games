import { outline as addOutline } from '../../../src/gfx3d/outlines.js';
import { toonMaterial } from '../../../src/gfx3d/toon.js';
import { addRailing, addVent, addAcUnit, addWaterTank } from './props-rooftops.js';
import {
  addConveyor, addPress, addCrate, addPipeRack, addToyBlock, addPipeRun, addGear,
} from './props-toy.js';
import {
  addFountain, addSnowdrift, addHedgeCap, addIceWall, addPine, addPond,
} from './props-frost.js';

// Theme props from the map data: decoration-only meshes that dress the
// solid blocks (vents, tanks, conveyors, crates, fountain, pines...).
// Everything merges into one mesh per color, so a whole map's props cost
// a handful of draw calls. Solid cover stays in the map blocks. The
// per-theme builders live in props-rooftops.js, props-toy.js and
// props-frost.js.

/**
 * Quaternion rotating the up axis onto a direction.
 * @param {object} three - The three.js namespace.
 * @param {number[]} dir - Direction [x, y, z], need not be normalized.
 * @returns {object} The quaternion.
 */
function axisQuaternion(three, dir) {
  const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  return new three.Quaternion().setFromUnitVectors(
    new three.Vector3(0, 1, 0),
    new three.Vector3(dir[0] / length, dir[1] / length, dir[2] / length),
  );
}

/**
 * Create a merged-geometry builder: transformed unit shapes accumulate
 * into per-color buckets, then build one outlined toon mesh per bucket.
 * @param {object} three - The three.js namespace.
 * @param {Array} disposables - Collects owned geometries and materials.
 * @returns {object} Builder with add, addOriented, axisQuaternion and build.
 */
function createPropBuilder(three, disposables) {
  const buckets = new Map();
  const templates = {
    box: new three.BoxGeometry(1, 1, 1),
    cylinder: new three.CylinderGeometry(1, 1, 1, 20),
    cone: new three.ConeGeometry(1, 1, 20),
    sphere: new three.SphereGeometry(1, 18, 12),
    torus: new three.TorusGeometry(1, 0.08, 10, 30),
  };
  const arraysFor = (color) => {
    if (!buckets.has(color)) {
      buckets.set(color, { positions: [], normals: [], colors: [] });
    }
    return buckets.get(color);
  };
  const addOriented = (kind, color, size, pos, quaternion) => {
    const arrays = arraysFor(color);
    const geometry = templates[kind].clone();
    const matrix = new three.Matrix4().compose(
      new three.Vector3(pos[0], pos[1], pos[2]),
      quaternion,
      new three.Vector3(size[0], size[1], size[2]),
    );
    geometry.applyMatrix4(matrix);
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    const positions = flat.getAttribute('position');
    const normals = flat.getAttribute('normal');
    for (let index = 0; index < positions.count; index += 1) {
      arrays.positions.push(positions.getX(index), positions.getY(index), positions.getZ(index));
      const ny = normals.getY(index);
      arrays.normals.push(normals.getX(index), ny, normals.getZ(index));
      let shadeValue = 0.9;
      if (ny > 0.9) shadeValue = 1.05;
      else if (ny > 0.4) shadeValue = 0.98;
      else if (ny < -0.4) shadeValue = 0.65;
      arrays.colors.push(shadeValue, shadeValue, shadeValue);
    }
    flat.dispose();
  };
  const add = (kind, color, size, pos, euler) => {
    const rotation = euler || [0, 0, 0];
    const quaternion = new three.Quaternion().setFromEuler(
      new three.Euler(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0),
    );
    addOriented(kind, color, size, pos, quaternion);
  };
  const build = (group, outlineWidth) => {
    for (const template of Object.values(templates)) {
      template.dispose();
    }
    for (const [color, arrays] of buckets) {
      if (arrays.positions.length === 0) {
        continue;
      }
      const geometry = new three.BufferGeometry();
      geometry.setAttribute('position', new three.Float32BufferAttribute(arrays.positions, 3));
      geometry.setAttribute('normal', new three.Float32BufferAttribute(arrays.normals, 3));
      geometry.setAttribute('color', new three.Float32BufferAttribute(arrays.colors, 3));
      disposables.push(geometry);
      const material = toonMaterial(color).clone();
      material.vertexColors = true;
      disposables.push(material);
      const mesh = new three.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.raycast = () => undefined;
      addOutline(mesh, outlineWidth);
      group.add(mesh);
    }
  };
  return {
    add,
    addOriented,
    build,
    axisQuaternion: (dir) => axisQuaternion(three, dir),
  };
}

const PROP_BUILDERS = {
  vent: addVent,
  ac: addAcUnit,
  tank: addWaterTank,
  railing: addRailing,
  conveyor: addConveyor,
  press: addPress,
  crate: addCrate,
  pipeRack: addPipeRack,
  toyBlock: addToyBlock,
  pipeRun: addPipeRun,
  gear: addGear,
  fountain: addFountain,
  snowdrift: addSnowdrift,
  hedgeCap: addHedgeCap,
  iceWall: addIceWall,
  pine: addPine,
  pond: addPond,
};

/**
 * Build the merged theme-prop meshes for a map from its prop specs.
 * @param {object} three - The three.js namespace.
 * @param {object} map - The map definition, with a props array.
 * @param {object} theme - The map theme colors.
 * @param {Array} disposables - Collects owned geometries and materials.
 * @returns {object} The group of prop meshes.
 */
export function buildMapProps(three, map, theme, disposables) {
  const group = new three.Group();
  group.name = 'map-props';
  const builder = createPropBuilder(three, disposables);
  for (const prop of map.props || []) {
    const build = PROP_BUILDERS[prop.kind];
    if (build) {
      build(three, builder, prop, theme);
    }
  }
  builder.build(group, 3);
  return group;
}

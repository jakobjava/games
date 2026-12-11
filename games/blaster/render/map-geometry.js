import { outline as addOutline } from '../../../src/gfx3d/outlines.js';
import { patternMaterial } from '../../../src/gfx3d/helpers.js';
import { toonMaterial, toThreeColor } from '../../../src/gfx3d/toon.js';

const CATEGORIES = ['floor', 'wall', 'platform', 'cover', 'ramp', 'block', 'trim'];
const OUTLINE_BY_CATEGORY = { floor: 0, wall: 4, platform: 4, cover: 5, ramp: 4, block: 5, trim: 0 };
// Pattern repeats per meter of world surface (UVs are world-planar).
const UV_BY_CATEGORY = { floor: 0.5, wall: 0.4, platform: 0.5, cover: 0.5, ramp: 0.45, block: 0.4, trim: 0.5 };

/**
 * Create empty merged-geometry accumulator arrays.
 * @returns {{positions: number[], normals: number[], colors: number[]}} The arrays.
 */
function emptyArrays() {
  return { positions: [], normals: [], colors: [], uvs: [] };
}

/**
 * Append a box to merged arrays, tinting top faces lighter and the underside
 * darker so flat toon meshes keep a readable top-to-side step. UVs are
 * world-planar per face, so painted patterns keep a consistent world scale.
 * @param {object} arrays - The accumulator arrays.
 * @param {object} three - The three.js namespace.
 * @param {object} min - Box minimum corner.
 * @param {object} max - Box maximum corner.
 * @param {object} [opts] - Optional per-block tint and UV scale.
 * @returns {void}
 */
function appendBox(arrays, three, min, max, opts = {}) {
  const tintValue = typeof opts.tint === 'number' ? opts.tint : 1;
  const uvScale = typeof opts.uvScale === 'number' ? opts.uvScale : 0.5;
  const sizeX = Math.max(0.001, max.x - min.x);
  const sizeY = Math.max(0.001, max.y - min.y);
  const sizeZ = Math.max(0.001, max.z - min.z);
  const source = new three.BoxGeometry(sizeX, sizeY, sizeZ);
  source.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  const flat = source.toNonIndexed();
  source.dispose();
  const positions = flat.getAttribute('position');
  const normals = flat.getAttribute('normal');
  for (let index = 0; index < positions.count; index += 1) {
    const px = positions.getX(index);
    const py = positions.getY(index);
    const pz = positions.getZ(index);
    arrays.positions.push(px, py, pz);
    const nx = normals.getX(index);
    const ny = normals.getY(index);
    const nz = normals.getZ(index);
    arrays.normals.push(nx, ny, nz);
    let shadeValue = 0.9;
    if (ny > 0.9) shadeValue = 1.04;
    else if (ny < -0.9) shadeValue = 0.6;
    else if (Math.abs(nx) > 0.9) shadeValue = 0.84;
    else if (Math.abs(nz) > 0.9) shadeValue = 0.95;
    shadeValue *= tintValue;
    arrays.colors.push(shadeValue, shadeValue, shadeValue);
    if (Math.abs(ny) > 0.9) {
      arrays.uvs.push(px * uvScale, pz * uvScale);
    } else if (Math.abs(nx) > 0.9) {
      arrays.uvs.push(pz * uvScale, py * uvScale);
    } else {
      arrays.uvs.push(px * uvScale, py * uvScale);
    }
  }
  flat.dispose();
}

/**
 * Append one triangle, flipping its winding when the computed normal does
 * not agree with the expected outward direction.
 * @param {object} arrays - The accumulator arrays.
 * @param {number[]} a - First vertex.
 * @param {number[]} b - Second vertex.
 * @param {number[]} c - Third vertex.
 * @param {number[]} outward - Expected outward direction hint.
 * @param {number} [tintValue=1] - Per-block tint multiplier.
 * @param {number} [uvScale=0.5] - World-planar UV scale.
 * @returns {void}
 */
function appendTriangle(arrays, a, b, c, outward, tintValue = 1, uvScale = 0.5) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  let second = b;
  let third = c;
  if (nx * outward[0] + ny * outward[1] + nz * outward[2] < 0) {
    second = c;
    third = b;
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const length = Math.hypot(nx, ny, nz) || 1;
  nx /= length;
  ny /= length;
  nz /= length;
  let shadeValue = 0.9;
  if (ny > 0.55) shadeValue = 1.03;
  else if (ny < -0.5) shadeValue = 0.62;
  shadeValue *= tintValue;
  arrays.positions.push(...a, ...second, ...third);
  for (let repeat = 0; repeat < 3; repeat += 1) {
    arrays.normals.push(nx, ny, nz);
    arrays.colors.push(shadeValue, shadeValue, shadeValue);
  }
  const uvFor = (p) => {
    if (Math.abs(ny) >= Math.abs(nx) && Math.abs(ny) >= Math.abs(nz)) {
      return [p[0] * uvScale, p[2] * uvScale];
    }
    if (Math.abs(nx) >= Math.abs(nz)) {
      return [p[2] * uvScale, p[1] * uvScale];
    }
    return [p[0] * uvScale, p[1] * uvScale];
  };
  arrays.uvs.push(...uvFor(a), ...uvFor(second), ...uvFor(third));
}

/**
 * Normalize a ramp uphill direction (string or vector) to a unit vector.
 * @param {*} ramp - The block ramp field.
 * @returns {{x: number, z: number}} The uphill direction.
 */
function rampDirection(ramp) {
  if (ramp === 'north') return { x: 0, z: -1 };
  if (ramp === 'south') return { x: 0, z: 1 };
  if (ramp === 'east') return { x: 1, z: 0 };
  if (ramp === 'west') return { x: -1, z: 0 };
  if (ramp && typeof ramp === 'object') {
    return { x: Math.sign(ramp.x || 0), z: Math.sign(ramp.z || 0) };
  }
  return { x: 1, z: 0 };
}

/**
 * Append a ramp wedge (the solid below the slope plane) to merged arrays.
 * @param {object} arrays - The accumulator arrays.
 * @param {object} block - The ramp block {min, max, ramp}.
 * @param {number} [tintValue=1] - Per-block tint multiplier.
 * @param {number} [uvScale=0.5] - World-planar UV scale.
 * @returns {void}
 */
function appendWedge(arrays, block, tintValue = 1, uvScale = 0.5) {
  const dir = rampDirection(block.ramp);
  const alongX = dir.x !== 0;
  const lo = alongX ? block.min.x : block.min.z;
  const hi = alongX ? block.max.x : block.max.z;
  const otherMin = alongX ? block.min.z : block.min.x;
  const otherMax = alongX ? block.max.z : block.max.x;
  const point = (along, y, other) => (alongX ? [along, y, other] : [other, y, along]);
  const lowMin = point(lo, block.min.y, otherMin);
  const lowMax = point(lo, block.min.y, otherMax);
  const highMinBot = point(hi, block.min.y, otherMin);
  const highMaxBot = point(hi, block.min.y, otherMax);
  const highMinTop = point(hi, block.max.y, otherMin);
  const highMaxTop = point(hi, block.max.y, otherMax);
  const sideMinHint = alongX ? [0, 0, -1] : [-1, 0, 0];
  const sideMaxHint = alongX ? [0, 0, 1] : [1, 0, 0];
  appendTriangle(arrays, lowMin, lowMax, highMaxTop, [-dir.x, 1.2, -dir.z], tintValue, uvScale);
  appendTriangle(arrays, lowMin, highMaxTop, highMinTop, [-dir.x, 1.2, -dir.z], tintValue, uvScale);
  appendTriangle(arrays, highMinBot, highMaxBot, highMaxTop, [dir.x, 0, dir.z], tintValue, uvScale);
  appendTriangle(arrays, highMinBot, highMaxTop, highMinTop, [dir.x, 0, dir.z], tintValue, uvScale);
  appendTriangle(arrays, lowMin, highMinBot, highMaxBot, [0, -1, 0], tintValue, uvScale);
  appendTriangle(arrays, lowMin, highMaxBot, lowMax, [0, -1, 0], tintValue, uvScale);
  appendTriangle(arrays, lowMin, highMinBot, highMinTop, sideMinHint, tintValue, uvScale);
  appendTriangle(arrays, lowMax, highMaxTop, highMaxBot, sideMaxHint, tintValue, uvScale);
}

/**
 * Build a mesh from merged arrays with a vertex-colored toon material clone
 * (owned by the map build and disposed with it).
 * @param {object} three - The three.js namespace.
 * @param {object} arrays - The accumulator arrays.
 * @param {string} colorHex - The material color.
 * @param {number} outlineWidth - Outline rim width, or 0 for none.
 * @param {Array} disposables - Collects owned geometries and materials.
 * @param {?object} [material] - Owned material to use instead of a flat clone.
 * @returns {?object} The mesh, or null for empty arrays.
 */
function mergedMesh(three, arrays, colorHex, outlineWidth, disposables, material = null) {
  if (arrays.positions.length === 0) {
    return null;
  }
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(arrays.positions, 3));
  geometry.setAttribute('normal', new three.Float32BufferAttribute(arrays.normals, 3));
  geometry.setAttribute('color', new three.Float32BufferAttribute(arrays.colors, 3));
  if (arrays.uvs && arrays.uvs.length > 0) {
    geometry.setAttribute('uv', new three.Float32BufferAttribute(arrays.uvs, 2));
  }
  disposables.push(geometry);
  const owned = material || toonMeshMaterialClone(three, colorHex);
  disposables.push(owned);
  const mesh = new three.Mesh(geometry, owned);
  if (outlineWidth > 0) {
    // Ink hull around the whole merged silhouette, not every block edge.
    addOutline(mesh, outlineWidth);
  }
  mesh.frustumCulled = false;
  mesh.raycast = () => undefined;
  return mesh;
}

/**
 * Clone a cached toon material with vertex colors enabled for map meshes.
 * @param {object} three - Unused namespace kept for symmetry with callers.
 * @param {string} colorHex - The material color.
 * @returns {object} The cloned material.
 */
function toonMeshMaterialClone(three, colorHex) {
  void three;
  const material = toonMaterial(colorHex).clone();
  material.vertexColors = true;
  return material;
}

/**
 * Decide the visual category of a map block.
 * @param {object} block - The block definition.
 * @param {number} index - Block index in the map.
 * @returns {string} The category key into the theme.
 */
function categoryOf(block, index) {
  if (index === 0) return 'floor';
  if (block.ramp) return 'ramp';
  const sizeX = block.max.x - block.min.x;
  const sizeZ = block.max.z - block.min.z;
  const height = block.max.y - block.min.y;
  const thinWall = sizeX <= 1.01 || sizeZ <= 1.01;
  if (block.min.y === 0 && height >= 4 && thinWall) return 'wall';
  if (block.min.y > 0.02) return 'block';
  if (height <= 1.3) return 'cover';
  return 'platform';
}

/**
 * Add side trim bands near the top of a raised block, and a cap on walls.
 * @param {object} arrays - The trim accumulator arrays.
 * @param {object} three - The three.js namespace.
 * @param {object} block - The block definition.
 * @param {string} category - The block category.
 * @returns {void}
 */
function appendTrim(arrays, three, block, category) {
  const top = block.max.y;
  if (category === 'wall') {
    appendBox(arrays, three,
      { x: block.min.x - 0.08, y: top, z: block.min.z - 0.08 },
      { x: block.max.x + 0.08, y: top + 0.16, z: block.max.z + 0.08 });
    const midY = block.min.y + (top - block.min.y) * 0.45;
    appendBox(arrays, three,
      { x: block.min.x - 0.05, y: midY, z: block.min.z - 0.05 },
      { x: block.max.x + 0.05, y: midY + 0.22, z: block.max.z + 0.05 });
    return;
  }
  if (category === 'floor' || category === 'ramp') {
    return;
  }
  const bandY = top - 0.32;
  const bandTop = bandY + 0.18;
  appendBox(arrays, three,
    { x: block.min.x - 0.03, y: bandY, z: block.min.z - 0.06 },
    { x: block.max.x + 0.03, y: bandTop, z: block.min.z + 0.02 });
  appendBox(arrays, three,
    { x: block.min.x - 0.03, y: bandY, z: block.max.z - 0.02 },
    { x: block.max.x + 0.03, y: bandTop, z: block.max.z + 0.06 });
  appendBox(arrays, three,
    { x: block.min.x - 0.06, y: bandY, z: block.min.z },
    { x: block.min.x + 0.02, y: bandTop, z: block.max.z });
  appendBox(arrays, three,
    { x: block.max.x - 0.02, y: bandY, z: block.min.z },
    { x: block.max.x + 0.06, y: bandTop, z: block.max.z });
}

/**
 * Build the merged block meshes for a map: one mesh per material category
 * (floor, walls, platforms, cover, ramps, stacked blocks, trim), further
 * split by a block's own `color` tint when the map sets one, each with an
 * ink hull around its silhouette, plus the painted floor lane markings.
 * @param {object} three - The three.js namespace.
 * @param {object} map - The map definition.
 * @param {object} theme - The map theme colors.
 * @param {Array} disposables - Collects owned geometries and materials.
 * @returns {object} The group of block meshes.
 */
export function buildMapBlocks(three, map, theme, disposables) {
  const group = new three.Group();
  group.name = 'map-blocks';
  const arraysByCategory = {};
  for (const category of CATEGORIES) {
    arraysByCategory[category] = emptyArrays();
  }
  // Keyed by `category|color` so tinted blocks (toy stacks, crates, ice
  // walls) merge into their own meshes instead of the category color.
  const arraysByBucket = new Map();
  const bucketFor = (category, block) => {
    const color = block.color ? (theme[block.color] ?? block.color) : theme[category];
    const key = `${category}|${color}`;
    if (!arraysByBucket.has(key)) {
      arraysByBucket.set(key, { category, color, arrays: emptyArrays() });
    }
    return arraysByBucket.get(key).arrays;
  };

  // Darker base skirts where blocks meet the surface below (a cheap
  // ambient-occlusion strip), merged into one translucent mesh.
  const skirtArrays = emptyArrays();

  map.blocks.forEach((block, index) => {
    const category = categoryOf(block, index);
    // Deterministic per-block tint so neighbouring blocks never read flat.
    const hash = (Math.imul(index + 1, 2654435761) >>> 0) / 4294967296;
    const tintValue = 0.92 + hash * 0.14;
    const uvScale = UV_BY_CATEGORY[category] || 0.5;
    if (block.ramp) {
      appendWedge(arraysByCategory.ramp, block, tintValue, uvScale);
    } else {
      appendBox(bucketFor(category, block), three, block.min, block.max, { tint: tintValue, uvScale });
    }
    appendTrim(arraysByCategory.trim, three, block, category);
    if (category !== 'floor' && category !== 'ramp' && block.max.y - block.min.y > 0.24) {
      appendBox(skirtArrays, three,
        { x: block.min.x - 0.07, y: block.min.y, z: block.min.z - 0.07 },
        { x: block.max.x + 0.07, y: block.min.y + 0.22, z: block.max.z + 0.07 },
        { tint: 1, uvScale: 1 });
    }
  });

  // Painted lane markings on the arena floor.
  appendBox(arraysByCategory.trim, three, { x: -29, y: 0, z: -0.28 }, { x: 29, y: 0.045, z: 0.28 });
  appendBox(arraysByCategory.trim, three, { x: -0.28, y: 0, z: -29 }, { x: 0.28, y: 0.045, z: 29 });

  const patternFor = (category) => (theme.patterns ? theme.patterns[category] : null);
  for (const bucket of arraysByBucket.values()) {
    const kind = patternFor(bucket.category);
    const material = kind
      ? patternMaterial(bucket.color, kind, { vertexColors: true })
      : null;
    const mesh = mergedMesh(three, bucket.arrays, bucket.color, OUTLINE_BY_CATEGORY[bucket.category], disposables, material);
    if (mesh) {
      group.add(mesh);
    }
  }
  for (const category of ['ramp', 'trim']) {
    const kind = category === 'ramp' ? patternFor('ramp') : null;
    const material = kind
      ? patternMaterial(theme[category], kind, { vertexColors: true })
      : null;
    const mesh = mergedMesh(three, arraysByCategory[category], theme[category], OUTLINE_BY_CATEGORY[category], disposables, material);
    if (mesh) {
      group.add(mesh);
    }
  }

  if (skirtArrays.positions.length > 0) {
    const skirtMaterial = new three.MeshBasicMaterial({
      color: toThreeColor('ink'),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const skirt = mergedMesh(three, skirtArrays, 'ink', 0, disposables, skirtMaterial);
    if (skirt) {
      skirt.name = 'base-shadows';
      skirt.renderOrder = 1;
      group.add(skirt);
    }
  }

  return group;
}

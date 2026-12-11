// Static 3D world: axis-aligned boxes plus wedge ramps, with a uniform
// grid broadphase.
//
// A block is {min: {x,y,z}, max: {x,y,z}} and fills that whole box. A ramp
// block additionally has `ramp`: the uphill direction of its slope, given
// either as a cardinal vector {x, z} with exactly one nonzero component
// ('north' is {x: 0, z: -1}, 'south' {x: 0, z: 1}, 'east' {x: 1, z: 0},
// 'west' {x: -1, z: 0}) or as one of those four strings. The wedge fills
// the part of the box below the slope plane: at the low edge the surface
// is at min.y, at the high (uphill) edge it is at max.y.
//
// The world object is a cache kept outside the game state (like the golf
// distance grid). Its data fields are plain JSON-safe data; `queryBox` is
// a convenience method, and the exported queryBox(world, aabb) does the
// same job.

/** Smallest up-component of a top normal that still counts as walkable. */
export const WALKABLE_NORMAL_Y = 0.7;

const EPS = 1e-9;
const AXES = ['x', 'y', 'z'];
const RAMP_NAMES = {
  north: { x: 0, z: -1 },
  south: { x: 0, z: 1 },
  east: { x: 1, z: 0 },
  west: { x: -1, z: 0 },
};

/**
 * Normalize a ramp direction to a cardinal unit vector with x/z fields.
 * @param {*} ramp - Ramp input from a block definition.
 * @param {number} index - Block index, for error messages.
 * @returns {?{x: number, z: number}} The uphill direction, or null.
 */
function normalizeRamp(ramp, index) {
  if (ramp === null || ramp === undefined) {
    return null;
  }
  if (typeof ramp === 'string') {
    const named = RAMP_NAMES[ramp];
    if (!named) {
      throw new RangeError(`block ${index}: unknown ramp direction "${ramp}"`);
    }
    return { x: named.x, z: named.z };
  }
  if (typeof ramp === 'object') {
    const x = ramp.x || 0;
    const z = ramp.z || 0;
    const y = ramp.y || 0;
    const cardinal = (x === 0) !== (z === 0);
    if (!Number.isFinite(x) || !Number.isFinite(z) || !cardinal || y !== 0) {
      throw new RangeError(
        `block ${index}: ramp must be a cardinal horizontal direction`,
      );
    }
    return { x: Math.sign(x), z: Math.sign(z) };
  }
  throw new RangeError(`block ${index}: ramp must be a direction`);
}

/**
 * Clone one block definition with its corners sorted so min <= max.
 * @param {object} block - Block to normalize.
 * @param {number} index - Block index, for error messages.
 * @returns {object} The stored block {min, max, ramp}.
 */
function normalizeBlock(block, index) {
  if (!block || !block.min || !block.max) {
    throw new TypeError(`block ${index}: needs min and max points`);
  }
  const min = {};
  const max = {};
  for (const axis of AXES) {
    const a = block.min[axis];
    const b = block.max[axis];
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      throw new TypeError(`block ${index}: min/max ${axis} must be a number`);
    }
    min[axis] = Math.min(a, b) === 0 ? 0 : Math.min(a, b);
    max[axis] = Math.max(a, b) === 0 ? 0 : Math.max(a, b);
  }
  return { min, max, ramp: normalizeRamp(block.ramp, index) };
}

/**
 * Grid cell coordinate for one axis value.
 * @param {number} value - World coordinate.
 * @param {number} cellSize - Grid cell size.
 * @returns {number} The cell index.
 */
function cellOf(value, cellSize) {
  return Math.floor(value / cellSize);
}

/**
 * Build a static world from box and ramp blocks.
 * @param {Array<object>} [blocks] - Blocks {min, max} with optional ramp.
 * @param {number} [cellSize=4] - Uniform grid cell size in meters.
 * @returns {object} The world: blocks, cells, cellSize, bounds, queryBox.
 */
export function createWorld(blocks = [], cellSize = 4) {
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new RangeError('cellSize must be a positive number');
  }
  const stored = (blocks || []).map((block, index) => normalizeBlock(block, index));
  const cells = {};
  let bounds = null;
  stored.forEach((block, index) => {
    if (!bounds) {
      bounds = { min: { ...block.min }, max: { ...block.max } };
    } else {
      for (const axis of AXES) {
        bounds.min[axis] = Math.min(bounds.min[axis], block.min[axis]);
        bounds.max[axis] = Math.max(bounds.max[axis], block.max[axis]);
      }
    }
    const x0 = cellOf(block.min.x, cellSize);
    const x1 = cellOf(block.max.x, cellSize);
    const y0 = cellOf(block.min.y, cellSize);
    const y1 = cellOf(block.max.y, cellSize);
    const z0 = cellOf(block.min.z, cellSize);
    const z1 = cellOf(block.max.z, cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = `${cx},${cy},${cz}`;
          if (!cells[key]) {
            cells[key] = [];
          }
          cells[key].push(index);
        }
      }
    }
  });
  const world = { blocks: stored, cells, cellSize, bounds, queryBox: null };
  world.queryBox = (aabb) => queryBox(world, aabb);
  return world;
}

/**
 * Test whether two AABBs overlap. Touching faces count as overlapping.
 * @param {{min: object, max: object}} a - First AABB.
 * @param {{min: object, max: object}} b - Second AABB.
 * @returns {boolean} True when the boxes overlap or touch.
 */
export function aabbOverlaps(a, b) {
  return a.min.x <= b.max.x && a.max.x >= b.min.x
    && a.min.y <= b.max.y && a.max.y >= b.min.y
    && a.min.z <= b.max.z && a.max.z >= b.min.z;
}

/**
 * Find the blocks near an AABB, using the grid broadphase.
 * Returns the stored blocks (in world order, each at most once) whose
 * bounding box overlaps the query; for ramps that is their full box, so
 * this is a broadphase result to refine with aabbOverlapsBlock.
 * @param {object} world - World from createWorld.
 * @param {{min: object, max: object}} aabb - Query box.
 * @returns {Array<object>} Nearby blocks.
 */
export function queryBox(world, aabb) {
  if (!world || !world.blocks || !world.bounds || !aabb || !aabb.min || !aabb.max) {
    return [];
  }
  const cellSize = world.cellSize;
  const x0 = cellOf(aabb.min.x, cellSize);
  const x1 = cellOf(aabb.max.x, cellSize);
  const y0 = cellOf(aabb.min.y, cellSize);
  const y1 = cellOf(aabb.max.y, cellSize);
  const z0 = cellOf(aabb.min.z, cellSize);
  const z1 = cellOf(aabb.max.z, cellSize);
  const seen = new Set();
  const indices = [];
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = world.cells[`${cx},${cy},${cz}`];
        if (!list) {
          continue;
        }
        for (const index of list) {
          if (!seen.has(index)) {
            seen.add(index);
            indices.push(index);
          }
        }
      }
    }
  }
  indices.sort((left, right) => left - right);
  return indices
    .map((index) => world.blocks[index])
    .filter((block) => aabbOverlaps(block, aabb));
}

/**
 * Height of a block's top surface above a point.
 * @param {object} block - Stored block.
 * @param {number} x - Point x.
 * @param {number} z - Point z.
 * @returns {?number} Surface height, or null outside the block footprint.
 */
export function surfaceYAt(block, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return null;
  }
  if (x < block.min.x - EPS || x > block.max.x + EPS
    || z < block.min.z - EPS || z > block.max.z + EPS) {
    return null;
  }
  if (!block.ramp) {
    return block.max.y;
  }
  const rise = block.max.y - block.min.y;
  if (block.ramp.x !== 0) {
    const extent = block.max.x - block.min.x;
    if (extent <= 0) {
      return block.max.y;
    }
    const frac = block.ramp.x > 0
      ? (x - block.min.x) / extent
      : (block.max.x - x) / extent;
    return block.min.y + frac * rise;
  }
  const extent = block.max.z - block.min.z;
  if (extent <= 0) {
    return block.max.y;
  }
  const frac = block.ramp.z > 0
    ? (z - block.min.z) / extent
    : (block.max.z - z) / extent;
  return block.min.y + frac * rise;
}

/**
 * Gradient of a ramp's slope plane: surfaceY grows by gx per x and gz per z.
 * @param {object} block - Stored block.
 * @returns {?{x: number, z: number}} Gradient, or null for a plain box.
 */
export function rampGradient(block) {
  if (!block.ramp) {
    return null;
  }
  const rise = block.max.y - block.min.y;
  if (block.ramp.x !== 0) {
    const extent = block.max.x - block.min.x;
    return { x: extent > 0 ? (block.ramp.x * rise) / extent : 0, z: 0 };
  }
  const extent = block.max.z - block.min.z;
  return { x: 0, z: extent > 0 ? (block.ramp.z * rise) / extent : 0 };
}

/**
 * Upward normal of a ramp's slope face.
 * @param {object} block - Stored block.
 * @returns {?{x: number, y: number, z: number}} Unit normal, or null.
 */
export function rampNormal(block) {
  const grad = rampGradient(block);
  if (!grad) {
    return null;
  }
  const len = Math.sqrt(grad.x * grad.x + 1 + grad.z * grad.z);
  return { x: -grad.x / len, y: 1 / len, z: -grad.z / len };
}

/**
 * Whether a character can stand on a block's top surface.
 * @param {object} block - Stored block.
 * @returns {boolean} True for boxes and for ramps up to about 45 degrees.
 */
export function isWalkableTop(block) {
  const normal = rampNormal(block);
  return !normal || normal.y >= WALKABLE_NORMAL_Y;
}

/**
 * Highest top-surface point of a block inside an XZ rectangle.
 * @param {object} block - Stored block.
 * @param {number} minX - Rectangle minimum x.
 * @param {number} maxX - Rectangle maximum x.
 * @param {number} minZ - Rectangle minimum z.
 * @param {number} maxZ - Rectangle maximum z.
 * @returns {?number} Highest surface height, or null without area overlap.
 */
export function surfaceTopInRect(block, minX, maxX, minZ, maxZ) {
  const ox0 = Math.max(minX, block.min.x);
  const ox1 = Math.min(maxX, block.max.x);
  const oz0 = Math.max(minZ, block.min.z);
  const oz1 = Math.min(maxZ, block.max.z);
  if (ox1 - ox0 <= EPS || oz1 - oz0 <= EPS) {
    return null;
  }
  if (!block.ramp) {
    return block.max.y;
  }
  // The slope is linear, so its highest point in the rectangle is a corner.
  let best = -Infinity;
  for (const x of [ox0, ox1]) {
    for (const z of [oz0, oz1]) {
      best = Math.max(best, surfaceYAt(block, x, z));
    }
  }
  return best;
}

/**
 * Test whether a point is inside a block, ramps included. Boundary counts.
 * @param {object} block - Stored block.
 * @param {{x: number, y: number, z: number}} p - Point to test.
 * @returns {boolean} True when the point is in the solid.
 */
export function blockContainsPoint(block, p) {
  if (p.x < block.min.x - EPS || p.x > block.max.x + EPS
    || p.y < block.min.y - EPS
    || p.z < block.min.z - EPS || p.z > block.max.z + EPS) {
    return false;
  }
  if (!block.ramp) {
    return p.y <= block.max.y + EPS;
  }
  const surface = surfaceYAt(block, p.x, p.z);
  return surface !== null && p.y <= surface + EPS;
}

/**
 * Test whether an AABB penetrates a block. Touching faces do not count,
 * and ramps use their wedge shape rather than the full bounding box.
 * @param {{min: object, max: object}} aabb - Query box.
 * @param {object} block - Stored block.
 * @returns {boolean} True when the box penetrates the solid.
 */
export function aabbOverlapsBlock(aabb, block) {
  const top = surfaceTopInRect(block, aabb.min.x, aabb.max.x, aabb.min.z, aabb.max.z);
  if (top === null) {
    return false;
  }
  return aabb.min.y < top - EPS && aabb.max.y > block.min.y + EPS;
}

/**
 * Highest walkable surface at or below a height, under one point.
 * @param {object} world - World from createWorld.
 * @param {number} x - Point x.
 * @param {number} z - Point z.
 * @param {number} [fromY=Infinity] - Highest surface accepted.
 * @returns {?number} Surface height, or null when nothing is there.
 */
export function groundHeightAt(world, x, z, fromY = Infinity) {
  if (!world || !world.blocks) {
    return null;
  }
  let best = null;
  for (const block of world.blocks) {
    if (!isWalkableTop(block)) {
      continue;
    }
    const surface = surfaceYAt(block, x, z);
    if (surface === null || surface > fromY + EPS) {
      continue;
    }
    if (best === null || surface > best) {
      best = surface;
    }
  }
  return best;
}

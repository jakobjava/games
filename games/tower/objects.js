// Junk Tower object catalog: convex polygon and circle shapes in metres,
// centred on their own origin. Easy shapes are weighted more heavily than
// the awkward ones in the shared drop sequence.

// Clear vertical gap the crane steers for between the bottom of the
// held object and the highest point of any object already in the
// lane. It exceeds the largest reach increase from one 45-degree
// rotation step, so turning the held object never dips it into the
// tower while the crane reels up.
export const CRANE_CLEARANCE_METRES = 1.1;

// Hard floor gap: the held object's bottom is never left closer than
// this to any object, even for a tick or two while the crane is
// reeling up to the full clearance above.
export const CRANE_MIN_CLEARANCE_METRES = 0.06;

/**
 * Build the four corners of a box, counter-clockwise from bottom left.
 * @param {number} width - The box width in metres.
 * @param {number} height - The box height in metres.
 * @returns {Array<Array<number>>} The corner points.
 */
function boxPoints(width, height) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  return [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ];
}

/**
 * Build a rounded ellipse outline, counter-clockwise from the right point.
 * @param {number} radiusX - The horizontal radius in metres.
 * @param {number} radiusY - The vertical radius in metres.
 * @param {number} sides - How many points the outline has.
 * @returns {Array<Array<number>>} The outline points.
 */
function ellipsePoints(radiusX, radiusY, sides) {
  // Offset by half a step so flat segments sit at the top and bottom
  // instead of single points the shape could rock on.
  const points = [];
  for (let index = 0; index < sides; index += 1) {
    const angle = ((index + 0.5) / sides) * Math.PI * 2;
    points.push([Math.cos(angle) * radiusX, Math.sin(angle) * radiusY]);
  }
  return points;
}

export const OBJECTS = [
  {
    id: 'crate', name: 'Crate', code: 'C', shape: 'polygon', easy: true,
    points: boxPoints(2.2, 1.5), radius: 0,
    density: 1, friction: 0.8, restitution: 0.03, color: 'wood', weight: 4,
  },
  {
    id: 'book', name: 'Book', code: 'B', shape: 'polygon', easy: true,
    points: boxPoints(2.5, 0.65), radius: 0,
    density: 0.8, friction: 0.75, restitution: 0.03, color: 'p5', weight: 4,
  },
  {
    id: 'pancake', name: 'Pancake', code: 'P', shape: 'polygon', easy: true,
    points: ellipsePoints(1.45, 0.28, 12), radius: 0,
    density: 0.9, friction: 0.85, restitution: 0.04, color: 'sand', weight: 3,
  },
  {
    id: 'plank', name: 'Plank', code: 'L', shape: 'polygon', easy: true,
    points: boxPoints(3.2, 0.5), radius: 0,
    density: 1, friction: 0.8, restitution: 0.03, color: 'wood', weight: 3,
  },
  {
    id: 'brick', name: 'Brick', code: 'R', shape: 'polygon', easy: true,
    points: boxPoints(2.0, 0.9), radius: 0,
    density: 1.2, friction: 0.85, restitution: 0.02, color: 'stone', weight: 3,
  },
  {
    id: 'fish', name: 'Fish', code: 'F', shape: 'polygon',
    points: [
      [-1.5, 0], [-0.8, -0.45], [0.9, -0.4], [1.5, 0], [0.9, 0.45], [-0.8, 0.5],
    ],
    radius: 0, density: 0.9, friction: 0.55, restitution: 0.16, color: 'water', weight: 1,
  },
  {
    id: 'duck', name: 'Rubber duck', code: 'D', shape: 'polygon',
    points: [
      [-1.3, -0.5], [1.05, -0.55], [1.3, -0.05], [0.95, 0.45],
      [-0.2, 0.6], [-1.05, 0.4],
    ],
    radius: 0, density: 0.6, friction: 0.5, restitution: 0.22, color: 'accent', weight: 1,
  },
  {
    id: 'teapot', name: 'Teapot', code: 'T', shape: 'polygon',
    points: [
      [-1.25, -0.55], [1.2, -0.55], [1.35, 0.1], [0.95, 0.55],
      [-0.95, 0.55], [-1.3, 0.1],
    ],
    radius: 0, density: 1.1, friction: 0.55, restitution: 0.16, color: 'p6', weight: 1,
  },
  {
    id: 'cone', name: 'Traffic cone', code: 'N', shape: 'polygon',
    points: [
      [-1.05, -0.9], [1.05, -0.9], [0.4, 0.95], [-0.4, 0.95],
    ],
    radius: 0, density: 0.7, friction: 0.6, restitution: 0.16, color: 'lava', weight: 1,
  },
  {
    id: 'anvil', name: 'Anvil', code: 'A', shape: 'polygon',
    points: [
      [-1.2, -0.7], [1.2, -0.7], [1.45, 0.65], [-1.45, 0.65],
    ],
    radius: 0, density: 1.8, friction: 0.7, restitution: 0.02, color: 'stone', weight: 1,
  },
  {
    id: 'cactus', name: 'Cactus pot', code: 'S', shape: 'polygon',
    points: [
      [-0.85, -1.0], [0.85, -1.0], [1.05, 1.05], [-1.05, 1.05],
    ],
    radius: 0, density: 1.2, friction: 0.6, restitution: 0.05, color: 'grass', weight: 1,
  },
  {
    id: 'watermelon', name: 'Watermelon', code: 'W', shape: 'polygon',
    points: ellipsePoints(1.25, 0.8, 12), radius: 0,
    density: 1, friction: 0.5, restitution: 0.18, color: 'grass', weight: 1,
  },
];

const objectsById = new Map(OBJECTS.map((entry) => [entry.id, entry]));
const objectsByCode = new Map(OBJECTS.map((entry) => [entry.code, entry]));
const totalWeight = OBJECTS.reduce((sum, entry) => sum + entry.weight, 0);

/**
 * Look up an object definition by its id.
 * @param {string} id - The object id.
 * @returns {object} The object definition.
 */
export function objectById(id) {
  return objectsById.get(id) || OBJECTS[0];
}

/**
 * Look up an object definition by its one-letter view code.
 * @param {string} code - The view code.
 * @returns {?object} The object definition, or null when unknown.
 */
export function objectByCode(code) {
  return objectsByCode.get(code) || null;
}

/**
 * Pick the next object id by weight.
 * @param {object} rng - The seeded random generator.
 * @returns {string} The picked object id.
 */
export function pickObjectId(rng) {
  let roll = rng.next() * totalWeight;
  for (const entry of OBJECTS) {
    roll -= entry.weight;
    if (roll < 0) return entry.id;
  }
  return OBJECTS[OBJECTS.length - 1].id;
}

/**
 * Rotate an object's outline points by an angle.
 * @param {object} def - The object definition.
 * @param {number} angle - The rotation in radians, counter-clockwise.
 * @returns {Array<Array<number>>} The rotated points (empty for circles).
 */
export function rotatedPoints(def, angle) {
  if (!def || def.shape !== 'polygon') return [];
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return def.points.map(([x, y]) => [x * cosine - y * sine, x * sine + y * cosine]);
}

/**
 * How far the object's top reaches above its centre at an angle.
 * @param {object} def - The object definition.
 * @param {number} angle - The rotation in radians.
 * @returns {number} The top offset in metres.
 */
export function objectTopOffset(def, angle) {
  if (!def) return 0;
  if (def.shape === 'circle') return def.radius;
  let top = -Infinity;
  for (const point of rotatedPoints(def, angle)) {
    if (point[1] > top) top = point[1];
  }
  return top === -Infinity ? 0 : top;
}

/**
 * How far the object's bottom reaches below its centre at an angle.
 * @param {object} def - The object definition.
 * @param {number} angle - The rotation in radians.
 * @returns {number} The bottom offset in metres.
 */
export function objectBottomOffset(def, angle) {
  if (!def) return 0;
  if (def.shape === 'circle') return def.radius;
  let bottom = Infinity;
  for (const point of rotatedPoints(def, angle)) {
    if (point[1] < bottom) bottom = point[1];
  }
  return bottom === Infinity ? 0 : -bottom;
}

/**
 * Score one rotation step by how wide and flat its underside is.
 * @param {object} def - The object definition.
 * @param {number} steps - The rotation in 45 degree steps.
 * @returns {number} The flatness score, higher is flatter.
 */
function rotationScore(def, steps) {
  const points = rotatedPoints(def, (steps * Math.PI) / 4);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
  }
  let supportMin = Infinity;
  let supportMax = -Infinity;
  for (const point of points) {
    if (point[1] <= minY + 0.12) {
      supportMin = Math.min(supportMin, point[0]);
      supportMax = Math.max(supportMax, point[0]);
    }
  }
  const support = supportMax === -Infinity ? 0 : supportMax - supportMin;
  const centre = supportMax === -Infinity ? 0 : (supportMax + supportMin) / 2;
  return support * 1.4 - (maxY - minY) * 0.55 - Math.abs(centre) * 0.3;
}

/**
 * Find the flattest rotation for an object, in 45 degree steps.
 * @param {object} def - The object definition.
 * @returns {number} The best step count from 0 to 7.
 */
export function bestRotationSteps(def) {
  if (!def || def.shape === 'circle') return 0;
  let bestSteps = 0;
  let bestScore = -Infinity;
  for (let steps = 0; steps < 8; steps += 1) {
    const score = rotationScore(def, steps);
    if (score > bestScore + 1e-9) {
      bestScore = score;
      bestSteps = steps;
    }
  }
  return bestSteps;
}

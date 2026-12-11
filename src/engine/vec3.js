// Plain-object 3D vectors: {x, y, z} with Y up.
// Same style as math.js: functions never mutate their inputs and return new
// objects, except the ones whose names end in Mut.
//
// Heading convention: yaw 0 looks down -Z, and positive yaw turns left
// (counter-clockwise seen from above), so yaw PI/2 looks down -X.

/**
 * Create a vector.
 * @param {number} [x=0] - The x component.
 * @param {number} [y=0] - The y component.
 * @param {number} [z=0] - The z component.
 * @returns {{x: number, y: number, z: number}} The vector.
 */
export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

/**
 * Add two vectors.
 * @param {{x: number, y: number, z: number}} a - First vector.
 * @param {{x: number, y: number, z: number}} b - Second vector.
 * @returns {{x: number, y: number, z: number}} The sum.
 */
export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/**
 * Subtract the second vector from the first.
 * @param {{x: number, y: number, z: number}} a - First vector.
 * @param {{x: number, y: number, z: number}} b - Second vector.
 * @returns {{x: number, y: number, z: number}} The difference.
 */
export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * Scale a vector by a scalar.
 * @param {{x: number, y: number, z: number}} a - The vector.
 * @param {number} s - The scale factor.
 * @returns {{x: number, y: number, z: number}} The scaled vector.
 */
export function scale(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

/**
 * Dot product of two vectors.
 * @param {{x: number, y: number, z: number}} a - First vector.
 * @param {{x: number, y: number, z: number}} b - Second vector.
 * @returns {number} The dot product.
 */
export function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Cross product of two vectors (right-handed, Y up).
 * @param {{x: number, y: number, z: number}} a - First vector.
 * @param {{x: number, y: number, z: number}} b - Second vector.
 * @returns {{x: number, y: number, z: number}} The cross product.
 */
export function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Length of a vector.
 * @param {{x: number, y: number, z: number}} a - The vector.
 * @returns {number} The length.
 */
export function length(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

/**
 * Squared length of a vector (avoids a square root).
 * @param {{x: number, y: number, z: number}} a - The vector.
 * @returns {number} The squared length.
 */
export function lengthSq(a) {
  return a.x * a.x + a.y * a.y + a.z * a.z;
}

/**
 * Distance between two points.
 * @param {{x: number, y: number, z: number}} a - First point.
 * @param {{x: number, y: number, z: number}} b - Second point.
 * @returns {number} The distance.
 */
export function distance(a, b) {
  return Math.sqrt(
    (a.x - b.x) * (a.x - b.x)
    + (a.y - b.y) * (a.y - b.y)
    + (a.z - b.z) * (a.z - b.z),
  );
}

/**
 * Unit vector in the same direction, or {0, 0, 0} for a zero vector.
 * @param {{x: number, y: number, z: number}} a - The vector.
 * @returns {{x: number, y: number, z: number}} The normalized vector.
 */
export function normalize(a) {
  const len = length(a);
  if (len === 0) {
    return { x: 0, y: 0, z: 0 };
  }
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

/**
 * Unit look direction from yaw and pitch angles in radians.
 * Yaw 0 looks down -Z, positive yaw turns left (counter-clockwise from
 * above), and positive pitch looks up.
 * @param {number} [yaw=0] - Heading angle in radians.
 * @param {number} [pitch=0] - Elevation angle in radians.
 * @returns {{x: number, y: number, z: number}} The unit look direction.
 */
export function fromYawPitch(yaw = 0, pitch = 0) {
  const cosPitch = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

/**
 * Add a vector into the first one, in place.
 * @param {{x: number, y: number, z: number}} a - Vector to mutate.
 * @param {{x: number, y: number, z: number}} b - Vector to add.
 * @returns {{x: number, y: number, z: number}} The mutated first vector.
 */
export function addMut(a, b) {
  a.x += b.x;
  a.y += b.y;
  a.z += b.z;
  return a;
}

/**
 * Subtract a vector from the first one, in place.
 * @param {{x: number, y: number, z: number}} a - Vector to mutate.
 * @param {{x: number, y: number, z: number}} b - Vector to subtract.
 * @returns {{x: number, y: number, z: number}} The mutated first vector.
 */
export function subMut(a, b) {
  a.x -= b.x;
  a.y -= b.y;
  a.z -= b.z;
  return a;
}

/**
 * Scale a vector in place.
 * @param {{x: number, y: number, z: number}} a - Vector to mutate.
 * @param {number} s - The scale factor.
 * @returns {{x: number, y: number, z: number}} The mutated first vector.
 */
export function scaleMut(a, s) {
  a.x *= s;
  a.y *= s;
  a.z *= s;
  return a;
}

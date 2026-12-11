// Plain-object 2D vectors, scalar helpers, angle helpers and easing.
// Functions never mutate their inputs and return new objects, except the
// ones whose names end in Mut.

/**
 * Create a vector.
 * @param {number} [x=0] - The x component.
 * @param {number} [y=0] - The y component.
 * @returns {{x: number, y: number}} The vector.
 */
export function vec(x = 0, y = 0) {
  return { x, y };
}

/**
 * Add two vectors.
 * @param {{x: number, y: number}} a - First vector.
 * @param {{x: number, y: number}} b - Second vector.
 * @returns {{x: number, y: number}} The sum.
 */
export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

/**
 * Subtract the second vector from the first.
 * @param {{x: number, y: number}} a - First vector.
 * @param {{x: number, y: number}} b - Second vector.
 * @returns {{x: number, y: number}} The difference.
 */
export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

/**
 * Scale a vector by a scalar.
 * @param {{x: number, y: number}} a - The vector.
 * @param {number} s - The scale factor.
 * @returns {{x: number, y: number}} The scaled vector.
 */
export function scale(a, s) {
  return { x: a.x * s, y: a.y * s };
}

/**
 * Dot product of two vectors.
 * @param {{x: number, y: number}} a - First vector.
 * @param {{x: number, y: number}} b - Second vector.
 * @returns {number} The dot product.
 */
export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

/**
 * Scalar z of the 2D cross product.
 * @param {{x: number, y: number}} a - First vector.
 * @param {{x: number, y: number}} b - Second vector.
 * @returns {number} The cross product.
 */
export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

/**
 * Length of a vector.
 * @param {{x: number, y: number}} a - The vector.
 * @returns {number} The length.
 */
export function length(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

/**
 * Squared length of a vector (avoids a square root).
 * @param {{x: number, y: number}} a - The vector.
 * @returns {number} The squared length.
 */
export function lengthSq(a) {
  return a.x * a.x + a.y * a.y;
}

/**
 * Distance between two points.
 * @param {{x: number, y: number}} a - First point.
 * @param {{x: number, y: number}} b - Second point.
 * @returns {number} The distance.
 */
export function distance(a, b) {
  return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
}

/**
 * Unit vector in the same direction, or {0, 0} for a zero vector.
 * @param {{x: number, y: number}} a - The vector.
 * @returns {{x: number, y: number}} The normalized vector.
 */
export function normalize(a) {
  const len = length(a);
  if (len === 0) {
    return { x: 0, y: 0 };
  }
  return { x: a.x / len, y: a.y / len };
}

/**
 * Rotate a vector by an angle in radians.
 * @param {{x: number, y: number}} a - The vector.
 * @param {number} angle - The angle in radians.
 * @returns {{x: number, y: number}} The rotated vector.
 */
export function rotate(a, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: a.x * cos - a.y * sin, y: a.x * sin + a.y * cos };
}

/**
 * Vector of the given length pointing along an angle.
 * @param {number} angle - The angle in radians.
 * @param {number} [len=1] - The length.
 * @returns {{x: number, y: number}} The vector.
 */
export function fromAngle(angle, len = 1) {
  return { x: len * Math.cos(angle), y: len * Math.sin(angle) };
}

/**
 * Angle of a vector in radians, in (-PI, PI].
 * @param {{x: number, y: number}} a - The vector.
 * @returns {number} The angle.
 */
export function angleOf(a) {
  return Math.atan2(a.y, a.x);
}

/**
 * Rotate a vector 90 degrees counter-clockwise: {-y, x}.
 * @param {{x: number, y: number}} a - The vector.
 * @returns {{x: number, y: number}} The perpendicular vector.
 */
export function perp(a) {
  return { x: -a.y, y: a.x };
}

/**
 * Add a vector into the first one, in place.
 * @param {{x: number, y: number}} a - Vector to mutate.
 * @param {{x: number, y: number}} b - Vector to add.
 * @returns {{x: number, y: number}} The mutated first vector.
 */
export function addMut(a, b) {
  a.x += b.x;
  a.y += b.y;
  return a;
}

/**
 * Scale a vector in place.
 * @param {{x: number, y: number}} a - Vector to mutate.
 * @param {number} s - The scale factor.
 * @returns {{x: number, y: number}} The mutated vector.
 */
export function scaleMut(a, s) {
  a.x *= s;
  a.y *= s;
  return a;
}

/**
 * Clamp a value between min and max.
 * @param {number} v - The value.
 * @param {number} min - The lower bound.
 * @param {number} max - The upper bound.
 * @returns {number} The clamped value.
 */
export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/**
 * Linear interpolation between a and b.
 * @param {number} a - Start value.
 * @param {number} b - End value.
 * @param {number} t - Fraction along the way.
 * @returns {number} The interpolated value.
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Inverse of lerp: where v sits between a and b, as a fraction.
 * @param {number} a - Start value.
 * @param {number} b - End value.
 * @param {number} v - The value to locate.
 * @returns {number} The fraction (0 when a and b are equal).
 */
export function invLerp(a, b, v) {
  if (b === a) {
    return 0;
  }
  return (v - a) / (b - a);
}

/**
 * Move a value toward a target by at most maxStep.
 * @param {number} value - The current value.
 * @param {number} target - Where to head.
 * @param {number} maxStep - The most to move.
 * @returns {number} The new value.
 */
export function approach(value, target, maxStep) {
  const diff = target - value;
  const step = Math.abs(maxStep);
  if (diff > step) {
    return value + step;
  }
  if (diff < -step) {
    return value - step;
  }
  return target;
}

/**
 * Wrap an angle to (-PI, PI].
 * @param {number} angle - The angle in radians.
 * @returns {number} The wrapped angle.
 */
export function wrapAngle(angle) {
  const twoPi = Math.PI * 2;
  let wrapped = angle % twoPi;
  if (wrapped <= -Math.PI) {
    wrapped += twoPi;
  } else if (wrapped > Math.PI) {
    wrapped -= twoPi;
  }
  return wrapped;
}

/**
 * Interpolate between two angles the shortest way round.
 * @param {number} a - Start angle in radians.
 * @param {number} b - End angle in radians.
 * @param {number} t - Fraction along the way.
 * @returns {number} The interpolated angle.
 */
export function lerpAngle(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

/**
 * Round to 1 decimal place, returning a number (never negative zero).
 * @param {number} v - The value.
 * @returns {number} The rounded value.
 */
export function round1(v) {
  const rounded = Math.round(v * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Round to 2 decimal places, returning a number (never negative zero).
 * @param {number} v - The value.
 * @returns {number} The rounded value.
 */
export function round2(v) {
  const rounded = Math.round(v * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Easing functions of t in [0, 1]; each returns 0 at t = 0 and 1 at t = 1.
 */
export const ease = {
  linear(t) {
    return t;
  },
  inQuad(t) {
    return t * t;
  },
  outQuad(t) {
    return 1 - (1 - t) * (1 - t);
  },
  inOutQuad(t) {
    if (t < 0.5) {
      return 2 * t * t;
    }
    const u = -2 * t + 2;
    return 1 - (u * u) / 2;
  },
  outCubic(t) {
    const u = 1 - t;
    return 1 - u * u * u;
  },
  inOutSine(t) {
    return -(Math.cos(Math.PI * t) - 1) / 2;
  },
  outBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const u = t - 1;
    return 1 + c3 * u * u * u + c1 * u * u;
  },
  outElastic(t) {
    if (t === 0 || t === 1) {
      return t;
    }
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

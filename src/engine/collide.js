// Collision helpers for circles, segments and rectangles.
//
// Normals always point from the other shape toward the first shape, so
// resolving a contact means moving the first shape by normal * depth.
// Touching counts as a contact with depth 0.

import { clamp } from './math.js';

/**
 * Scalar z of a 2D cross product from components.
 * @param {number} ax - First vector x.
 * @param {number} ay - First vector y.
 * @param {number} bx - Second vector x.
 * @param {number} by - Second vector y.
 * @returns {number} The cross product.
 */
function cross2(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

/**
 * Closest point on a segment to a point.
 * @param {{x: number, y: number}} p - The point.
 * @param {{x: number, y: number}} a - Segment start.
 * @param {{x: number, y: number}} b - Segment end.
 * @returns {{x: number, y: number, t: number}} Closest point and its
 *   parameter along the segment, in [0, 1].
 */
export function closestPointOnSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = 0;
  if (lenSq > 0) {
    t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
  }
  return { x: a.x + abx * t, y: a.y + aby * t, t };
}

/**
 * Test two circles.
 * @param {{x: number, y: number}} c1 - Center of the first circle.
 * @param {number} r1 - Radius of the first circle.
 * @param {{x: number, y: number}} c2 - Center of the second circle.
 * @param {number} r2 - Radius of the second circle.
 * @returns {?{nx: number, ny: number, depth: number}} Contact, or null.
 *   Identical centers use the normal {1, 0}.
 */
export function circleCircle(c1, r1, c2, r2) {
  const dx = c1.x - c2.x;
  const dy = c1.y - c2.y;
  const radii = r1 + r2;
  const distSq = dx * dx + dy * dy;
  if (distSq > radii * radii) {
    return null;
  }
  if (distSq === 0) {
    return { nx: 1, ny: 0, depth: radii };
  }
  const dist = Math.sqrt(distSq);
  return { nx: dx / dist, ny: dy / dist, depth: radii - dist };
}

/**
 * Test a circle against a segment (with round end caps).
 * @param {{x: number, y: number}} c - The circle center.
 * @param {number} r - The circle radius.
 * @param {{x: number, y: number}} a - Segment start.
 * @param {{x: number, y: number}} b - Segment end.
 * @returns {?{nx: number, ny: number, depth: number, px: number, py: number}}
 *   Contact with the closest point on the segment, or null.
 */
export function circleSegment(c, r, a, b) {
  const closest = closestPointOnSegment(c, a, b);
  const dx = c.x - closest.x;
  const dy = c.y - closest.y;
  const distSq = dx * dx + dy * dy;
  if (distSq > r * r) {
    return null;
  }
  if (distSq === 0) {
    // Center on the segment: any perpendicular pushes it off, so use the
    // segment's own perpendicular to stay deterministic.
    const segX = b.x - a.x;
    const segY = b.y - a.y;
    const segLenSq = segX * segX + segY * segY;
    if (segLenSq === 0) {
      return { nx: 1, ny: 0, depth: r, px: closest.x, py: closest.y };
    }
    const segLen = Math.sqrt(segLenSq);
    return { nx: -segY / segLen, ny: segX / segLen, depth: r, px: closest.x, py: closest.y };
  }
  const dist = Math.sqrt(distSq);
  return { nx: dx / dist, ny: dy / dist, depth: r - dist, px: closest.x, py: closest.y };
}

/**
 * Test a circle against an axis-aligned rectangle.
 * @param {{x: number, y: number}} c - The circle center.
 * @param {number} r - The circle radius.
 * @param {{x: number, y: number, w: number, h: number}} rect - Rectangle
 *   with x/y as the top left corner.
 * @returns {?{nx: number, ny: number, depth: number}} Contact, or null.
 *   A center inside the rect is pushed out along the shortest axis.
 */
export function circleRect(c, r, rect) {
  const closestX = clamp(c.x, rect.x, rect.x + rect.w);
  const closestY = clamp(c.y, rect.y, rect.y + rect.h);
  const dx = c.x - closestX;
  const dy = c.y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq > 0) {
    if (distSq > r * r) {
      return null;
    }
    const dist = Math.sqrt(distSq);
    return { nx: dx / dist, ny: dy / dist, depth: r - dist };
  }
  // Center inside (or on) the rect: shortest way out is to the nearest edge,
  // plus the radius so the circle ends up fully outside.
  const left = c.x - rect.x;
  const right = rect.x + rect.w - c.x;
  const top = c.y - rect.y;
  const bottom = rect.y + rect.h - c.y;
  let nx = -1;
  let ny = 0;
  let nearest = left;
  if (right < nearest) {
    nearest = right;
    nx = 1;
    ny = 0;
  }
  if (top < nearest) {
    nearest = top;
    nx = 0;
    ny = -1;
  }
  if (bottom < nearest) {
    nearest = bottom;
    nx = 0;
    ny = 1;
  }
  return { nx, ny, depth: nearest + r };
}

/**
 * Test whether a point is inside a simple polygon (even-odd rule).
 * @param {{x: number, y: number}} p - The point.
 * @param {Array<{x: number, y: number}>} points - Polygon corners.
 * @returns {boolean} True when the point is inside.
 */
export function pointInPolygon(p, points) {
  if (!points || points.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const crossesRay = (yi > p.y) !== (yj > p.y)
      && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (crossesRay) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Intersect two segments.
 * @param {{x: number, y: number}} p1 - First segment start.
 * @param {{x: number, y: number}} p2 - First segment end.
 * @param {{x: number, y: number}} p3 - Second segment start.
 * @param {{x: number, y: number}} p4 - Second segment end.
 * @returns {?{x: number, y: number, t: number, u: number}} Intersection
 *   point with parameters along each segment, or null. Parallel segments
 *   (including collinear ones) return null.
 */
export function segmentIntersect(p1, p2, p3, p4) {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const denom = cross2(d1x, d1y, d2x, d2y);
  if (denom === 0) {
    return null;
  }
  const qpx = p3.x - p1.x;
  const qpy = p3.y - p1.y;
  const t = cross2(qpx, qpy, d2x, d2y) / denom;
  const u = cross2(qpx, qpy, d1x, d1y) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) {
    return null;
  }
  return { x: p1.x + d1x * t, y: p1.y + d1y * t, t, u };
}

/**
 * Earliest time a moving circle touches a segment (with its end caps).
 * The circle travels from c to c + velocity over t in [0, 1].
 * @param {{x: number, y: number}} c - Start center.
 * @param {{x: number, y: number}} velocity - Displacement over the step.
 * @param {number} r - The circle radius.
 * @param {{x: number, y: number}} a - Segment start.
 * @param {{x: number, y: number}} b - Segment end.
 * @returns {?number} Earliest time of impact in [0, 1], or null.
 */
export function sweepCircleSegment(c, velocity, r, a, b) {
  const startClosest = closestPointOnSegment(c, a, b);
  const startDx = c.x - startClosest.x;
  const startDy = c.y - startClosest.y;
  if (startDx * startDx + startDy * startDy <= r * r) {
    return 0;
  }

  const speedSq = velocity.x * velocity.x + velocity.y * velocity.y;
  if (speedSq === 0) {
    return null;
  }

  const candidates = [];

  // The boundary of the swept region (a capsule around the segment) is made
  // of two circles around the end points and two offset lines along the
  // segment. The first entry must cross one of those, so collect the times
  // where the center crosses each of them.
  for (const endpoint of [a, b]) {
    const ocx = c.x - endpoint.x;
    const ocy = c.y - endpoint.y;
    const linear = 2 * (ocx * velocity.x + ocy * velocity.y);
    const constant = ocx * ocx + ocy * ocy - r * r;
    const discriminant = linear * linear - 4 * speedSq * constant;
    if (discriminant < 0) {
      continue;
    }
    const root = Math.sqrt(discriminant);
    const t1 = (-linear - root) / (2 * speedSq);
    const t2 = (-linear + root) / (2 * speedSq);
    if (t1 >= 0 && t1 <= 1) {
      candidates.push(t1);
    }
    if (t2 >= 0 && t2 <= 1 && t2 !== t1) {
      candidates.push(t2);
    }
  }

  const segX = b.x - a.x;
  const segY = b.y - a.y;
  const segLenSq = segX * segX + segY * segY;
  if (segLenSq > 0) {
    const segLen = Math.sqrt(segLenSq);
    const ux = segX / segLen;
    const uy = segY / segLen;
    const nx = -uy;
    const ny = ux;
    const startOffset = (c.x - a.x) * nx + (c.y - a.y) * ny;
    const offsetVelocity = velocity.x * nx + velocity.y * ny;
    if (offsetVelocity !== 0) {
      for (const targetOffset of [r, -r]) {
        const t = (targetOffset - startOffset) / offsetVelocity;
        if (t < 0 || t > 1) {
          continue;
        }
        const px = c.x + velocity.x * t;
        const py = c.y + velocity.y * t;
        const along = (px - a.x) * ux + (py - a.y) * uy;
        if (along >= -1e-9 && along <= segLen + 1e-9) {
          candidates.push(t);
        }
      }
    }
  }

  candidates.sort((left, right) => left - right);
  for (const t of candidates) {
    const px = c.x + velocity.x * t;
    const py = c.y + velocity.y * t;
    const closest = closestPointOnSegment({ x: px, y: py }, a, b);
    const dx = px - closest.x;
    const dy = py - closest.y;
    if (Math.sqrt(dx * dx + dy * dy) <= r + 1e-9) {
      return clamp(t, 0, 1);
    }
  }
  return null;
}

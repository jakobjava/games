// Shell trajectory casting, shared by the simulation and the bots.
//
// A shell is cast as a point against wall rectangles grown by the shell
// radius, plus obstacle circles grown by the same amount. The cast either
// stops at the first obstacle or wall, bounces (while budget remains), or
// runs out of travel distance. Simulation shells advance one tick with
// this code, and bots search firing angles with exactly the same code, so
// a planned bounce shot behaves the same in play.

/**
 * Ray against one rectangle grown by radius, using the slab method.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {object} rect - Rectangle {x, y, w, h}.
 * @param {number} radius - Growth applied to every side.
 * @returns {?{dist: number, nx: number, ny: number}} Hit or null.
 */
function rayRect(px, py, dx, dy, rect, radius) {
  const minX = rect.x - radius;
  const maxX = rect.x + rect.w + radius;
  const minY = rect.y - radius;
  const maxY = rect.y + rect.h + radius;
  let tNear = -Infinity;
  let tFar = Infinity;
  let nearAxis = 0;
  if (Math.abs(dx) < 1e-12) {
    if (px < minX || px > maxX) {
      return null;
    }
  } else {
    let t1 = (minX - px) / dx;
    let t2 = (maxX - px) / dx;
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    if (t1 > tNear) {
      tNear = t1;
      nearAxis = 1;
    }
    if (t2 < tFar) {
      tFar = t2;
    }
  }
  if (Math.abs(dy) < 1e-12) {
    if (py < minY || py > maxY) {
      return null;
    }
  } else {
    let t1 = (minY - py) / dy;
    let t2 = (maxY - py) / dy;
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    if (t1 > tNear) {
      tNear = t1;
      nearAxis = 2;
    }
    if (t2 < tFar) {
      tFar = t2;
    }
  }
  if (tFar < 0 || tNear > tFar) {
    return null;
  }
  if (tNear < 0) {
    // Origin inside the grown rectangle: report the nearest face.
    const toLeft = px - minX;
    const toRight = maxX - px;
    const toTop = py - minY;
    const toBottom = maxY - py;
    let nearest = toLeft;
    let nx = -1;
    let ny = 0;
    if (toRight < nearest) {
      nearest = toRight;
      nx = 1;
      ny = 0;
    }
    if (toTop < nearest) {
      nearest = toTop;
      nx = 0;
      ny = -1;
    }
    if (toBottom < nearest) {
      nx = 0;
      ny = 1;
    }
    return { dist: 0, nx, ny };
  }
  if (nearAxis === 1) {
    return { dist: tNear, nx: dx > 0 ? -1 : 1, ny: 0 };
  }
  if (nearAxis === 2) {
    return { dist: tNear, nx: 0, ny: dy > 0 ? -1 : 1 };
  }
  return { dist: tNear, nx: dx > 0 ? -1 : 1, ny: 0 };
}

/**
 * Earliest ray hit against a list of wall rectangles grown by radius.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {Array<object>} walls - Wall rectangles.
 * @param {number} radius - Growth applied to every wall.
 * @returns {?{dist: number, nx: number, ny: number, x: number, y: number}} Hit or null.
 */
export function rayWalls(px, py, dx, dy, walls, radius) {
  let best = null;
  for (const wall of walls || []) {
    const hit = rayRect(px, py, dx, dy, wall, radius);
    if (hit && (!best || hit.dist < best.dist)) {
      best = {
        dist: hit.dist,
        nx: hit.nx,
        ny: hit.ny,
        x: px + dx * hit.dist,
        y: py + dy * hit.dist,
      };
    }
  }
  return best;
}

/**
 * Earliest distance along a unit ray where it touches a circle.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {number} cx - Circle center x.
 * @param {number} cy - Circle center y.
 * @param {number} radius - Circle radius (already grown for the shell).
 * @returns {?number} Distance along the ray, or null. Origin inside gives 0.
 */
export function rayCircle(px, py, dx, dy, cx, cy, radius) {
  const ocx = px - cx;
  const ocy = py - cy;
  const centreDistSq = ocx * ocx + ocy * ocy;
  if (centreDistSq <= radius * radius) {
    return 0;
  }
  const projection = -(ocx * dx + ocy * dy);
  if (projection < 0) {
    return null;
  }
  const closestSq = centreDistSq - projection * projection;
  const radiusSq = radius * radius;
  if (closestSq > radiusSq) {
    return null;
  }
  return projection - Math.sqrt(Math.max(0, radiusSq - closestSq));
}

/**
 * Cast a shell path with wall bounces and obstacle circles.
 * @param {number} startX - Start x (the muzzle position).
 * @param {number} startY - Start y.
 * @param {number} angle - Firing angle in radians.
 * @param {Array<object>} walls - Wall rectangles.
 * @param {Array<object>} obstacles - Circles {kind, id, ownerId, x, y, radius}.
 * @param {object} options - {maxBounces, maxDistance, shellRadius}.
 * @returns {object} {points, endDir, bouncesUsed, length, hit} where hit is
 *   null, {kind: 'wall', x, y, dist}, or an obstacle hit with dist and bounces.
 */
export function castShellPath(startX, startY, angle, walls, obstacles, options) {
  const opts = options || {};
  const maxBounces = typeof opts.maxBounces === 'number' ? opts.maxBounces : 3;
  const maxDistance = typeof opts.maxDistance === 'number' ? opts.maxDistance : 2600;
  const shellRadius = typeof opts.shellRadius === 'number' ? opts.shellRadius : 7;
  let px = startX;
  let py = startY;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  const points = [{ x: px, y: py }];
  let remaining = maxDistance;
  let length = 0;
  let bouncesUsed = 0;

  for (let leg = 0; leg < maxBounces + 3; leg += 1) {
    const wallHit = rayWalls(px, py, dx, dy, walls, shellRadius);
    const wallDist = wallHit ? wallHit.dist : Infinity;

    let bestObstacle = null;
    let bestDist = Infinity;
    for (const obstacle of obstacles || []) {
      const dist = rayCircle(px, py, dx, dy, obstacle.x, obstacle.y, obstacle.radius + shellRadius);
      if (dist !== null && dist < bestDist) {
        bestDist = dist;
        bestObstacle = obstacle;
      }
    }

    if (bestObstacle && bestDist <= wallDist && bestDist <= remaining) {
      const hitX = px + dx * bestDist;
      const hitY = py + dy * bestDist;
      points.push({ x: hitX, y: hitY });
      return {
        points,
        endDir: { x: dx, y: dy },
        bouncesUsed,
        length: length + bestDist,
        hit: {
          kind: bestObstacle.kind,
          id: bestObstacle.id,
          ownerId: bestObstacle.ownerId,
          x: hitX,
          y: hitY,
          dist: length + bestDist,
          bounces: bouncesUsed,
        },
      };
    }

    if (!wallHit || wallDist > remaining) {
      const endX = px + dx * remaining;
      const endY = py + dy * remaining;
      points.push({ x: endX, y: endY });
      return {
        points,
        endDir: { x: dx, y: dy },
        bouncesUsed,
        length: length + remaining,
        hit: null,
      };
    }

    points.push({ x: wallHit.x, y: wallHit.y });
    length += wallDist;
    remaining -= wallDist;
    if (bouncesUsed >= maxBounces) {
      return {
        points,
        endDir: { x: dx, y: dy },
        bouncesUsed,
        length,
        hit: { kind: 'wall', x: wallHit.x, y: wallHit.y, dist: length, bounces: bouncesUsed },
      };
    }

    // Reflect across the contacted face; a dead-on corner flips both axes.
    const bothAxes = wallHit.nx !== 0 && wallHit.ny !== 0;
    if (wallHit.nx !== 0 || bothAxes) {
      dx = -dx;
    }
    if (wallHit.ny !== 0 || bothAxes) {
      dy = -dy;
    }
    bouncesUsed += 1;
    // Nudge off the surface so the next leg does not see a zero hit.
    px = wallHit.x + dx * 0.05;
    py = wallHit.y + dy * 0.05;
    if (remaining <= 0) {
      points.push({ x: px, y: py });
      return {
        points,
        endDir: { x: dx, y: dy },
        bouncesUsed,
        length,
        hit: null,
      };
    }
  }
  return {
    points,
    endDir: { x: dx, y: dy },
    bouncesUsed,
    length,
    hit: null,
  };
}

/**
 * Closest distance from a point to a polyline of points.
 * @param {{x: number, y: number}} point - The point.
 * @param {Array<{x: number, y: number}>} points - Polyline points.
 * @returns {number} The smallest distance found.
 */
export function distanceToPath(point, points) {
  let best = Infinity;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 0) {
      t = ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const closestX = a.x + abx * t;
    const closestY = a.y + aby * t;
    const dist = Math.hypot(point.x - closestX, point.y - closestY);
    if (dist < best) {
      best = dist;
    }
  }
  return best;
}

/**
 * Smallest distance between two polylines (segment to segment).
 * @param {Array<{x: number, y: number}>} pointsA - First polyline.
 * @param {Array<{x: number, y: number}>} pointsB - Second polyline.
 * @returns {{dist: number, x: number, y: number}} Closest midpoint.
 */
export function closestBetweenPaths(pointsA, pointsB) {
  let best = { dist: Infinity, x: 0, y: 0 };
  for (let i = 1; i < pointsA.length; i += 1) {
    for (let j = 1; j < pointsB.length; j += 1) {
      const a1 = pointsA[i - 1];
      const a2 = pointsA[i];
      const b1 = pointsB[j - 1];
      const b2 = pointsB[j];
      for (let step = 0; step <= 4; step += 1) {
        const t = step / 4;
        const px = a1.x + (a2.x - a1.x) * t;
        const py = a1.y + (a2.y - a1.y) * t;
        const dist = distanceToPath({ x: px, y: py }, [b1, b2]);
        if (dist < best.dist) {
          const closest = closestPointOnSegment({ x: px, y: py }, b1, b2);
          best = { dist, x: (px + closest.x) / 2, y: (py + closest.y) / 2 };
        }
      }
    }
  }
  return best;
}

/**
 * Closest point on a segment to a point.
 * @param {{x: number, y: number}} point - The point.
 * @param {{x: number, y: number}} a - Segment start.
 * @param {{x: number, y: number}} b - Segment end.
 * @returns {{x: number, y: number}} The closest point.
 */
function closestPointOnSegment(point, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = 0;
  if (lenSq > 0) {
    t = ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  return { x: a.x + abx * t, y: a.y + aby * t };
}

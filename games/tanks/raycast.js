// Ray casting primitives for shell flight and bot sight lines:
// rectangles, rotated rectangles, circles and thick segments.
//
// A shell is cast as a point against wall rectangles grown by the shell
// radius, plus obstacle circles grown by the same amount. The cast either
// stops at the first obstacle or wall, bounces (while budget remains), or
// runs out of travel distance. Simulation shells advance one tick with
// this code, and bots search firing angles with exactly the same code, so
// a planned bounce shot behaves the same in play.
//
// Arena extras ride along in the options: rotated (diagonal) walls and
// pillar circles bounce like walls, low walls are simply not passed for
// shells, mirror walls reflect for free (their whole job), closed gates
// bounce like walls, bumpers bounce off their round face, crates and
// switches and barrels arrive as obstacles, and teleporters warp the cast
// to the paired exit keeping the direction. Warp points in the returned
// polyline carry `warp: true` so distance helpers skip the jump segment.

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
 * Ray against one rotated rectangle grown by radius, by casting in the
 * rectangle's local frame and rotating the normal back.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {object} rect - Rotated rectangle {cx, cy, w, h, angle}.
 * @param {number} radius - Growth applied to every side.
 * @returns {?{dist: number, nx: number, ny: number, x: number, y: number}} Hit or null.
 */
export function rayRotatedRect(px, py, dx, dy, rect, radius) {
  const angle = rect.angle || 0;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const vx = -uy;
  const vy = ux;
  const relX = px - rect.cx;
  const relY = py - rect.cy;
  const local = rayRect(
    relX * ux + relY * uy,
    relX * vx + relY * vy,
    dx * ux + dy * uy,
    dx * vx + dy * vy,
    { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h },
    radius,
  );
  if (!local) {
    return null;
  }
  return {
    dist: local.dist,
    nx: local.nx * ux + local.ny * vx,
    ny: local.nx * uy + local.ny * vy,
    x: px + dx * local.dist,
    y: py + dy * local.dist,
  };
}

/**
 * Ray against a thick segment (a capsule around a-b) grown by radius.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {number} ax - Segment start x.
 * @param {number} ay - Segment start y.
 * @param {number} bx - Segment end x.
 * @param {number} by - Segment end y.
 * @param {number} radius - Capsule radius (already grown for the shell).
 * @returns {?{dist: number, nx: number, ny: number, x: number, y: number}} Hit or null.
 */
export function raySegment(px, py, dx, dy, ax, ay, bx, by, radius) {
  let best = null;
  const consider = (dist, nx, ny) => {
    if (dist === null || dist === undefined || dist < 0) {
      return;
    }
    if (!best || dist < best.dist) {
      best = { dist, nx, ny, x: px + dx * dist, y: py + dy * dist };
    }
  };
  for (const [ex, ey] of [[ax, ay], [bx, by]]) {
    const dist = rayCircle(px, py, dx, dy, ex, ey, radius);
    if (dist !== null && radius > 0) {
      consider(dist, (px + dx * dist - ex) / radius, (py + dy * dist - ey) / radius);
    }
  }
  const sx = bx - ax;
  const sy = by - ay;
  const len = Math.hypot(sx, sy);
  if (len > 1e-9) {
    const ux = sx / len;
    const uy = sy / len;
    const nx = -uy;
    const ny = ux;
    const d0 = (px - ax) * nx + (py - ay) * ny;
    const denom = dx * nx + dy * ny;
    if (Math.abs(denom) > 1e-12) {
      for (const side of [radius, -radius]) {
        const t = (side - d0) / denom;
        if (t < 0) {
          continue;
        }
        const hx = px + dx * t;
        const hy = py + dy * t;
        const along = (hx - ax) * ux + (hy - ay) * uy;
        if (along < -0.001 || along > len + 0.001) {
          continue;
        }
        const sign = side >= 0 ? 1 : -1;
        const onx = nx * sign;
        const ony = ny * sign;
        if (onx * dx + ony * dy >= -1e-9) {
          continue;
        }
        consider(t, onx, ony);
      }
    }
  }
  return best;
}

/**
 * Endpoints of a segment-shaped prop (mirror wall or gate).
 * @param {object} prop - Prop {x, y, w, angle}.
 * @returns {{ax: number, ay: number, bx: number, by: number}} The ends.
 */
function segmentEnds(prop) {
  const angle = prop.angle || 0;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const half = (prop.w || 0) / 2;
  return {
    ax: prop.x - ux * half,
    ay: prop.y - uy * half,
    bx: prop.x + ux * half,
    by: prop.y + uy * half,
  };
}

/**
 * Earliest hit against every shell-blocking arena shape in the options:
 * rectangles, diagonals, pillar circles, mirror walls and closed gates.
 * Low walls are the caller's responsibility to leave out.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x (unit length).
 * @param {number} dy - Ray direction y (unit length).
 * @param {object} blocks - {walls, diagWalls, circleWalls, mirrors, gates}.
 * @param {number} radius - Growth for the shell.
 * @returns {?object} Hit {dist, nx, ny, x, y, kind, propId} or null.
 */
export function rayShellBlockers(px, py, dx, dy, blocks, radius) {
  const opts = blocks || {};
  let best = null;
  const consider = (hit, kind, propId) => {
    if (hit && (!best || hit.dist < best.dist)) {
      best = { ...hit, kind, propId: propId || null };
    }
  };
  consider(rayWalls(px, py, dx, dy, opts.walls, radius), 'wall', null);
  for (const diag of opts.diagWalls || []) {
    if (diag.low) {
      continue;
    }
    consider(rayRotatedRect(px, py, dx, dy, diag, radius), 'wall', null);
  }
  for (const circle of opts.circleWalls || []) {
    const dist = rayCircle(px, py, dx, dy, circle.x, circle.y, circle.r + radius);
    if (dist !== null) {
      const hx = px + dx * dist;
      const hy = py + dy * dist;
      const len = Math.hypot(hx - circle.x, hy - circle.y) || 1;
      consider({
        dist, nx: (hx - circle.x) / len, ny: (hy - circle.y) / len, x: hx, y: hy,
      }, 'wall', null);
    }
  }
  for (const mirror of opts.mirrors || []) {
    const ends = segmentEnds(mirror);
    consider(
      raySegment(px, py, dx, dy, ends.ax, ends.ay, ends.bx, ends.by, (mirror.h || 0) / 2 + radius),
      'mirror',
      mirror.id || null,
    );
  }
  for (const gate of opts.gates || []) {
    const ends = segmentEnds(gate);
    consider(
      raySegment(px, py, dx, dy, ends.ax, ends.ay, ends.bx, ends.by, (gate.h || 0) / 2 + radius),
      'gate',
      gate.id || null,
    );
  }
  return best;
}

/**
 * Reflect a direction across a unit normal.
 * @param {number} dx - Direction x.
 * @param {number} dy - Direction y.
 * @param {number} nx - Normal x.
 * @param {number} ny - Normal y.
 * @returns {{x: number, y: number}} The reflected direction.
 */
export function reflectDir(dx, dy, nx, ny) {
  const dot = dx * nx + dy * ny;
  return { x: dx - 2 * dot * nx, y: dy - 2 * dot * ny };
}

/**
 * Distance along a ray to a rect obstacle stored by centre.
 * @param {number} px - Ray origin x.
 * @param {number} py - Ray origin y.
 * @param {number} dx - Ray direction x.
 * @param {number} dy - Ray direction y.
 * @param {object} obstacle - Rect obstacle {x, y, w, h, angle}.
 * @param {number} radius - Shell growth.
 * @returns {?number} Distance or null.
 */
export function rayRectObstacle(px, py, dx, dy, obstacle, radius) {
  if (obstacle.angle) {
    const hit = rayRotatedRect(px, py, dx, dy, {
      cx: obstacle.x, cy: obstacle.y, w: obstacle.w, h: obstacle.h, angle: obstacle.angle,
    }, radius);
    return hit ? hit.dist : null;
  }
  const hit = rayRect(px, py, dx, dy, {
    x: obstacle.x - obstacle.w / 2, y: obstacle.y - obstacle.h / 2, w: obstacle.w, h: obstacle.h,
  }, radius);
  return hit ? hit.dist : null;
}


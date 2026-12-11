// Shell trajectory casting, shared by the simulation and the bots.
//
// A shell is cast against every arena shape in the options (see
// raycast.js for the ray primitives): walls, diagonals and pillars
// bounce, mirror walls reflect for free, closed gates bounce, bumpers
// bounce off their round face, crates and barrels and switches arrive
// as obstacles, and teleporters warp the cast to the paired exit.
// Simulation shells advance one tick with this code, and bots search
// firing angles with exactly the same code, so a planned bounce shot
// behaves the same in play. Warp points in the returned polyline carry
// `warp: true` so distance helpers skip the jump segment.

import {
  rayCircle, rayRectObstacle, rayShellBlockers, reflectDir,
} from './raycast.js';

export { rayWalls, rayCircle } from './raycast.js';

/**
 * Cast a shell path with wall bounces and obstacle circles.
 * @param {number} startX - Start x (the muzzle position).
 * @param {number} startY - Start y.
 * @param {number} angle - Firing angle in radians.
 * @param {Array<object>} walls - Wall rectangles.
 * @param {Array<object>} obstacles - Circles {kind, id, ownerId, x, y, radius}
 *   or rects {kind, id, shape: 'rect', x, y, w, h, angle}.
 * @param {object} options - {maxBounces, maxDistance, shellRadius, diagWalls,
 *   circleWalls, mirrors, gates, portals}. Portals are {id, x, y, r, exitId,
 *   exitX, exitY}; mirrors and gates are segment props {id, x, y, w, h, angle}.
 * @returns {object} {points, endDir, bouncesUsed, mirrorBounces, warps,
 *   length, hit} where hit is null, {kind: 'wall', x, y, dist}, or an
 *   obstacle hit with dist and bounces.
 */
export function castShellPath(startX, startY, angle, walls, obstacles, options) {
  const opts = options || {};
  const maxBounces = typeof opts.maxBounces === 'number' ? opts.maxBounces : 3;
  const maxDistance = typeof opts.maxDistance === 'number' ? opts.maxDistance : 2600;
  const shellRadius = typeof opts.shellRadius === 'number' ? opts.shellRadius : 7;
  const blocks = {
    walls,
    diagWalls: opts.diagWalls || [],
    circleWalls: opts.circleWalls || [],
    mirrors: opts.mirrors || [],
    gates: opts.gates || [],
  };
  const portals = opts.portals || [];
  let px = startX;
  let py = startY;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  const points = [{ x: px, y: py }];
  let remaining = maxDistance;
  let length = 0;
  let bouncesUsed = 0;
  let mirrorBounces = 0;
  const warps = [];
  const usedPortals = new Set();

  for (let leg = 0; leg < maxBounces + 12; leg += 1) {
    if (remaining <= 1e-9) {
      // End at the current origin (the bounce nudge point, just off the
      // surface), never parked exactly on a wall face.
      const last = points[points.length - 1];
      if (!last || Math.hypot(last.x - px, last.y - py) > 1e-9) {
        points.push({ x: px, y: py });
      }
      return {
        points, endDir: { x: dx, y: dy }, bouncesUsed, mirrorBounces, warps, length, hit: null,
      };
    }
    const wallHit = rayShellBlockers(px, py, dx, dy, blocks, shellRadius);
    const wallDist = wallHit ? wallHit.dist : Infinity;

    let bestObstacle = null;
    let bestDist = Infinity;
    for (const obstacle of obstacles || []) {
      let dist;
      if (obstacle.shape === 'rect') {
        dist = rayRectObstacle(px, py, dx, dy, obstacle, shellRadius);
      } else {
        dist = rayCircle(px, py, dx, dy, obstacle.x, obstacle.y, obstacle.radius + shellRadius);
      }
      if (dist !== null && dist < bestDist) {
        bestDist = dist;
        bestObstacle = obstacle;
      }
    }

    let bestPortal = null;
    let portalDist = Infinity;
    for (const portal of portals) {
      if (usedPortals.has(portal.id)) {
        continue;
      }
      const dist = rayCircle(px, py, dx, dy, portal.x, portal.y, portal.r);
      if (dist !== null && dist < portalDist) {
        portalDist = dist;
        bestPortal = portal;
      }
    }

    // Teleporter entry wins when it is the first thing met: the shot
    // reappears at the paired exit keeping its direction.
    if (bestPortal && portalDist <= remaining && portalDist <= wallDist && portalDist <= bestDist) {
      const entryX = px + dx * portalDist;
      const entryY = py + dy * portalDist;
      points.push({ x: entryX, y: entryY });
      length += portalDist;
      remaining -= portalDist;
      usedPortals.add(bestPortal.id);
      usedPortals.add(bestPortal.exitId);
      warps.push({
        propId: bestPortal.id, toPropId: bestPortal.exitId, x: bestPortal.exitX, y: bestPortal.exitY,
      });
      // Reappear just outside the exit circle, heading the same way, so
      // the next tick's cast does not instantly re-trigger the portal
      // the shell is standing in and ping-pong between the pair.
      px = bestPortal.exitX + dx * (bestPortal.r + shellRadius + 2);
      py = bestPortal.exitY + dy * (bestPortal.r + shellRadius + 2);
      points.push({ x: px, y: py, warp: true, propId: bestPortal.id });
      continue;
    }

    if (bestObstacle && bestObstacle.kind === 'bumper') {
      const hitX = px + dx * bestDist;
      const hitY = py + dy * bestDist;
      if (bestDist <= remaining && bouncesUsed < maxBounces) {
        let nx = hitX - bestObstacle.x;
        let ny = hitY - bestObstacle.y;
        const nlen = Math.hypot(nx, ny);
        if (nlen < 1e-9) {
          nx = -dx;
          ny = -dy;
        } else {
          nx /= nlen;
          ny /= nlen;
        }
        const reflected = reflectDir(dx, dy, nx, ny);
        dx = reflected.x;
        dy = reflected.y;
        points.push({ x: hitX, y: hitY });
        length += bestDist;
        remaining -= bestDist;
        bouncesUsed += 1;
        px = hitX + dx * 0.1;
        py = hitY + dy * 0.1;
        continue;
      }
      if (bestDist <= remaining) {
        points.push({ x: hitX, y: hitY });
        return {
          points,
          endDir: { x: dx, y: dy },
          bouncesUsed,
          mirrorBounces,
          warps,
          length: length + bestDist,
          hit: {
            kind: 'bumper',
            id: bestObstacle.id,
            propId: bestObstacle.id,
            ownerId: bestObstacle.ownerId,
            x: hitX,
            y: hitY,
            dist: length + bestDist,
            bounces: bouncesUsed,
          },
        };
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
        mirrorBounces,
        warps,
        length: length + bestDist,
        hit: {
          kind: bestObstacle.kind,
          id: bestObstacle.id,
          propId: bestObstacle.id,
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
        mirrorBounces,
        warps,
        length: length + remaining,
        hit: null,
      };
    }

    points.push({ x: wallHit.x, y: wallHit.y });
    length += wallDist;
    remaining -= wallDist;

    if (wallHit.kind === 'mirror') {
      // Mirror walls reflect perfectly and do not spend bounce budget;
      // the leg cap above still bounds pathological mirror loops.
      const reflected = reflectDir(dx, dy, wallHit.nx, wallHit.ny);
      dx = reflected.x;
      dy = reflected.y;
      mirrorBounces += 1;
      px = wallHit.x + dx * 0.05;
      py = wallHit.y + dy * 0.05;
      continue;
    }

    if (bouncesUsed >= maxBounces) {
      return {
        points,
        endDir: { x: dx, y: dy },
        bouncesUsed,
        mirrorBounces,
        warps,
        length,
        hit: {
          kind: wallHit.kind === 'gate' ? 'gate' : 'wall',
          propId: wallHit.propId,
          x: wallHit.x,
          y: wallHit.y,
          dist: length,
          bounces: bouncesUsed,
        },
      };
    }

    // Reflect across the contacted face. Axis faces flip one component;
    // diagonal and circle normals reflect properly through reflectDir.
    const reflected = reflectDir(dx, dy, wallHit.nx, wallHit.ny);
    dx = reflected.x;
    dy = reflected.y;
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
        mirrorBounces,
        warps,
        length,
        hit: null,
      };
    }
  }
  return {
    points,
    endDir: { x: dx, y: dy },
    bouncesUsed,
    mirrorBounces,
    warps,
    length,
    hit: null,
  };
}

/**
 * Closest distance from a point to a polyline of points. Warp segments
 * (points flagged `warp`, the jump between teleporter entry and exit) are
 * skipped: no shell travels that stretch of ground.
 * @param {{x: number, y: number}} point - The point.
 * @param {Array<{x: number, y: number}>} points - Polyline points.
 * @returns {number} The smallest distance found.
 */
export function distanceToPath(point, points) {
  let best = Infinity;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (b.warp) {
      continue;
    }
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
    if (pointsA[i].warp) {
      continue;
    }
    const a1 = pointsA[i - 1];
    const a2 = pointsA[i];
    for (let j = 1; j < pointsB.length; j += 1) {
      if (pointsB[j].warp) {
        continue;
      }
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

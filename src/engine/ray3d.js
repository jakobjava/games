// Raycasts for shooting and sight tests: against the world (boxes and
// wedge ramps), spheres, capsules and whole players.
//
// Directions need not be normalized; distances are always in world units
// along the normalized direction. Every hit is
//   { distance, point, normal, kind, id, blockIndex }
// with kind 'world', 'sphere', 'capsule', 'head' or 'body'. For world
// hits blockIndex is the block index and id is null; for target hits id
// is the target id (or null) and blockIndex is null.

import { queryBox, rampGradient, rampNormal } from './world3d.js';
import { PLAYER_RADIUS, PLAYER_HEIGHT } from './mover3d.js';
import { length } from './vec3.js';

const EPS = 1e-9;
// A ray starting inside a solid reports distance 0, unless it only grazes
// the surface it starts on (then it misses that solid entirely).
const INSIDE_PROBE = 1e-6;

// Normalized copy of a direction, or null when it has no length.
function unitDirection(direction) {
  if (!direction || !Number.isFinite(direction.x)
    || !Number.isFinite(direction.y) || !Number.isFinite(direction.z)) {
    return null;
  }
  const len = length(direction);
  if (len <= 0) return null;
  return { x: direction.x / len, y: direction.y / len, z: direction.z / len };
}

// Point at a distance along a ray.
function pointAt(origin, dir, distance) {
  return {
    x: origin.x + dir.x * distance,
    y: origin.y + dir.y * distance,
    z: origin.z + dir.z * distance,
  };
}

// Build a hit record.
function makeHit(origin, dir, distance, normal, kind, id, blockIndex) {
  return {
    distance,
    point: pointAt(origin, dir, distance),
    normal,
    kind,
    id: id === undefined ? null : id,
    blockIndex,
  };
}

// Whether a point is strictly inside a block (ramp slope face excluded).
// Tells a ray starting inside a solid from one starting on its surface.
function strictlyInside(block, p) {
  if (p.x <= block.min.x || p.x >= block.max.x
    || p.y <= block.min.y || p.y >= block.max.y
    || p.z <= block.min.z || p.z >= block.max.z) {
    return false;
  }
  if (!block.ramp) return true;
  const grad = rampGradient(block);
  const lowX = grad.x > 0 ? block.min.x : block.max.x;
  const lowZ = grad.z > 0 ? block.min.z : block.max.z;
  const plane = block.min.y + grad.x * (p.x - lowX) + grad.z * (p.z - lowZ);
  return p.y < plane - EPS;
}

// Ray against one block: slab test against the box, clipped by the slope
// half-space for ramps. The wedge is convex, so intersecting the two
// parameter intervals finds the entry point and its face.
function rayBlock(block, origin, dir) {
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mn = [block.min.x, block.min.y, block.min.z];
  const mx = [block.max.x, block.max.y, block.max.z];
  let tEnter = -Infinity;
  let tExit = Infinity;
  let enterAxis = -1;
  let enterSlope = false;
  for (let axis = 0; axis < 3; axis++) {
    if (d[axis] === 0) {
      if (o[axis] < mn[axis] || o[axis] > mx[axis]) return null;
      continue;
    }
    const t1 = (mn[axis] - o[axis]) / d[axis];
    const t2 = (mx[axis] - o[axis]) / d[axis];
    if (Math.min(t1, t2) > tEnter) {
      tEnter = Math.min(t1, t2);
      enterAxis = axis;
      enterSlope = false;
    }
    tExit = Math.min(tExit, Math.max(t1, t2));
  }
  if (block.ramp) {
    const grad = rampGradient(block);
    const lowX = grad.x > 0 ? block.min.x : block.max.x;
    const lowZ = grad.z > 0 ? block.min.z : block.max.z;
    // f(p) <= 0 is the solid side of the slope plane.
    const f0 = origin.y - (block.min.y
      + grad.x * (origin.x - lowX) + grad.z * (origin.z - lowZ));
    const fd = dir.y - grad.x * dir.x - grad.z * dir.z;
    if (fd > 0) {
      tExit = Math.min(tExit, -f0 / fd);
    } else if (fd < 0) {
      const tSlope = -f0 / fd;
      if (tSlope > tEnter) {
        tEnter = tSlope;
        enterSlope = true;
      }
    } else if (f0 > 0) {
      return null;
    }
  }
  if (tEnter > tExit || tExit < 0) return null;
  if (tEnter >= 0) {
    if (enterSlope) return { distance: tEnter, normal: rampNormal(block) };
    const normal = { x: 0, y: 0, z: 0 };
    normal[['x', 'y', 'z'][enterAxis]] = d[enterAxis] > 0 ? -1 : 1;
    return { distance: tEnter, normal };
  }
  // Origin inside or on the solid: a hit only when the ray actually goes
  // into the interior, not when it skims along a face from the surface.
  if (strictlyInside(block, pointAt(origin, dir, INSIDE_PROBE))) {
    return { distance: 0, normal: { x: -dir.x, y: -dir.y, z: -dir.z } };
  }
  return null;
}

// Ray against a sphere. The direction must be normalized.
function raySphereHit(origin, dir, center, radius) {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  let distance = -b - Math.sqrt(discriminant);
  if (distance < 0) {
    if (c >= 0) return null;
    distance = 0;
  }
  const point = pointAt(origin, dir, distance);
  const nx = point.x - center.x;
  const ny = point.y - center.y;
  const nz = point.z - center.z;
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (len <= 0) return { distance, normal: { x: -dir.x, y: -dir.y, z: -dir.z } };
  return { distance, normal: { x: nx / len, y: ny / len, z: nz / len } };
}

// Ray against a capsule: a segment with spherical caps (a cylinder plus
// the two end spheres). The direction must be normalized.
function rayCapsuleHit(origin, dir, a, b, radius) {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const segLenSq = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  if (segLenSq <= 0) return raySphereHit(origin, dir, a, radius);
  const segLen = Math.sqrt(segLenSq);
  const u = { x: ab.x / segLen, y: ab.y / segLen, z: ab.z / segLen };
  const w0 = { x: origin.x - a.x, y: origin.y - a.y, z: origin.z - a.z };

  // Origin inside the capsule is an immediate hit.
  const along0 = Math.min(segLen, Math.max(0, w0.x * u.x + w0.y * u.y + w0.z * u.z));
  const near = {
    x: origin.x - (a.x + u.x * along0),
    y: origin.y - (a.y + u.y * along0),
    z: origin.z - (a.z + u.z * along0),
  };
  const nearDistSq = near.x * near.x + near.y * near.y + near.z * near.z;
  if (nearDistSq < radius * radius) {
    const nearLen = Math.sqrt(nearDistSq);
    if (nearLen > EPS) {
      return {
        distance: 0,
        normal: { x: near.x / nearLen, y: near.y / nearLen, z: near.z / nearLen },
      };
    }
    return { distance: 0, normal: { x: -dir.x, y: -dir.y, z: -dir.z } };
  }

  let best = null;
  const consider = (hit) => {
    if (hit && hit.distance >= 0 && (!best || hit.distance < best.distance)) {
      best = hit;
    }
  };
  consider(raySphereHit(origin, dir, a, radius));
  consider(raySphereHit(origin, dir, b, radius));

  // Infinite cylinder around the segment, clipped to the segment span.
  const du = dir.x * u.x + dir.y * u.y + dir.z * u.z;
  const dv = { x: dir.x - u.x * du, y: dir.y - u.y * du, z: dir.z - u.z * du };
  const wu = w0.x * u.x + w0.y * u.y + w0.z * u.z;
  const wv = { x: w0.x - u.x * wu, y: w0.y - u.y * wu, z: w0.z - u.z * wu };
  const quadA = dv.x * dv.x + dv.y * dv.y + dv.z * dv.z;
  if (quadA > EPS) {
    const quadB = 2 * (dv.x * wv.x + dv.y * wv.y + dv.z * wv.z);
    const quadC = wv.x * wv.x + wv.y * wv.y + wv.z * wv.z - radius * radius;
    const discriminant = quadB * quadB - 4 * quadA * quadC;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      for (const distance of [(-quadB - root) / (2 * quadA), (-quadB + root) / (2 * quadA)]) {
        if (distance < 0) continue;
        const span = wu + distance * du;
        if (span < -EPS || span > segLen + EPS) continue;
        const clamped = Math.min(segLen, Math.max(0, span));
        const point = pointAt(origin, dir, distance);
        const nx = point.x - (a.x + u.x * clamped);
        const ny = point.y - (a.y + u.y * clamped);
        const nz = point.z - (a.z + u.z * clamped);
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (len <= 0) continue;
        consider({ distance, normal: { x: nx / len, y: ny / len, z: nz / len } });
      }
    }
  }
  return best;
}

/**
 * Raycast against the world only.
 * @param {object} world - World from createWorld.
 * @param {{x: number, y: number, z: number}} origin - Ray origin.
 * @param {{x: number, y: number, z: number}} direction - Ray direction.
 * @param {number} [maxDist=Infinity] - Furthest hit accepted.
 * @returns {?object} Closest hit, or null.
 */
export function raycastWorld(world, origin, direction, maxDist = Infinity) {
  const dir = unitDirection(direction);
  if (!dir || !world || !world.blocks || !(maxDist >= 0)) return null;
  let queryAabb;
  if (Number.isFinite(maxDist)) {
    const end = pointAt(origin, dir, maxDist);
    queryAabb = {
      min: {
        x: Math.min(origin.x, end.x),
        y: Math.min(origin.y, end.y),
        z: Math.min(origin.z, end.z),
      },
      max: {
        x: Math.max(origin.x, end.x),
        y: Math.max(origin.y, end.y),
        z: Math.max(origin.z, end.z),
      },
    };
  } else {
    if (!world.bounds) return null;
    queryAabb = world.bounds;
  }
  let best = null;
  let bestBlock = null;
  for (const block of queryBox(world, queryAabb)) {
    const hit = rayBlock(block, origin, dir);
    if (!hit || hit.distance > maxDist) continue;
    if (!best || hit.distance < best.distance) {
      best = hit;
      bestBlock = block;
    }
  }
  if (!best) return null;
  return makeHit(
    origin, dir, best.distance, best.normal, 'world', null,
    world.blocks.indexOf(bestBlock),
  );
}

/**
 * Raycast against one sphere.
 * @param {{x: number, y: number, z: number}} origin - Ray origin.
 * @param {{x: number, y: number, z: number}} direction - Ray direction.
 * @param {{x: number, y: number, z: number}} center - Sphere center.
 * @param {number} radius - Sphere radius.
 * @param {number} [maxDist=Infinity] - Furthest hit accepted.
 * @returns {?object} Closest hit (kind 'sphere'), or null.
 */
export function raycastSphere(origin, direction, center, radius, maxDist = Infinity) {
  const dir = unitDirection(direction);
  if (!dir || !center || !(radius >= 0) || !(maxDist >= 0)) return null;
  const hit = raySphereHit(origin, dir, center, radius);
  if (!hit || hit.distance > maxDist) return null;
  return makeHit(origin, dir, hit.distance, hit.normal, 'sphere', null, null);
}

/**
 * Raycast against one capsule (a segment with spherical caps).
 * @param {{x: number, y: number, z: number}} origin - Ray origin.
 * @param {{x: number, y: number, z: number}} direction - Ray direction.
 * @param {{x: number, y: number, z: number}} a - Segment start.
 * @param {{x: number, y: number, z: number}} b - Segment end.
 * @param {number} radius - Capsule radius.
 * @param {number} [maxDist=Infinity] - Furthest hit accepted.
 * @returns {?object} Closest hit (kind 'capsule'), or null.
 */
export function raycastCapsule(origin, direction, a, b, radius, maxDist = Infinity) {
  const dir = unitDirection(direction);
  if (!dir || !a || !b || !(radius >= 0) || !(maxDist >= 0)) return null;
  const hit = rayCapsuleHit(origin, dir, a, b, radius);
  if (!hit || hit.distance > maxDist) return null;
  return makeHit(origin, dir, hit.distance, hit.normal, 'capsule', null, null);
}

// Hitbox of one player for raycasts. The player stands at `pos` (the feet
// center; `feet` and `position` are accepted too), is `height` tall with
// a body of `radius`, and has a head sphere of `headRadius` on top. The
// body capsule runs from feet+radius up to the neck (height minus the
// head diameter), and the head is its own sphere, so hits report which
// part was struck.
function playerShapes(target) {
  const feet = target.pos || target.feet || target.position;
  if (!feet) return null;
  const height = target.height ?? PLAYER_HEIGHT;
  const radius = target.radius ?? PLAYER_RADIUS;
  const headRadius = target.headRadius ?? 0.32;
  const neckY = feet.y + Math.max(radius, height - 2 * headRadius);
  return {
    id: target.id === undefined ? null : target.id,
    headCenter: { x: feet.x, y: feet.y + height - headRadius, z: feet.z },
    headRadius,
    bodyA: { x: feet.x, y: feet.y + radius, z: feet.z },
    bodyB: { x: feet.x, y: neckY, z: feet.z },
    radius,
  };
}

/**
 * Raycast against a list of players (head sphere and body capsule each).
 * @param {{x: number, y: number, z: number}} origin - Ray origin.
 * @param {{x: number, y: number, z: number}} direction - Ray direction.
 * @param {Array<object>} players - Player hitbox targets.
 * @param {number} [maxDist=Infinity] - Furthest hit accepted.
 * @returns {?object} Closest hit (kind 'head' or 'body'), or null.
 */
export function raycastPlayers(origin, direction, players, maxDist = Infinity) {
  const dir = unitDirection(direction);
  if (!dir || !players || !(maxDist >= 0)) return null;
  let best = null;
  for (const target of players) {
    const shapes = playerShapes(target);
    if (!shapes) continue;
    const head = raySphereHit(origin, dir, shapes.headCenter, shapes.headRadius);
    const body = rayCapsuleHit(
      origin, dir, shapes.bodyA, shapes.bodyB, shapes.radius,
    );
    let hit = null;
    let kind = null;
    if (head && (!body || head.distance <= body.distance)) {
      hit = head;
      kind = 'head';
    } else if (body) {
      hit = body;
      kind = 'body';
    }
    if (!hit || hit.distance > maxDist) continue;
    if (!best || hit.distance < best.distance) {
      best = makeHit(origin, dir, hit.distance, hit.normal, kind, shapes.id, null);
    }
  }
  return best;
}

/**
 * Raycast against the world and any number of targets, returning the
 * closest hit overall. Targets are {kind: 'sphere', center, radius, id},
 * {kind: 'capsule', a, b, radius, id} or player targets with
 * {kind: 'player', id, pos, height, radius, headRadius}.
 * @param {{x: number, y: number, z: number}} origin - Ray origin.
 * @param {{x: number, y: number, z: number}} direction - Ray direction.
 * @param {object} [opts] - {world, targets, maxDist, ignoreId}.
 * @returns {?object} Closest hit, or null.
 */
export function raycast(origin, direction, opts = {}) {
  const options = opts || {};
  const maxDist = options.maxDist ?? Infinity;
  let best = null;
  const consider = (hit) => {
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  };
  if (options.world) {
    consider(raycastWorld(options.world, origin, direction, maxDist));
  }
  for (const target of options.targets || []) {
    if (options.ignoreId !== undefined && target.id === options.ignoreId) continue;
    if (target.kind === 'sphere') {
      const hit = raycastSphere(
        origin, direction, target.center, target.radius, maxDist,
      );
      if (hit) hit.id = target.id === undefined ? null : target.id;
      consider(hit);
    } else if (target.kind === 'capsule') {
      const hit = raycastCapsule(
        origin, direction, target.a, target.b, target.radius, maxDist,
      );
      if (hit) hit.id = target.id === undefined ? null : target.id;
      consider(hit);
    } else if (target.kind === 'player') {
      consider(raycastPlayers(origin, direction, [target], maxDist));
    }
  }
  return best;
}

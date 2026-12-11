// Geometry and body helpers for the props library. Pure functions only:
// no DOM, no clock, no randomness. A prop lives in a plane: (x, y) in 2D
// games and (x, z) in 3D games, with its `angle` pointing along +x when
// the angle is 0 (in 3D that direction is (cos angle, 0, sin angle)).
import { clamp, wrapAngle } from '../engine/math.js';
import { circleSegment } from '../engine/collide.js';

/**
 * Read a finite number or return the fallback.
 * @param {*} value - The candidate value.
 * @param {number} fallback - Returned for missing or non-finite values.
 * @returns {number} The usable number.
 */
export function numOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Unit direction of an angle in the (x, y) plane.
 * @param {number} angle - The angle in radians.
 * @returns {{x: number, y: number}} The direction.
 */
export function angleDir(angle) {
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

/**
 * Whether a body uses 3D fields (pos.z or z / vel.z or vz present).
 * @param {object} body - The body.
 * @returns {boolean} True for a 3D body.
 */
export function bodyIs3d(body) {
  if (!body || typeof body !== 'object') {
    return false;
  }
  return (Boolean(body.pos) && typeof body.pos.z === 'number')
    || typeof body.z === 'number'
    || (Boolean(body.vel) && typeof body.vel.z === 'number')
    || typeof body.vz === 'number';
}

/**
 * Position of a body in either storage style: {pos:{x,y,z}} or flat x/y/z.
 * @param {object} body - The body.
 * @returns {{x: number, y: number, z: number}} The position (z is 0 in 2D).
 */
export function bodyPos(body) {
  if (body && body.pos && typeof body.pos === 'object') {
    return { x: numOr(body.pos.x, 0), y: numOr(body.pos.y, 0), z: numOr(body.pos.z, 0) };
  }
  return {
    x: numOr(body && body.x, 0),
    y: numOr(body && body.y, 0),
    z: numOr(body && body.z, 0),
  };
}

/**
 * Write a position back in the body's own storage style.
 * @param {object} body - The body to mutate.
 * @param {{x: number, y: number, z: number}} pos - The new position.
 * @param {boolean} is3d - True to also write z.
 * @returns {void}
 */
export function setBodyPos(body, pos, is3d) {
  if (!body || typeof body !== 'object') {
    return;
  }
  if (body.pos && typeof body.pos === 'object') {
    body.pos.x = pos.x;
    body.pos.y = pos.y;
    if (is3d || typeof body.pos.z === 'number') {
      body.pos.z = pos.z;
    }
    return;
  }
  body.x = pos.x;
  body.y = pos.y;
  if (is3d) {
    body.z = pos.z;
  }
}

/**
 * Velocity of a body in either storage style: {vel:{x,y,z}} or flat vx/vy/vz.
 * @param {object} body - The body.
 * @returns {{x: number, y: number, z: number}} The velocity (z is 0 in 2D).
 */
export function bodyVel(body) {
  if (body && body.vel && typeof body.vel === 'object') {
    return { x: numOr(body.vel.x, 0), y: numOr(body.vel.y, 0), z: numOr(body.vel.z, 0) };
  }
  return {
    x: numOr(body && body.vx, 0),
    y: numOr(body && body.vy, 0),
    z: numOr(body && body.vz, 0),
  };
}

/**
 * Write a velocity back in the body's own storage style.
 * @param {object} body - The body to mutate.
 * @param {{x: number, y: number, z: number}} vel - The new velocity.
 * @param {boolean} is3d - True to also write z.
 * @returns {void}
 */
export function setBodyVel(body, vel, is3d) {
  if (!body || typeof body !== 'object') {
    return;
  }
  if (body.vel && typeof body.vel === 'object') {
    body.vel.x = vel.x;
    body.vel.y = vel.y;
    if (is3d || typeof body.vel.z === 'number') {
      body.vel.z = vel.z;
    }
    return;
  }
  body.vx = vel.x;
  body.vy = vel.y;
  if (is3d) {
    body.vz = vel.z;
  }
}

/**
 * Radius of a body (radius, r or rad field).
 * @param {object} body - The body.
 * @param {number} fallback - Radius when the body carries none.
 * @returns {number} The radius in world units.
 */
export function bodyRadius(body, fallback) {
  const value = body ? (body.radius ?? body.r ?? body.rad) : undefined;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Stable string id of a body, falling back to its index in the bodies array.
 * @param {object} body - The body.
 * @param {number} index - Index of the body in its array.
 * @returns {string} The id.
 */
export function bodyIdOf(body, index) {
  const id = body ? (body.id ?? body.bodyId) : undefined;
  return id === undefined || id === null ? `body${index}` : String(id);
}

/**
 * Speed of a body (horizontal in 3D, planar in 2D).
 * @param {object} body - The body.
 * @param {boolean} is3d - True for a 3D body.
 * @returns {number} The speed.
 */
export function bodySpeed(body, is3d) {
  const vel = bodyVel(body);
  return is3d ? Math.hypot(vel.x, vel.z) : Math.hypot(vel.x, vel.y);
}

/**
 * End points of a segment-shaped prop (gate, mirror, spinner bar) in its plane.
 * @param {object} prop - The prop.
 * @returns {{ax: number, ay: number, bx: number, by: number}} The end points
 *   (in 3D, ay/by are the z coordinates).
 */
export function segmentEndpoints(prop) {
  const dir = angleDir(prop.angle || 0);
  const half = (prop.w || 0) / 2;
  return {
    ax: prop.x - dir.x * half,
    ay: prop.y - dir.y * half,
    bx: prop.x + dir.x * half,
    by: prop.y + dir.y * half,
  };
}

/**
 * End points of a segment-shaped prop in 3D (x, z) coordinates.
 * @param {object} prop - The prop.
 * @returns {{ax: number, az: number, bx: number, bz: number}} The end points.
 */
export function segmentEndpoints3(prop) {
  const dir = angleDir(prop.angle || 0);
  const half = (prop.w || 0) / 2;
  return {
    ax: prop.x - dir.x * half,
    az: (prop.z || 0) - dir.y * half,
    bx: prop.x + dir.x * half,
    bz: (prop.z || 0) + dir.y * half,
  };
}

/**
 * Point-in-rect test in a plane, for a rect rotated by angle around its centre.
 * @param {number} px - Centre x in the plane.
 * @param {number} py - Centre y in the plane.
 * @param {number} angle - Rect rotation in radians.
 * @param {number} halfW - Half width along the angle.
 * @param {number} halfH - Half height across the angle.
 * @param {number} x - Point x in the plane.
 * @param {number} y - Point y in the plane.
 * @param {number} [pad=0] - Extra margin around the rect.
 * @returns {boolean} True when the point is inside.
 */
export function pointInRectPlane(px, py, angle, halfW, halfH, x, y, pad = 0) {
  const dx = x - px;
  const dy = y - py;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  return Math.abs(lx) <= halfW + pad && Math.abs(ly) <= halfH + pad;
}

/**
 * Whether a point is inside a prop's shape (2D plane, or XZ plane in 3D).
 * Boundary counts as inside.
 * @param {object} prop - The prop.
 * @param {number} x - Point x.
 * @param {number} y - Point y (2D) or z (3D).
 * @param {boolean} is3d - True to test in the XZ plane.
 * @param {number} [pad=0] - Extra margin around the shape.
 * @returns {boolean} True when the point is inside.
 */
export function pointInProp(prop, x, y, is3d, pad = 0) {
  if (prop.shape === 'circle') {
    const cy = is3d ? (prop.z || 0) : prop.y;
    const dx = x - prop.x;
    const dy = y - cy;
    const radius = (prop.r || 0) + pad;
    return dx * dx + dy * dy <= radius * radius;
  }
  if (prop.shape === 'segment') {
    const ends = is3d ? segmentEndpoints3(prop) : segmentEndpoints(prop);
    const contact = circleSegment(
      { x, y },
      (prop.h || 0) / 2 + pad,
      { x: ends.ax, y: is3d ? ends.az : ends.ay },
      { x: ends.bx, y: is3d ? ends.bz : ends.by },
    );
    return contact !== null;
  }
  const cy = is3d ? (prop.z || 0) : prop.y;
  const halfH = (is3d ? (prop.d || prop.h || 0) : (prop.h || 0)) / 2;
  return pointInRectPlane(prop.x, cy, prop.angle || 0, (prop.w || 0) / 2, halfH, x, y, pad);
}

/**
 * Circle against a rotated rect in a plane. The normal points from the rect
 * toward the circle, so moving the circle by normal * depth frees it.
 * @param {number} cx - Circle centre x in the plane.
 * @param {number} cy - Circle centre y in the plane.
 * @param {number} radius - Circle radius.
 * @param {number} px - Rect centre x.
 * @param {number} py - Rect centre y.
 * @param {number} angle - Rect rotation.
 * @param {number} halfW - Rect half width.
 * @param {number} halfH - Rect half height.
 * @returns {?{nx: number, ny: number, depth: number, px: number, py: number}}
 *   The contact (ny/px/py are plane coords), or null.
 */
export function circleRectPlane(cx, cy, radius, px, py, angle, halfW, halfH) {
  const dx = cx - px;
  const dy = cy - py;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const qx = clamp(lx, -halfW, halfW);
  const qy = clamp(ly, -halfH, halfH);
  if (qx === lx && qy === ly) {
    // Centre inside: leave by the nearest edge, plus the radius.
    let lnx = 1;
    let lny = 0;
    let nearest = halfW - lx;
    if (lx + halfW < nearest) {
      nearest = lx + halfW;
      lnx = -1;
      lny = 0;
    }
    if (halfH - ly < nearest) {
      nearest = halfH - ly;
      lnx = 0;
      lny = 1;
    }
    if (ly + halfH < nearest) {
      nearest = ly + halfH;
      lnx = 0;
      lny = -1;
    }
    return {
      nx: lnx * cos - lny * sin,
      ny: lnx * sin + lny * cos,
      depth: nearest + radius,
      px: cx,
      py: cy,
    };
  }
  const ddx = lx - qx;
  const ddy = ly - qy;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq > radius * radius) {
    return null;
  }
  const dist = Math.sqrt(distSq);
  const lnx = dist > 0 ? ddx / dist : 1;
  const lny = dist > 0 ? ddy / dist : 0;
  return {
    nx: lnx * cos - lny * sin,
    ny: lnx * sin + lny * cos,
    depth: radius - dist,
    px: px + qx * cos - qy * sin,
    py: py + qx * sin + qy * cos,
  };
}

/**
 * Circle against a prop shape in a plane. The normal points from the prop
 * toward the circle.
 * @param {object} prop - The prop.
 * @param {number} cx - Circle centre x in the plane.
 * @param {number} cy - Circle centre y in the plane.
 * @param {number} radius - Circle radius.
 * @param {number} is3d - True for the XZ plane in 3D.
 * @returns {?{nx: number, ny: number, depth: number, px: number, py: number}}
 *   The contact, or null. In 3D, ny is the z component and py the z of the
 *   contact point.
 */
export function propContactPlane(prop, cx, cy, radius, is3d) {
  if (prop.shape === 'circle') {
    const centreY = is3d ? (prop.z || 0) : prop.y;
    const dx = cx - prop.x;
    const dy = cy - centreY;
    const radii = radius + (prop.r || 0);
    const distSq = dx * dx + dy * dy;
    if (distSq > radii * radii) {
      return null;
    }
    if (distSq === 0) {
      return { nx: 1, ny: 0, depth: radii, px: prop.x, py: centreY };
    }
    const dist = Math.sqrt(distSq);
    return {
      nx: dx / dist,
      ny: dy / dist,
      depth: radii - dist,
      px: prop.x + (dx / dist) * (prop.r || 0),
      py: centreY + (dy / dist) * (prop.r || 0),
    };
  }
  if (prop.shape === 'segment') {
    const ends = is3d ? segmentEndpoints3(prop) : segmentEndpoints(prop);
    return circleSegment(
      { x: cx, y: cy },
      radius,
      { x: ends.ax, y: is3d ? ends.az : ends.ay },
      { x: ends.bx, y: is3d ? ends.bz : ends.by },
    );
  }
  const centreY = is3d ? (prop.z || 0) : prop.y;
  const halfH = (is3d ? (prop.d || prop.h || 0) : (prop.h || 0)) / 2;
  return circleRectPlane(
    cx, cy, radius, prop.x, centreY, prop.angle || 0, (prop.w || 0) / 2, halfH,
  );
}

/**
 * Position of a moving block at a time: a pure function of time and the
 * block's start, end, period and phase. Ping-pong by default (there and
 * back over one period), or back to the start instantly when pingpong is
 * false. The ride is eased at both ends of each leg.
 * @param {object} prop - The moving block prop.
 * @param {number} time - The time in seconds.
 * @returns {{x: number, y: number, z: number}} The centre position.
 */
export function movingBlockPosition(prop, time) {
  const period = prop.period || 0;
  if (!(period > 0)) {
    return { x: prop.sx, y: prop.sy, z: prop.sz || 0 };
  }
  // One period is the full round trip: there and back (or a sawtooth jump
  // back to the start when pingpong is false). phase shifts by a fraction
  // of a period.
  const total = time / period + (prop.phase || 0);
  const frac = ((total % 1) + 1) % 1;
  let leg;
  if (prop.pingpong === false) {
    leg = frac;
  } else {
    const cycle = frac * 2;
    leg = cycle < 1 ? cycle : 2 - cycle;
  }
  const eased = leg * leg * (3 - 2 * leg);
  return {
    x: prop.sx + ((prop.tx ?? prop.sx) - prop.sx) * eased,
    y: prop.sy + ((prop.ty ?? prop.sy) - prop.sy) * eased,
    z: (prop.sz || 0) + ((prop.tz ?? prop.sz ?? 0) - (prop.sz || 0)) * eased,
  };
}

/**
 * Angle of a spinner bar at a time: a pure function of time.
 * @param {object} prop - The spinner prop.
 * @param {number} time - The time in seconds.
 * @returns {number} The bar angle, wrapped to (-PI, PI].
 */
export function spinnerAngleAt(prop, time) {
  return wrapAngle((prop.baseAngle || 0) + (prop.speed || 0) * time);
}

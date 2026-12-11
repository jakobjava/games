// Body helpers for prop interactions: reading and writing positions and
// velocities in either body storage style, plane contacts, push-out and
// sliding. Shared by interact.js and gates.js.
import {
  bodyPos, bodyRadius, bodyVel, pointInProp, propContactPlane,
  setBodyPos, setBodyVel,
} from './geometry.js';

/**
 * Point-in-prop test for a body centre (with a small generosity pad).
 * @param {object} prop - The prop.
 * @param {object} body - The body.
 * @param {boolean} is3d - True in 3D (XZ plane).
 * @param {number} padRatio - Pad as a fraction of the body radius.
 * @returns {boolean} True when the centre is inside.
 */
export function bodyInside(prop, body, is3d, padRatio) {
  const pos = bodyPos(body);
  const pad = bodyRadius(body, is3d ? 0.4 : 20) * padRatio;
  return is3d
    ? pointInProp(prop, pos.x, pos.z, true, pad)
    : pointInProp(prop, pos.x, pos.y, false, pad);
}

/**
 * Velocity components in the prop plane: a is x, b is y (2D) or z (3D).
 * @param {object} body - The body.
 * @param {boolean} is3d - True in 3D.
 * @returns {{a: number, b: number, up: number}} Plane and vertical velocity.
 */
export function planeVel(body, is3d) {
  const vel = bodyVel(body);
  return { a: vel.x, b: is3d ? vel.z : vel.y, up: vel.y };
}

/**
 * Write plane velocity components back to a body.
 * @param {object} body - The body.
 * @param {number} a - X component.
 * @param {number} b - Y (2D) or Z (3D) component.
 * @param {number} up - Vertical component (3D only).
 * @param {boolean} is3d - True in 3D.
 * @returns {void}
 */
export function setPlaneVel(body, a, b, up, is3d) {
  const vel = bodyVel(body);
  vel.x = a;
  if (is3d) {
    vel.z = b;
    vel.y = up;
  } else {
    vel.y = b;
  }
  setBodyVel(body, vel, is3d);
}

/**
 * Push a body out of a contact along its normal.
 * @param {object} body - The body.
 * @param {object} contact - Plane contact {nx, ny, depth}.
 * @param {boolean} is3d - True in 3D.
 * @param {number} [extra=0] - Extra push-out distance.
 * @returns {void}
 */
export function pushOut(body, contact, is3d, extra = 0) {
  const pos = bodyPos(body);
  const move = contact.depth + extra;
  pos.x += contact.nx * move;
  if (is3d) {
    pos.z += contact.ny * move;
  } else {
    pos.y += contact.ny * move;
  }
  setBodyPos(body, pos, is3d);
}

/**
 * Remove the velocity component heading into a surface (slide along it).
 * @param {object} body - The body.
 * @param {object} contact - Plane contact {nx, ny}.
 * @param {boolean} is3d - True in 3D.
 * @returns {number} The into-surface speed removed (0 when moving away).
 */
export function slide(body, contact, is3d) {
  const vel = planeVel(body, is3d);
  const vn = vel.a * contact.nx + vel.b * contact.ny;
  if (vn < 0) {
    setPlaneVel(body, vel.a - vn * contact.nx, vel.b - vn * contact.ny, vel.up, is3d);
    return -vn;
  }
  return 0;
}

/**
 * Plane contact of a body with a prop.
 * @param {object} prop - The prop.
 * @param {object} body - The body.
 * @param {boolean} is3d - True in 3D.
 * @returns {?object} The contact, or null.
 */
export function contactOf(prop, body, is3d) {
  const pos = bodyPos(body);
  const radius = bodyRadius(body, is3d ? 0.4 : 20);
  return is3d
    ? propContactPlane(prop, pos.x, pos.z, radius, true)
    : propContactPlane(prop, pos.x, pos.y, radius, false);
}

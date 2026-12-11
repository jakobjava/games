// Moving platform surfaces that are not part of the track ribbon: rotating
// discs, seesaw planks and moving blocks (the props library's movingBlock,
// positioned with its pure time function). Everything here is a pure
// function of time and position, so every client agrees without state.

import { clamp } from '../../src/engine/math.js';
import { movingBlockPosition } from '../../src/props/geometry.js';
import { RADIUS } from './movement.js';

/**
 * Centre base position of a moving block at a time.
 * @param {object} prop - Normalized movingBlock prop (sx/sy/sz to tx/ty/tz).
 * @param {number} time - Seconds since play started.
 * @returns {{x: number, y: number, z: number}} Base centre (y is the bottom).
 */
export function moverCenterAt(prop, time) {
  return movingBlockPosition(prop, time);
}

/**
 * Tilt angle of a seesaw plank at a time, radians around its lateral axis.
 * @param {object} seesaw - Seesaw record {period, phase, tilt}.
 * @param {number} time - Seconds since play started.
 * @returns {number} Tilt (positive raises the far end along +heading).
 */
export function seesawAngleAt(seesaw, time) {
  const period = seesaw.period || 4;
  const wave = Math.sin((Math.PI * 2 * time) / period + (seesaw.phase || 0));
  return (seesaw.tilt || 0.16) * wave;
}

/**
 * Tangential surface velocity of a rotating disc at a point.
 * @param {object} disc - Disc record {x, z, omega}.
 * @param {{x: number, z: number}} pos - Point on the disc.
 * @returns {{x: number, y: number, z: number}} Surface velocity.
 */
export function discSurfaceVelocity(disc, pos) {
  const dx = pos.x - disc.x;
  const dz = pos.z - disc.z;
  return { x: -disc.omega * dz, y: 0, z: disc.omega * dx };
}

/**
 * Support candidates from discs, seesaws and moving blocks near a position.
 * @param {object} course - Course definition {discs, seesaws, movers}.
 * @param {{x: number, y: number, z: number}} pos - Sphere centre.
 * @param {number} time - Seconds since play started.
 * @returns {Array<object>} Candidates for track.js querySupport.
 */
export function platformSupport(course, pos, time) {
  const out = [];
  const slack = RADIUS * 0.55;

  for (let i = 0; i < (course.discs || []).length; i += 1) {
    const disc = course.discs[i];
    const dx = pos.x - disc.x;
    const dz = pos.z - disc.z;
    const hd = Math.hypot(dx, dz);
    if (hd > disc.r + slack) continue;
    const point = { x: pos.x, y: disc.topY, z: pos.z };
    out.push({
      kind: 'disc', surfId: i, trackId: -1, u: 0,
      point, normal: { x: 0, y: 1, z: 0 },
      forward: { x: disc.hx || 0, y: 0, z: disc.hz || -1 },
      right: { x: disc.rx || 1, y: 0, z: disc.rz || 0 },
      dist: pos.y - disc.topY, guard: false, halfW: disc.r,
      score: (pos.y - (disc.topY + RADIUS)) ** 2 + Math.max(0, hd - disc.r) ** 2,
      platform: disc,
    });
  }

  for (let i = 0; i < (course.seesaws || []).length; i += 1) {
    const plank = course.seesaws[i];
    const relX = pos.x - plank.x;
    const relZ = pos.z - plank.z;
    const along = relX * plank.hx + relZ * plank.hz;
    const lat = relX * plank.rx + relZ * plank.rz;
    if (Math.abs(along) > plank.halfLen + slack || Math.abs(lat) > plank.halfW + slack) continue;
    // The plank tilts across the track (around the heading axis), so its
    // entry and exit edges stay at track level and only the balance across
    // the plank changes while crossing it.
    const tilt = seesawAngleAt(plank, time);
    const slope = Math.tan(tilt);
    const clampedAlong = clamp(along, -plank.halfLen, plank.halfLen);
    const clampedLat = clamp(lat, -plank.halfW, plank.halfW);
    const point = {
      x: plank.x + plank.hx * clampedAlong + plank.rx * clampedLat,
      y: plank.y + slope * clampedLat,
      z: plank.z + plank.hz * clampedAlong + plank.rz * clampedLat,
    };
    let nx = -plank.rx * slope;
    let ny = 1;
    let nz = -plank.rz * slope;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const dist = (pos.x - point.x) * nx + (pos.y - point.y) * ny + (pos.z - point.z) * nz;
    const cx = point.x + nx * RADIUS;
    const cy = point.y + ny * RADIUS;
    const cz = point.z + nz * RADIUS;
    out.push({
      kind: 'seesaw', surfId: i, trackId: -1, u: lat,
      point, normal: { x: nx, y: ny, z: nz },
      forward: { x: plank.hx, y: 0, z: plank.hz },
      right: { x: plank.rx, y: slope, z: plank.rz },
      dist, guard: false, halfW: plank.halfW,
      score: (pos.x - cx) ** 2 + (pos.y - cy) ** 2 + (pos.z - cz) ** 2,
      platform: plank,
    });
  }

  const movers = course.movers || [];
  for (let i = 0; i < movers.length; i += 1) {
    const prop = movers[i];
    const centre = moverCenterAt(prop, time);
    const topY = centre.y + (prop.h || 0);
    const dirX = Math.cos(prop.angle || 0);
    const dirZ = Math.sin(prop.angle || 0);
    const relX = pos.x - centre.x;
    const relZ = pos.z - centre.z;
    const along = relX * dirX + relZ * dirZ;
    const lat = -relX * dirZ + relZ * dirX;
    if (Math.abs(along) > (prop.w || 0) / 2 + slack || Math.abs(lat) > (prop.d || prop.h || 0) / 2 + slack) {
      continue;
    }
    const clampedAlong = clamp(along, -(prop.w || 0) / 2, (prop.w || 0) / 2);
    const clampedLat = clamp(lat, -(prop.d || prop.h || 0) / 2, (prop.d || prop.h || 0) / 2);
    const point = {
      x: centre.x + dirX * clampedAlong - dirZ * clampedLat,
      y: topY,
      z: centre.z + dirZ * clampedAlong + dirX * clampedLat,
    };
    out.push({
      kind: 'mover', surfId: i, trackId: -1, u: lat,
      point, normal: { x: 0, y: 1, z: 0 },
      forward: { x: dirX, y: 0, z: dirZ },
      right: { x: -dirZ, y: 0, z: dirX },
      dist: pos.y - topY, guard: false, halfW: (prop.d || prop.h || 0) / 2,
      score: (pos.y - (topY + RADIUS)) ** 2,
      platform: prop,
    });
  }

  return out;
}

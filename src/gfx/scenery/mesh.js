// Scenery model kit: small part constructors plus the mesher that turns a
// part list into plain polygon faces. The faces are the single source for
// both looks: src/gfx3d/props/scenery.js builds three.js geometry from
// them, and ./draw.js projects the same faces onto a 2D canvas. That way a
// tree is the same tree in every game, 2D or 3D.
//
// Model space: meters, y up, ground at y = 0, the front faces +z.

/**
 * Box part. The y is the bottom of the part, x and z are its centre.
 * @param {string} color - Palette-derived hex.
 * @param {number} w - Size along x.
 * @param {number} h - Size along y.
 * @param {number} d - Size along z.
 * @param {number} [x] - Centre x.
 * @param {number} [y] - Bottom y.
 * @param {number} [z] - Centre z.
 * @param {object} [opts] - detail (no outline), rx, ry, rz (radians), taper (top scale).
 * @returns {object} The part.
 */
export function box(color, w, h, d, x = 0, y = 0, z = 0, opts = {}) {
  return { kind: 'box', color, w, h, d, x, y, z, ...opts };
}

/**
 * Cylinder or cone part standing on its y.
 * @param {string} color - Palette-derived hex.
 * @param {number} r - Bottom radius.
 * @param {number} h - Height.
 * @param {number} [x] - Centre x.
 * @param {number} [y] - Bottom y.
 * @param {number} [z] - Centre z.
 * @param {object} [opts] - top (top radius, default r), axis ('y', 'x', 'z': the
 *   part is then centred on x, y, z), seg, from and to (draw only these side
 *   segments, for stripes), detail, rx, ry, rz.
 * @returns {object} The part.
 */
export function cyl(color, r, h, x = 0, y = 0, z = 0, opts = {}) {
  return { kind: 'cyl', color, r, h, x, y, z, ...opts };
}

/**
 * Ellipsoid part, centred on x, y, z.
 * @param {string} color - Palette-derived hex.
 * @param {number} rx - Radius along x.
 * @param {number} ry - Radius along y.
 * @param {number} rz - Radius along z.
 * @param {number} [x] - Centre x.
 * @param {number} [y] - Centre y.
 * @param {number} [z] - Centre z.
 * @param {object} [opts] - detail, half (only the upper half), seg.
 * @returns {object} The part.
 */
export function ball(color, rx, ry, rz, x = 0, y = 0, z = 0, opts = {}) {
  return { kind: 'ball', color, a: rx, b: ry, c: rz, x, y, z, ...opts };
}

/**
 * Gable roof part (a triangular prism). The ridge runs along x.
 * @param {string} color - Palette-derived hex.
 * @param {number} w - Length along the ridge (x).
 * @param {number} h - Height.
 * @param {number} d - Depth (z).
 * @param {number} [x] - Centre x.
 * @param {number} [y] - Bottom y.
 * @param {number} [z] - Centre z.
 * @param {object} [opts] - detail, ry (turn the ridge).
 * @returns {object} The part.
 */
export function roof(color, w, h, d, x = 0, y = 0, z = 0, opts = {}) {
  return { kind: 'roof', color, w, h, d, x, y, z, ...opts };
}

/**
 * Repeat a part constructor over a range.
 * @param {number} count - How many.
 * @param {Function} make - Called with (index), returns a part or an array.
 * @returns {Array<object>} The parts.
 */
export function times(count, make) {
  const parts = [];
  for (let index = 0; index < count; index += 1) {
    parts.push(...[].concat(make(index)));
  }
  return parts;
}

/**
 * Four wheels (or any even set) for a vehicle that faces +z.
 * @param {string} tire - Tire color.
 * @param {string} hub - Hub color.
 * @param {number} r - Wheel radius.
 * @param {number} halfWidth - Distance of the wheels from the centre line.
 * @param {Array<number>} axles - The z of each axle.
 * @returns {Array<object>} The parts.
 */
export function wheels(tire, hub, r, halfWidth, axles) {
  const parts = [];
  for (const z of axles) {
    for (const side of [-1, 1]) {
      parts.push(cyl(tire, r, r * 0.62, side * halfWidth, r, z, { axis: 'x', seg: 12 }));
      parts.push(cyl(hub, r * 0.5, r * 0.7, side * halfWidth, r, z, { axis: 'x', seg: 8, detail: true }));
    }
  }
  return parts;
}

/**
 * Turn a model-space rotation (z, then x, then y) into a function.
 * @param {object} part - The part with optional rx, ry, rz.
 * @returns {Function} Rotates [x, y, z].
 */
function rotator(part) {
  const [sx, cx] = [Math.sin(part.rx || 0), Math.cos(part.rx || 0)];
  const [sy, cy] = [Math.sin(part.ry || 0), Math.cos(part.ry || 0)];
  const [sz, cz] = [Math.sin(part.rz || 0), Math.cos(part.rz || 0)];
  return ([x0, y0, z0]) => {
    const x1 = x0 * cz - y0 * sz;
    const y1 = x0 * sz + y0 * cz;
    const y2 = y1 * cx - z0 * sx;
    const z2 = y1 * sx + z0 * cx;
    return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy];
  };
}

function boxFaces(part) {
  const [w, d, h] = [part.w / 2, part.d / 2, part.h];
  const t = part.taper ?? 1;
  const b = [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d]];
  const u = b.map(([x, , z]) => [x * t, h, z * t]);
  const faces = [[u[0], u[1], u[2], u[3]], [b[3], b[2], b[1], b[0]]];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    faces.push([b[i], b[j], u[j], u[i]]);
  }
  return { faces };
}

function roofFaces(part) {
  const [w, d, h] = [part.w / 2, part.d / 2, part.h];
  const [a, b, c, e] = [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d]];
  const [p, q] = [[-w, h, 0], [w, h, 0]];
  return { faces: [[a, b, q, p], [c, e, p, q], [b, c, q], [e, a, p], [e, c, b, a]] };
}

function cylFaces(part) {
  const seg = part.seg ?? 14;
  const top = part.top ?? part.r;
  const shift = part.axis && part.axis !== 'y' ? -part.h / 2 : 0;
  const slope = (part.r - top) / part.h;
  const at = (i, radius, y) => {
    const angle = (i / seg) * Math.PI * 2;
    return [Math.sin(angle) * radius, y + shift, Math.cos(angle) * radius];
  };
  const normalAt = (i) => {
    const angle = (i / seg) * Math.PI * 2;
    const len = Math.hypot(1, slope);
    return [Math.sin(angle) / len, slope / len, Math.cos(angle) / len];
  };
  const faces = [];
  const normals = [];
  const wedge = part.from !== undefined;
  for (let i = part.from ?? 0; i < (part.to ?? seg); i += 1) {
    const n0 = normalAt(i);
    const n1 = normalAt(i + 1);
    if (top > 0) {
      faces.push([at(i, part.r, 0), at(i + 1, part.r, 0), at(i + 1, top, part.h), at(i, top, part.h)]);
      normals.push([n0, n1, n1, n0]);
    } else {
      faces.push([at(i, part.r, 0), at(i + 1, part.r, 0), at(i, 0, part.h)]);
      normals.push([n0, n1, normalAt(i + 0.5)]);
    }
  }
  const ring = Array.from({ length: seg }, (_, i) => i);
  if (top > 0 && !wedge) {
    faces.push(ring.map((i) => at(i, top, part.h)));
    normals.push(null);
  }
  if (!wedge) {
    faces.push(ring.map((i) => at(seg - i, part.r, 0)));
    normals.push(null);
  }
  // Lay the cylinder along x or z by swapping axes (keeps the winding).
  const swap = part.axis === 'x' ? ([x, y, z]) => [y, z, x]
    : part.axis === 'z' ? ([x, y, z]) => [z, x, y] : (p) => p;
  return {
    faces: faces.map((face) => face.map(swap)),
    normals: normals.map((list) => (list ? list.map(swap) : null)),
  };
}

function ballFaces(part) {
  const seg = part.seg ?? 12;
  const rows = part.half ? Math.ceil(seg / 4) : Math.ceil(seg / 2);
  const span = part.half ? Math.PI / 2 : Math.PI;
  const at = (i, j) => {
    const phi = (i / seg) * Math.PI * 2;
    const theta = (j / rows) * span;
    const s = Math.sin(theta);
    return [Math.sin(phi) * s * part.a, Math.cos(theta) * part.b, Math.cos(phi) * s * part.c];
  };
  const normalOf = ([x, y, z]) => {
    const n = [x / part.a ** 2, y / part.b ** 2, z / part.c ** 2];
    const len = Math.hypot(...n) || 1;
    return n.map((value) => value / len);
  };
  const faces = [];
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < seg; i += 1) {
      const quad = [at(i, j + 1), at(i + 1, j + 1)];
      if (j === 0) faces.push([...quad, at(i, 0)]);
      else if (j === rows - 1 && !part.half) faces.push([at(i, rows), at(i + 1, j), at(i, j)]);
      else faces.push([...quad, at(i + 1, j), at(i, j)]);
    }
  }
  const normals = faces.map((face) => face.map(normalOf));
  if (part.half) {
    faces.push(Array.from({ length: seg }, (_, i) => at(seg - i, rows)));
    normals.push(null);
  }
  return { faces, normals };
}

const MESHERS = { box: boxFaces, roof: roofFaces, cyl: cylFaces, ball: ballFaces };

/**
 * The flat normal of a polygon face (counter-clockwise seen from outside).
 * @param {Array<Array<number>>} pts - The corner points.
 * @returns {Array<number>} The unit normal.
 */
export function faceNormal(pts) {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i += 1) {
    const [ax, ay, az] = pts[i];
    const [bx, by, bz] = pts[(i + 1) % pts.length];
    n[0] += (ay - by) * (az + bz);
    n[1] += (az - bz) * (ax + bx);
    n[2] += (ax - bx) * (ay + by);
  }
  const len = Math.hypot(...n) || 1;
  return n.map((value) => value / len);
}

/**
 * Mesh a part list into faces.
 * @param {Array<object>} parts - The parts of a model.
 * @returns {Array<{pts: Array, normals: Array, flat: Array, color: string,
 *   detail: boolean, part: number}>} The faces in model space.
 */
export function meshParts(parts) {
  const out = [];
  parts.forEach((part, index) => {
    const { faces, normals } = MESHERS[part.kind](part);
    const turn = rotator(part);
    faces.forEach((face, f) => {
      const pts = face.map((point) => {
        const [x, y, z] = turn(point);
        return [x + part.x, y + part.y, z + part.z];
      });
      const flat = faceNormal(pts);
      const smooth = normals && normals[f] ? normals[f].map(turn) : pts.map(() => flat);
      out.push({
        pts, flat, normals: smooth, color: part.color, detail: Boolean(part.detail), part: index,
      });
    });
  });
  return out;
}

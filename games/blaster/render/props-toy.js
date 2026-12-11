import { palette, shade, tint } from '../../../src/gfx/palette.js';

// Toy Factory theme props: conveyor belts, the central press, crates,
// pipe racks and runs, giant toy blocks and wall gears. Builders receive
// the shared merged-geometry builder from props.js.

/**
 * Add a conveyor belt dressing (belt strip, rollers, chevrons, rails).
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, deck top height and deck length.
 * @returns {void}
 */
export function addConveyor(three, builder, prop) {
  void three;
  const belt = shade(palette.surface, 0.4);
  const metal = tint(palette.stone, 0.25);
  const acrossX = builder.axisQuaternion([1, 0, 0]);
  builder.add('box', belt, [5.4, 0.08, prop.len - 0.7], [prop.x, prop.y + 0.05, prop.z]);
  for (const side of [-3.75, 3.75]) {
    builder.add('box', shade(palette.stone, 0.1), [0.2, 0.26, prop.len],
      [prop.x + side, prop.y + 0.18, prop.z]);
  }
  for (let offset = -prop.len / 2 + 1.5; offset < prop.len / 2 - 1; offset += 2.4) {
    builder.addOriented('cylinder', metal, [0.16, 5.2, 0.16],
      [prop.x, prop.y + 0.12, prop.z + offset], acrossX);
  }
  for (let offset = -prop.len / 2 + 3; offset < prop.len / 2 - 2; offset += 4.8) {
    builder.add('box', 'accent', [1.7, 0.06, 0.42],
      [prop.x - 0.75, prop.y + 0.16, prop.z + offset], [0, 0.65, 0]);
    builder.add('box', 'accent', [1.7, 0.06, 0.42],
      [prop.x + 0.75, prop.y + 0.16, prop.z + offset + 0.9], [0, -0.65, 0]);
  }
  for (const end of [-1, 1]) {
    builder.addOriented('cylinder', shade(palette.wood, 0.1), [0.3, 6.4, 0.3],
      [prop.x, prop.y + 0.2, prop.z + end * (prop.len / 2 - 0.4)], acrossX);
  }
}

/**
 * Add the central press dressing: hazard bands, corner pipes, top disc.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Press centre (fixed 12 m square footprint).
 * @returns {void}
 */
export function addPress(three, builder, prop) {
  void three;
  const pipeMetal = shade(palette.stone, 0.22);
  builder.add('box', 'accent', [12.25, 0.4, 0.14], [prop.x, 0.55, prop.z + 6.07]);
  builder.add('box', 'accent', [12.25, 0.4, 0.14], [prop.x, 0.55, prop.z - 6.07]);
  builder.add('box', 'accent', [0.14, 0.4, 12.25], [prop.x + 6.07, 0.55, prop.z]);
  builder.add('box', 'accent', [0.14, 0.4, 12.25], [prop.x - 6.07, 0.55, prop.z]);
  for (const cx of [-6.15, 6.15]) {
    for (const cz of [-6.15, 6.15]) {
      builder.add('cylinder', pipeMetal, [0.3, 3.5, 0.3], [prop.x + cx, 1.75, prop.z + cz]);
      builder.add('sphere', pipeMetal, [0.42, 0.42, 0.42], [prop.x + cx, 3.5, prop.z + cz]);
    }
  }
  const facing = builder.axisQuaternion([0, 0, 1]);
  builder.addOriented('cylinder', 'accent', [0.75, 0.14, 0.75], [prop.x, 4.25, prop.z + 2.08], facing);
  builder.addOriented('cylinder', 'danger', [0.4, 0.18, 0.4], [prop.x, 4.25, prop.z + 2.1], facing);
}

/**
 * Add crate battens (frame plus one diagonal) on the south and east faces.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height and footprint.
 * @returns {void}
 */
export function addCrate(three, builder, prop) {
  void three;
  const batten = shade(palette.wood, 0.28);
  const midY = prop.y + prop.h / 2;
  const southZ = prop.z + prop.d / 2 + 0.05;
  builder.add('box', batten, [prop.w, 0.2, 0.08], [prop.x, prop.y + prop.h - 0.15, southZ]);
  builder.add('box', batten, [prop.w, 0.2, 0.08], [prop.x, prop.y + 0.15, southZ]);
  for (const side of [-1, 1]) {
    builder.add('box', batten, [0.2, prop.h, 0.08], [prop.x + side * (prop.w / 2 - 0.15), midY, southZ]);
  }
  const diagLen = Math.hypot(prop.w - 0.4, prop.h - 0.4);
  const diagAngle = Math.atan2(prop.h - 0.4, prop.w - 0.4);
  builder.add('box', batten, [diagLen, 0.18, 0.08], [prop.x, midY, southZ], [0, 0, diagAngle]);
  const eastX = prop.x + prop.w / 2 + 0.05;
  builder.add('box', batten, [0.08, 0.2, prop.d], [eastX, prop.y + prop.h - 0.15, prop.z]);
  builder.add('box', batten, [0.08, 0.2, prop.d], [eastX, prop.y + 0.15, prop.z]);
  for (const side of [-1, 1]) {
    builder.add('box', batten, [0.08, prop.h, 0.2], [eastX, midY, prop.z + side * (prop.d / 2 - 0.15)]);
  }
  builder.add('box', batten, [0.08, 0.18, diagLen], [eastX, midY, prop.z], [diagAngle, 0, 0]);
}

/**
 * Add a stack of loose pipes on top of a pipe rack block.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre and footprint (pipes run along x).
 * @returns {void}
 */
export function addPipeRack(three, builder, prop) {
  void three;
  const alongX = builder.axisQuaternion([1, 0, 0]);
  const pipeMetal = shade(palette.stone, 0.22);
  const pipeLight = tint(palette.stone, 0.1);
  for (let index = 0; index < 3; index += 1) {
    builder.addOriented('cylinder', index === 1 ? pipeLight : pipeMetal,
      [0.3, prop.w + 0.7, 0.3], [prop.x, prop.y + 1.2, prop.z + (index - 1) * 0.62], alongX);
  }
  for (const side of [-0.31, 0.31]) {
    builder.addOriented('cylinder', pipeMetal, [0.3, prop.w + 0.7, 0.3],
      [prop.x, prop.y + 1.72, prop.z + side], alongX);
  }
}

/**
 * Add a giant toy block dressing: a stripe band and a side medallion disc.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, base height, footprint and facing side.
 * @param {object} theme - The map theme.
 * @returns {void}
 */
export function addToyBlock(three, builder, prop, theme) {
  void three;
  builder.add('box', theme.trim, [prop.w + 0.14, 0.28, prop.d + 0.14],
    [prop.x, prop.y + prop.h * 0.72, prop.z]);
  const normals = {
    east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1],
  };
  const [nx, nz] = normals[prop.face] || normals.south;
  const half = nx !== 0 ? prop.w / 2 : prop.d / 2;
  const discR = Math.min(prop.w, prop.d, prop.h) * 0.3;
  const facing = builder.axisQuaternion([nx, 0, nz]);
  const faceX = prop.x + nx * (half + 0.08);
  const faceZ = prop.z + nz * (half + 0.08);
  builder.addOriented('cylinder', 'text', [discR, 0.16, discR],
    [faceX, prop.y + prop.h * 0.42, faceZ], facing);
  builder.addOriented('cylinder', 'accent', [discR * 0.55, 0.2, discR * 0.55],
    [faceX, prop.y + prop.h * 0.42, faceZ], facing);
}

/**
 * Add a horizontal pipe run with joint rings between two points.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Endpoints and radius.
 * @returns {void}
 */
export function addPipeRun(three, builder, prop) {
  const from = new three.Vector3(prop.x1, prop.y1, prop.z1);
  const to = new three.Vector3(prop.x2, prop.y2, prop.z2);
  const dir = to.clone().sub(from);
  const length = dir.length();
  const quaternion = builder.axisQuaternion([dir.x, dir.y, dir.z]);
  const mid = from.clone().add(to).multiplyScalar(0.5);
  builder.addOriented('cylinder', shade(palette.stone, 0.22), [prop.r, length, prop.r],
    [mid.x, mid.y, mid.z], quaternion);
  for (const at of [0.25, 0.5, 0.75]) {
    const point = from.clone().lerp(to, at);
    builder.addOriented('cylinder', shade(palette.stone, 0.35),
      [prop.r * 1.3, 0.22, prop.r * 1.3], [point.x, point.y, point.z], quaternion);
  }
}

/**
 * Add a factory gear (torus rim, spokes and hub) flat against a wall.
 * @param {object} three - The three.js namespace.
 * @param {object} builder - The prop builder.
 * @param {object} prop - Centre, radius and optional yaw.
 * @returns {void}
 */
export function addGear(three, builder, prop) {
  const yaw = prop.yaw || 0;
  const metal = shade(palette.stone, 0.25);
  builder.add('torus', metal, [prop.r, prop.r, prop.r], [prop.x, prop.y, prop.z], [0, yaw, 0]);
  const yawQuat = new three.Quaternion().setFromAxisAngle(new three.Vector3(0, 1, 0), yaw);
  for (let spoke = 0; spoke < 3; spoke += 1) {
    const spin = new three.Quaternion().setFromAxisAngle(
      new three.Vector3(0, 0, 1), (spoke * Math.PI) / 3,
    );
    builder.addOriented('box', metal, [prop.r * 1.8, prop.r * 0.24, 0.16],
      [prop.x, prop.y, prop.z], yawQuat.clone().multiply(spin));
  }
  const normal = builder.axisQuaternion([Math.sin(yaw), 0, Math.cos(yaw)]);
  builder.addOriented('cylinder', shade(palette.stone, 0.35), [prop.r * 0.34, 0.3, prop.r * 0.34],
    [prop.x, prop.y, prop.z], normal);
}

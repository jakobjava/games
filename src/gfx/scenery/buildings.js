// Scenery parts: buildings and big landmarks. Fronts face +z.
import { ball, box, cyl, roof, times } from './mesh.js';
import { paint as c } from './colors.js';

/**
 * A framed window on a wall that faces a compass turn (ry).
 * @param {number} ry - Wall direction: 0 front, PI / 2 right, PI back.
 * @param {number} off - Distance of the wall from the centre.
 * @param {number} side - Sideways position along the wall.
 * @param {number} y - Bottom y.
 * @param {number} w - Width.
 * @param {number} h - Height.
 * @param {string} [frame] - Frame color.
 * @returns {Array<object>} The parts.
 */
function windowAt(ry, off, side, y, w, h, frame = c.white) {
  const [s, k] = [Math.sin(ry), Math.cos(ry)];
  const at = (depth) => [s * depth + k * side, k * depth - s * side];
  const [fx, fz] = at(off);
  const [gx, gz] = at(off + 0.05);
  return [
    box(frame, w + 0.2, h + 0.2, 0.12, fx, y - 0.1, fz, { ry, detail: true }),
    box(c.glass, w, h, 0.1, gx, y, gz, { ry, detail: true }),
    box(frame, 0.07, h, 0.12, gx, y, gz, { ry, detail: true }),
    box(frame, w, 0.07, 0.12, gx, y + h * 0.5, gz, { ry, detail: true }),
  ];
}

/**
 * A striped awning over a shop front.
 * @param {string} color - Stripe color.
 * @param {number} w - Width.
 * @param {number} y - Bottom y.
 * @param {number} z - Wall z.
 * @param {number} depth - How far it sticks out.
 * @returns {Array<object>} The parts.
 */
function awning(color, w, y, z, depth) {
  const count = Math.max(4, Math.round(w / 0.55));
  return times(count, (i) => box(i % 2 ? c.white : color, w / count, 0.1, depth,
    -w / 2 + (i + 0.5) * (w / count), y, z + depth * 0.45, { rx: 0.38 }));
}

const FRONT = 0;
const RIGHT = Math.PI / 2;
const BACK = Math.PI;
const LEFT = -Math.PI / 2;

export const BUILDINGS = {
  statue: () => [
    cyl(c.lightGray, 1.25, 0.25, 0, 0, 0, { seg: 18 }),
    box(c.gray, 1.35, 1.1, 1.35, 0, 0.25, 0, { taper: 0.9 }),
    box(c.yellow, 0.7, 0.36, 0.06, 0, 0.6, 0.65, { detail: true }),
    // A heroic bean, pointing at lunch.
    ball(c.bronze, 0.56, 0.74, 0.5, 0, 2.2, 0),
    ball(c.bronzeDark, 0.22, 0.12, 0.3, -0.26, 1.46, 0.1, { seg: 8 }),
    ball(c.bronzeDark, 0.22, 0.12, 0.3, 0.26, 1.46, 0.1, { seg: 8 }),
    cyl(c.bronze, 0.12, 0.95, 0.44, 2.3, 0.05, { seg: 8, rz: -0.75 }),
    ball(c.bronze, 0.17, 0.17, 0.17, 1.12, 3.02, 0.05, { seg: 8 }),
    ball(c.white, 0.14, 0.18, 0.06, -0.18, 2.42, 0.44, { seg: 8, detail: true }),
    ball(c.white, 0.14, 0.18, 0.06, 0.18, 2.42, 0.44, { seg: 8, detail: true }),
    ball(c.ink, 0.06, 0.09, 0.04, -0.15, 2.44, 0.5, { seg: 6, detail: true }),
    ball(c.ink, 0.06, 0.09, 0.04, 0.21, 2.44, 0.5, { seg: 6, detail: true }),
    cyl(c.bronzeDark, 0.62, 0.09, 0, 2.78, 0, { seg: 16 }),
    cyl(c.bronzeDark, 0.38, 0.55, 0, 2.86, 0, { top: 0.36, seg: 14 }),
  ],
  fountain: () => [
    cyl(c.lightGray, 2.15, 0.5, 0, 0, 0, { seg: 20 }),
    cyl(c.water, 1.88, 0.06, 0, 0.47, 0, { seg: 20, detail: true }),
    cyl(c.gray, 0.32, 1.0, 0, 0.4, 0, { top: 0.22, seg: 12 }),
    cyl(c.lightGray, 0.4, 0.28, 0, 1.3, 0, { top: 1.0, seg: 16 }),
    cyl(c.water, 0.86, 0.05, 0, 1.56, 0, { seg: 16, detail: true }),
    cyl(c.gray, 0.16, 0.45, 0, 1.55, 0, { seg: 8 }),
    ball(c.glass, 0.26, 0.4, 0.26, 0, 2.1, 0, { seg: 10 }),
    ...times(6, (i) => {
      const a = (i / 6) * Math.PI * 2;
      return ball(c.glass, 0.1, 0.32, 0.1, Math.sin(a) * 1.08, 1.12, Math.cos(a) * 1.08, { seg: 7, detail: true });
    }),
  ],
  kiosk: () => [
    cyl(c.lightGray, 2.15, 0.18, 0, 0, 0, { seg: 8 }),
    cyl(c.mint, 1.7, 1.15, 0, 0.18, 0, { seg: 8 }),
    cyl(c.white, 1.85, 0.12, 0, 1.33, 0, { seg: 8 }),
    cyl(c.glassDark, 1.5, 0.95, 0, 1.4, 0, { seg: 8 }),
    ...times(8, (i) => {
      const a = (i / 8) * Math.PI * 2;
      return cyl(c.white, 0.08, 0.98, Math.sin(a) * 1.58, 1.4, Math.cos(a) * 1.58, { seg: 6 });
    }),
    cyl(c.white, 2.2, 0.14, 0, 2.34, 0, { seg: 16 }),
    ...times(8, (i) => cyl(i % 2 ? c.white : c.bronzeDark, 2.2, 0.85, 0, 2.48, 0, {
      top: 0.12, seg: 16, from: i * 2, to: i * 2 + 2,
    })),
    ball(c.yellow, 0.2, 0.2, 0.2, 0, 3.4, 0, { seg: 8 }),
    ...times(3, (i) => box([c.red, c.yellow, c.blue][i], 0.34, 0.42, 0.05, -0.45 + i * 0.45, 0.6, 1.62, { detail: true })),
  ],
  greenhouse: () => [
    box(c.brick, 3.7, 0.55, 4.3),
    box(c.glass, 3.5, 1.25, 4.1, 0, 0.55, 0),
    ...times(4, (i) => [-1, 1].map((s) => box(c.white, 0.1, 1.25, 0.12, s * 1.76, 0.55, -1.8 + i * 1.2))),
    ...times(4, (i) => [-1, 1].map((s) => ball(i % 2 ? c.leaf : c.leafDark, 0.05, 0.36, 0.42,
      s * 1.77, 0.95, -1.25 + i * 0.86, { seg: 8, detail: true }))),
    box(c.white, 3.72, 0.12, 4.32, 0, 1.78, 0),
    roof(c.glass, 4.2, 1.0, 3.7, 0, 1.88, 0, { ry: RIGHT }),
    ...times(4, (i) => [-1, 1].map((s) => box(c.white, 2.12, 0.08, 0.1,
      s * 0.93, 2.36, -1.95 + i * 1.3, { rz: s * -0.495 }))),
    box(c.white, 0.14, 0.12, 4.3, 0, 2.85, 0),
    box(c.white, 1.0, 1.35, 0.1, 0, 0.3, 2.12),
    box(c.glassDark, 0.76, 0.95, 0.1, 0, 0.55, 2.16, { detail: true }),
  ],
  house: (v) => {
    const [wall, top, topDark, door] = [
      [c.cream, c.red, c.redDark, c.blue], [c.sky, c.blueDark, c.blue, c.yellow],
      [c.pink, c.purple, c.redDark, c.white], [c.straw, c.pineDark, c.leafDark, c.red],
    ][v % 4];
    return [
      box(c.gray, 5.1, 0.3, 4.6),
      box(wall, 4.8, 2.7, 4.3, 0, 0.3, 0),
      roof(top, 5.5, 2.1, 5.1, 0, 2.95, 0),
      ...[-1, 1].map((s) => box(topDark, 5.6, 0.16, 0.3, 0, 2.86, s * 2.5)),
      box(c.brick, 0.7, 1.9, 0.7, 1.4, 3.6, -0.7),
      box(c.lightGray, 0.86, 0.16, 0.86, 1.4, 5.42, -0.7),
      box(c.white, 1.2, 1.85, 0.12, -0.9, 0.3, 2.14, { detail: true }),
      box(door, 0.96, 1.7, 0.12, -0.9, 0.3, 2.2, { detail: true }),
      ball(c.yellow, 0.07, 0.07, 0.07, -0.58, 1.1, 2.28, { seg: 6, detail: true }),
      box(c.lightGray, 1.5, 0.16, 0.7, -0.9, 0, 2.5),
      ...windowAt(FRONT, 2.14, 1.15, 1.15, 1.1, 1.05),
      ...windowAt(RIGHT, 2.4, 0, 1.15, 1.2, 1.05),
      ...windowAt(LEFT, 2.4, 0, 1.15, 1.2, 1.05),
      ...windowAt(BACK, 2.14, 0, 1.15, 1.4, 1.05),
      box(c.woodDark, 1.3, 0.26, 0.3, 1.15, 0.72, 2.32),
      ...times(4, (i) => ball([c.red, c.yellow][i % 2], 0.13, 0.12, 0.12, 0.7 + i * 0.3, 1.02, 2.36, { seg: 6, detail: true })),
    ];
  },
  barn: () => [
    box(c.gray, 5.5, 0.25, 5.9),
    box(c.red, 5.2, 2.9, 5.6, 0, 0.25, 0),
    box(c.red, 5.0, 1.4, 5.6, 0, 3.15, 0, { taper: 0.72 }),
    ...[-1, 1].flatMap((s) => [
      box(c.darkGray, 0.2, 1.75, 6.1, s * 2.28, 3.0, 0, { rz: s * 0.46 }),
      box(c.gray, 0.2, 2.15, 6.1, s * 1.72, 4.42, 0, { rz: s * 1.12 }),
    ]),
    roof(c.red, 5.55, 0.95, 3.5, 0, 4.5, 0, { ry: RIGHT }),
    box(c.white, 2.3, 2.3, 0.12, 0, 0.25, 2.82, { detail: true }),
    box(c.redDark, 2.0, 2.1, 0.12, 0, 0.25, 2.88, { detail: true }),
    box(c.white, 0.17, 2.1, 0.12, 0, 0.25, 2.93, { detail: true }),
    ...[-1, 1].map((s) => box(c.white, 0.15, 2.2, 0.1, s * 0.92, 0.28, 2.94, { rz: s * 0.42, detail: true })),
    box(c.white, 2.0, 0.15, 0.1, 0, 1.25, 2.95, { detail: true }),
    box(c.white, 1.15, 1.0, 0.12, 0, 3.4, 2.7, { detail: true }),
    box(c.ink, 0.9, 0.78, 0.12, 0, 3.5, 2.76, { detail: true }),
    ...windowAt(RIGHT, 2.6, 1.3, 1.2, 0.8, 0.8),
    ...windowAt(RIGHT, 2.6, -1.3, 1.2, 0.8, 0.8),
    ...windowAt(LEFT, 2.6, 1.3, 1.2, 0.8, 0.8),
    ...windowAt(LEFT, 2.6, -1.3, 1.2, 0.8, 0.8),
    cyl(c.darkGray, 0.05, 0.8, 0, 5.45, 1.6, { seg: 6 }),
    ball(c.yellow, 0.3, 0.16, 0.08, 0, 6.15, 1.6, { seg: 8 }),
  ],
  windmill: () => [
    cyl(c.gray, 2.5, 0.35, 0, 0, 0, { seg: 12 }),
    cyl(c.white, 2.15, 5.4, 0, 0.35, 0, { top: 1.35, seg: 12 }),
    cyl(c.wood, 2.55, 0.16, 0, 2.2, 0, { seg: 12 }),
    ...times(12, (i) => {
      const a = (i / 12) * Math.PI * 2;
      return box(c.woodDark, 0.09, 0.5, 0.09, Math.sin(a) * 2.42, 2.36, Math.cos(a) * 2.42);
    }),
    cyl(c.brick, 1.62, 1.5, 0, 5.75, 0, { top: 0.35, seg: 12 }),
    ball(c.brickDark, 0.36, 0.26, 0.36, 0, 7.25, 0, { seg: 8 }),
    box(c.woodDark, 0.95, 1.6, 0.16, 0, 0.35, 2.05, { rx: -0.13, detail: true }),
    ...windowAt(FRONT, 1.68, 0, 3.4, 0.7, 0.8),
    cyl(c.woodDark, 0.2, 0.9, 0, 5.9, 1.65, { axis: 'z', seg: 8 }),
    ...times(4, (i) => {
      const a = (i * Math.PI) / 2 + 0.4;
      const at = (d, s) => [Math.sin(a) * d + Math.cos(a) * s, 5.9 + Math.cos(a) * d - Math.sin(a) * s];
      const [ax, ay] = at(0, 0);
      const [sx, sy] = at(0.7, 0.32);
      return [
        box(c.woodDark, 0.15, 3.3, 0.12, ax, ay, 2.05, { rz: -a }),
        box(c.cream, 0.78, 2.45, 0.06, sx, sy, 2.02, { rz: -a }),
        ...times(3, (k) => {
          const [bx, by] = at(1.2 + k * 0.7, 0.32);
          return box(c.wood, 0.78, 0.07, 0.1, bx, by, 2.04, { rz: -a, detail: true });
        }),
      ];
    }),
  ],
  waterTower: () => [
    ...times(4, (i) => {
      const [sx, sz] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][i];
      return [
        box(c.lightGray, 0.6, 0.25, 0.6, sx * 1.75, 0, sz * 1.75),
        box(c.darkGray, 0.26, 4.9, 0.26, sx * 1.75, 0.2, sz * 1.75, { rz: sx * 0.09, rx: -sz * 0.09 }),
      ];
    }),
    ...times(2, (i) => [
      box(c.gray, 3.2 - i * 0.5, 0.16, 0.16, 0, 1.6 + i * 1.8, 1.55 - i * 0.22),
      box(c.gray, 3.2 - i * 0.5, 0.16, 0.16, 0, 1.6 + i * 1.8, -1.55 + i * 0.22),
      box(c.gray, 0.16, 0.16, 3.2 - i * 0.5, 1.55 - i * 0.22, 1.6 + i * 1.8, 0),
      box(c.gray, 0.16, 0.16, 3.2 - i * 0.5, -1.55 + i * 0.22, 1.6 + i * 1.8, 0),
    ]),
    cyl(c.gray, 0.3, 5.0, 0, 0, 0, { seg: 8 }),
    cyl(c.darkGray, 2.3, 0.18, 0, 5.0, 0, { seg: 18 }),
    cyl(c.sky, 2.05, 2.7, 0, 5.18, 0, { seg: 18 }),
    cyl(c.white, 2.09, 0.6, 0, 6.2, 0, { seg: 18, detail: true }),
    // A smile on the tank. Nobody knows who painted it.
    ball(c.ink, 0.14, 0.2, 0.06, -0.5, 6.62, 2.02, { seg: 8, detail: true }),
    ball(c.ink, 0.14, 0.2, 0.06, 0.5, 6.62, 2.02, { seg: 8, detail: true }),
    ...times(5, (i) => ball(c.ink, 0.1, 0.09, 0.06, -0.4 + i * 0.2, 6.3 - Math.sin((i / 4) * Math.PI) * 0.16,
      2.02 + Math.sin((i / 4) * Math.PI) * 0.06, { seg: 6, detail: true })),
    cyl(c.blueDark, 2.3, 1.25, 0, 7.88, 0, { top: 0.15, seg: 18 }),
    ball(c.red, 0.18, 0.18, 0.18, 0, 9.2, 0, { seg: 8 }),
  ],
  shop: (v) => {
    const [wall, dark, sign, stripe] = [
      [c.brick, c.brickDark, c.yellow, c.red], [c.cream, c.woodLight, c.mint, c.bronzeDark],
      [c.sky, c.blue, c.pink, c.purple],
    ][v % 3];
    return [
      box(c.gray, 6.3, 0.25, 5.4),
      box(wall, 6.0, 4.7, 5.0, 0, 0.25, 0),
      box(dark, 6.3, 0.3, 5.3, 0, 2.7, 0),
      box(dark, 6.35, 0.4, 5.35, 0, 4.95, 0),
      box(c.lightGray, 5.4, 0.1, 4.4, 0, 5.3, 0, { detail: true }),
      box(c.glassDark, 2.3, 1.55, 0.1, -1.45, 0.6, 2.5, { detail: true }),
      box(c.glassDark, 1.1, 1.55, 0.1, 2.15, 0.6, 2.5, { detail: true }),
      box(c.white, 1.05, 2.0, 0.1, 0.65, 0.25, 2.5, { detail: true }),
      box(stripe, 0.82, 1.8, 0.12, 0.65, 0.25, 2.54, { detail: true }),
      ...awning(stripe, 5.9, 2.3, 2.45, 1.05),
      box(sign, 3.6, 0.72, 0.2, 0, 3.0, 2.55),
      ...times(5, (i) => box(c.ink, 0.34, 0.34, 0.06, -1.2 + i * 0.6, 3.19, 2.67, { rz: i * 0.8, detail: true })),
      ...[-1.9, 0, 1.9].flatMap((x) => windowAt(FRONT, 2.5, x, 3.95, 0.9, 0.75)),
      ...[RIGHT, LEFT].flatMap((ry) => [-1.3, 1.3].flatMap((x) => [
        ...windowAt(ry, 3.0, x, 3.5, 0.9, 0.95), ...windowAt(ry, 3.0, x, 1.0, 0.9, 1.1),
      ])),
      box(c.lightGray, 1.3, 0.5, 1.1, -1.6, 5.35, -0.8),
      cyl(c.gray, 0.4, 0.1, -1.6, 5.85, -0.8, { seg: 10, detail: true }),
    ];
  },
  crane: () => [
    box(c.gray, 3.4, 0.6, 3.4),
    ...times(10, (i) => [
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(c.yellow, 0.18, 1.0, 0.18, x * 0.62, 0.6 + i, z * 0.62)),
      box(c.yellowDark, 1.6, 0.11, 0.1, 0, 1.05 + i, 0.62, { rz: i % 2 ? 0.62 : -0.62, detail: true }),
      box(c.yellowDark, 1.6, 0.11, 0.1, 0, 1.05 + i, -0.62, { rz: i % 2 ? 0.62 : -0.62, detail: true }),
      box(c.yellowDark, 0.1, 0.11, 1.6, 0.62, 1.05 + i, 0, { rx: i % 2 ? 0.62 : -0.62, detail: true }),
    ]),
    box(c.yellow, 1.6, 0.3, 1.6, 0, 10.6, 0),
    box(c.white, 1.1, 1.1, 1.1, 0.2, 9.4, 1.05),
    box(c.glassDark, 0.86, 0.6, 0.06, 0.2, 9.7, 1.6, { detail: true }),
    box(c.yellow, 6.2, 0.4, 0.5, 0.7, 10.9, 0),
    ...times(8, (i) => box(c.yellowDark, 0.1, 0.42, 0.52, -2 + i * 0.75, 10.89, 0, { rz: 0.5, detail: true })),
    box(c.yellow, 0.3, 1.5, 0.3, 0, 11.1, 0),
    box(c.darkGray, 2.55, 0.07, 0.07, 1.1, 11.75, 0, { rz: -0.42 }),
    box(c.darkGray, 1.2, 1.0, 1.0, -2.1, 10.0, 0),
    cyl(c.ink, 0.05, 3.4, 3.2, 7.5, 0, { seg: 5 }),
    box(c.woodLight, 1.1, 0.8, 1.1, 3.2, 6.7, 0),
    box(c.red, 1.12, 0.14, 1.12, 3.2, 7.02, 0, { detail: true }),
  ],
  ferrisWheel: () => {
    const [cy, r] = [6.0, 4.3];
    const colors = [c.red, c.yellow, c.mint, c.blue, c.pink, c.orange, c.purple, c.leaf];
    return [
      box(c.lightGray, 6.6, 0.4, 3.6),
      ...[-1, 1].flatMap((z) => [
        box(c.white, 0.32, 6.5, 0.32, -1.95, 0.3, z * 1.1, { rz: -0.33 }),
        box(c.white, 0.32, 6.5, 0.32, 1.95, 0.3, z * 1.1, { rz: 0.33 }),
      ]),
      cyl(c.yellow, 0.5, 2.7, 0, cy, 0, { axis: 'z', seg: 12 }),
      ...times(16, (i) => {
        const a = ((i + 0.5) / 16) * Math.PI * 2;
        return [-0.55, 0.55].map((z) => box(c.red, 1.74, 0.2, 0.2,
          Math.sin(a) * r, cy + Math.cos(a) * r - 0.1, z, { rz: -a }));
      }),
      ...times(8, (i) => {
        const a = (i / 8) * Math.PI * 2;
        const [x, y] = [Math.sin(a) * r, cy + Math.cos(a) * r];
        return [
          ...[-0.55, 0.55].map((z) => box(c.white, 0.12, r, 0.12, 0, cy, z, { rz: -a, detail: true })),
          box(colors[i], 0.95, 0.5, 0.95, x, y - 0.95, 0),
          box(colors[i], 1.05, 0.12, 1.05, x, y - 0.12, 0),
          box(c.white, 0.1, 0.42, 0.9, x, y - 0.5, 0, { detail: true }),
        ];
      }),
      box(c.blue, 1.4, 1.5, 1.0, 2.5, 0.4, 1.9),
      box(c.yellow, 1.6, 0.2, 1.2, 2.5, 1.9, 1.9),
      box(c.glassDark, 0.8, 0.6, 0.06, 2.5, 1.05, 2.4, { detail: true }),
    ];
  },
  tower: (v) => {
    const [wall, dark, trim] = [
      [c.sky, c.blue, c.white], [c.cream, c.brick, c.white], [c.purple, c.blueDark, c.pink],
    ][v % 3];
    return [
      box(c.gray, 7.0, 0.35, 6.4),
      box(dark, 6.6, 2.4, 6.0, 0, 0.35, 0),
      box(trim, 6.9, 0.3, 6.3, 0, 2.7, 0),
      box(wall, 6.1, 8.2, 5.5, 0, 2.95, 0),
      ...times(4, (floor) => [FRONT, RIGHT, BACK, LEFT].map((ry, i) => {
        const [span, off] = i % 2 ? [4.5, 3.05] : [5.1, 2.75];
        const y = 3.5 + floor * 1.95;
        return [
          box(c.glass, span, 1.1, 0.12, Math.sin(ry) * off, y, Math.cos(ry) * off, { ry, detail: true }),
          ...times(3, (k) => {
            const side = (k - 1) * (span / 4);
            return box(wall, 0.2, 1.12, 0.16, Math.sin(ry) * off + Math.cos(ry) * side, y,
              Math.cos(ry) * off - Math.sin(ry) * side, { ry, detail: true });
          }),
        ];
      }).flat()),
      box(dark, 6.4, 0.45, 5.8, 0, 11.1, 0),
      box(wall, 3.6, 1.3, 3.0, 0, 11.5, -0.4),
      box(c.lightGray, 1.0, 0.6, 1.0, 2.1, 11.55, 1.5),
      cyl(c.darkGray, 0.07, 1.5, -0.8, 12.7, -0.4, { seg: 6 }),
      ball(c.red, 0.16, 0.16, 0.16, -0.8, 14.1, -0.4, { seg: 7 }),
      box(c.white, 1.7, 1.9, 0.1, 0, 0.35, 3.0, { detail: true }),
      box(c.glassDark, 1.4, 1.7, 0.12, 0, 0.35, 3.04, { detail: true }),
      box(c.glassDark, 1.5, 1.1, 0.1, -2.2, 0.95, 3.0, { detail: true }),
      box(c.glassDark, 1.5, 1.1, 0.1, 2.2, 0.95, 3.0, { detail: true }),
      ...awning(c.red, 2.2, 2.25, 2.95, 1.0),
    ];
  },
  clockTower: () => [
    box(c.lightGray, 8.0, 0.4, 7.2),
    box(c.lightGray, 7.2, 0.3, 6.6, 0, 0.4, 0),
    box(c.cream, 6.4, 4.4, 5.6, 0, 0.7, 0),
    ...times(4, (i) => cyl(c.white, 0.28, 3.6, -2.4 + i * 1.6, 0.7, 3.1, { seg: 10 })),
    box(c.white, 6.7, 0.5, 1.2, 0, 4.3, 3.0),
    roof(c.white, 6.9, 1.0, 1.4, 0, 4.8, 3.0),
    box(c.woodDark, 1.4, 2.5, 0.12, 0, 0.7, 2.82, { detail: true }),
    ...[-1.7, 1.7].flatMap((x) => windowAt(FRONT, 2.8, x, 1.8, 0.8, 1.5)),
    ...[RIGHT, LEFT].flatMap((ry) => [-1.4, 1.4].flatMap((x) => windowAt(ry, 3.2, x, 1.8, 0.9, 1.6))),
    box(c.brick, 6.7, 0.4, 5.9, 0, 5.1, 0),
    box(c.brick, 3.4, 6.6, 3.4, 0, 5.4, 0),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => box(c.cream, 0.5, 6.6, 0.5, x * 1.6, 5.4, z * 1.6))),
    box(c.cream, 4.0, 0.35, 4.0, 0, 8.3, 0),
    ...[FRONT, RIGHT, BACK, LEFT].flatMap((ry) => {
      const [s, k] = [Math.sin(ry), Math.cos(ry)];
      const axis = Math.abs(s) > 0.5 ? 'x' : 'z';
      const hand = (len, w, turn, d) => box(c.ink, w, len, 0.05, s * d, 10.2, k * d, {
        ry, rz: Math.abs(s) > 0.5 ? 0 : turn, detail: true,
      });
      return [
        cyl(c.white, 1.22, 0.2, s * 1.75, 10.2, k * 1.75, { axis, seg: 20 }),
        cyl(c.yellow, 1.02, 0.24, s * 1.75, 10.2, k * 1.75, { axis, seg: 20, detail: true }),
        cyl(c.white, 0.9, 0.28, s * 1.75, 10.2, k * 1.75, { axis, seg: 20, detail: true }),
        hand(0.74, 0.1, 0, 1.92), hand(0.5, 0.13, -1.9, 1.93),
      ];
    }),
    box(c.cream, 4.1, 0.45, 4.1, 0, 12.0, 0),
    cyl(c.bronzeDark, 2.75, 3.6, 0, 12.4, 0, { top: 0.1, seg: 4, ry: Math.PI / 4 }),
    cyl(c.yellow, 0.06, 0.9, 0, 15.9, 0, { seg: 6 }),
    ball(c.yellow, 0.24, 0.24, 0.24, 0, 16.8, 0, { seg: 8 }),
  ],
};

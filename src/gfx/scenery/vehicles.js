// Scenery parts: vehicles. They all face +z.
import { ball, box, cyl, times, wheels } from './mesh.js';
import { paint as c } from './colors.js';

/**
 * A small rounded car body, shared by the car and the taxi.
 * @param {string} body - Body color.
 * @param {string} dark - Bumper and sill color.
 * @returns {Array<object>} The parts.
 */
function carParts(body, dark) {
  return [
    ...wheels(c.tire, c.lightGray, 0.33, 0.68, [0.86, -0.86]),
    box(dark, 1.42, 0.2, 2.9, 0, 0.26, 0),
    box(body, 1.46, 0.44, 2.76, 0, 0.44, 0, { taper: 0.95 }),
    box(body, 1.26, 0.52, 1.5, 0, 0.88, -0.16, { taper: 0.8 }),
    box(c.glassDark, 1.08, 0.34, 0.06, 0, 0.93, 0.53, { rx: -0.26, detail: true }),
    box(c.glassDark, 1.08, 0.34, 0.06, 0, 0.93, -0.85, { rx: 0.26, detail: true }),
    ...[-1, 1].flatMap((side) => [
      box(c.glassDark, 0.05, 0.32, 0.54, side * 0.585, 0.95, 0.16, { rz: side * 0.22, detail: true }),
      box(c.glassDark, 0.05, 0.32, 0.5, side * 0.585, 0.95, -0.46, { rz: side * 0.22, detail: true }),
      ball(c.white, 0.15, 0.12, 0.07, side * 0.48, 0.68, 1.35, { seg: 8, detail: true }),
      box(c.red, 0.24, 0.12, 0.05, side * 0.5, 0.62, -1.36, { detail: true }),
    ]),
    box(c.darkGray, 0.5, 0.12, 0.05, 0, 0.56, 1.37, { detail: true }),
  ];
}

export const VEHICLES = {
  car: (v) => {
    const [body, dark] = [
      [c.red, c.redDark], [c.blue, c.blueDark], [c.mint, c.bronzeDark], [c.white, c.gray],
    ][v % 4];
    return carParts(body, dark);
  },
  taxi: () => [
    ...carParts(c.yellow, c.yellowDark),
    ...times(8, (i) => [-1, 1].map((side) => box(i % 2 ? c.ink : c.white, 0.03, 0.11, 0.3,
      side * 0.725, 0.6, -1.05 + i * 0.3, { detail: true }))),
    box(c.white, 0.6, 0.22, 0.26, 0, 1.4, -0.16),
    box(c.ink, 0.4, 0.09, 0.28, 0, 1.46, -0.16, { detail: true }),
  ],
  boat: () => [
    box(c.wood, 1.5, 0.62, 2.4, 0, 0.12, -0.35, { taper: 1.18 }),
    box(c.wood, 1.06, 0.62, 1.06, 0, 0.12, 0.92, { ry: Math.PI / 4, taper: 1.2 }),
    box(c.white, 1.8, 0.12, 2.86, 0, 0.7, -0.36),
    box(c.white, 1.27, 0.12, 1.27, 0, 0.7, 1.07, { ry: Math.PI / 4 }),
    box(c.woodLight, 1.4, 0.05, 2.4, 0, 0.81, -0.3, { detail: true }),
    cyl(c.woodDark, 0.075, 2.7, 0, 0.8, 0.3, { seg: 8 }),
    // Sails: thin prisms leaning on the mast.
    box(c.white, 0.05, 2.1, 1.5, 0, 1.15, -0.55, { taper: 0.12 }),
    box(c.red, 0.055, 0.34, 1.22, 0, 1.6, -0.55, { taper: 0.82, detail: true }),
    cyl(c.red, 0.16, 0.34, 0, 3.4, 0.14, { axis: 'z', top: 0, seg: 4 }),
    box(c.wood, 1.2, 0.12, 0.3, 0, 0.95, -1.35),
  ],
  tractor: () => [
    ...wheels(c.tire, c.yellow, 0.72, 0.86, [-0.75]),
    ...wheels(c.tire, c.yellow, 0.42, 0.72, [1.05]),
    box(c.leafDark, 0.92, 0.7, 1.75, 0, 0.62, 0.62),
    box(c.leaf, 0.82, 0.16, 1.6, 0, 1.32, 0.62),
    box(c.yellow, 0.7, 0.4, 0.05, 0, 0.78, 1.5, { detail: true }),
    ...times(3, (i) => box(c.ink, 0.6, 0.05, 0.06, 0, 0.86 + i * 0.11, 1.51, { detail: true })),
    box(c.leafDark, 1.3, 0.3, 1.2, 0, 0.8, -0.75),
    ...[-0.52, 0.52].flatMap((x) => [
      box(c.leafDark, 0.09, 1.25, 0.09, x, 1.1, -0.22),
      box(c.leafDark, 0.09, 1.25, 0.09, x, 1.1, -1.22),
    ]),
    box(c.glass, 1.0, 0.75, 0.05, 0, 1.45, -0.2, { detail: true }),
    box(c.yellow, 1.35, 0.14, 1.35, 0, 2.32, -0.72),
    cyl(c.darkGray, 0.08, 0.75, 0.26, 1.45, 1.05, { seg: 8 }),
    box(c.ink, 0.5, 0.14, 0.45, 0, 1.12, -0.82),
  ],
  iceCreamVan: () => [
    ...wheels(c.tire, c.lightGray, 0.4, 0.86, [1.15, -1.15]),
    box(c.pink, 1.86, 0.65, 3.7, 0, 0.36, 0),
    box(c.white, 1.86, 1.25, 2.7, 0, 1.0, -0.48),
    box(c.white, 1.78, 0.95, 1.0, 0, 1.0, 1.25, { taper: 0.84 }),
    box(c.glassDark, 1.42, 0.56, 0.06, 0, 1.14, 1.72, { rx: -0.16, detail: true }),
    ...times(7, (i) => [-1, 1].map((side) => box(i % 2 ? c.white : c.pink, 0.5, 0.06, 0.32,
      side * 1.12, 2.0, -1.45 + i * 0.32, { rz: side * -0.35 }))),
    ...[-1, 1].map((side) => box(c.glassDark, 0.05, 0.62, 1.7, side * 0.93, 1.28, -0.5, { detail: true })),
    ...[-1, 1].map((side) => box(c.mint, 0.14, 0.09, 1.9, side * 0.97, 1.2, -0.5)),
    ball(c.white, 0.15, 0.13, 0.06, -0.62, 0.72, 1.86, { seg: 8, detail: true }),
    ball(c.white, 0.15, 0.13, 0.06, 0.62, 0.72, 1.86, { seg: 8, detail: true }),
    // The cone on the roof.
    cyl(c.straw, 0.08, 0.62, 0, 2.25, -0.4, { top: 0.32, seg: 10 }),
    ball(c.pink, 0.4, 0.34, 0.4, 0, 2.96, -0.4),
    ball(c.cream, 0.27, 0.24, 0.27, 0, 3.24, -0.4),
    ball(c.red, 0.09, 0.09, 0.09, 0, 3.5, -0.4, { seg: 8 }),
  ],
  digger: () => [
    ...[-0.78, 0.78].flatMap((x) => [
      box(c.tire, 0.5, 0.66, 2.7, x, 0, -0.25),
      ...times(4, (i) => cyl(c.gray, 0.2, 0.54, x, 0.33, -1.2 + i * 0.63, { axis: 'x', seg: 8, detail: true })),
    ]),
    box(c.darkGray, 1.1, 0.4, 1.7, 0, 0.45, -0.25),
    box(c.yellow, 1.9, 0.85, 2.0, 0, 0.85, -0.45),
    ...times(4, (i) => box(c.ink, 0.24, 0.2, 0.04, -0.66 + i * 0.44, 1.0, -1.46, { rz: 0.4, detail: true })),
    box(c.yellow, 0.95, 1.05, 1.05, -0.42, 1.7, -0.1),
    box(c.glassDark, 0.76, 0.72, 0.05, -0.42, 1.86, 0.43, { detail: true }),
    box(c.glassDark, 0.05, 0.72, 0.76, -0.91, 1.86, -0.1, { detail: true }),
    box(c.yellowDark, 1.05, 0.1, 1.15, -0.42, 2.75, -0.1),
    box(c.yellow, 0.3, 2.1, 0.34, 0.45, 1.3, 0.5, { rx: 0.62 }),
    box(c.yellow, 0.26, 1.55, 0.28, 0.45, 2.9, 1.66, { rx: 2.55 }),
    box(c.darkGray, 0.85, 0.6, 0.66, 0.45, 1.1, 2.35, { taper: 0.7 }),
    ...times(4, (i) => box(c.lightGray, 0.12, 0.2, 0.1, 0.12 + i * 0.22, 0.95, 2.62)),
  ],
  bus: () => [
    ...wheels(c.tire, c.lightGray, 0.5, 1.05, [1.7, -1.7]),
    box(c.redDark, 2.24, 0.3, 5.7, 0, 0.38, 0),
    box(c.red, 2.3, 0.95, 5.7, 0, 0.66, 0),
    box(c.white, 2.32, 0.13, 5.72, 0, 1.42, 0, { detail: true }),
    box(c.red, 2.2, 1.15, 5.6, 0, 1.6, 0, { taper: 0.96 }),
    ...times(5, (i) => [-1, 1].map((side) => box(c.glass, 0.05, 0.72, 0.82,
      side * 1.095, 1.74, -2.12 + i * 1.02, { detail: true }))),
    box(c.glassDark, 1.86, 0.85, 0.06, 0, 1.62, 2.8, { detail: true }),
    box(c.yellow, 1.3, 0.22, 0.06, 0, 2.5, 2.74, { detail: true }),
    box(c.glassDark, 1.7, 0.6, 0.06, 0, 1.76, -2.8, { detail: true }),
    ball(c.white, 0.18, 0.15, 0.06, -0.8, 0.88, 2.86, { seg: 8, detail: true }),
    ball(c.white, 0.18, 0.15, 0.06, 0.8, 0.88, 2.86, { seg: 8, detail: true }),
    box(c.white, 1.5, 0.14, 3.6, 0, 2.72, -0.3),
    ...times(2, (i) => box(c.lightGray, 0.9, 0.12, 0.7, 0, 2.86, -1.4 + i * 2)),
  ],
};

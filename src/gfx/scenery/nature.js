// Scenery parts: plants and animals. Every entry is a function of the
// variant index that returns a part list (see mesh.js).
import { ball, box, cyl, times } from './mesh.js';
import { paint as c } from './colors.js';

/**
 * One flower: stem, leaf, petals and a button in the middle.
 * @param {string} petal - Petal color.
 * @param {number} x - Centre x.
 * @param {number} z - Centre z.
 * @param {number} h - Stem height.
 * @returns {Array<object>} The parts.
 */
function daisy(petal, x, z, h) {
  return [
    cyl(c.leafDark, 0.035, h, x, 0, z - 0.03, { seg: 6 }),
    ball(c.leaf, 0.13, 0.04, 0.07, x + 0.1, h * 0.4, z, { seg: 8 }),
    ...times(6, (i) => {
      const a = (i / 6) * Math.PI * 2;
      return ball(petal, 0.105, 0.1, 0.06, x + Math.sin(a) * 0.14, h + Math.cos(a) * 0.14, z, { seg: 8 });
    }),
    ball(c.yellow, 0.09, 0.09, 0.09, x, h, z + 0.03, { seg: 8 }),
  ];
}

export const NATURE = {
  flower: (v) => daisy([c.white, c.pink, c.purple][v % 3], 0, 0, 0.5),
  tulips: () => [
    ball(c.woodDark, 0.44, 0.1, 0.34, 0, 0, 0, { half: true }),
    ...times(5, (i) => {
      const [x, z] = [[-0.26, 0], [0.26, 0.02], [0, 0.16], [-0.1, -0.16], [0.14, -0.14]][i];
      const color = [c.red, c.yellow, c.pink, c.orange, c.red][i];
      return [
        cyl(c.leafDark, 0.025, 0.36, x, 0.05, z, { seg: 5, detail: true }),
        cyl(color, 0.055, 0.17, x, 0.4, z, { top: 0.1, seg: 7 }),
      ];
    }),
  ],
  mushroom: (v) => {
    const cap = v % 2 ? c.wood : c.red;
    return [
      cyl(c.cream, 0.13, 0.34, 0, 0, 0, { top: 0.1, seg: 10 }),
      ball(cap, 0.34, 0.3, 0.34, 0, 0.32, 0, { half: true, seg: 14 }),
      ...times(5, (i) => {
        const a = i * 1.257 + 0.2;
        return ball(c.white, 0.06, 0.04, 0.06, Math.sin(a) * 0.21, 0.54, Math.cos(a) * 0.21, { seg: 6, detail: true });
      }),
      ball(c.white, 0.075, 0.04, 0.075, 0, 0.62, 0, { seg: 6, detail: true }),
    ];
  },
  pumpkin: () => [
    ...times(7, (i) => {
      const a = (i / 7) * Math.PI * 2;
      return ball(i % 2 ? c.orange : c.yellowDark, 0.2, 0.26, 0.2, Math.sin(a) * 0.19, 0.26, Math.cos(a) * 0.19, { seg: 10 });
    }),
    cyl(c.leafDark, 0.055, 0.17, 0, 0.46, 0, { top: 0.035, seg: 6, rz: 0.25 }),
    ball(c.leaf, 0.15, 0.03, 0.09, 0.16, 0.5, 0.02, { seg: 6 }),
  ],
  duck: () => duck(c.yellow, c.yellowDark, c.orange, 1),
  goldenDuck: () => [
    cyl(c.darkGray, 0.78, 0.2, 0, 0, 0, { seg: 18 }),
    cyl(c.white, 0.66, 0.16, 0, 0.2, 0, { seg: 18 }),
    ...duck(c.gold, c.goldDark, c.orange, 2.3).map((part) => ({ ...part, y: part.y + 0.36 })),
  ],
  bush: (v) => {
    const berry = v % 2 ? c.pink : c.red;
    return [
      ball(c.leafDark, 0.4, 0.38, 0.38, -0.32, 0.34, 0),
      ball(c.leafDark, 0.38, 0.34, 0.36, 0.34, 0.3, -0.04),
      ball(c.leaf, 0.44, 0.46, 0.42, 0.02, 0.48, 0.02),
      ball(c.leafLight, 0.2, 0.16, 0.16, -0.12, 0.74, 0.22, { detail: true }),
      ...times(6, (i) => ball(berry, 0.065, 0.065, 0.065,
        [-0.5, -0.24, 0.12, 0.34, 0.56, 0.2][i], [0.46, 0.6, 0.5, 0.64, 0.38, 0.84][i],
        [0.24, 0.33, 0.42, 0.28, 0.2, 0.18][i], { seg: 6, detail: true })),
    ];
  },
  sheep: () => [
    ...times(4, (i) => cyl(c.tire, 0.075, 0.36, i % 2 ? 0.22 : -0.22, 0, i < 2 ? 0.3 : -0.3, { seg: 7 })),
    ball(c.white, 0.42, 0.38, 0.56, 0, 0.66, -0.04),
    ball(c.white, 0.28, 0.26, 0.28, -0.22, 0.82, 0.16, { seg: 10 }),
    ball(c.white, 0.28, 0.26, 0.28, 0.22, 0.82, 0.12, { seg: 10 }),
    ball(c.white, 0.28, 0.24, 0.3, 0, 0.9, -0.24, { seg: 10 }),
    ball(c.tire, 0.19, 0.23, 0.2, 0, 0.82, 0.62, { seg: 10 }),
    ball(c.white, 0.17, 0.12, 0.14, 0, 1.02, 0.56, { seg: 8 }),
    ball(c.tire, 0.14, 0.05, 0.07, -0.24, 0.88, 0.56, { seg: 6 }),
    ball(c.tire, 0.14, 0.05, 0.07, 0.24, 0.88, 0.56, { seg: 6 }),
    ball(c.white, 0.05, 0.06, 0.03, -0.08, 0.88, 0.79, { seg: 6, detail: true }),
    ball(c.white, 0.05, 0.06, 0.03, 0.08, 0.88, 0.79, { seg: 6, detail: true }),
    ball(c.white, 0.11, 0.11, 0.11, 0, 0.72, -0.62, { seg: 7 }),
  ],
  hay: () => [
    cyl(c.straw, 0.62, 1.15, 0, 0.62, 0, { axis: 'x', seg: 18 }),
    ...[-0.32, 0.32].map((x) => cyl(c.woodDark, 0.635, 0.07, x, 0.62, 0, { axis: 'x', seg: 18, detail: true })),
    ...[-1, 1].flatMap((side) => [
      cyl(c.strawDark, 0.42, 0.03, side * 0.585, 0.62, 0, { axis: 'x', seg: 16, detail: true }),
      cyl(c.straw, 0.27, 0.03, side * 0.6, 0.62, 0, { axis: 'x', seg: 14, detail: true }),
      cyl(c.strawDark, 0.12, 0.03, side * 0.615, 0.62, 0, { axis: 'x', seg: 10, detail: true }),
    ]),
  ],
  tree: (v) => {
    const fruit = v % 2 ? c.red : c.yellow;
    return [
      cyl(c.woodDark, 0.26, 1.5, 0, 0, 0, { top: 0.17, seg: 9 }),
      cyl(c.woodDark, 0.09, 0.8, 0.1, 1.1, 0, { top: 0.06, seg: 6, rz: -0.8 }),
      ball(c.leafDark, 0.82, 0.68, 0.8, -0.42, 2.05, 0.05),
      ball(c.leafDark, 0.78, 0.66, 0.76, 0.5, 1.98, -0.1),
      ball(c.leaf, 0.95, 0.85, 0.92, 0.02, 2.72, 0),
      ball(c.leafLight, 0.42, 0.3, 0.34, -0.26, 3.22, 0.34, { detail: true }),
      ...times(7, (i) => ball(fruit, 0.11, 0.11, 0.11,
        [-0.9, -0.45, 0.1, 0.62, 0.98, -0.3, 0.5][i], [2.1, 2.42, 2.2, 2.3, 1.95, 2.95, 2.95][i],
        [0.55, 0.78, 0.92, 0.72, 0.42, 0.82, 0.7][i], { seg: 7, detail: true })),
    ];
  },
  pine: () => [
    cyl(c.woodDark, 0.2, 0.8, 0, 0, 0, { seg: 8 }),
    cyl(c.pineDark, 1.12, 1.35, 0, 0.6, 0, { top: 0.32, seg: 12 }),
    cyl(c.pine, 0.9, 1.25, 0, 1.55, 0, { top: 0.22, seg: 12 }),
    cyl(c.pineDark, 0.66, 1.05, 0, 2.45, 0, { top: 0.1, seg: 12 }),
    cyl(c.pine, 0.42, 0.95, 0, 3.2, 0, { top: 0, seg: 12 }),
    ...times(3, (i) => cyl(c.white, [0.36, 0.26, 0.13][i], [0.1, 0.09, 0.22][i], 0, [1.88, 2.74, 3.98][i], 0,
      { top: [0.3, 0.2, 0][i], seg: 12, detail: true })),
  ],
};

/**
 * A rubber-duck shaped duck, shared by the pond duck and the golden statue.
 * @param {string} body - Body color.
 * @param {string} wing - Wing color.
 * @param {string} beak - Beak color.
 * @param {number} s - Scale.
 * @returns {Array<object>} The parts.
 */
function duck(body, wing, beak, s) {
  return [
    ball(body, 0.25 * s, 0.2 * s, 0.34 * s, 0, 0.2 * s, -0.03 * s),
    cyl(body, 0.12 * s, 0.2 * s, 0, 0.24 * s, -0.27 * s, { top: 0, seg: 8, rx: -0.7 }),
    ball(body, 0.18 * s, 0.18 * s, 0.18 * s, 0, 0.53 * s, 0.17 * s),
    ball(wing, 0.07 * s, 0.13 * s, 0.2 * s, -0.24 * s, 0.24 * s, -0.05 * s, { seg: 8 }),
    ball(wing, 0.07 * s, 0.13 * s, 0.2 * s, 0.24 * s, 0.24 * s, -0.05 * s, { seg: 8 }),
    box(beak, 0.15 * s, 0.05 * s, 0.15 * s, 0, 0.47 * s, 0.38 * s, { taper: 0.8 }),
    ball(c.ink, 0.032 * s, 0.042 * s, 0.03 * s, -0.09 * s, 0.58 * s, 0.32 * s, { seg: 6, detail: true }),
    ball(c.ink, 0.032 * s, 0.042 * s, 0.03 * s, 0.09 * s, 0.58 * s, 0.32 * s, { seg: 6, detail: true }),
  ];
}

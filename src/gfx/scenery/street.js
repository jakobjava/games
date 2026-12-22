// Scenery parts: street furniture, playground and market pieces.
import { ball, box, cyl, times } from './mesh.js';
import { paint as c } from './colors.js';

export const STREET = {
  cone: () => [
    box(c.orange, 0.56, 0.07, 0.56),
    cyl(c.orange, 0.21, 0.72, 0, 0.07, 0, { top: 0.045, seg: 12 }),
    cyl(c.white, 0.165, 0.15, 0, 0.27, 0, { top: 0.13, seg: 12, detail: true }),
    cyl(c.white, 0.105, 0.11, 0, 0.53, 0, { top: 0.08, seg: 12, detail: true }),
  ],
  gnome: (v) => [
    cyl([c.blue, c.leafDark, c.purple][v % 3], 0.24, 0.42, 0, 0.06, 0, { top: 0.17, seg: 12 }),
    box(c.woodDark, 0.16, 0.09, 0.26, -0.1, 0, 0.06),
    box(c.woodDark, 0.16, 0.09, 0.26, 0.1, 0, 0.06),
    cyl(c.ink, 0.225, 0.06, 0, 0.23, 0, { top: 0.215, seg: 12 }),
    ball(c.sand, 0.17, 0.16, 0.16, 0, 0.55, 0),
    ball(c.white, 0.15, 0.19, 0.1, 0, 0.43, 0.12),
    ball(c.pink, 0.045, 0.045, 0.045, 0, 0.56, 0.18, { seg: 7, detail: true }),
    ball(c.ink, 0.022, 0.03, 0.02, -0.07, 0.61, 0.145, { seg: 6, detail: true }),
    ball(c.ink, 0.022, 0.03, 0.02, 0.07, 0.61, 0.145, { seg: 6, detail: true }),
    cyl(c.red, 0.2, 0.44, 0, 0.62, -0.01, { top: 0, seg: 12, rx: -0.12 }),
  ],
  hydrant: () => [
    cyl(c.redDark, 0.27, 0.09, 0, 0, 0, { seg: 14 }),
    cyl(c.red, 0.19, 0.56, 0, 0.09, 0, { seg: 14 }),
    cyl(c.white, 0.225, 0.07, 0, 0.62, 0, { seg: 14 }),
    ball(c.red, 0.2, 0.18, 0.2, 0, 0.69, 0, { half: true }),
    cyl(c.white, 0.05, 0.08, 0, 0.86, 0, { seg: 6 }),
    cyl(c.white, 0.095, 0.62, 0, 0.44, 0, { axis: 'x', seg: 10 }),
    cyl(c.white, 0.115, 0.14, 0, 0.42, 0.22, { axis: 'z', seg: 10 }),
  ],
  mailbox: () => [
    box(c.darkGray, 0.09, 0.42, 0.09, -0.2, 0, 0),
    box(c.darkGray, 0.09, 0.42, 0.09, 0.2, 0, 0),
    box(c.yellow, 0.62, 0.62, 0.5, 0, 0.4, 0),
    cyl(c.yellow, 0.25, 0.62, 0, 1.02, 0, { axis: 'x', seg: 14 }),
    box(c.ink, 0.4, 0.06, 0.04, 0, 0.92, 0.25, { detail: true }),
    box(c.white, 0.34, 0.22, 0.03, 0, 0.56, 0.25, { detail: true }),
    box(c.red, 0.11, 0.09, 0.02, 0.09, 0.66, 0.27, { detail: true }),
  ],
  bin: () => [
    cyl(c.leafDark, 0.3, 0.8, 0, 0.05, 0, { top: 0.36, seg: 14 }),
    ...times(7, (i) => {
      const a = (i / 7) * Math.PI * 2;
      return box(c.pineDark, 0.05, 0.6, 0.03, Math.sin(a) * 0.335, 0.14, Math.cos(a) * 0.335, { ry: a, detail: true });
    }),
    cyl(c.gray, 0.4, 0.08, 0, 0.85, 0, { seg: 14 }),
    ball(c.gray, 0.36, 0.14, 0.36, 0, 0.93, 0, { half: true, seg: 14 }),
    cyl(c.darkGray, 0.06, 0.07, 0, 1.05, 0, { seg: 8 }),
  ],
  parcels: () => [
    box(c.woodLight, 0.8, 0.6, 0.7, -0.05, 0, 0),
    box(c.sand, 0.14, 0.61, 0.71, -0.05, 0, 0, { detail: true }),
    box(c.wood, 0.55, 0.45, 0.5, 0.06, 0.6, -0.02, { ry: 0.35 }),
    box(c.red, 0.09, 0.46, 0.51, 0.06, 0.6, -0.02, { ry: 0.35, detail: true }),
    box(c.red, 0.56, 0.46, 0.09, 0.06, 0.6, -0.02, { ry: 0.35, detail: true }),
    ball(c.red, 0.1, 0.06, 0.05, -0.02, 1.09, 0, { seg: 6 }),
    ball(c.red, 0.1, 0.06, 0.05, 0.14, 1.09, -0.04, { seg: 6 }),
  ],
  bench: () => [
    ...[-0.62, 0.62].flatMap((x) => [
      box(c.darkGray, 0.1, 0.42, 0.5, x, 0, 0),
      box(c.darkGray, 0.1, 0.55, 0.08, x, 0.4, -0.24, { rx: -0.14 }),
    ]),
    ...times(3, (i) => box(c.wood, 1.7, 0.07, 0.15, 0, 0.42, 0.18 - i * 0.18)),
    ...times(2, (i) => box(c.woodLight, 1.7, 0.16, 0.06, 0, 0.58 + i * 0.2, -0.24 - i * 0.03)),
  ],
  lamp: () => [
    cyl(c.darkGray, 0.24, 0.26, 0, 0, 0, { top: 0.16, seg: 10 }),
    cyl(c.darkGray, 0.075, 2.6, 0, 0.26, 0, { seg: 8 }),
    cyl(c.darkGray, 0.13, 0.08, 0, 1.0, 0, { seg: 8 }),
    cyl(c.darkGray, 0.15, 0.1, 0, 2.82, 0, { top: 0.22, seg: 10 }),
    cyl(c.yellow, 0.2, 0.42, 0, 2.92, 0, { top: 0.27, seg: 10 }),
    cyl(c.darkGray, 0.36, 0.24, 0, 3.32, 0, { top: 0.05, seg: 10 }),
    ball(c.darkGray, 0.06, 0.06, 0.06, 0, 3.58, 0, { seg: 6 }),
  ],
  trafficLight: () => [
    cyl(c.darkGray, 0.2, 0.18, 0, 0, 0, { seg: 10 }),
    cyl(c.darkGray, 0.075, 1.9, 0, 0.18, 0, { seg: 8 }),
    box(c.yellow, 0.46, 1.12, 0.32, 0, 1.94, 0),
    box(c.ink, 0.36, 1.0, 0.04, 0, 2.0, 0.155, { detail: true }),
    ball(c.red, 0.12, 0.12, 0.05, 0, 2.82, 0.18, { seg: 10, detail: true }),
    ball(c.yellow, 0.12, 0.12, 0.05, 0, 2.5, 0.18, { seg: 10, detail: true }),
    ball(c.leaf, 0.12, 0.12, 0.05, 0, 2.18, 0.18, { seg: 10, detail: true }),
  ],
  picnic: () => [
    ...[-0.6, 0.6].flatMap((x) => [
      box(c.woodDark, 0.11, 0.86, 0.11, x, 0, 0.26, { rx: -0.42 }),
      box(c.woodDark, 0.11, 0.86, 0.11, x, 0, -0.26, { rx: 0.42 }),
    ]),
    box(c.wood, 1.8, 0.1, 0.8, 0, 0.74, 0),
    ...times(4, (i) => box(c.red, 0.22, 0.02, 0.82, -0.66 + i * 0.44, 0.835, 0, { detail: true })),
    box(c.woodLight, 1.8, 0.09, 0.3, 0, 0.4, 0.78),
    box(c.woodLight, 1.8, 0.09, 0.3, 0, 0.4, -0.78),
    cyl(c.white, 0.2, 0.03, -0.3, 0.86, 0.05, { seg: 12 }),
    ball(c.red, 0.09, 0.09, 0.09, -0.3, 0.95, 0.05, { seg: 8 }),
    cyl(c.blue, 0.07, 0.2, 0.34, 0.86, -0.08, { seg: 8 }),
  ],
  parasol: (v) => {
    const color = [c.red, c.blue, c.orange][v % 3];
    return [
      cyl(c.darkGray, 0.32, 0.1, 0, 0, 0, { seg: 12 }),
      cyl(c.white, 0.055, 2.2, 0, 0.1, 0, { seg: 8 }),
      cyl(c.cream, 0.62, 0.08, 0, 0.84, 0, { seg: 16 }),
      cyl(color, 0.09, 0.2, 0.26, 0.92, 0.14, { seg: 8 }),
      cyl(color, 1.24, 0.12, 0, 1.78, 0, { top: 1.2, seg: 16 }),
      ...times(8, (i) => cyl(i % 2 ? color : c.white, 1.24, 0.55, 0, 1.9, 0, {
        top: 0, seg: 16, from: i * 2, to: i * 2 + 2,
      })),
      ball(color, 0.09, 0.09, 0.09, 0, 2.46, 0, { seg: 8 }),
    ];
  },
  phoneBooth: () => [
    box(c.redDark, 1.16, 0.14, 1.16),
    box(c.red, 1.02, 2.1, 1.02, 0, 0.14, 0),
    ...times(4, (i) => {
      const a = (i * Math.PI) / 2;
      return times(3, (row) => box(c.glass, 0.7, 0.5, 0.05,
        Math.sin(a) * 0.5, 0.4 + row * 0.57, Math.cos(a) * 0.5, { ry: a, detail: true }));
    }),
    box(c.white, 0.86, 0.15, 1.08, 0, 2.05, 0),
    box(c.red, 1.14, 0.14, 1.14, 0, 2.24, 0),
    ball(c.red, 0.5, 0.2, 0.5, 0, 2.38, 0, { half: true, seg: 14 }),
  ],
  slide: () => [
    ...[-0.34, 0.34].flatMap((x) => [
      box(c.blue, 0.1, 1.75, 0.1, x, 0, -0.95),
      box(c.blue, 0.1, 2.2, 0.1, x, 0, -0.45),
    ]),
    ...times(4, (i) => box(c.white, 0.62, 0.07, 0.09, 0, 0.32 + i * 0.36, -0.95, { detail: true })),
    box(c.yellow, 0.78, 0.09, 0.64, 0, 1.5, -0.7),
    box(c.red, 0.66, 0.08, 2.3, 0, 0.8, 0.52, { rx: 0.65 }),
    box(c.yellow, 0.09, 0.24, 2.3, -0.36, 0.82, 0.52, { rx: 0.65 }),
    box(c.yellow, 0.09, 0.24, 2.3, 0.36, 0.82, 0.52, { rx: 0.65 }),
    box(c.red, 0.86, 0.1, 0.12, 0, 2.18, -0.45),
  ],
  snackCart: () => [
    ...[-0.68, 0.68].flatMap((x) => [
      cyl(c.tire, 0.34, 0.12, x, 0.34, 0, { axis: 'x', seg: 14 }),
      cyl(c.yellow, 0.13, 0.16, x, 0.34, 0, { axis: 'x', seg: 8, detail: true }),
    ]),
    box(c.red, 1.3, 0.75, 1.0, 0, 0.36, 0),
    box(c.white, 1.32, 0.16, 1.02, 0, 0.56, 0, { detail: true }),
    box(c.lightGray, 1.5, 0.08, 1.16, 0, 1.11, 0),
    // A very large snack on the counter, so nobody asks what is for sale.
    cyl(c.straw, 0.17, 0.95, 0, 1.32, 0.1, { axis: 'x', seg: 10 }),
    cyl(c.brick, 0.12, 1.15, 0, 1.44, 0.12, { axis: 'x', seg: 10 }),
    ...times(4, (i) => box(c.yellow, 0.14, 0.05, 0.06, -0.36 + i * 0.24, 1.55, 0.12, { ry: i % 2 ? 0.7 : -0.7, detail: true })),
    ...[-0.66, 0.66].map((x) => cyl(c.darkGray, 0.045, 1.1, x, 1.15, -0.42, { seg: 6 })),
    ...times(6, (i) => box(i % 2 ? c.white : c.red, 0.29, 0.1, 1.35, -0.725 + i * 0.29, 2.2, 0.02, { rx: 0.14 })),
    box(c.darkGray, 0.08, 0.08, 0.5, -0.5, 0.95, -0.7),
    box(c.darkGray, 0.08, 0.08, 0.5, 0.5, 0.95, -0.7),
  ],
};

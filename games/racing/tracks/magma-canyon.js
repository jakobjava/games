// Magma Canyon: a figure-eight in a lava canyon. The two loops share
// one crossing, drawn as a stone bridge (see `elevated`), with a
// hairpin cut across the west loop on loose sand.

export const magmaCanyonTrack = {
  id: 'magma-canyon',
  name: 'Magma Canyon',
  theme: 'canyon',
  roadSurface: 'road',
  offSurface: 'sand',
  runoff: 95,
  checkpoints: 10,
  checkpointFractions: [0, 0.085, 0.17, 0.255, 0.34, 0.425, 0.51, 0.595, 0.79, 0.88, 0.965],
  // Bridge over the crossover; exact fraction set from the built
  // centerline so the raised segment sits on the crossing.
  elevated: [{ at: 0.511, span: 950 }],
  points: [
    { x: 3550, y: 2980, w: 190 },
    { x: 4750, y: 3050, w: 190 },
    { x: 5450, y: 2720, w: 175 },
    { x: 5650, y: 2050, w: 165 },
    { x: 5450, y: 1450, w: 155 },
    { x: 5750, y: 950, w: 160 },
    { x: 4850, y: 760, w: 165 },
    { x: 3950, y: 980, w: 160 },
    { x: 3300, y: 1400, w: 150 },
    { x: 2650, y: 1950, w: 150 },
    { x: 1950, y: 2450, w: 155 },
    { x: 1250, y: 2600, w: 165 },
    { x: 800, y: 2280, w: 155 },
    { x: 760, y: 1850, w: 165 },
    { x: 1000, y: 1420, w: 155 },
    { x: 1450, y: 1080, w: 160 },
    { x: 2150, y: 1020, w: 165 },
    { x: 2350, y: 1200, w: 155 },
    { x: 2600, y: 1650, w: 150 },
    { x: 3200, y: 2400, w: 160 },
  ],
  pads: [
    { x: 4209, y: 3074, r: 90, level: 2 },
    { x: 5623, y: 1910, r: 90, level: 2 },
    { x: 4384, y: 832, r: 90, level: 2 },
    { x: 1512, y: 2591, r: 85, level: 2 },
  ],
  jumps: [
    { x: 5544, y: 1739, r: 100 },
  ],
  zones: [
    { x: 5179, y: 2650, r: 175, surface: 'sand' },
    { x: 5433, y: 1045, r: 160, surface: 'sand' },
    { x: 1165, y: 1551, r: 155, surface: 'sand' },
  ],
  shortcuts: [
    {
      id: 'canyon-cut',
      points: [{ x: 1700, y: 2500 }, { x: 1500, y: 1900 }, { x: 1350, y: 1280 }],
      w: 66,
      runoff: 38,
      surface: 'sand',
    },
  ],
};

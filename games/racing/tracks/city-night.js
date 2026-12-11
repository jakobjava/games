// City Night GP: a street-circuit figure-eight under lights. Tight
// corners, two chicanes, a flyover where the avenues cross, a jump
// ramp on the east avenue and an alley shortcut across the NW corner.

export const cityNightTrack = {
  id: 'city-night',
  name: 'City Night GP',
  theme: 'city',
  roadSurface: 'road',
  offSurface: 'grass',
  runoff: 78,
  checkpoints: 10,
  checkpointFractions: [0, 0.09, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.69, 0.81, 0.9, 0.97],
  // Flyover where the two avenues cross; exact fraction set from the
  // built centerline so the raised segment sits on the crossing.
  elevated: [{ at: 0.48, span: 950 }],
  points: [
    { x: 4150, y: 3030, w: 185 },
    { x: 5100, y: 3080, w: 185 },
    { x: 5750, y: 2920, w: 170 },
    { x: 6000, y: 2250, w: 160 },
    { x: 5850, y: 1650, w: 155 },
    { x: 6050, y: 1050, w: 160 },
    { x: 5250, y: 720, w: 165 },
    { x: 4250, y: 780, w: 160 },
    { x: 3550, y: 1150, w: 150 },
    { x: 3200, y: 1750, w: 150 },
    { x: 2650, y: 2300, w: 150 },
    { x: 1850, y: 2650, w: 155 },
    { x: 1150, y: 2500, w: 165 },
    { x: 880, y: 1850, w: 160 },
    { x: 1050, y: 1200, w: 160 },
    { x: 1700, y: 880, w: 165 },
    { x: 2450, y: 950, w: 160 },
    { x: 2620, y: 1300, w: 150 },
    { x: 3400, y: 2250, w: 155 },
  ],
  pads: [
    { x: 4612, y: 3114, r: 90, level: 2 },
    { x: 4762, y: 705, r: 90, level: 2 },
    { x: 879, y: 1707, r: 85, level: 2 },
  ],
  jumps: [
    { x: 5955, y: 2012, r: 100 },
  ],
  zones: [
    { x: 5786, y: 2231, r: 165, surface: 'dirt' },
    { x: 5249, y: 942, r: 160, surface: 'dirt' },
    { x: 1214, y: 1340, r: 150, surface: 'dirt' },
  ],
  shortcuts: [
    {
      id: 'alley-cut',
      points: [{ x: 950, y: 1500 }, { x: 1500, y: 1180 }, { x: 2050, y: 920 }],
      w: 68,
      runoff: 38,
      surface: 'dirt',
    },
  ],
};

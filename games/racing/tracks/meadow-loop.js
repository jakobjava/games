// Meadow Loop: a warm-up oval with a hairpin at the top-right end.
// Points are spline control points in driving order, w is the road half width.

export const meadowLoopTrack = {
  id: 'meadow-loop',
  name: 'Meadow Loop',
  theme: 'meadow',
  roadSurface: 'road',
  offSurface: 'grass',
  runoff: 105,
  checkpoints: 8,
  // No gate inside the hairpin shortcut span (dist 3538 to 4589).
  checkpointFractions: [0, 0.132, 0.257, 0.377, 0.427, 0.596, 0.722, 0.872],
  points: [
    { x: 1050, y: 2420, w: 195 },
    { x: 2150, y: 2480, w: 195 },
    { x: 3100, y: 2280, w: 185 },
    { x: 3550, y: 1700, w: 175 },
    { x: 3400, y: 1120, w: 165 },
    { x: 2900, y: 820, w: 160 },
    { x: 2380, y: 1020, w: 165 },
    { x: 1600, y: 880, w: 190 },
    { x: 880, y: 950, w: 185 },
    { x: 620, y: 1600, w: 180 },
    { x: 680, y: 2180, w: 190 },
  ],
  pads: [
    { x: 1600, y: 2450, r: 90, level: 2 },
    { x: 2650, y: 935, r: 85, level: 2 },
    { x: 1240, y: 915, r: 90, level: 2 },
  ],
  jumps: [],
  zones: [
    { x: 3120, y: 2040, r: 175, surface: 'grass' },
    { x: 2880, y: 1090, r: 165, surface: 'grass' },
    { x: 980, y: 1220, r: 160, surface: 'grass' },
  ],
  shortcuts: [
    {
      id: 'hairpin-cut',
      points: [{ x: 3220, y: 1240 }, { x: 2850, y: 1230 }, { x: 2500, y: 1220 }],
      w: 76,
      runoff: 42,
      surface: 'dirt',
    },
  ],
};

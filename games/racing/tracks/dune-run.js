// Dune Run: packed dirt with deep sand off the line, jump pads on the
// climbs and a risky shortcut across the S-bend dip near the top.

export const duneRunTrack = {
  id: 'dune-run',
  name: 'Dune Run',
  theme: 'dune',
  roadSurface: 'dirt',
  offSurface: 'sand',
  runoff: 95,
  checkpoints: 8,
  // No gate inside the S-bend shortcut span (dist 4617 to 5869).
  checkpointFractions: [0, 0.126, 0.252, 0.378, 0.487, 0.662, 0.788, 0.892],
  points: [
    { x: 1150, y: 2880, w: 185 },
    { x: 2400, y: 2980, w: 185 },
    { x: 3400, y: 2720, w: 175 },
    { x: 3920, y: 2120, w: 165 },
    { x: 3800, y: 1520, w: 160 },
    { x: 3450, y: 1020, w: 160 },
    { x: 2900, y: 1530, w: 165 },
    { x: 2200, y: 980, w: 170 },
    { x: 1450, y: 1080, w: 180 },
    { x: 850, y: 1550, w: 175 },
    { x: 820, y: 2250, w: 180 },
    { x: 950, y: 2650, w: 185 },
  ],
  pads: [
    { x: 1800, y: 2925, r: 90, level: 2 },
    { x: 1850, y: 1030, r: 90, level: 2 },
    { x: 845, y: 1900, r: 90, level: 2 },
  ],
  jumps: [
    { x: 3825, y: 1780, r: 100 },
    { x: 2235, y: 1035, r: 100 },
  ],
  zones: [
    { x: 2920, y: 1640, r: 175, surface: 'sand' },
    { x: 3480, y: 2480, r: 185, surface: 'sand' },
    { x: 1350, y: 1260, r: 155, surface: 'sand' },
  ],
  shortcuts: [
    {
      id: 's-bend-cut',
      points: [{ x: 3340, y: 1140 }, { x: 2840, y: 1200 }, { x: 2360, y: 1170 }],
      w: 72,
      runoff: 38,
      surface: 'sand',
    },
  ],
};

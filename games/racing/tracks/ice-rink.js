// Ice Rink: a stadium loop with chicanes on the top straight. The road
// itself is ice, so grip is low everywhere and corners slide wide.

export const iceRinkTrack = {
  id: 'ice-rink',
  name: 'Ice Rink',
  theme: 'ice',
  roadSurface: 'ice',
  offSurface: 'snow',
  runoff: 82,
  checkpoints: 10,
  // No gate inside the rink shortcut span (dist 3776 to 4889).
  checkpointFractions: [0, 0.1, 0.199, 0.299, 0.399, 0.604, 0.704, 0.803, 0.903, 0.956],
  points: [
    { x: 1200, y: 2620, w: 190 },
    { x: 2400, y: 2700, w: 190 },
    { x: 3350, y: 2500, w: 180 },
    { x: 3750, y: 1950, w: 170 },
    { x: 3680, y: 1350, w: 170 },
    { x: 3250, y: 900, w: 165 },
    { x: 2450, y: 1050, w: 175 },
    { x: 1750, y: 850, w: 175 },
    { x: 1050, y: 950, w: 180 },
    { x: 700, y: 1500, w: 175 },
    { x: 720, y: 2100, w: 180 },
    { x: 880, y: 2480, w: 185 },
  ],
  pads: [
    { x: 1800, y: 2655, r: 90, level: 2 },
    { x: 2120, y: 955, r: 90, level: 2 },
    { x: 725, y: 1800, r: 90, level: 2 },
  ],
  jumps: [],
  zones: [
    { x: 3320, y: 2240, r: 175, surface: 'snow' },
    { x: 1240, y: 1160, r: 165, surface: 'snow' },
    { x: 2520, y: 820, r: 145, surface: 'snow' },
  ],
  shortcuts: [
    {
      id: 'rink-cut',
      points: [{ x: 3440, y: 1270 }, { x: 3040, y: 1240 }, { x: 2640, y: 1200 }],
      w: 74,
      runoff: 40,
      surface: 'snow',
    },
  ],
};

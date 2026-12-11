// Frozen Summit: a long ice loop with an east-side hairpin, S-bends
// on the middle leg and the west side, a raised crest with a jump on
// the bottom straight, and a snow shortcut across the hairpin.

export const frozenSummitTrack = {
  id: 'frozen-summit',
  name: 'Frozen Summit',
  theme: 'ice',
  roadSurface: 'ice',
  offSurface: 'snow',
  runoff: 82,
  checkpoints: 12,
  checkpointFractions: [0, 0.085, 0.17, 0.255, 0.34, 0.43, 0.57, 0.655, 0.74, 0.825, 0.885, 0.95],
  // Raised crest on the bottom straight; exact fraction set from the
  // built centerline.
  elevated: [{ at: 0.11, span: 1100 }],
  points: [
    { x: 1053, y: 3419, w: 185 },
    { x: 2522, y: 3566, w: 185 },
    { x: 3878, y: 3385, w: 180 },
    { x: 4895, y: 2933, w: 170 },
    { x: 5404, y: 2176, w: 160 },
    { x: 5234, y: 1611, w: 155 },
    { x: 5630, y: 876, w: 150 },
    { x: 5290, y: 481, w: 150 },
    { x: 4500, y: 651, w: 155 },
    { x: 3708, y: 990, w: 150 },
    { x: 2974, y: 1272, w: 150 },
    { x: 2352, y: 1046, w: 155 },
    { x: 1731, y: 1272, w: 160 },
    { x: 1279, y: 1837, w: 155 },
    { x: 1562, y: 2515, w: 160 },
    { x: 1100, y: 2780, w: 165 },
  ],
  pads: [
    { x: 5397, y: 2202, r: 90, level: 2 },
    { x: 4437, y: 673, r: 90, level: 2 },
    { x: 1346, y: 2070, r: 85, level: 2 },
    { x: 3316, y: 3500, r: 90, level: 2 },
  ],
  jumps: [
    { x: 2453, y: 3567, r: 100 },
  ],
  zones: [
    { x: 4133, y: 3065, r: 165, surface: 'snow' },
    { x: 5215, y: 680, r: 155, surface: 'snow' },
    { x: 1601, y: 2082, r: 150, surface: 'snow' },
  ],
  shortcuts: [
    {
      id: 'hairpin-cut',
      points: [{ x: 5404, y: 1328 }, { x: 5234, y: 899 }, { x: 4726, y: 628 }],
      w: 68,
      runoff: 38,
      surface: 'snow',
    },
  ],
};

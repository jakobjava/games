// Meadow holes: grass fairways and wood walls, easiest course first.
//
// Every hole is a chain of rooms joined by gates in full-length walls, so
// the only way to the cup runs through each gate. The interesting element
// of each room sits on the line between its entry gate and its exit gate
// (or the cup), so there is no quiet route around it. The tee row stands
// across the west bay, clear of the first gate.
//
// Cup clearance: no wall comes within 140 px of any cup, so a slow ball
// can drop in from every side.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });

// The shared outline: the top-left corner is cut away for the strokes
// panel (see holes/index.js).
const outline = [
  { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
  { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
];

export const meadowHoles = [
  {
    id: 'meadow-1',
    course: 'meadow',
    name: 'Warm-up bend',
    par: 3,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 300 },
    outline,
    elements: [
      // West bay: past the bumper, south through the gate under the wall.
      { type: 'wall', a: { x: 900, y: 140 }, b: { x: 900, y: 760 } },
      { type: 'bumper', x: 610, y: 575, r: 28 },
      // South corridor: east along the bottom, over the bumper.
      { type: 'bumper', x: 1080, y: 880, r: 30 },
      // North through the east gate, then through the sand to the cup.
      { type: 'wall', a: { x: 900, y: 580 }, b: { x: 1480, y: 580 } },
      { type: 'sand', shape: rect(1500, 420, 280, 160) },
    ],
  },
  {
    id: 'meadow-2',
    course: 'meadow',
    name: 'Bumper bank',
    par: 4,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 840 },
    outline,
    elements: [
      // South gate in the first wall, then east along the bottom corridor.
      { type: 'wall', a: { x: 720, y: 140 }, b: { x: 720, y: 690 } },
      { type: 'bumper', x: 600, y: 760, r: 28 },
      { type: 'bumper', x: 1020, y: 850, r: 30 },
      // A small windmill guards the last stretch of the bottom corridor.
      { type: 'windmill', x: 1210, y: 850, arms: 4, length: 85, period: 4, phase: 0.9 },
      // North through the top gate.
      { type: 'wall', a: { x: 1320, y: 350 }, b: { x: 1320, y: 1010 } },
      // South to the cup, across the sand patch in front of it.
      { type: 'sand', shape: rect(1420, 600, 340, 170) },
    ],
  },
  {
    id: 'meadow-3',
    course: 'meadow',
    name: 'Windmill finish',
    par: 3,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 280 },
    outline,
    elements: [
      // South gate, then east straight through the windmill's sweep.
      { type: 'wall', a: { x: 860, y: 140 }, b: { x: 860, y: 610 } },
      { type: 'bumper', x: 620, y: 760, r: 28 },
      { type: 'windmill', x: 1200, y: 815, arms: 4, length: 145, period: 3.6, phase: 0.6 },
      // North through the east gate toward the cup.
      { type: 'wall', a: { x: 860, y: 440 }, b: { x: 1540, y: 440 } },
      { type: 'bumper', x: 1690, y: 560, r: 28 },
    ],
  },
  {
    id: 'meadow-4',
    course: 'meadow',
    name: 'Spinner alley',
    par: 4,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 300 },
    outline,
    elements: [
      // South gate, then east along the bottom: a two-arm spinner bar
      // sweeps the whole corridor, so eastbound shots are timed.
      { type: 'wall', a: { x: 900, y: 140 }, b: { x: 900, y: 620 } },
      { type: 'bumper', x: 620, y: 760, r: 28 },
      { type: 'windmill', x: 1180, y: 840, arms: 2, length: 150, period: 3.2, phase: 0.4 },
      // North through the east gate, then west-to-east over the sand
      // while a sliding block sweeps the cup approach.
      { type: 'wall', a: { x: 900, y: 580 }, b: { x: 1480, y: 580 } },
      { type: 'sand', shape: rect(1480, 460, 300, 150) },
      {
        type: 'mover',
        from: { x: 1560, y: 180 }, to: { x: 1560, y: 420 },
        period: 3.6, phase: 0.2, w: 44, h: 120,
      },
    ],
  },
];

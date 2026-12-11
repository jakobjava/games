// Meadow holes: grass fairways and wood walls, easiest course first.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });

export const meadowHoles = [
  {
    id: 'meadow-1',
    course: 'meadow',
    name: 'Warm-up bend',
    par: 3,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 230, y: 580 },
    cup: { x: 1690, y: 430 },
    outline: [
      { x: 70, y: 140 }, { x: 1850, y: 140 },
      { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'wall', a: { x: 980, y: 140 }, b: { x: 980, y: 820 } },
      { type: 'wall', a: { x: 980, y: 820 }, b: { x: 1320, y: 820 } },
      { type: 'bumper', x: 1150, y: 920, r: 30 },
    ],
  },
  {
    id: 'meadow-2',
    course: 'meadow',
    name: 'Bumper bank',
    par: 3,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 230, y: 860 },
    cup: { x: 1700, y: 260 },
    outline: [
      { x: 70, y: 140 }, { x: 1850, y: 140 },
      { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'wall', a: { x: 700, y: 140 }, b: { x: 700, y: 680 } },
      { type: 'wall', a: { x: 1250, y: 400 }, b: { x: 1250, y: 1010 } },
      { type: 'wall', a: { x: 760, y: 890 }, b: { x: 1090, y: 770 } },
      { type: 'bumper', x: 975, y: 760, r: 36 },
      { type: 'bumper', x: 975, y: 500, r: 36 },
      { type: 'bumper', x: 975, y: 300, r: 28 },
      {
        type: 'wall',
        arc: { x: 1700, y: 260, r: 95, start: -1.1, end: 1.25 },
      },
    ],
  },
  {
    id: 'meadow-3',
    course: 'meadow',
    name: 'Windmill finish',
    par: 2,
    fairway: 'grass',
    wall: 'wood',
    tee: { x: 230, y: 580 },
    cup: { x: 1740, y: 300 },
    outline: [
      { x: 70, y: 140 }, { x: 1850, y: 140 },
      { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'wall', a: { x: 1120, y: 430 }, b: { x: 1850, y: 430 } },
      { type: 'wall', a: { x: 980, y: 760 }, b: { x: 1850, y: 760 } },
      { type: 'wall', a: { x: 980, y: 430 }, b: { x: 980, y: 760 } },
      { type: 'windmill', x: 1350, y: 595, arms: 4, length: 145, period: 3.6, phase: 0.6 },
      { type: 'bumper', x: 760, y: 760, r: 30 },
      { type: 'bumper', x: 760, y: 400, r: 30 },
      { type: 'sand', shape: rect(430, 820, 300, 120) },
    ],
  },
];

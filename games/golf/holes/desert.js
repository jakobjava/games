// Desert holes: sand traps, stone walls, one oasis and one portal.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });
const circle = (x, y, r) => ({ kind: 'circle', x, y, r });

export const desertHoles = [
  {
    id: 'desert-1',
    course: 'desert',
    name: 'Sandtrap slalom',
    par: 2,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 220, y: 580 },
    cup: { x: 1700, y: 580 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'sand', shape: rect(620, 140, 260, 470) },
      { type: 'sand', shape: rect(1020, 540, 260, 470) },
      { type: 'sand', shape: rect(1420, 140, 180, 330) },
      { type: 'sand', shape: circle(750, 790, 70) },
      { type: 'sand', shape: circle(1150, 360, 70) },
      { type: 'wall', a: { x: 950, y: 610 }, b: { x: 1020, y: 610 } },
      { type: 'wall', a: { x: 1280, y: 540 }, b: { x: 1350, y: 540 } },
      { type: 'sand', shape: circle(420, 350, 64) },
    ],
  },
  {
    id: 'desert-2',
    course: 'desert',
    name: 'Oasis slopes',
    par: 2,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 230, y: 300 },
    cup: { x: 1680, y: 760 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'water', shape: circle(1020, 610, 150) },
      { type: 'water', shape: circle(1180, 500, 70) },
      { type: 'slope', shape: rect(650, 250, 600, 200), angle: 1.95, strength: 360 },
      { type: 'slope', shape: rect(650, 760, 600, 200), angle: -1.9, strength: 360 },
      { type: 'wall', a: { x: 700, y: 430 }, b: { x: 1050, y: 430 } },
      { type: 'wall', a: { x: 1050, y: 790 }, b: { x: 1400, y: 790 } },
      { type: 'sand', shape: rect(140, 760, 510, 250) },
      { type: 'bumper', x: 1450, y: 210, r: 28 },
      { type: 'sand', shape: circle(1550, 890, 70) },
    ],
  },
  {
    id: 'desert-3',
    course: 'desert',
    name: 'Portal over the dunes',
    par: 2,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 220, y: 760 },
    cup: { x: 1740, y: 330 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'sand', shape: rect(820, 140, 500, 870) },
      { type: 'wall', a: { x: 820, y: 760 }, b: { x: 820, y: 1010 } },
      { type: 'wall', a: { x: 1320, y: 140 }, b: { x: 1320, y: 360 } },
      {
        type: 'teleporter',
        a: { x: 560, y: 760, r: 34, angle: -0.5 },
        b: { x: 1470, y: 430, r: 34, angle: 0.45 },
      },
      { type: 'sand', shape: circle(500, 430, 80) },
      { type: 'sand', shape: circle(1550, 760, 90) },
      { type: 'bumper', x: 1010, y: 380, r: 30 },
      { type: 'bumper', x: 1150, y: 640, r: 30 },
    ],
  },
];

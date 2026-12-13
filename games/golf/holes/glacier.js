// Glacier holes: ice lanes, conveyors and sliding blocks.
//
// Same room-and-gate layout as the other courses (see meadow.js): the
// conveyors run along the only eastward and northward legs, the ice lane
// is the floor of the only corridor through, and the movers sweep the
// crossings the ball must time. Difficulty rises: a gentle belt ride,
// then the uncontrolled ice bend, then both movers.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });
const circle = (x, y, r) => ({ kind: 'circle', x, y, r });

const outline = [
  { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
  { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
];

export const glacierHoles = [
  {
    id: 'glacier-1',
    course: 'glacier',
    name: 'Conveyor crossing',
    par: 3,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1670, y: 300 },
    outline,
    elements: [
      // South gate onto the eastward belt (ice under its second half),
      // riding it to the east gate, then north on the second belt
      // straight at the cup.
      { type: 'wall', a: { x: 740, y: 140 }, b: { x: 740, y: 650 } },
      { type: 'conveyor', shape: rect(740, 720, 740, 220), angle: 0, strength: 500 },
      { type: 'ice', shape: rect(1020, 650, 420, 360) },
      { type: 'wall', a: { x: 740, y: 480 }, b: { x: 1480, y: 480 } },
      { type: 'conveyor', shape: rect(1560, 480, 180, 280), angle: -Math.PI / 2, strength: 500 },
      // West of the cup: coming in along the top row means going around
      // this pond.
      { type: 'water', shape: circle(1450, 285, 72) },
    ],
  },
  {
    id: 'glacier-2',
    course: 'glacier',
    name: 'Ice lane bend',
    par: 3,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 300 },
    outline,
    elements: [
      // South gate onto the ice lane, east the whole way to the far wall.
      { type: 'wall', a: { x: 760, y: 140 }, b: { x: 760, y: 700 } },
      { type: 'bumper', x: 600, y: 760, r: 28 },
      { type: 'ice', shape: rect(760, 720, 640, 270) },
      // A block sweeps across the ice lane before the top gate.
      {
        type: 'mover',
        from: { x: 1250, y: 760 }, to: { x: 1250, y: 950 },
        period: 3.6, phase: 0.15, w: 52, h: 140,
      },
      // North through the top gate toward the cup.
      { type: 'wall', a: { x: 1400, y: 360 }, b: { x: 1400, y: 1010 } },
      { type: 'bumper', x: 1080, y: 470, r: 30 },
    ],
  },
  {
    id: 'glacier-3',
    course: 'glacier',
    name: 'Mover slide',
    par: 4,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 830 },
    outline,
    elements: [
      // North gate onto the ice, east through the first mover's sweep.
      { type: 'wall', a: { x: 700, y: 360 }, b: { x: 700, y: 1010 } },
      { type: 'bumper', x: 560, y: 300, r: 26 },
      { type: 'ice', shape: rect(700, 170, 720, 250) },
      {
        type: 'mover',
        from: { x: 1150, y: 230 }, to: { x: 1150, y: 480 },
        period: 4, phase: 0, w: 52, h: 140,
      },
      // South through the east gate over the ice, timing the second
      // mover sweeping across the drop toward the cup.
      { type: 'wall', a: { x: 700, y: 620 }, b: { x: 1420, y: 620 } },
      { type: 'ice', shape: rect(1420, 620, 430, 170) },
      {
        type: 'mover',
        from: { x: 1500, y: 700 }, to: { x: 1760, y: 700 },
        period: 3.8, phase: 0.25, w: 150, h: 52,
      },
    ],
  },
  {
    id: 'glacier-4',
    course: 'glacier',
    name: 'Portal slide',
    par: 4,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 300 },
    outline,
    elements: [
      // South gate onto the ice. The portal in the west bay cuts
      // straight to just south-west of the cup, keeping your speed;
      // the safe way slides east on the ice and north through the
      // top gate, timing the block sweeping the cup approach.
      { type: 'wall', a: { x: 760, y: 140 }, b: { x: 760, y: 760 } },
      { type: 'ice', shape: rect(760, 720, 640, 290) },
      {
        type: 'teleporter',
        a: { x: 600, y: 880, r: 34, angle: -0.3 },
        b: { x: 1630, y: 430, r: 34, angle: -1.35 },
      },
      { type: 'wall', a: { x: 760, y: 500 }, b: { x: 1380, y: 500 } },
      { type: 'bumper', x: 1080, y: 470, r: 30 },
      {
        type: 'mover',
        from: { x: 1450, y: 180 }, to: { x: 1450, y: 430 },
        period: 4, phase: 0.3, w: 52, h: 140,
      },
    ],
  },
];

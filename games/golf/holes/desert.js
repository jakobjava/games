// Desert holes: sand traps, stone walls, one oasis and one portal.
//
// Rooms and gates again (see meadow.js): the sand fields span the whole
// corridor they sit in, the oasis ponds fill most of theirs, and the
// portal in hole 3 is a shortcut beside the long crawl through sand.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });
const circle = (x, y, r) => ({ kind: 'circle', x, y, r });

const outline = [
  { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
  { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
];

export const desertHoles = [
  {
    id: 'desert-1',
    course: 'desert',
    name: 'Sandtrap slalom',
    par: 4,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1640, y: 300 },
    outline,
    elements: [
      // South gate, then east: the sand field fills the whole corridor.
      { type: 'wall', a: { x: 760, y: 140 }, b: { x: 760, y: 760 } },
      { type: 'bumper', x: 560, y: 700, r: 28 },
      { type: 'sand', shape: rect(880, 760, 300, 250) },
      // North through the east gate and through the second sand field
      // to the cup, timing the block that sweeps its approach.
      { type: 'wall', a: { x: 760, y: 540 }, b: { x: 1420, y: 540 } },
      { type: 'sand', shape: rect(1500, 380, 260, 160) },
      {
        type: 'mover',
        from: { x: 1520, y: 230 }, to: { x: 1520, y: 410 },
        period: 3.8, phase: 0.1, w: 44, h: 120,
      },
    ],
  },
  {
    id: 'desert-2',
    course: 'desert',
    name: 'Oasis slopes',
    par: 3,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 830 },
    outline,
    elements: [
      // North gate, then east: the slope pushes the ball toward the pond.
      { type: 'wall', a: { x: 820, y: 410 }, b: { x: 820, y: 1010 } },
      { type: 'slope', shape: rect(840, 150, 240, 220), angle: 0.7, strength: 260 },
      // The oasis pond sits toward the top of the north corridor; the
      // slope shepherds the ball past its south edge, then the bumper
      // line east.
      { type: 'water', shape: circle(1150, 235, 60) },
      { type: 'bumper', x: 1400, y: 275, r: 28 },
      // South through the east gate: over the sand, east of the pond,
      // into the cup.
      { type: 'wall', a: { x: 820, y: 650 }, b: { x: 1500, y: 650 } },
      { type: 'sand', shape: rect(1430, 660, 180, 120) },
      { type: 'water', shape: circle(1440, 835, 78) },
    ],
  },
  {
    id: 'desert-3',
    course: 'desert',
    name: 'Portal over the dunes',
    par: 2,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 300 },
    outline,
    elements: [
      // South gate into the bottom corridor. Straight east along it sits
      // the portal: a shortcut to near the cup, keeping your speed, so a
      // greedy shot exits fast. The safe way runs through the sand field
      // that fills the corridor (bumper and all) and north through the
      // east gate over the second sand patch.
      { type: 'wall', a: { x: 760, y: 140 }, b: { x: 760, y: 760 } },
      {
        type: 'teleporter',
        a: { x: 600, y: 880, r: 34, angle: -0.55 },
        b: { x: 1630, y: 430, r: 34, angle: -0.9 },
      },
      { type: 'sand', shape: rect(880, 760, 620, 250) },
      { type: 'bumper', x: 1050, y: 850, r: 28 },
      { type: 'wall', a: { x: 760, y: 500 }, b: { x: 1380, y: 500 } },
      { type: 'sand', shape: rect(1460, 520, 300, 170) },
    ],
  },
  {
    id: 'desert-4',
    course: 'desert',
    name: 'Dune conveyors',
    par: 4,
    fairway: 'sand',
    wall: 'stone',
    tee: { x: 240, y: 575 },
    teeDir: { x: 0, y: 1 },
    cup: { x: 1660, y: 830 },
    outline,
    elements: [
      // South gate onto a conveyor that carries the ball east along
      // the bottom, past the bumper.
      { type: 'wall', a: { x: 760, y: 140 }, b: { x: 760, y: 700 } },
      { type: 'conveyor', shape: rect(760, 760, 620, 250), angle: 0, strength: 420 },
      { type: 'bumper', x: 1050, y: 880, r: 28 },
      // North through the east gate: a slope shepherds the ball over
      // the sand while a sliding block sweeps the drop to the cup.
      { type: 'wall', a: { x: 760, y: 540 }, b: { x: 1420, y: 540 } },
      { type: 'slope', shape: rect(1420, 150, 430, 220), angle: 2.2, strength: 240 },
      { type: 'sand', shape: rect(1430, 600, 340, 170) },
      {
        type: 'mover',
        from: { x: 1500, y: 480 }, to: { x: 1760, y: 480 },
        period: 3.8, phase: 0.3, w: 150, h: 52,
      },
    ],
  },
];

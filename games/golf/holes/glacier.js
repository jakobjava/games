// Glacier holes: ice lanes, conveyors and sliding blocks.

const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });

export const glacierHoles = [
  {
    id: 'glacier-1',
    course: 'glacier',
    name: 'Ice lane bend',
    par: 2,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 220, y: 850 },
    cup: { x: 1340, y: 300 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'ice', shape: rect(360, 690, 1080, 200) },
      { type: 'ice', shape: rect(1240, 360, 200, 530) },
      { type: 'wall', a: { x: 500, y: 690 }, b: { x: 1240, y: 690 } },
      { type: 'wall', a: { x: 500, y: 890 }, b: { x: 1240, y: 890 } },
      { type: 'wall', a: { x: 1240, y: 220 }, b: { x: 1240, y: 690 } },
      { type: 'wall', a: { x: 1440, y: 220 }, b: { x: 1440, y: 890 } },
      { type: 'bumper', x: 1340, y: 790, r: 34 },
    ],
  },
  {
    id: 'glacier-2',
    course: 'glacier',
    name: 'Conveyor crossing',
    par: 2,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 220, y: 580 },
    cup: { x: 1650, y: 300 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'conveyor', shape: rect(420, 500, 1120, 160), angle: 0, strength: 620 },
      { type: 'conveyor', shape: rect(1540, 330, 140, 330), angle: -Math.PI / 2, strength: 620 },
      { type: 'ice', shape: rect(800, 320, 370, 520) },
      { type: 'water', shape: rect(700, 210, 570, 110) },
      { type: 'water', shape: rect(700, 840, 570, 110) },
      { type: 'wall', a: { x: 1540, y: 660 }, b: { x: 1540, y: 1010 } },
      { type: 'bumper', x: 1430, y: 890, r: 30 },
    ],
  },
  {
    id: 'glacier-3',
    course: 'glacier',
    name: 'Mover slide',
    par: 2,
    fairway: 'ice',
    wall: 'stone',
    tee: { x: 220, y: 300 },
    cup: { x: 1720, y: 320 },
    outline: [
      { x: 70, y: 190 }, { x: 380, y: 190 }, { x: 380, y: 140 },
      { x: 1850, y: 140 }, { x: 1850, y: 1010 }, { x: 70, y: 1010 },
    ],
    elements: [
      { type: 'ice', shape: rect(420, 430, 1160, 300) },
      { type: 'wall', a: { x: 560, y: 430 }, b: { x: 1450, y: 430 } },
      { type: 'wall', a: { x: 420, y: 730 }, b: { x: 1580, y: 730 } },
      { type: 'wall', a: { x: 1580, y: 430 }, b: { x: 1580, y: 730 } },
      {
        type: 'mover',
        from: { x: 820, y: 430 }, to: { x: 820, y: 730 },
        period: 2.7, phase: 0, w: 52, h: 150,
      },
      {
        type: 'mover',
        from: { x: 1220, y: 730 }, to: { x: 1220, y: 430 },
        period: 3.1, phase: 0.3, w: 52, h: 150,
      },
      { type: 'bumper', x: 1020, y: 580, r: 30 },
      { type: 'bumper', x: 1100, y: 185, r: 28 },
      { type: 'bumper', x: 900, y: 860, r: 30 },
    ],
  },
];

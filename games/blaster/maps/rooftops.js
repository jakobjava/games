// Rooftops map: ground plaza in three lanes, a central skybridge, side
// rooftops with single ramps, vents and AC units as cover, water tanks.

/**
 * Make an axis-aligned box block, optionally tinted for the renderer
 * (the tint is a normal world3d block plus an ignored-by-physics field).
 * @param {number} x0 - Minimum x. @param {number} y0 - Minimum y. @param {number} z0 - Minimum z.
 * @param {number} x1 - Maximum x. @param {number} y1 - Maximum y. @param {number} z1 - Maximum z.
 * @param {string} [color] - Theme color key or palette token for the renderer.
 * @returns {object} The block.
 */
function box(x0, y0, z0, x1, y1, z1, color) {
  const block = { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
  if (color) block.color = color;
  return block;
}

/**
 * Make a ramp block.
 * @param {number} x0 - Minimum x. @param {number} y0 - Minimum y. @param {number} z0 - Minimum z.
 * @param {number} x1 - Maximum x. @param {number} y1 - Maximum y. @param {number} z1 - Maximum z.
 * @param {string} dir - Uphill direction ('north', 'south', 'east' or 'west').
 * @returns {object} The ramp block.
 */
function ramp(x0, y0, z0, x1, y1, z1, dir) {
  return { ...box(x0, y0, z0, x1, y1, z1), ramp: dir };
}

// Decoration-only prop specs for render/props.js. Cover objects (vents,
// AC units, tanks) are solid blocks above; props add their grilles, fan
// rings, tank roofs and railings on top of the same footprints.
// Prop fields: kind, centre x/z, base y, footprint w/d and solid height h
// (vent/ac), or segment endpoints x1/z1/x2/z2 and deck y (railing).

export const rooftops = {
  id: 'rooftops',
  name: 'Rooftops',
  floorColor: 'stone',
  blockColor: 'surface2',
  accentColor: 'grass',
  killY: -8,
  blocks: [
    box(-30, -1, -30, 30, 0, 30),
    box(-30, 0, -30, 30, 5, -29),
    box(-30, 0, 29, 30, 5, 30),
    box(-30, 0, -30, -29, 5, 30),
    box(29, 0, -30, 30, 5, 30),
    // Lane dividers: parapets between the west, central and east lanes,
    // with a wide crossing gap in the middle (flank route) and a narrow
    // one along each end wall.
    box(-13, 0, -27, -12, 2.4, -8, 'surface2'),
    box(-13, 0, 8, -12, 2.4, 27, 'surface2'),
    box(12, 0, -27, 13, 2.4, -8, 'surface2'),
    box(12, 0, 8, 13, 2.4, 27, 'surface2'),
    // Skybridge across the middle, reached by open ramps at both ends.
    box(-14, 0, -3, 14, 3, 3),
    ramp(-20, 0, -3, -14, 3, 3, 'east'),
    ramp(14, 0, -3, 20, 3, 3, 'west'),
    // Deck cover sits against one edge at a time so the deck lanes (and
    // the nav graph) stay connected along the other side.
    box(-6, 3, -3, -4, 4.2, -0.8),
    box(5, 3, 0.8, 7, 4.2, 3),
    box(-1, 3, -3, 1, 3.8, -1.6),
    // Corner roofs, each with one exposed ramp.
    box(-27, 0, -27, -17, 2.5, -17),
    ramp(-24.5, 0, -17, -19.5, 2.5, -12, 'north'),
    box(18, 0, -26, 27, 2, -17),
    ramp(13, 0, -24, 18, 2, -19, 'east'),
    box(22, 2, -25, 26, 3.2, -22, 'surface2'),
    box(17, 0, 17, 27, 2.5, 27),
    ramp(19.5, 0, 12, 24.5, 2.5, 17, 'south'),
    box(-27, 0, 18, -18, 1.5, 27),
    ramp(-18, 0, 20.5, -14, 1.5, 24.5, 'west'),
    box(-24, 1.5, 24, -21, 2.7, 27, 'surface2'),
    // Water tanks: leg blocks plus a body block on the NW and SE roofs.
    box(-22.4, 2.5, -25.4, -21.9, 3.8, -24.9, 'surface'),
    box(-20.1, 2.5, -25.4, -19.6, 3.8, -24.9, 'surface'),
    box(-22.4, 2.5, -23.1, -21.9, 3.8, -22.6, 'surface'),
    box(-20.1, 2.5, -23.1, -19.6, 3.8, -22.6, 'surface'),
    box(-22.8, 3.8, -25.8, -19.2, 6, -22.2, 'wood'),
    box(21.6, 2.5, 21.6, 22.1, 3.8, 22.1, 'surface'),
    box(23.9, 2.5, 21.6, 24.4, 3.8, 22.1, 'surface'),
    box(21.6, 2.5, 23.9, 22.1, 3.8, 24.4, 'surface'),
    box(23.9, 2.5, 23.9, 24.4, 3.8, 24.4, 'surface'),
    box(21.2, 3.8, 21.2, 24.8, 6, 24.8, 'wood'),
    // Vent and AC cover along the lanes, offset in a zigzag so the long
    // sightlines break up but walking routes stay open beside them.
    box(-26, 0, -9, -22.5, 1.2, -6, 'stone'),
    box(-17.5, 0, 3.5, -15, 1.1, 6.5, 'surface2'),
    box(-24, 0, 12, -21, 1.15, 15, 'stone'),
    box(-3.5, 0, -26, -1, 1.2, -23, 'stone'),
    box(1.5, 0, -24.5, 4, 1.05, -22, 'surface2'),
    box(-5, 0, 9, -2, 1.2, 12, 'stone'),
    box(-3, 0, 19, -0.5, 1.1, 22, 'surface2'),
    box(4.5, 0, -15, 7.5, 1.15, -12, 'stone'),
    box(4, 0, 16, 7, 1.1, 19, 'surface2'),
    box(21, 0, -12, 24.5, 1.2, -9, 'stone'),
    box(16, 0, 4, 19, 1.1, 7, 'surface2'),
    box(24.5, 0, 9, 27.5, 1.15, 12, 'stone'),
  ],
  spawns: [
    { x: -24, y: 2.5, z: -20 },
    { x: 22, y: 2.5, z: 20 },
    { x: 19, y: 2, z: -19.5 },
    { x: -22, y: 1.5, z: 22 },
    { x: -10, y: 3, z: 0 },
    { x: 10, y: 3, z: 0 },
    { x: 0, y: 0, z: -27 },
    { x: 0, y: 0, z: 26 },
    { x: -26, y: 0, z: 0 },
    { x: 26, y: 0, z: 0 },
    { x: -26, y: 0, z: 10 },
    { x: 26, y: 0, z: -10 },
  ],
  propDefs: [
    // Overcharge sits exposed in the middle of the skybridge; health
    // holds the NW and SE roofs and the south ground lane.
    { type: 'pedestal', id: 'overcharge', x: 0, y: 3, z: 0, item: 'overcharge', respawn: 16 },
    { type: 'pedestal', id: 'healthNw', x: -24, y: 2.5, z: -24, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSe', x: 25.5, y: 2.5, z: 18.5, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSouth', x: 0, y: 0, z: 20, item: 'health', respawn: 12 },
    // Jump pads flight onto high ground: skybridge, NW roof, SW roof.
    {
      type: 'jumpPad', id: 'padSky', x: 19, y: 0, z: 0, angle: Math.PI,
      power: 6, vy: 14, land: { x: 12, y: 3, z: 0 },
    },
    {
      type: 'jumpPad', id: 'padNwRoof', x: -20, y: 0, z: -11, angle: -Math.PI / 2,
      power: 6, vy: 13, land: { x: -20, y: 2.5, z: -18 },
    },
    {
      type: 'jumpPad', id: 'padSwRoof', x: -11, y: 0, z: 22, angle: Math.PI,
      power: 6, vy: 14, land: { x: -19, y: 1.5, z: 22 },
    },
    // Portals join the west and east ground lanes.
    { type: 'teleporter', id: 'tpWest', x: -21, y: 0, z: -2, link: 'roofPair' },
    { type: 'teleporter', id: 'tpEast', x: 21, y: 0, z: 10, link: 'roofPair' },
    // Barrels at the skybridge approach, the centre lane and the east
    // divider crossing: choke points with cover beside them.
    { type: 'barrel', id: 'barrelBridge', x: -16, y: 0, z: 5, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelCenter', x: -2.5, y: 0, z: -16, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelDivider', x: 14.5, y: 0, z: -5, blastRadius: 4.4, push: 10, respawn: 8 },
    // Breakable crates for lane cover that can be shot away.
    { type: 'crate', id: 'crateCenter', x: -6, y: 0, z: -14, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateEast', x: 18, y: 0, z: 14, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8 },
    // The NW roof switch opens the gate closing the north end of the
    // west divider, a flank shortcut while it lasts.
    { type: 'switch', id: 'switchGate', x: -19, y: 2.5, z: -19, link: 'roofGate', reset: 7 },
    { type: 'gate', id: 'gateNwEnd', x: -12.5, y: 0, z: -28, angle: Math.PI / 2, w: 3.2, link: 'roofGate' },
    // A rooftop ferry rides from the skybridge north edge to the NW
    // roof south edge, over the west lane.
    {
      type: 'movingBlock', id: 'ferryRoof', x: -16.5, y: 2.1, z: -4.5,
      x2: -18, y2: 1.6, z2: -15.8, w: 3, h: 0.9, d: 2.4, period: 9,
    },
  ],
  highPoints: [
    { x: 0, y: 3, z: 0 },
    { x: -24, y: 2.5, z: -19 },
    { x: 22, y: 2.5, z: 20 },
    { x: 25, y: 2, z: -18.5 },
  ],
  props: [
    { kind: 'vent', x: -24.25, y: 0, z: -7.5, w: 3.5, d: 3, h: 1.2 },
    { kind: 'vent', x: -22.5, y: 0, z: 13.5, w: 3, d: 3, h: 1.15 },
    { kind: 'vent', x: -2.25, y: 0, z: -24.5, w: 2.5, d: 3, h: 1.2 },
    { kind: 'vent', x: -3.5, y: 0, z: 10.5, w: 3, d: 3, h: 1.2 },
    { kind: 'vent', x: 6, y: 0, z: -13.5, w: 3, d: 3, h: 1.15 },
    { kind: 'vent', x: 22.75, y: 0, z: -10.5, w: 3.5, d: 3, h: 1.2 },
    { kind: 'vent', x: 26, y: 0, z: 10.5, w: 3, d: 3, h: 1.15 },
    { kind: 'vent', x: -5, y: 3, z: -1.9, w: 2, d: 2.2, h: 1.2 },
    { kind: 'ac', x: -16.25, y: 0, z: 5, w: 2.5, d: 3, h: 1.1 },
    { kind: 'ac', x: 2.75, y: 0, z: -23.25, w: 2.5, d: 2.5, h: 1.05 },
    { kind: 'ac', x: -1.75, y: 0, z: 20.5, w: 2.5, d: 3, h: 1.1 },
    { kind: 'ac', x: 5.5, y: 0, z: 17.5, w: 3, d: 3, h: 1.1 },
    { kind: 'ac', x: 17.5, y: 0, z: 5.5, w: 3, d: 3, h: 1.1 },
    { kind: 'ac', x: 24, y: 2, z: -23.5, w: 4, d: 3, h: 1.2 },
    { kind: 'ac', x: -22.5, y: 1.5, z: 25.5, w: 3, d: 3, h: 1.2 },
    { kind: 'ac', x: 6, y: 3, z: 1.9, w: 2, d: 2.2, h: 1.2 },
    { kind: 'tank', x: -21, y: 2.5, z: -24 },
    { kind: 'tank', x: 23, y: 2.5, z: 23 },
    { kind: 'railing', x1: -13.8, z1: -2.75, x2: 13.8, z2: -2.75, y: 3 },
    { kind: 'railing', x1: -13.8, z1: 2.75, x2: 13.8, z2: 2.75, y: 3 },
    { kind: 'railing', x1: -26.8, z1: -17.3, x2: -24.7, z2: -17.3, y: 2.5 },
    { kind: 'railing', x1: -19.3, z1: -17.3, x2: -17.3, z2: -17.3, y: 2.5 },
    { kind: 'railing', x1: -17.3, z1: -26.8, x2: -17.3, z2: -17.5, y: 2.5 },
    { kind: 'railing', x1: 18.3, z1: -17.3, x2: 26.8, z2: -17.3, y: 2 },
    { kind: 'railing', x1: 26.8, z1: -25.8, x2: 26.8, z2: -17.5, y: 2 },
    { kind: 'railing', x1: 17.3, z1: 17.3, x2: 19.3, z2: 17.3, y: 2.5 },
    { kind: 'railing', x1: 24.7, z1: 17.3, x2: 26.8, z2: 17.3, y: 2.5 },
    { kind: 'railing', x1: 26.8, z1: 17.5, x2: 26.8, z2: 26.8, y: 2.5 },
  ],
};

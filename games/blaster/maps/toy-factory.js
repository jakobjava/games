// Toy Factory map: a central press, conveyor decks in the side lanes,
// giant toy block stacks in the corners and crate cover in three lanes.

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

// Decoration-only prop specs for render/props.js. Crates, pipe racks and
// toy stacks are solid blocks above; props add battens, pipes, belt
// rollers, press hazard bands and side medallions on the same footprints.

export const toyFactory = {
  id: 'toy-factory',
  name: 'Toy Factory',
  floorColor: 'wood',
  blockColor: 'surface2',
  accentColor: 'sand',
  killY: -8,
  blocks: [
    box(-30, -1, -30, 30, 0, 30),
    box(-30, 0, -30, 30, 5, -29),
    box(-30, 0, 29, 30, 5, 30),
    box(-30, 0, -30, -29, 5, 30),
    box(29, 0, -30, 30, 5, 30),
    // Lane dividers between the conveyor lanes and the central lane,
    // joined by a wide gap around the press and narrow end gaps.
    box(-10, 0, -26, -9, 2.2, -10),
    box(-10, 0, 10, -9, 2.2, 26),
    box(9, 0, -26, 10, 2.2, -10),
    box(9, 0, 10, 10, 2.2, 26),
    // Central press with ramps on the north and south sides.
    box(-6, 0, -6, 6, 3.5, 6),
    ramp(-4, 0, 6, 4, 3.5, 12, 'north'),
    ramp(-4, 0, -12, 4, 3.5, -6, 'south'),
    box(-2, 3.5, -2, 2, 5, 2, 'lava'),
    box(-5, 3.5, -5.5, -3.5, 4.4, -4, 'crate'),
    // Conveyor decks along the west and east lanes.
    box(-24, 0, -14, -16, 1, 14),
    ramp(-24, 0, 14, -16, 1, 18, 'north'),
    box(16, 0, -14, 24, 1, 14),
    ramp(16, 0, -18, 24, 1, -14, 'south'),
    box(-22, 1, -4, -19, 2.2, -1, 'wood'),
    box(19, 1, 3, 22, 2.2, 6, 'wood'),
    // Giant toy block stacks in the corners: a wide base block with a
    // smaller block on top, flush with the ramp landing face.
    box(-26, 0, -26, -18, 2, -18, 'lava'),
    box(-24, 2, -25, -18, 4, -19, 'water'),
    ramp(-18, 0, -24, -12, 4, -20, 'west'),
    box(18, 0, 18, 26, 2, 26, 'grass'),
    box(18, 2, 19, 24, 4, 25, 'lava'),
    ramp(12, 0, 20, 18, 4, 24, 'east'),
    box(19, 0, -25, 26, 2, -18, 'sand'),
    ramp(20.5, 0, -18, 24.5, 2, -14, 'north'),
    box(-26, 0, 19, -19, 2, 25, 'water'),
    ramp(-19, 0, 20.5, -15, 2, 23.5, 'west'),
    // Pipe racks in the strip lanes beside the press.
    box(-15, 0, -8, -12, 0.9, -5, 'pipeMetal'),
    box(12, 0, 5, 15, 0.9, 8, 'pipeMetal'),
    // Solid cover along every lane. Five of the old crate blocks are
    // now breakable library crates (see propDefs); the rest stay as
    // fixed factory clutter.
    box(-2, 0, -26, 1, 1.1, -23.5, 'crate'),
    box(-14, 0, -20, -11.5, 1.15, -17.5, 'crate'),
    box(-15, 0, 16, -12, 1.15, 19, 'crate'),
    box(11.5, 0, -18, 14, 1.15, -15, 'crate'),
  ],
  spawns: [
    { x: -21, y: 4, z: -22 },
    { x: 22, y: 4, z: 23 },
    { x: -4, y: 3.5, z: 4 },
    { x: 22, y: 2, z: -21 },
    { x: -24, y: 2, z: 24 },
    { x: -20, y: 1, z: 10 },
    { x: 20, y: 1, z: -10 },
    { x: 0, y: 0, z: -27 },
    { x: 0, y: 0, z: 24 },
    { x: -26, y: 0, z: 0 },
    { x: 26, y: 0, z: 16 },
    { x: -11.5, y: 0, z: -25 },
  ],
  propDefs: [
    // Overcharge on the exposed south edge of the press top; health on
    // the two toy stacks and the west conveyor deck.
    { type: 'pedestal', id: 'overcharge', x: 0, y: 3.5, z: 5, item: 'overcharge', respawn: 16 },
    { type: 'pedestal', id: 'healthNw', x: -20, y: 4, z: -20, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSe', x: 20, y: 4, z: 20, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthWest', x: -20, y: 1, z: -10, item: 'health', respawn: 12 },
    // Jump pads flight onto the press top, the NW stack and the east
    // conveyor deck.
    {
      type: 'jumpPad', id: 'padPress', x: 12, y: 0, z: -1, angle: Math.PI,
      power: 6, vy: 15, land: { x: 3.5, y: 3.5, z: -1 },
    },
    {
      type: 'jumpPad', id: 'padStack', x: -13, y: 0, z: -20, angle: Math.PI,
      power: 6, vy: 13, land: { x: -20, y: 4, z: -21 },
    },
    {
      type: 'jumpPad', id: 'padDeck', x: 26, y: 0, z: 0, angle: Math.PI,
      power: 6, vy: 12, land: { x: 20, y: 1, z: 0 },
    },
    // Portals join the north centre lane to the south-west lane.
    { type: 'teleporter', id: 'tpNorth', x: 0, y: 0, z: -20, link: 'factoryPair' },
    { type: 'teleporter', id: 'tpWest', x: -14, y: 0, z: 20, link: 'factoryPair' },
    // Barrels on the press south ramp, at the east divider gap and on
    // the west conveyor deck.
    { type: 'barrel', id: 'barrelPress', x: 0, y: 2.3, z: 8, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelDivider', x: 11.5, y: 0, z: -8, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelDeck', x: -20, y: 1, z: 10, blastRadius: 4.4, push: 10, respawn: 8 },
    // Breakable lane crates (formerly fixed cover blocks).
    { type: 'crate', id: 'crateNorthA', x: -3.5, y: 0, z: -18.5, w: 2.4, h: 1.15, d: 2.4, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateNorthB', x: 4.5, y: 0, z: -22.5, w: 2.4, h: 1.15, d: 2.4, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateSouthA', x: -4.5, y: 0, z: 18.5, w: 2.4, h: 1.15, d: 2.4, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateSouthB', x: 3.5, y: 0, z: 21.5, w: 2.4, h: 1.15, d: 2.4, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateEastLane', x: 13.5, y: 0, z: 15.5, w: 2.4, h: 1.15, d: 2.4, hp: 3, respawn: 8 },
    // The NW stack switch opens the gate closing the north end of the
    // west divider.
    { type: 'switch', id: 'switchGate', x: -22.5, y: 4, z: -23.5, link: 'factoryGate', reset: 8 },
    { type: 'gate', id: 'gateWestEnd', x: -9.5, y: 0, z: -27.5, angle: Math.PI / 2, w: 3.4, link: 'factoryGate' },
    // A ferry rides from the press top corners to the NW toy stack.
    {
      type: 'movingBlock', id: 'ferryStack', x: -6.5, y: 2.6, z: -4,
      x2: -18.5, y2: 3.1, z2: -19.5, w: 3, h: 0.9, d: 2.4, period: 10, phase: 0.2,
    },
  ],
  highPoints: [
    { x: 4, y: 3.5, z: 4 },
    { x: -21, y: 4, z: -22 },
    { x: 22, y: 4, z: 23 },
    { x: 22, y: 2, z: -21 },
  ],
  props: [
    { kind: 'conveyor', x: -20, y: 1, z: 0, len: 28 },
    { kind: 'conveyor', x: 20, y: 1, z: 0, len: 28 },
    { kind: 'press', x: 0, y: 0, z: 0 },
    { kind: 'crate', x: -0.5, y: 0, z: -24.75, w: 3, d: 2.5, h: 1.1 },
    { kind: 'crate', x: -12.75, y: 0, z: -18.75, w: 2.5, d: 2.5, h: 1.15 },
    { kind: 'crate', x: -13.5, y: 0, z: 17.5, w: 3, d: 3, h: 1.15 },
    { kind: 'crate', x: 12.75, y: 0, z: -16.5, w: 2.5, d: 3, h: 1.15 },
    { kind: 'crate', x: -4.25, y: 3.5, z: -4.75, w: 1.5, d: 1.5, h: 0.9 },
    { kind: 'pipeRack', x: -13.5, y: 0, z: -6.5, w: 3, d: 3 },
    { kind: 'pipeRack', x: 13.5, y: 0, z: 6.5, w: 3, d: 3 },
    { kind: 'toyBlock', x: -22, y: 0, z: -22, w: 8, d: 8, h: 2, face: 'east' },
    { kind: 'toyBlock', x: -21, y: 2, z: -22, w: 6, d: 6, h: 2, face: 'east' },
    { kind: 'toyBlock', x: 22, y: 0, z: 22, w: 8, d: 8, h: 2, face: 'west' },
    { kind: 'toyBlock', x: 21, y: 2, z: 22, w: 6, d: 6, h: 2, face: 'west' },
    { kind: 'toyBlock', x: 22.5, y: 0, z: -21.5, w: 7, d: 7, h: 2, face: 'south' },
    { kind: 'toyBlock', x: -22.5, y: 0, z: 22, w: 7, d: 6, h: 2, face: 'east' },
    { kind: 'pipeRun', x1: -20, y1: 3.4, z1: -28.3, x2: 20, y2: 3.4, z2: -28.3, r: 0.35 },
    { kind: 'pipeRun', x1: -16, y1: 3.4, z1: 28.3, x2: 16, y2: 3.4, z2: 28.3, r: 0.35 },
    { kind: 'gear', x: -14, y: 3.6, z: -28.75, r: 1.7 },
    { kind: 'gear', x: 14, y: 3.6, z: -28.75, r: 1.3 },
    { kind: 'gear', x: 28.75, y: 3.4, z: -10, r: 1.5, yaw: Math.PI / 2 },
  ],
};

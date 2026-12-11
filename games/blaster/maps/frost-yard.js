// Frost Yard map: a frozen fountain in the middle, raised snow decks,
// ice walls, snowdrifts and a hedge maze in the south-east corner.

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

// Decoration-only prop specs for render/props.js. Snowdrifts, hedges,
// ice walls and pine planters are solid blocks above; props add snow
// domes and caps, icicles, fountain ice and pine trees on top of them.

export const frostYard = {
  id: 'frost-yard',
  name: 'Frost Yard',
  floorColor: 'ice',
  blockColor: 'stone',
  accentColor: 'water',
  killY: -8,
  blocks: [
    box(-30, -1, -30, 30, 0, 30),
    box(-30, 0, -30, 30, 5, -29),
    box(-30, 0, 29, 30, 5, 30),
    box(-30, 0, -30, -29, 5, 30),
    box(29, 0, -30, 30, 5, 30),
    // Frozen fountain with a pillar, reached by short ramps.
    box(-7, 0, -7, 7, 1, 7, 'ice'),
    box(-2, 1, -2, 2, 3.5, 2, 'ice'),
    ramp(-3, 0, 7, 3, 1, 11, 'north'),
    ramp(-3, 0, -11, 3, 1, -7, 'south'),
    // Raised snow decks on the north and south edges, one ramp each.
    box(-18, 0, -26, 18, 2.5, -18),
    ramp(-4, 0, -18, 4, 2.5, -12, 'north'),
    box(-18, 0, 18, 6, 2.5, 26),
    ramp(-4, 0, 12, 4, 2.5, 18, 'south'),
    box(-12, 2.5, -24, -9, 3.6, -21, 'iceWall'),
    box(6, 2.5, -24, 9, 3.5, -21, 'iceWall'),
    box(-2, 2.5, -22, 1, 3.4, -20, 'iceWall'),
    box(13, 2.5, -23, 16, 3.2, -20, 'snow'),
    box(-14, 2.5, 20, -11, 3.6, 23, 'iceWall'),
    box(0, 2.5, 21, 3, 3.5, 24, 'iceWall'),
    // Side platforms reached from the fountain cross lane.
    box(18, 0, -6, 26, 2, 2),
    ramp(12, 0, -3, 18, 2, 1, 'east'),
    box(-26, 0, -2, -18, 2, 6),
    ramp(-18, 0, 0, -12, 2, 4, 'west'),
    // Ice walls along the west and east lanes, with gaps at the platforms.
    box(-26, 0, -14, -24, 1.6, -4, 'iceWall'),
    box(-26, 0, 10, -24, 1.6, 22, 'iceWall'),
    box(24, 0, -16, 26, 1.6, -6, 'iceWall'),
    box(24, 0, 4, 26, 1.6, 12, 'iceWall'),
    // Hedge maze in the south-east corner: two long walls with a gap at
    // the south end of the first and the north end of the second.
    box(15.4, 0, 15, 16.6, 1.7, 24, 'hedge'),
    box(21.4, 0, 19, 22.6, 1.7, 28, 'hedge'),
    // Snowdrifts: low solid banks beside the lane routes.
    box(-20, 0, -12, -16, 0.75, -8, 'snow'),
    box(16, 0, -18, 20, 0.75, -14, 'snow'),
    box(-13, 0, 14, -9, 0.7, 17, 'snow'),
    box(9, 0, -16, 13, 0.7, -13, 'snow'),
    box(-13, 0, -5, -10, 0.65, -2, 'snow'),
    // Ice block cover in the central lane.
    box(-14, 0, 6, -11, 1.15, 9, 'iceWall'),
    box(10, 0, 2, 14, 1.2, 6, 'iceWall'),
    box(13, 0, -10, 16, 1.15, -7, 'iceWall'),
    // Planters for the corner pines.
    box(-28, 0, -28, -25, 1, -25, 'stone'),
    box(25, 0, -28, 28, 1, -25, 'stone'),
    box(-28, 0, 25, -25, 1, 28, 'stone'),
  ],
  spawns: [
    { x: -14, y: 2.5, z: -22 },
    { x: -16, y: 2.5, z: 24 },
    { x: 5, y: 1, z: -5 },
    { x: 22, y: 2, z: -4 },
    { x: -22, y: 2, z: 2 },
    { x: -24, y: 0, z: -24 },
    { x: 24, y: 0, z: -24 },
    { x: -24, y: 0, z: 24 },
    { x: 19, y: 0, z: 26.5 },
    { x: -22, y: 0, z: 14 },
    { x: 22, y: 0, z: -14 },
    { x: 8, y: 0, z: 16 },
  ],
  propDefs: [
    // Overcharge on the frozen fountain deck; health on the north and
    // south snow decks and in the south-east corner.
    { type: 'pedestal', id: 'overcharge', x: 5, y: 1, z: 5, item: 'overcharge', respawn: 16 },
    { type: 'pedestal', id: 'healthNorth', x: -8, y: 2.5, z: -24, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSouth', x: -8, y: 2.5, z: 24, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSe', x: 25, y: 0, z: 25, item: 'health', respawn: 12 },
    // Jump pads flight onto the north deck, the south deck and the
    // west platform.
    {
      type: 'jumpPad', id: 'padNorthDeck', x: -8, y: 0, z: -14, angle: -Math.PI / 2,
      power: 6, vy: 13, land: { x: -8, y: 2.5, z: -20.5 },
    },
    {
      type: 'jumpPad', id: 'padSouthDeck', x: 4, y: 0, z: 13, angle: Math.PI / 2,
      power: 6, vy: 13, land: { x: 4, y: 2.5, z: 21 },
    },
    {
      type: 'jumpPad', id: 'padWestPlatform', x: -13, y: 0, z: 1, angle: Math.PI,
      power: 6, vy: 13, land: { x: -20, y: 2, z: 1 },
    },
    // Portals join the east and west ground lanes.
    { type: 'teleporter', id: 'tpEast', x: 22, y: 0, z: -14, link: 'frostPair' },
    { type: 'teleporter', id: 'tpWest', x: -22, y: 0, z: 14, link: 'frostPair' },
    // Barrels at the fountain ramps and the east platform approach.
    { type: 'barrel', id: 'barrelFountain', x: 5, y: 0, z: 11, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelNorthRamp', x: 5, y: 0, z: -11, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelEastRamp', x: 11, y: 0, z: -1, blastRadius: 4.4, push: 10, respawn: 8 },
    // Breakable supply crates in the open lanes.
    { type: 'crate', id: 'crateWest', x: -8, y: 0, z: 12, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8 },
    { type: 'crate', id: 'crateEast', x: 12, y: 0, z: 10, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8 },
    // The switch outside the hedge maze opens its entrance gate.
    { type: 'switch', id: 'switchGate', x: 19, y: 0, z: 10, link: 'hedgeGate', reset: 6 },
    { type: 'gate', id: 'gateHedge', x: 19, y: 0, z: 15, angle: 0, w: 4.8, link: 'hedgeGate' },
    // An ice ferry rides from the east platform to the north deck
    // across the north-east corner.
    {
      type: 'movingBlock', id: 'ferryFrost', x: 22, y: 1.1, z: -6.5,
      x2: 19, y2: 1.6, z2: -19, w: 3, h: 0.9, d: 2.4, period: 9, phase: 0.35,
    },
  ],
  highPoints: [
    { x: 5, y: 1, z: -5 },
    { x: -14, y: 2.5, z: -22 },
    { x: -4, y: 2.5, z: 24 },
    { x: 22, y: 2, z: -4 },
  ],
  props: [
    { kind: 'fountain', x: 0, y: 0, z: 0 },
    { kind: 'snowdrift', x: -18, y: 0, z: -10, w: 4, d: 4, h: 0.75 },
    { kind: 'snowdrift', x: 18, y: 0, z: -16, w: 4, d: 4, h: 0.75 },
    { kind: 'snowdrift', x: -11, y: 0, z: 15.5, w: 4, d: 3, h: 0.7 },
    { kind: 'snowdrift', x: 11, y: 0, z: -14.5, w: 4, d: 3, h: 0.7 },
    { kind: 'snowdrift', x: -11.5, y: 0, z: -3.5, w: 3, d: 3, h: 0.65 },
    { kind: 'snowdrift', x: 14.5, y: 2.5, z: -21.5, w: 3, d: 3, h: 0.7 },
    { kind: 'hedgeCap', x: 16, y: 0, z: 19.5, w: 1.2, d: 9, h: 1.7 },
    { kind: 'hedgeCap', x: 22, y: 0, z: 23.5, w: 1.2, d: 9, h: 1.7 },
    { kind: 'iceWall', x: -25, y: 0, z: -9, w: 2, d: 10, h: 1.6 },
    { kind: 'iceWall', x: -25, y: 0, z: 16, w: 2, d: 12, h: 1.6 },
    { kind: 'iceWall', x: 25, y: 0, z: -11, w: 2, d: 10, h: 1.6 },
    { kind: 'iceWall', x: 25, y: 0, z: 8, w: 2, d: 8, h: 1.6 },
    { kind: 'pine', x: -26.5, y: 1, z: -26.5, s: 1 },
    { kind: 'pine', x: 26.5, y: 1, z: -26.5, s: 1 },
    { kind: 'pine', x: -26.5, y: 1, z: 26.5, s: 1 },
    { kind: 'pond', x: -23, y: 0, z: -22, r: 2.2 },
    { kind: 'pond', x: 23, y: 0, z: -20.5, r: 1.6 },
  ],
};

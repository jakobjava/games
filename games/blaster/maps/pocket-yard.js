// Pocket Yard map: a compact 36 x 36 m arena for 2 to 4 players. A
// raised centre deck is the landmark, side decks and corner decks ring
// it, and every lane loops back through a divider gap, so even the
// small map has no dead ends. A gate closes the north ramp approach
// until someone rides the west deck switch.

/**
 * Make an axis-aligned box block, optionally tinted for the renderer.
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

export const pocketYard = {
  id: 'pocket-yard',
  name: 'Pocket Yard',
  compact: true,
  floorColor: 'stone',
  blockColor: 'surface2',
  accentColor: 'grass',
  killY: -8,
  blocks: [
    box(-18, -1, -18, 18, 0, 18),
    box(-18, 0, -18, 18, 5, -17),
    box(-18, 0, 17, 18, 5, 18),
    box(-18, 0, -18, -17, 5, 18),
    box(17, 0, -18, 18, 5, 18),
    // Centre deck (the landmark) reached by north and south ramps.
    box(-5, 0, -5, 5, 2, 5),
    ramp(-3, 0, 5, 3, 2, 9, 'north'),
    ramp(-3, 0, -9, 3, 2, -5, 'south'),
    box(-1, 2, -1, 1, 2.8, 1, 'surface2'),
    // Side decks with one ramp each.
    box(-16, 0, -4, -10, 1.2, 4),
    ramp(-10, 0, -2, -7, 1.2, 2, 'west'),
    box(10, 0, -4, 16, 1.2, 4),
    ramp(7, 0, -2, 10, 1.2, 2, 'east'),
    // Corner decks: NW with a south ramp, SE with a north ramp.
    box(-16, 0, -16, -11, 2, -11),
    ramp(-14, 0, -11, -12, 2, -8, 'north'),
    box(11, 0, 11, 16, 2, 16),
    ramp(12, 0, 8, 14, 2, 11, 'south'),
    // North and south lane dividers, with the centre gap carrying the
    // ramps, a gap where each corner ramp crosses the divider line,
    // and side gaps at both ends keeping the loop open.
    box(-16, 0, -9, -14, 1.6, -8, 'surface2'),
    box(-12, 0, -9, -6, 1.6, -8, 'surface2'),
    box(6, 0, -9, 16, 1.6, -8, 'surface2'),
    box(-16, 0, 8, -6, 1.6, 9, 'surface2'),
    box(6, 0, 8, 12, 1.6, 9, 'surface2'),
    box(14, 0, 8, 16, 1.6, 9, 'surface2'),
    // Low cover blocks breaking up the long sightlines.
    box(-9, 0, -13, -7, 1.1, -11, 'stone'),
    box(7, 0, 11, 9, 1.1, 13, 'stone'),
    box(-9, 0, 11, -7, 1.1, 13, 'surface2'),
    box(7, 0, -13, 9, 1.1, -11, 'surface2'),
  ],
  spawns: [
    { x: -14, y: 2, z: -14 },
    { x: 14, y: 2, z: 14 },
    { x: -15, y: 0, z: 15 },
    { x: 15, y: 0, z: -15 },
    { x: 0, y: 0, z: -15 },
    { x: 0, y: 0, z: 15 },
    { x: -15, y: 0, z: 6 },
    { x: 15, y: 0, z: -6 },
  ],
  highPoints: [
    { x: 0, y: 2, z: 0 },
    { x: -14, y: 2, z: -14 },
    { x: 14, y: 2, z: 14 },
    { x: -13, y: 1.2, z: 0 },
  ],
  props: [],
  propDefs: [
    // Overcharge in the open on the centre deck, health on the wings
    // and one corner: the centre is worth fighting over.
    { type: 'pedestal', id: 'overcharge', x: 3, y: 2, z: 0, item: 'overcharge', respawn: 16 },
    { type: 'pedestal', id: 'healthWest', x: -13, y: 1.2, z: -2, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthEast', x: 13, y: 1.2, z: 2, item: 'health', respawn: 12 },
    { type: 'pedestal', id: 'healthSe', x: 14, y: 2, z: 12, item: 'health', respawn: 12 },
    // One pad flights straight onto the centre deck from the south.
    {
      type: 'jumpPad', id: 'padCenter', x: 0, y: 0, z: 11, angle: -Math.PI / 2,
      power: 6, vy: 13, land: { x: 0, y: 2, z: 4 },
    },
    // Portal pair linking the west and east ground lanes.
    { type: 'teleporter', id: 'tpWest', x: -15, y: 0, z: -8, link: 'yardPair' },
    { type: 'teleporter', id: 'tpEast', x: 15, y: 0, z: 8, link: 'yardPair' },
    // Barrels guard the centre approaches.
    { type: 'barrel', id: 'barrelNorth', x: 0, y: 0, z: -11, blastRadius: 4.4, push: 10, respawn: 8 },
    { type: 'barrel', id: 'barrelSouth', x: -4, y: 0, z: 10.5, blastRadius: 4.4, push: 10, respawn: 8 },
    // Breakable crates as lane cover.
    { type: 'crate', id: 'crateNorth', x: -8, y: 0, z: -13, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8 },
    {
      type: 'crate', id: 'crateSouth', x: 8, y: 0, z: 13, w: 2.2, h: 1.15, d: 2.2, hp: 3, respawn: 8,
    },
    // The west-deck switch opens the gate across the north ramp.
    { type: 'switch', id: 'switchYard', x: -13, y: 1.2, z: 2, link: 'yardGate', reset: 7 },
    { type: 'gate', id: 'gateYard', x: 0, y: 1, z: -7, angle: 0, w: 6.5, link: 'yardGate' },
    // A short ferry runs between the west deck and the centre deck.
    {
      type: 'movingBlock', id: 'ferryYard', x: -5.8, y: 1.1, z: 0, x2: -11, y2: 0.3, z2: 0,
      w: 3, h: 0.9, d: 2.4, period: 7,
    },
  ],
};

// Frost Yard map: a frozen fountain in the middle, raised decks and ice walls.

/**
 * Make an axis-aligned box block.
 * @param {number} x0 - Minimum x. @param {number} y0 - Minimum y. @param {number} z0 - Minimum z.
 * @param {number} x1 - Maximum x. @param {number} y1 - Maximum y. @param {number} z1 - Maximum z.
 * @returns {object} The block.
 */
function box(x0, y0, z0, x1, y1, z1) {
  return { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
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
    box(-7, 0, -7, 7, 1, 7),
    box(-2, 1, -2, 2, 3.5, 2),
    ramp(-3, 0, 7, 3, 1, 11, 'north'),
    ramp(-3, 0, -11, 3, 1, -7, 'south'),
    // Raised snow decks on the north and south edges.
    box(-18, 0, -26, 18, 2.5, -18),
    ramp(-4, 0, -18, 4, 2.5, -12, 'north'),
    box(-18, 0, 18, 18, 2.5, 26),
    ramp(-4, 0, 12, 4, 2.5, 18, 'south'),
    // Side platforms and long ice walls.
    box(18, 0, -6, 26, 2, 2),
    ramp(12, 0, -3, 18, 2, 1, 'east'),
    box(-26, 0, -2, -18, 2, 6),
    ramp(-18, 0, 0, -12, 2, 4, 'west'),
    box(-26, 0, -8, -24, 1.6, 8),
    box(24, 0, -8, 26, 1.6, 8),
    // Ice block cover.
    box(-14, 0, -4, -10, 1.2, 0),
    box(10, 0, 2, 14, 1.2, 6),
    box(-14, 0, 12, -10, 1.2, 15),
    box(6, 0, -16, 10, 1.2, -13),
  ],
  spawns: [
    { x: -14, y: 2.5, z: -22 },
    { x: 14, y: 2.5, z: 22 },
    { x: 5, y: 1, z: -5 },
    { x: 22, y: 2, z: -4 },
    { x: -22, y: 2, z: 2 },
    { x: -24, y: 0, z: -24 },
    { x: 24, y: 0, z: -24 },
    { x: -24, y: 0, z: 24 },
    { x: 24, y: 0, z: 24 },
    { x: -24, y: 0, z: 14 },
    { x: 24, y: 0, z: -14 },
    { x: 8, y: 0, z: 16 },
  ],
  healthPacks: [
    { x: 5, y: 1, z: 5 },
    { x: -8, y: 2.5, z: -24 },
    { x: 8, y: 2.5, z: 24 },
    { x: 24, y: 2, z: 0 },
  ],
  jumpPads: [
    { x: -8, y: 0, z: -14, yaw: 0 },
    { x: 8, y: 0, z: 14, yaw: Math.PI },
    { x: -12, y: 0, z: 2, yaw: Math.PI / 2 },
  ],
  highPoints: [
    { x: 0, y: 1, z: 0 },
    { x: -14, y: 2.5, z: -22 },
    { x: 14, y: 2.5, z: 22 },
    { x: 22, y: 2, z: -4 },
  ],
};

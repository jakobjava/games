// Toy Factory map: a central press, conveyor decks and giant block stacks.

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
    // Central press with ramps on the north and south sides.
    box(-6, 0, -6, 6, 3.5, 6),
    ramp(-4, 0, 6, 4, 3.5, 12, 'north'),
    ramp(-4, 0, -12, 4, 3.5, -6, 'south'),
    box(-2, 3.5, -2, 2, 5, 2),
    // Conveyor decks along the west and east lanes.
    box(-24, 0, -14, -16, 1, 14),
    ramp(-24, 0, 14, -16, 1, 18, 'north'),
    box(16, 0, -14, 24, 1, 14),
    ramp(16, 0, -18, 24, 1, -14, 'south'),
    box(-22, 1, -4, -19, 2.2, -1),
    box(19, 1, 3, 22, 2.2, 6),
    // Giant block stacks in the corners.
    box(-26, 0, -26, -18, 4, -18),
    ramp(-18, 0, -24, -12, 4, -20, 'west'),
    box(18, 0, 18, 26, 4, 26),
    ramp(12, 0, 20, 18, 4, 24, 'east'),
    box(19, 0, -25, 26, 2, -18),
    ramp(20.5, 0, -18, 24.5, 2, -14, 'north'),
    box(-26, 0, 19, -19, 2, 25),
    ramp(-19, 0, 20.5, -15, 2, 23.5, 'west'),
    // Scattered crates for cover.
    box(-14, 0, -20, -9, 1.2, -16),
    box(9, 0, 16, 14, 1.2, 20),
    box(-14, 0, 9, -10, 1.2, 13),
    box(10, 0, -13, 14, 1.2, -9),
  ],
  spawns: [
    { x: -24, y: 4, z: -24 },
    { x: 24, y: 4, z: 24 },
    { x: -4, y: 3.5, z: 4 },
    { x: 22, y: 2, z: -21 },
    { x: -24, y: 2, z: 24 },
    { x: -20, y: 1, z: 10 },
    { x: 20, y: 1, z: -10 },
    { x: 0, y: 0, z: -24 },
    { x: 0, y: 0, z: 24 },
    { x: -26, y: 0, z: 0 },
    { x: 26, y: 0, z: 16 },
    { x: -12, y: 0, z: -24 },
  ],
  healthPacks: [
    { x: 4, y: 3.5, z: -4 },
    { x: -20, y: 4, z: -20 },
    { x: 20, y: 4, z: 20 },
    { x: -20, y: 1, z: -10 },
  ],
  jumpPads: [
    { x: 0, y: 0, z: 16, yaw: 0 },
    { x: -9, y: 0, z: -22, yaw: Math.PI / 2 },
    { x: 26, y: 0, z: 0, yaw: Math.PI / 2 },
  ],
  highPoints: [
    { x: 0, y: 3.5, z: 0 },
    { x: -22, y: 4, z: -22 },
    { x: 22, y: 4, z: 22 },
    { x: 22, y: 2, z: -21 },
  ],
};

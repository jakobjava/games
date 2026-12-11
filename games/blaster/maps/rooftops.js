// Rooftops map: ground plaza, a central skybridge, side rooftops and lanes.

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
    // Skybridge across the middle, reached by ramps at both ends.
    box(-14, 0, -3, 14, 3, 3),
    ramp(-20, 0, -3, -14, 3, 3, 'east'),
    ramp(14, 0, -3, 20, 3, 3, 'west'),
    box(-6, 3, -2, -4, 4.2, 2),
    box(5, 3, -1.5, 7, 4.2, 1.5),
    // North-west roof with a tank beside it.
    box(-27, 0, -27, -17, 2.5, -17),
    ramp(-24.5, 0, -17, -19.5, 2.5, -12, 'north'),
    box(18, 0, -26, 27, 2, -17),
    ramp(13, 0, -24, 18, 2, -19, 'east'),
    // South-east roof and south-west hut.
    box(17, 0, 17, 27, 2.5, 27),
    ramp(19.5, 0, 12, 24.5, 2.5, 17, 'south'),
    box(-27, 0, 18, -18, 1.5, 27),
    ramp(-18, 0, 20.5, -14, 1.5, 24.5, 'west'),
    box(-24, 1.5, 24, -21, 2.7, 27),
    // Low cover along the lanes.
    box(-10, 0, -18, -5, 1.1, -15),
    box(4, 0, -20, 9, 1.1, -17),
    box(-24, 0, -10, -20, 1.1, -6),
    box(20, 0, 6, 24, 1.1, 10),
    box(-6, 0, 14, -1, 1.1, 17),
    box(8, 0, -12, 12, 1.1, -9),
    box(-14, 0, 18, -11, 2, 21),
    box(12, 0, 14, 15, 2, 17),
  ],
  spawns: [
    { x: -24, y: 2.5, z: -20 },
    { x: 22, y: 2.5, z: 20 },
    { x: 22, y: 2, z: -21 },
    { x: -22, y: 1.5, z: 22 },
    { x: -10, y: 3, z: 0 },
    { x: 10, y: 3, z: 0 },
    { x: 0, y: 0, z: -26 },
    { x: 0, y: 0, z: 26 },
    { x: -26, y: 0, z: 0 },
    { x: 26, y: 0, z: 0 },
    { x: -26, y: 0, z: 10 },
    { x: 26, y: 0, z: -10 },
  ],
  healthPacks: [
    { x: 0, y: 3, z: 0 },
    { x: -24, y: 2.5, z: -24 },
    { x: 24, y: 2.5, z: 24 },
    { x: 0, y: 0, z: 20 },
  ],
  jumpPads: [
    { x: 22, y: 0, z: 0, yaw: Math.PI / 2 },
    { x: -11, y: 0, z: 22, yaw: Math.PI / 2 },
    { x: -22, y: 0, z: -9, yaw: 0 },
  ],
  highPoints: [
    { x: 0, y: 3, z: 0 },
    { x: -22, y: 2.5, z: -22 },
    { x: 22, y: 2.5, z: 22 },
    { x: 22, y: 2, z: -21 },
  ],
};

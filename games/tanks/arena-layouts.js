// Hand-made arena layouts: wall shapes and props-library map data for
// each arena. The builder in arenas.js turns these into concrete rounds
// (variant choice, mirroring, wall lists by shape). Every layout is
// authored with point symmetry through the arena centre so opposite
// spawns always get an equal arena.

export const ARENA_X = 76;
export const ARENA_Y = 198;
export const MAZE_WIDTH = 1768;
export const MAZE_HEIGHT = 784;
export const ARENA_CX = ARENA_X + MAZE_WIDTH / 2;
export const ARENA_CY = ARENA_Y + MAZE_HEIGHT / 2;
export const WALL_THICKNESS = 18;

/**
 * One wall box by centre, size, optional rotation and low flag.
 * @param {number} cx - Centre x.
 * @param {number} cy - Centre y.
 * @param {number} w - Width along its angle.
 * @param {number} h - Height across its angle.
 * @param {number} [angle] - Rotation in radians.
 * @param {boolean} [low] - True for a low wall (tanks blocked, shells pass).
 * @returns {object} The wall item.
 */
function box(cx, cy, w, h, angle = 0, low = false) {
  return { cx, cy, w, h, angle, low };
}

/**
 * One round pillar wall by centre and radius.
 * @param {number} cx - Centre x.
 * @param {number} cy - Centre y.
 * @param {number} r - Radius.
 * @returns {object} The pillar item.
 */
function pillar(cx, cy, r) {
  return { circle: true, cx, cy, r };
}

/**
 * Rotate a wall item 180 degrees around the arena centre.
 * @param {object} item - The wall item.
 * @returns {object} The mirrored item.
 */
function mirrorItem(item) {
  const out = { ...item, cx: 2 * ARENA_CX - item.cx, cy: 2 * ARENA_CY - item.cy };
  if (typeof item.angle === 'number') {
    out.angle = item.angle + Math.PI;
  }
  return out;
}

/**
 * Key for telling a wall from its own 180 degree mirror.
 * @param {object} item - The wall item.
 * @returns {string} The dedup key.
 */
function itemKey(item) {
  const angle = typeof item.angle === 'number' ? Math.round(item.angle * 100) / 100 : 0;
  return `${item.cx},${item.cy},${item.w || 0},${item.h || 0},${item.r || 0},${angle},${Boolean(item.low)}`;
}

/**
 * A wall list plus its 180 degree mirrors (centre items listed once).
 * @param {Array<object>} items - Half of the walls to author.
 * @returns {Array<object>} The full symmetric wall list.
 */
function sym(items) {
  const out = items.slice();
  const seen = new Set(items.map(itemKey));
  for (const item of items) {
    const mirrored = mirrorItem(item);
    const key = itemKey(mirrored);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(mirrored);
    }
  }
  return out;
}

const QUARTER = Math.PI / 4;

export const ARENAS = [
  {
    id: 'crossroads',
    name: 'Crossroads',
    hint: 'Fight for the middle plaza, then bank a shell home.',
    walls: sym([
      box(470, 362, 240, 26),
      box(362, 470, 26, 240),
      box(762, 302, 26, 150),
      box(960, 432, 176, 26),
      box(618, 768, 190, 24, QUARTER),
      pillar(788, 438, 34),
    ]),
    propSets: [
      [
        { type: 'teleporter', id: 'main-a', x: 280, y: 590, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1640, y: 590, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize', x: 960, y: 590, item: 'triple', respawn: 10 },
        { type: 'crate', id: 'cover-n', x: 960, y: 508, w: 104, h: 104, hp: 3, drop: 'shield' },
        { type: 'crate', id: 'cover-s', x: 960, y: 672, w: 104, h: 104, hp: 3, drop: 'health' },
        { type: 'barrel', id: 'boom-a', x: 640, y: 306, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1280, y: 874, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'bumper', id: 'bump-a', x: 300, y: 716, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 1620, y: 464, r: 52 },
        { type: 'mud', id: 'mud-a', x: 438, y: 806, w: 190, h: 120 },
        { type: 'mud', id: 'mud-b', x: 1482, y: 374, w: 190, h: 120 },
      ],
      [
        { type: 'teleporter', id: 'main-a', x: 280, y: 320, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1640, y: 860, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize', x: 960, y: 590, item: 'shield', respawn: 10 },
        { type: 'crate', id: 'cover-n', x: 960, y: 508, w: 104, h: 104, hp: 3, drop: 'shield' },
        { type: 'crate', id: 'cover-s', x: 960, y: 672, w: 104, h: 104, hp: 3, drop: 'health' },
        { type: 'barrel', id: 'boom-a', x: 300, y: 800, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1620, y: 380, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'mirror', id: 'mirror-w', x: 250, y: 470, angle: QUARTER, w: 220, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1670, y: 710, angle: QUARTER, w: 220, h: 24 },
        { type: 'conveyor', id: 'belt-n', x: 1330, y: 306, angle: Math.PI, w: 280, h: 96, speed: 190 },
        { type: 'conveyor', id: 'belt-s', x: 590, y: 874, angle: 0, w: 280, h: 96, speed: 190 },
      ],
    ],
  },
  {
    id: 'ricochet',
    name: 'Ricochet Court',
    hint: 'Diagonal walls turn straight shots into trick shots.',
    walls: sym([
      box(618, 418, 330, 26, QUARTER),
      box(618, 762, 300, 26, -QUARTER),
      box(960, 344, 300, 24),
      box(472, 590, 24, 220),
    ]).concat([box(960, 590, 340, 22, 0, true)]),
    propSets: [
      [
        { type: 'mirror', id: 'mirror-w', x: 252, y: 590, angle: QUARTER, w: 230, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1668, y: 590, angle: QUARTER, w: 230, h: 24 },
        { type: 'teleporter', id: 'main-a', x: 322, y: 762, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1598, y: 418, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize-n', x: 960, y: 418, item: 'homing', respawn: 12 },
        { type: 'pedestal', id: 'prize-s', x: 960, y: 762, item: 'speed', respawn: 9 },
        { type: 'barrel', id: 'boom-a', x: 432, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1488, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'bumper', id: 'bump-a', x: 700, y: 590, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 1220, y: 590, r: 52 },
        { type: 'crate', id: 'cover-a', x: 432, y: 640, w: 104, h: 104, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1488, y: 540, w: 104, h: 104, hp: 3 },
      ],
      [
        { type: 'mirror', id: 'mirror-w', x: 252, y: 590, angle: -QUARTER, w: 230, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1668, y: 590, angle: -QUARTER, w: 230, h: 24 },
        { type: 'teleporter', id: 'main-a', x: 322, y: 418, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1598, y: 762, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize-n', x: 960, y: 418, item: 'health', respawn: 9 },
        { type: 'pedestal', id: 'prize-s', x: 960, y: 762, item: 'homing', respawn: 12 },
        { type: 'barrel', id: 'boom-a', x: 432, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1488, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'crate', id: 'cover-a', x: 432, y: 540, w: 104, h: 104, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1488, y: 640, w: 104, h: 104, hp: 3 },
        { type: 'mud', id: 'mud-a', x: 640, y: 876, w: 200, h: 110 },
        { type: 'mud', id: 'mud-b', x: 1280, y: 304, w: 200, h: 110 },
      ],
    ],
  },
  {
    id: 'gatehouse',
    name: 'Gatehouse',
    hint: 'Hit a switch to open the middle lane. Mind the mud.',
    walls: sym([
      box(960, 412, 26, 184),
      box(480, 432, 270, 24),
      box(480, 802, 210, 24, -QUARTER),
      pillar(680, 302, 30),
    ]),
    propSets: [
      [
        { type: 'gate', id: 'gate-main', x: 960, y: 590, angle: Math.PI / 2, w: 196, h: 44, link: 'main', openSpeed: 2.2 },
        { type: 'switch', id: 'sw-west', x: 706, y: 402, link: 'main', reset: 7, r: 40 },
        { type: 'switch', id: 'sw-east', x: 1214, y: 778, link: 'main', reset: 7, r: 40 },
        { type: 'teleporter', id: 'main-a', x: 302, y: 876, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1618, y: 304, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize-w', x: 302, y: 302, item: 'health', respawn: 9 },
        { type: 'pedestal', id: 'prize-e', x: 1618, y: 878, item: 'shield', respawn: 10 },
        { type: 'mud', id: 'mud-w', x: 806, y: 590, w: 150, h: 165 },
        { type: 'mud', id: 'mud-e', x: 1114, y: 590, w: 150, h: 165 },
        { type: 'conveyor', id: 'belt-n', x: 480, y: 300, angle: 0, w: 270, h: 100, speed: 195 },
        { type: 'conveyor', id: 'belt-s', x: 1440, y: 880, angle: Math.PI, w: 270, h: 100, speed: 195 },
        { type: 'barrel', id: 'boom-a', x: 762, y: 802, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1158, y: 378, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'crate', id: 'cover-a', x: 842, y: 438, w: 100, h: 100, hp: 3, drop: 'triple' },
        { type: 'crate', id: 'cover-b', x: 1078, y: 742, w: 100, h: 100, hp: 3 },
      ],
      [
        { type: 'gate', id: 'gate-main', x: 960, y: 590, angle: Math.PI / 2, w: 196, h: 44, link: 'main', openSpeed: 2.2 },
        { type: 'switch', id: 'sw-west', x: 706, y: 778, link: 'main', reset: 7, r: 40 },
        { type: 'switch', id: 'sw-east', x: 1214, y: 402, link: 'main', reset: 7, r: 40 },
        { type: 'teleporter', id: 'main-a', x: 302, y: 304, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1618, y: 876, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize-w', x: 302, y: 878, item: 'homing', respawn: 12 },
        { type: 'pedestal', id: 'prize-e', x: 1618, y: 302, item: 'triple', respawn: 10 },
        { type: 'mud', id: 'mud-w', x: 806, y: 590, w: 150, h: 165 },
        { type: 'mud', id: 'mud-e', x: 1114, y: 590, w: 150, h: 165 },
        { type: 'conveyor', id: 'belt-n', x: 480, y: 880, angle: Math.PI, w: 270, h: 100, speed: 195 },
        { type: 'conveyor', id: 'belt-s', x: 1440, y: 300, angle: 0, w: 270, h: 100, speed: 195 },
        { type: 'bumper', id: 'bump-a', x: 560, y: 590, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 1360, y: 590, r: 52 },
      ],
    ],
  },
  {
    id: 'overpass',
    name: 'Overpass',
    hint: 'Shells fly over low walls. Tanks do not.',
    walls: sym([
      box(618, 432, 380, 24, 0, true),
      box(760, 698, 24, 220, 0, true),
      box(400, 300, 220, 24),
      pillar(788, 438, 36),
    ]).concat([box(960, 590, 270, 22, QUARTER, true)]),
    propSets: [
      [
        { type: 'teleporter', id: 'main-a', x: 960, y: 268, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 960, y: 912, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize', x: 960, y: 486, item: 'homing', respawn: 12 },
        { type: 'crate', id: 'cover-a', x: 560, y: 590, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1360, y: 590, w: 108, h: 108, hp: 3 },
        { type: 'barrel', id: 'boom-a', x: 520, y: 762, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1400, y: 418, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'bumper', id: 'bump-a', x: 960, y: 382, r: 50 },
        { type: 'bumper', id: 'bump-b', x: 960, y: 798, r: 50 },
        { type: 'mirror', id: 'mirror-w', x: 250, y: 590, angle: Math.PI / 2, w: 210, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1670, y: 590, angle: Math.PI / 2, w: 210, h: 24 },
        { type: 'mud', id: 'mud-a', x: 756, y: 832, w: 200, h: 105 },
        { type: 'mud', id: 'mud-b', x: 1164, y: 348, w: 200, h: 105 },
      ],
      [
        { type: 'teleporter', id: 'main-a', x: 470, y: 268, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1450, y: 912, link: 'main', r: 54 },
        { type: 'pedestal', id: 'prize', x: 960, y: 714, item: 'triple', respawn: 10 },
        { type: 'crate', id: 'cover-a', x: 700, y: 590, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1220, y: 590, w: 108, h: 108, hp: 3 },
        { type: 'barrel', id: 'boom-a', x: 692, y: 336, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1228, y: 844, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'mirror', id: 'mirror-w', x: 250, y: 590, angle: -QUARTER, w: 210, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1670, y: 590, angle: -QUARTER, w: 210, h: 24 },
        { type: 'conveyor', id: 'belt-w', x: 300, y: 366, angle: Math.PI / 2, w: 250, h: 100, speed: 190 },
        { type: 'conveyor', id: 'belt-e', x: 1620, y: 814, angle: -Math.PI / 2, w: 250, h: 100, speed: 190 },
      ],
    ],
  },
  {
    id: 'barrel-yard',
    name: 'Barrel Yard',
    hint: 'Shoot the red drums. Stand well back.',
    walls: sym([
      box(480, 362, 200, 24),
      box(382, 462, 24, 180),
      box(698, 430, 190, 24, QUARTER),
      pillar(960, 362, 34),
      pillar(682, 590, 28),
    ]),
    propSets: [
      [
        { type: 'barrel', id: 'boom-a', x: 620, y: 322, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 726, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-c', x: 1300, y: 858, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-d', x: 1194, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-mid', x: 960, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'crate', id: 'cover-a', x: 560, y: 762, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1360, y: 418, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-mid', x: 960, y: 470, w: 108, h: 108, hp: 3, drop: 'speed' },
        { type: 'pedestal', id: 'prize-w', x: 302, y: 590, item: 'triple', respawn: 10 },
        { type: 'pedestal', id: 'prize-e', x: 1618, y: 590, item: 'shield', respawn: 10 },
        { type: 'bumper', id: 'bump-a', x: 756, y: 758, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 1164, y: 422, r: 52 },
        { type: 'mud', id: 'mud-a', x: 482, y: 822, w: 190, h: 115 },
        { type: 'mud', id: 'mud-b', x: 1438, y: 358, w: 190, h: 115 },
        { type: 'teleporter', id: 'main-a', x: 252, y: 302, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1668, y: 878, link: 'main', r: 54 },
      ],
      [
        { type: 'barrel', id: 'boom-a', x: 620, y: 858, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 726, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-c', x: 1300, y: 322, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-d', x: 1194, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-mid', x: 960, y: 590, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'crate', id: 'cover-a', x: 560, y: 418, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 1360, y: 762, w: 108, h: 108, hp: 3 },
        { type: 'crate', id: 'cover-mid', x: 960, y: 710, w: 108, h: 108, hp: 3, drop: 'shield' },
        { type: 'pedestal', id: 'prize-w', x: 432, y: 590, item: 'homing', respawn: 12 },
        { type: 'pedestal', id: 'prize-e', x: 1488, y: 590, item: 'health', respawn: 9 },
        { type: 'mirror', id: 'mirror-w', x: 252, y: 590, angle: QUARTER, w: 220, h: 24 },
        { type: 'mirror', id: 'mirror-e', x: 1668, y: 590, angle: QUARTER, w: 220, h: 24 },
        { type: 'teleporter', id: 'main-a', x: 252, y: 878, link: 'main', r: 54 },
        { type: 'teleporter', id: 'main-b', x: 1668, y: 302, link: 'main', r: 54 },
      ],
    ],
  },
  {
    id: 'portal-court',
    name: 'Portal Court',
    hint: 'Two portal pairs. Shots teleport too.',
    walls: sym([
      box(618, 300, 340, 24),
      box(302, 590, 24, 280),
      box(618, 430, 24, 170),
      pillar(618, 756, 30),
    ]).concat([
      box(960, 590, 300, 24, QUARTER),
      box(960, 590, 300, 24, -QUARTER),
    ]),
    propSets: [
      [
        { type: 'teleporter', id: 'pa-a', x: 302, y: 332, link: 'tA', r: 52 },
        { type: 'teleporter', id: 'pa-b', x: 1618, y: 848, link: 'tA', r: 52 },
        { type: 'teleporter', id: 'pb-a', x: 1618, y: 332, link: 'tB', r: 52 },
        { type: 'teleporter', id: 'pb-b', x: 302, y: 848, link: 'tB', r: 52 },
        { type: 'mirror', id: 'mirror-a', x: 488, y: 758, angle: QUARTER, w: 220, h: 24 },
        { type: 'mirror', id: 'mirror-b', x: 1432, y: 422, angle: QUARTER, w: 220, h: 24 },
        { type: 'bumper', id: 'bump-a', x: 960, y: 362, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 960, y: 818, r: 52 },
        { type: 'conveyor', id: 'belt-w', x: 520, y: 590, angle: Math.PI / 2, w: 260, h: 100, speed: 190 },
        { type: 'conveyor', id: 'belt-e', x: 1400, y: 590, angle: -Math.PI / 2, w: 260, h: 100, speed: 190 },
        { type: 'pedestal', id: 'prize-a', x: 762, y: 418, item: 'health', respawn: 9 },
        { type: 'pedestal', id: 'prize-b', x: 1158, y: 762, item: 'homing', respawn: 12 },
        { type: 'barrel', id: 'boom-a', x: 762, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1158, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'crate', id: 'cover-a', x: 960, y: 470, w: 104, h: 104, hp: 3 },
        { type: 'crate', id: 'cover-b', x: 960, y: 710, w: 104, h: 104, hp: 3 },
      ],
      [
        { type: 'teleporter', id: 'pa-a', x: 302, y: 848, link: 'tA', r: 52 },
        { type: 'teleporter', id: 'pa-b', x: 1618, y: 332, link: 'tA', r: 52 },
        { type: 'teleporter', id: 'pb-a', x: 1618, y: 848, link: 'tB', r: 52 },
        { type: 'teleporter', id: 'pb-b', x: 302, y: 332, link: 'tB', r: 52 },
        { type: 'mirror', id: 'mirror-a', x: 488, y: 422, angle: -QUARTER, w: 220, h: 24 },
        { type: 'mirror', id: 'mirror-b', x: 1432, y: 758, angle: -QUARTER, w: 220, h: 24 },
        { type: 'bumper', id: 'bump-a', x: 680, y: 590, r: 52 },
        { type: 'bumper', id: 'bump-b', x: 1240, y: 590, r: 52 },
        { type: 'mud', id: 'mud-a', x: 520, y: 360, w: 200, h: 110 },
        { type: 'mud', id: 'mud-b', x: 1400, y: 820, w: 200, h: 110 },
        { type: 'pedestal', id: 'prize-a', x: 762, y: 418, item: 'homing', respawn: 12 },
        { type: 'pedestal', id: 'prize-b', x: 1158, y: 762, item: 'speed', respawn: 9 },
        { type: 'barrel', id: 'boom-a', x: 762, y: 302, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'barrel', id: 'boom-b', x: 1158, y: 878, r: 44, blastRadius: 175, push: 420, hardSpeed: 9999 },
        { type: 'switch', id: 'sw-a', x: 460, y: 590, link: 'court', reset: 6, r: 40 },
        { type: 'gate', id: 'gate-court', x: 1460, y: 590, angle: Math.PI / 2, w: 180, h: 44, link: 'court', openSpeed: 2.2 },
      ],
    ],
  },
];


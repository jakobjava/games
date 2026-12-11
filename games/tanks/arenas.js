// Designed arenas for Ricochet Tanks, replacing the old random maze.
//
// Each arena is hand-made and point-symmetric (every layout is mirrored
// through the centre, so opposite spawns get an equal arena). Walls come in
// three shapes: axis rectangles, 45 degree diagonals for bank shots, and
// round pillars. Low walls block driving but not shells, which the renderer
// draws as short stone slabs so the rule reads at a glance. Props are plain
// props-library map data; each arena has two prop variants (different
// barrels, pedestals or portal spots) and the builder can also mirror the
// whole layout left-right. A round picks an arena, a variant and a flip
// with the seeded rng, so the same seed always rebuilds the same arena on
// every client from the compact [id, variant, flip] snapshot alone.

import {
  ARENAS, ARENA_CX, ARENA_CY, ARENA_X, ARENA_Y, MAZE_HEIGHT, MAZE_WIDTH, WALL_THICKNESS,
} from './arena-layouts.js';

export {
  ARENA_CX, ARENA_CY, ARENA_X, ARENA_Y, MAZE_HEIGHT, MAZE_WIDTH, WALL_THICKNESS,
};

// Spawn points spread around the perimeter: corners first, then edge
// centres. Opposite points mirror each other through the arena centre.
const SPAWNS = [
  { x: 190, y: 302 },
  { x: 960, y: 282 },
  { x: 1730, y: 302 },
  { x: 1746, y: 590 },
  { x: 1730, y: 878 },
  { x: 960, y: 898 },
  { x: 190, y: 878 },
  { x: 174, y: 590 },
];

/**
 * Deep copy of plain map data (numbers, strings, booleans only).
 * @param {*} value - The value to copy.
 * @returns {*} The copy.
 */
function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Mirror one prop definition left-right for the flipped layout variant.
 * @param {object} def - The prop definition.
 * @returns {object} The mirrored definition.
 */
function flipPropDef(def) {
  const out = { ...def, x: 2 * ARENA_CX - def.x };
  if (typeof def.angle === 'number') {
    out.angle = Math.PI - def.angle;
  }
  if (typeof def.x2 === 'number') {
    out.x2 = 2 * ARENA_CX - def.x2;
  }
  return out;
}


/** Arena ids in menu order. */
export const ARENA_IDS = ARENAS.map((arena) => arena.id);

/**
 * Arena definition by id, falling back to the first arena.
 * @param {string} id - The arena id.
 * @returns {object} The arena definition.
 */
export function arenaDef(id) {
  return ARENAS.find((arena) => arena.id === id) || ARENAS[0];
}

/**
 * Border wall rectangles around the playfield.
 * @returns {Array<object>} The four border rectangles {x, y, w, h}.
 */
function borderWalls() {
  const t = WALL_THICKNESS;
  const x = ARENA_X - t / 2;
  const y = ARENA_Y - t / 2;
  return [
    { x, y, w: MAZE_WIDTH + t, h: t },
    { x, y: ARENA_Y + MAZE_HEIGHT - t / 2, w: MAZE_WIDTH + t, h: t },
    { x, y, w: t, h: MAZE_HEIGHT + t },
    { x: ARENA_X + MAZE_WIDTH - t / 2, y, w: t, h: MAZE_HEIGHT + t },
  ];
}

/**
 * Build one concrete arena layout: walls split by shape, spawn points and
 * props-library map data. Pure in (id, variant, flip) so every client can
 * rebuild the same arena from the snapshot alone.
 * @param {string} id - Arena id.
 * @param {number} [variant] - Prop variant index (wrapped).
 * @param {boolean} [flip] - True for the left-right mirrored layout.
 * @returns {object} The layout {id, name, hint, variant, flip, walls,
 *   lowWalls, diagWalls, circleWalls, spawns, propDefs}.
 */
export function buildArena(id, variant = 0, flip = false) {
  const def = arenaDef(id);
  const sets = def.propSets && def.propSets.length > 0 ? def.propSets : [[]];
  const chosen = ((Math.floor(variant) || 0) % sets.length + sets.length) % sets.length;
  const walls = borderWalls();
  const lowWalls = [];
  const diagWalls = [];
  const circleWalls = [];
  for (const item of def.walls) {
    let placed = item;
    if (flip) {
      placed = { ...item, cx: 2 * ARENA_CX - item.cx };
      if (typeof item.angle === 'number') {
        placed.angle = Math.PI - item.angle;
      }
    }
    if (placed.circle) {
      circleWalls.push({ x: placed.cx, y: placed.cy, r: placed.r });
    } else if (placed.angle) {
      diagWalls.push({
        cx: placed.cx, cy: placed.cy, w: placed.w, h: placed.h, angle: placed.angle, low: Boolean(placed.low),
      });
    } else if (placed.low) {
      lowWalls.push({ x: placed.cx - placed.w / 2, y: placed.cy - placed.h / 2, w: placed.w, h: placed.h });
    } else {
      walls.push({ x: placed.cx - placed.w / 2, y: placed.cy - placed.h / 2, w: placed.w, h: placed.h });
    }
  }
  let propDefs = cloneData(sets[chosen]);
  if (flip) {
    propDefs = propDefs.map(flipPropDef);
  }
  const spawns = SPAWNS.map((spawn) => (flip
    ? { x: 2 * ARENA_CX - spawn.x, y: spawn.y }
    : { x: spawn.x, y: spawn.y }));
  return {
    id: def.id,
    name: def.name,
    hint: def.hint,
    variant: chosen,
    flip: Boolean(flip),
    variantCount: sets.length,
    walls,
    lowWalls,
    diagWalls,
    circleWalls,
    spawns,
    propDefs,
  };
}

/**
 * Point inside the playfield, clamped with a margin for a tank centre.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [margin] - Inset from the inner walls.
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampToArena(x, y, margin = 34) {
  return {
    x: Math.max(ARENA_X + margin, Math.min(ARENA_X + MAZE_WIDTH - margin, x)),
    y: Math.max(ARENA_Y + margin, Math.min(ARENA_Y + MAZE_HEIGHT - margin, y)),
  };
}

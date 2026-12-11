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
// every client from the compact [id, variant, flip, scale] snapshot alone.
//
// Space per player: the whole authored layout is scaled about the arena
// centre by participant count — compact for 2-3 tanks, the authored size
// for 4-5, roomier for 6-8. Tank size, shell speed and prop behaviour
// (fuses, blast reach in authored terms) stay put; the camera zooms to
// fit, so nobody feels lost in a duel or cramped eight-way.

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

// Layout scale tiers by participant count: compact for a duel or trio,
// the authored size for a handful, roomier when the arena fills up.
export const ARENA_SCALE_SMALL = 0.9;
export const ARENA_SCALE_MEDIUM = 1;
export const ARENA_SCALE_LARGE = 1.18;

/**
 * Layout scale for a participant count.
 * @param {number} count - Participant count.
 * @returns {number} The scale applied about the arena centre.
 */
export function arenaScaleFor(count) {
  const n = typeof count === 'number' && Number.isFinite(count) ? Math.round(count) : 2;
  if (n <= 3) {
    return ARENA_SCALE_SMALL;
  }
  if (n <= 5) {
    return ARENA_SCALE_MEDIUM;
  }
  return ARENA_SCALE_LARGE;
}

/**
 * Playfield rectangle at a layout scale.
 * @param {number} [scale] - Layout scale (1 is the authored size).
 * @returns {{x: number, y: number, w: number, h: number}} The bounds.
 */
export function arenaBounds(scale = 1) {
  const s = typeof scale === 'number' && scale > 0 ? scale : 1;
  return {
    x: ARENA_CX - (MAZE_WIDTH * s) / 2,
    y: ARENA_CY - (MAZE_HEIGHT * s) / 2,
    w: MAZE_WIDTH * s,
    h: MAZE_HEIGHT * s,
  };
}

/**
 * Scale a point about the arena centre.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} scale - Layout scale.
 * @returns {{x: number, y: number}} The scaled point.
 */
function scalePoint(x, y, scale) {
  return {
    x: ARENA_CX + (x - ARENA_CX) * scale,
    y: ARENA_CY + (y - ARENA_CY) * scale,
  };
}

/**
 * Scale one prop definition about the arena centre: positions and
 * sizes follow the layout, timers and speeds stay authored.
 * @param {object} def - The prop definition.
 * @param {number} scale - Layout scale.
 * @returns {object} The scaled definition.
 */
function scalePropDef(def, scale) {
  if (scale === 1) {
    return def;
  }
  const out = { ...def };
  const at = scalePoint(def.x || 0, def.y || 0, scale);
  out.x = at.x;
  out.y = at.y;
  if (typeof def.x2 === 'number' && typeof def.y2 === 'number') {
    const at2 = scalePoint(def.x2, def.y2, scale);
    out.x2 = at2.x;
    out.y2 = at2.y;
  }
  for (const field of ['w', 'h', 'r', 'blastRadius']) {
    if (typeof def[field] === 'number') {
      out[field] = def[field] * scale;
    }
  }
  return out;
}

/**
 * Border wall rectangles around the playfield at a layout scale.
 * Wall thickness stays authored at every scale so borders read the same.
 * @param {number} [scale] - Layout scale (1 is the authored size).
 * @returns {Array<object>} The four border rectangles {x, y, w, h}.
 */
function borderWalls(scale = 1) {
  const t = WALL_THICKNESS;
  const b = arenaBounds(scale);
  const x = b.x - t / 2;
  const y = b.y - t / 2;
  return [
    { x, y, w: b.w + t, h: t },
    { x, y: b.y + b.h - t / 2, w: b.w + t, h: t },
    { x, y, w: t, h: b.h + t },
    { x: b.x + b.w - t / 2, y, w: t, h: b.h + t },
  ];
}

/**
 * Build one concrete arena layout: walls split by shape, spawn points and
 * props-library map data. Pure in (id, variant, flip, scale) so every
 * client can rebuild the same arena from the snapshot alone.
 * @param {string} id - Arena id.
 * @param {number} [variant] - Prop variant index (wrapped).
 * @param {boolean} [flip] - True for the left-right mirrored layout.
 * @param {number} [scale] - Layout scale about the centre (1 authored).
 * @returns {object} The layout {id, name, hint, variant, flip, scale,
 *   bounds, walls, lowWalls, diagWalls, circleWalls, spawns, propDefs}.
 */
export function buildArena(id, variant = 0, flip = false, scale = 1) {
  const s = typeof scale === 'number' && scale > 0 ? scale : 1;
  const def = arenaDef(id);
  const sets = def.propSets && def.propSets.length > 0 ? def.propSets : [[]];
  const chosen = ((Math.floor(variant) || 0) % sets.length + sets.length) % sets.length;
  const walls = borderWalls(s);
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
    if (s !== 1) {
      const at = scalePoint(placed.cx, placed.cy, s);
      placed = {
        ...placed,
        cx: at.x,
        cy: at.y,
        w: typeof placed.w === 'number' ? placed.w * s : placed.w,
        h: typeof placed.h === 'number' ? placed.h * s : placed.h,
        r: typeof placed.r === 'number' ? placed.r * s : placed.r,
      };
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
  propDefs = propDefs.map((propDef) => scalePropDef(propDef, s));
  const spawns = SPAWNS.map((spawn) => {
    const base = flip ? { x: 2 * ARENA_CX - spawn.x, y: spawn.y } : spawn;
    return s === 1 ? { x: base.x, y: base.y } : scalePoint(base.x, base.y, s);
  });
  return {
    id: def.id,
    name: def.name,
    hint: def.hint,
    variant: chosen,
    flip: Boolean(flip),
    scale: s,
    bounds: arenaBounds(s),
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
 * @param {number} [scale] - Layout scale (1 is the authored size).
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampToArena(x, y, margin = 34, scale = 1) {
  const b = arenaBounds(scale);
  return {
    x: Math.max(b.x + margin, Math.min(b.x + b.w - margin, x)),
    y: Math.max(b.y + margin, Math.min(b.y + b.h - margin, y)),
  };
}

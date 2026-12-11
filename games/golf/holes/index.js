// Chaos Golf hole definitions.
//
// Data format (all coordinates are logical 1920x1080 pixels, and the top
// 110 px are left free for the HUD, so outlines start at y >= 140. The
// top-left corner is cut away (x < 380, y < 190) so the strokes panel for
// 8 players, which ends at y=172, sits over the backdrop, not the course):
//
// {
//   id, course: 'meadow' | 'desert' | 'glacier', name, par,
//   fairway, wall,          // palette token names used by the renderer
//   tee: {x, y}, teeDir: {x, y}, cup: {x, y},   // teeDir = along the tee row
//   outline: [{x, y}, ...], // polygon the ball bounces inside
//   elements: [
//     { type: 'wall', a: {x, y}, b: {x, y} },
//     { type: 'wall', arc: {x, y, r, start, end} },   // angles in radians
//     { type: 'bumper', x, y, r },
//     { type: 'water' | 'sand' | 'ice', shape },
//     { type: 'slope' | 'conveyor', shape, angle, strength },
//     { type: 'windmill', x, y, arms, length, period, phase },
//     { type: 'mover', from: {x, y}, to: {x, y}, period, phase, w, h },
//     { type: 'teleporter',
//       a: {x, y, r, angle}, b: {x, y, r, angle} },   // angle = exit heading
//   ],
// }
//
// A shape is one of:
//   { kind: 'rect', x, y, w, h }        // x, y = top left corner
//   { kind: 'circle', x, y, r }
//   { kind: 'polygon', points: [{x, y}, ...] }
//
// Static geometry lives only here. The simulation state stores the hole id,
// never copies of the geometry.

import { meadowHoles } from './meadow.js';
import { desertHoles } from './desert.js';
import { glacierHoles } from './glacier.js';

export const holes = [...meadowHoles, ...desertHoles, ...glacierHoles];

export const courses = {
  meadow: meadowHoles,
  desert: desertHoles,
  glacier: glacierHoles,
};

const holeById = new Map(holes.map((hole) => [hole.id, hole]));

/**
 * Get a hole definition by id.
 * @param {string} id - The hole id.
 * @returns {?object} The hole, or null when the id is unknown.
 */
export function getHole(id) {
  return holeById.get(id) || null;
}

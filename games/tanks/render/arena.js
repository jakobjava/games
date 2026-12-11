// The maze floor and toy wall blocks. The floor is a calm checker under
// the action with a few quiet pebble dots; wall segments are warm wooden
// toy blocks with a shadow, an ink outline and a raised top face, rebuilt
// only when the round's wall code changes.

import { alpha, palette, shade, tint } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';
import {
  ARENA_X, ARENA_Y, CELL_HEIGHT, CELL_WIDTH, GRID_COLS, GRID_ROWS,
  MAZE_HEIGHT, MAZE_WIDTH, wallsFromCode,
} from '../maze.js';

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

const FLOOR_A = palette.surface;
const FLOOR_B = shade(palette.surface, 0.05);
const PANEL_FILL = shade(palette.surface, 0.3);
const WALL_FILLS = [
  palette.wood,
  tint(palette.wood, 0.08),
  shade(palette.wood, 0.1),
];
const SHADOW_FILL = alpha(palette.ink, 0.3);
const DOT_FILL = alpha(palette.ink, 0.16);
const DOT_LIGHT = alpha(palette.text, 0.05);

let cachedCode = null;
let cachedWalls = [];

/**
 * Quiet floor dots per cell, built once with a seeded rng so a frame only
 * draws them and never invents decoration mid-round.
 * @returns {Array<{x: number, y: number, r: number, light: boolean}>} The dots.
 */
function buildFloorDots() {
  const rng = createRng('tanks-floor-decor');
  const dots = [];
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cellX = ARENA_X + col * CELL_WIDTH;
      const cellY = ARENA_Y + row * CELL_HEIGHT;
      const count = rng.int(0, 2);
      for (let index = 0; index < count; index += 1) {
        dots.push({
          x: cellX + rng.range(16, CELL_WIDTH - 16),
          y: cellY + rng.range(14, CELL_HEIGHT - 14),
          r: rng.range(2.5, 5),
          light: rng.next() < 0.3,
        });
      }
    }
  }
  return dots;
}

const FLOOR_DOTS = buildFloorDots();

/**
 * Wall rectangles with a stable toy-block fill for the current code.
 * @param {string} code - The wall code from the view.
 * @returns {Array<{rect: object, fill: string}>} Walls with fills.
 */
function wallsFor(code) {
  if (code !== cachedCode) {
    cachedCode = code;
    cachedWalls = wallsFromCode(code || '').map((rect, index) => {
      return { rect, fill: WALL_FILLS[(index * 2 + 1) % WALL_FILLS.length] };
    });
  }
  return cachedWalls;
}

/**
 * Draw the floor panel, checker cells, floor dots and wall blocks.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
export function drawArena(r, view) {
  if (!r || !r.shape) {
    return;
  }
  // The night backdrop covers the whole view; the floor panel stays
  // centred in the safe area between the HUD bands.
  const rect = visibleRect(r);
  r.shape.rect(rect.x, rect.y, rect.w, rect.h, {
    fill: palette.night, outline: null, width: 0,
  });
  const panelPad = 18;
  r.shape.roundRect(
    ARENA_X - panelPad,
    ARENA_Y - panelPad,
    MAZE_WIDTH + panelPad * 2,
    MAZE_HEIGHT + panelPad * 2,
    26,
    { fill: PANEL_FILL, outline: null, width: 0 },
  );

  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      r.shape.rect(
        ARENA_X + col * CELL_WIDTH,
        ARENA_Y + row * CELL_HEIGHT,
        CELL_WIDTH,
        CELL_HEIGHT,
        { fill: (col + row) % 2 === 0 ? FLOOR_A : FLOOR_B, outline: null, width: 0 },
      );
    }
  }

  for (const dot of FLOOR_DOTS) {
    r.shape.circle(dot.x, dot.y, dot.r, {
      fill: dot.light ? DOT_LIGHT : DOT_FILL,
      outline: null,
      width: 0,
    });
  }

  const code = view && typeof view.walls === 'string' ? view.walls : '';
  for (const wall of wallsFor(code)) {
    const { rect } = wall;
    r.shape.roundRect(rect.x + 5, rect.y + 7, rect.w, rect.h, 7, {
      fill: SHADOW_FILL, outline: null, width: 0,
    });
    r.shape.roundRect(rect.x, rect.y, rect.w, rect.h, 8, {
      fill: wall.fill, outline: palette.ink, width: 3,
    });
    // A lighter inset top face makes each segment read as a toy block
    // rather than a pipe, and end rivets sell the construction.
    r.shape.roundRect(rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, 5, {
      fill: tint(wall.fill, 0.22), outline: null, width: 0, alpha: 0.8,
    });
    const rivetFill = alpha(palette.ink, 0.45);
    if (rect.w > rect.h) {
      for (const rivetX of [rect.x + 10, rect.x + rect.w - 10]) {
        r.shape.circle(rivetX, rect.y + rect.h / 2, 2.4, {
          fill: rivetFill, outline: null, width: 0,
        });
      }
    } else {
      for (const rivetY of [rect.y + 10, rect.y + rect.h - 10]) {
        r.shape.circle(rect.x + rect.w / 2, rivetY, 2.4, {
          fill: rivetFill, outline: null, width: 0,
        });
      }
    }
  }
}

// Maze grid, wall encoding, spawn points and cell pathfinding.
//
// The maze is a 13 by 7 grid of rectangular cells fitted between the
// top and bottom HUD bands. Walls sit on cell edges and
// are encoded as one string per round: a '1' per present edge, '0' per open
// edge. Vertical edges come first (14 boundaries times 7 rows), then
// horizontal edges (8 boundaries times 13 columns), 202 characters total.
// That string is cheap to send in every snapshot and rebuilds the exact
// wall rectangles the simulation collides with.

export const GRID_COLS = 13;
export const GRID_ROWS = 7;
export const CELL_WIDTH = 136;
export const CELL_HEIGHT = 112;
// The playfield sits between clear HUD bands: the top band (0 to 180)
// holds the score panel, round pill and feed, and the bottom band
// (1000 to 1080) holds the local status bar, so no panel covers a tank.
export const TOP_BAND_HEIGHT = 180;
export const BOTTOM_BAND_TOP = 1000;
export const ARENA_X = 76;
export const ARENA_Y = 198;
export const WALL_THICKNESS = 18;
export const MAZE_WIDTH = GRID_COLS * CELL_WIDTH;
export const MAZE_HEIGHT = GRID_ROWS * CELL_HEIGHT;
export const WALL_CODE_LENGTH = (GRID_COLS + 1) * GRID_ROWS + (GRID_ROWS + 1) * GRID_COLS;

const LOOP_WALLS_MIN = 14;
const LOOP_WALLS_MAX = 22;

// Perimeter points in clockwise order, used to spread spawns evenly.
const PERIMETER_CELLS = [
  { col: 0, row: 0 },
  { col: 6, row: 0 },
  { col: 12, row: 0 },
  { col: 12, row: 3 },
  { col: 12, row: 6 },
  { col: 6, row: 6 },
  { col: 0, row: 6 },
  { col: 0, row: 3 },
];

/**
 * Index of a vertical edge in the wall code.
 * @param {number} boundary - 0 to GRID_COLS, the grid line x.
 * @param {number} row - Cell row, 0 to GRID_ROWS - 1.
 * @returns {number} The index into the wall code string.
 */
function verticalEdgeIndex(boundary, row) {
  return boundary * GRID_ROWS + row;
}

/**
 * Index of a horizontal edge in the wall code.
 * @param {number} boundary - 0 to GRID_ROWS, the grid line y.
 * @param {number} col - Cell column, 0 to GRID_COLS - 1.
 * @returns {number} The index into the wall code string.
 */
function horizontalEdgeIndex(boundary, col) {
  return (GRID_COLS + 1) * GRID_ROWS + boundary * GRID_COLS + col;
}

/**
 * Pick spawn cells spread around the perimeter for a player count.
 * @param {number} count - Player count, 1 to 8.
 * @returns {Array<{col: number, row: number}>} One cell per player.
 */
export function spawnCells(count) {
  const total = Math.max(1, Math.min(8, Math.floor(count) || 1));
  const cells = [];
  for (let index = 0; index < total; index += 1) {
    const slot = Math.floor((index * PERIMETER_CELLS.length) / total);
    const cell = PERIMETER_CELLS[slot];
    cells.push({ col: cell.col, row: cell.row });
  }
  return cells;
}

/**
 * Center point of a cell in logical coordinates.
 * @param {number} col - Cell column.
 * @param {number} row - Cell row.
 * @returns {{x: number, y: number}} The cell center.
 */
export function cellCenter(col, row) {
  return {
    x: ARENA_X + col * CELL_WIDTH + CELL_WIDTH / 2,
    y: ARENA_Y + row * CELL_HEIGHT + CELL_HEIGHT / 2,
  };
}

/**
 * Cell containing a point, clamped to the grid.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {{col: number, row: number}} The cell.
 */
export function cellAt(x, y) {
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((x - ARENA_X) / CELL_WIDTH)));
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((y - ARENA_Y) / CELL_HEIGHT)));
  return { col, row };
}

/**
 * Generate a maze wall code with loops: a spanning tree of carved passages
 * plus extra removed walls so the maze is never a dead-end-only tree.
 * @param {object} rng - The seeded simulation rng.
 * @returns {string} The 202 character wall code.
 */
export function generateMazeCode(rng) {
  const edges = new Array(WALL_CODE_LENGTH).fill('1');
  const visited = new Array(GRID_COLS * GRID_ROWS).fill(false);
  const cellIndex = (col, row) => row * GRID_COLS + col;

  // Randomized depth-first search carves a spanning tree of open passages.
  const startCol = rng.int(0, GRID_COLS - 1);
  const startRow = rng.int(0, GRID_ROWS - 1);
  const stack = [{ col: startCol, row: startRow }];
  visited[cellIndex(startCol, startRow)] = true;
  const directions = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const direction of directions) {
      const col = current.col + direction.col;
      const row = current.row + direction.row;
      if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
        continue;
      }
      if (!visited[cellIndex(col, row)]) {
        options.push({ col, row });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = rng.pick(options);
    if (next.col > current.col) {
      edges[verticalEdgeIndex(current.col + 1, current.row)] = '0';
    } else if (next.col < current.col) {
      edges[verticalEdgeIndex(current.col, current.row)] = '0';
    } else if (next.row > current.row) {
      edges[horizontalEdgeIndex(current.row + 1, current.col)] = '0';
    } else {
      edges[horizontalEdgeIndex(current.row, current.col)] = '0';
    }
    visited[cellIndex(next.col, next.row)] = true;
    stack.push(next);
  }

  // Remove a few more internal walls so routes loop back on themselves.
  const remaining = [];
  for (let boundary = 1; boundary < GRID_COLS; boundary += 1) {
    for (let row = 0; row < GRID_ROWS; row += 1) {
      const index = verticalEdgeIndex(boundary, row);
      if (edges[index] === '1') {
        remaining.push(index);
      }
    }
  }
  for (let boundary = 1; boundary < GRID_ROWS; boundary += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const index = horizontalEdgeIndex(boundary, col);
      if (edges[index] === '1') {
        remaining.push(index);
      }
    }
  }
  const shuffled = rng.shuffle(remaining);
  const loopCount = rng.int(LOOP_WALLS_MIN, LOOP_WALLS_MAX);
  for (let index = 0; index < Math.min(loopCount, shuffled.length); index += 1) {
    edges[shuffled[index]] = '0';
  }

  return edges.join('');
}

/**
 * Build wall rectangles from a wall code. Segments are extended by half the
 * wall thickness at both ends so corners never leak.
 * @param {string} code - The wall code string.
 * @returns {Array<{x: number, y: number, w: number, h: number}>} Rectangles.
 */
export function wallsFromCode(code) {
  const text = typeof code === 'string' ? code : '';
  const walls = [];
  const half = WALL_THICKNESS / 2;
  for (let boundary = 0; boundary <= GRID_COLS; boundary += 1) {
    const lineX = ARENA_X + boundary * CELL_WIDTH;
    for (let row = 0; row < GRID_ROWS; row += 1) {
      if (text[verticalEdgeIndex(boundary, row)] !== '1') {
        continue;
      }
      walls.push({
        x: lineX - half,
        y: ARENA_Y + row * CELL_HEIGHT - half,
        w: WALL_THICKNESS,
        h: CELL_HEIGHT + WALL_THICKNESS,
      });
    }
  }
  for (let boundary = 0; boundary <= GRID_ROWS; boundary += 1) {
    const lineY = ARENA_Y + boundary * CELL_HEIGHT;
    for (let col = 0; col < GRID_COLS; col += 1) {
      if (text[horizontalEdgeIndex(boundary, col)] !== '1') {
        continue;
      }
      walls.push({
        x: ARENA_X + col * CELL_WIDTH - half,
        y: lineY - half,
        w: CELL_WIDTH + WALL_THICKNESS,
        h: WALL_THICKNESS,
      });
    }
  }
  return walls;
}

/**
 * List the wall segments of a maze for reflection aim calculations.
 * @param {string} code - The wall code string.
 * @returns {Array<{vertical: boolean, line: number, from: number, to: number}>} Segments.
 */
export function wallSegmentsFromCode(code) {
  const text = typeof code === 'string' ? code : '';
  const segments = [];
  for (let boundary = 0; boundary <= GRID_COLS; boundary += 1) {
    for (let row = 0; row < GRID_ROWS; row += 1) {
      if (text[verticalEdgeIndex(boundary, row)] !== '1') {
        continue;
      }
      segments.push({
        vertical: true,
        line: ARENA_X + boundary * CELL_WIDTH,
        from: ARENA_Y + row * CELL_HEIGHT,
        to: ARENA_Y + (row + 1) * CELL_HEIGHT,
      });
    }
  }
  for (let boundary = 0; boundary <= GRID_ROWS; boundary += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      if (text[horizontalEdgeIndex(boundary, col)] !== '1') {
        continue;
      }
      segments.push({
        vertical: false,
        line: ARENA_Y + boundary * CELL_HEIGHT,
        from: ARENA_X + col * CELL_WIDTH,
        to: ARENA_X + (col + 1) * CELL_WIDTH,
      });
    }
  }
  return segments;
}

/**
 * Whether two adjacent cells are separated by a wall in the code.
 * @param {string} code - The wall code string.
 * @param {object} a - First cell {col, row}.
 * @param {object} b - Second cell {col, row}, adjacent to a.
 * @returns {boolean} True when a wall blocks the shared edge.
 */
export function wallBetween(code, a, b) {
  if (b.col === a.col + 1 && b.row === a.row) {
    return code[verticalEdgeIndex(a.col + 1, a.row)] === '1';
  }
  if (b.col === a.col - 1 && b.row === a.row) {
    return code[verticalEdgeIndex(a.col, a.row)] === '1';
  }
  if (b.row === a.row + 1 && b.col === a.col) {
    return code[horizontalEdgeIndex(a.row + 1, a.col)] === '1';
  }
  if (b.row === a.row - 1 && b.col === a.col) {
    return code[horizontalEdgeIndex(a.row, a.col)] === '1';
  }
  return true;
}

/**
 * Breadth-first path between two cells through open edges.
 * @param {string} code - The wall code string.
 * @param {object} from - Start cell {col, row}.
 * @param {object} to - Goal cell {col, row}.
 * @returns {Array<{col: number, row: number}>} Cells after the start, goal last.
 */
export function findCellPath(code, from, to) {
  if (from.col === to.col && from.row === to.row) {
    return [{ col: to.col, row: to.row }];
  }
  const keyOf = (cell) => cell.row * GRID_COLS + cell.col;
  const cameFrom = new Map();
  const seen = new Set([keyOf(from)]);
  const queue = [{ col: from.col, row: from.row }];
  const directions = [
    { col: 1, row: 0 },
    { col: 0, row: 1 },
    { col: -1, row: 0 },
    { col: 0, row: -1 },
  ];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    for (const direction of directions) {
      const next = { col: current.col + direction.col, row: current.row + direction.row };
      if (next.col < 0 || next.col >= GRID_COLS || next.row < 0 || next.row >= GRID_ROWS) {
        continue;
      }
      if (seen.has(keyOf(next)) || wallBetween(code, current, next)) {
        continue;
      }
      seen.add(keyOf(next));
      cameFrom.set(keyOf(next), current);
      if (next.col === to.col && next.row === to.row) {
        const path = [next];
        let step = current;
        while (!(step.col === from.col && step.row === from.row)) {
          path.unshift(step);
          step = cameFrom.get(keyOf(step));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return [{ col: to.col, row: to.row }];
}

/**
 * Count open-edge neighbours of a cell (corridor detection for mines).
 * @param {string} code - The wall code string.
 * @param {object} cell - The cell {col, row}.
 * @returns {number} How many neighbours are reachable in one step.
 */
export function openNeighbourCount(code, cell) {
  const directions = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];
  let count = 0;
  for (const direction of directions) {
    const next = { col: cell.col + direction.col, row: cell.row + direction.row };
    if (next.col < 0 || next.col >= GRID_COLS || next.row < 0 || next.row >= GRID_ROWS) {
      continue;
    }
    if (!wallBetween(code, cell, next)) {
      count += 1;
    }
  }
  return count;
}

// Distance grid for Chaos Golf holes: BFS from the cup around walls
// and water, with teleporter shortcuts. Cached per hole id here; the
// game state never stores it.

import { closestPointOnSegment, pointInPolygon } from '../../src/engine/collide.js';
import { clamp } from '../../src/engine/math.js';
import { BALL_RADIUS, pointInShape, prepareHole } from './geometry.js';

const CELL = 20;
const COLS = 96;
const ROWS = 54;

const gridCache = new Map();

/**
 * Build the BFS distance grid for a hole: distance to the cup in pixels,
 * walking around walls and water, with teleporter shortcuts.
 * @param {object} hole - The hole definition.
 * @returns {object} The grid with blocked cells, distances and portal links.
 */
function buildGrid(hole) {
  const prep = prepareHole(hole);
  const blocked = new Uint8Array(COLS * ROWS);
  const distances = new Float64Array(COLS * ROWS).fill(Infinity);

  const cellCenter = (index) => ({
    x: (index % COLS) * CELL + CELL / 2,
    y: Math.floor(index / COLS) * CELL + CELL / 2,
  });

  for (let index = 0; index < COLS * ROWS; index += 1) {
    const center = cellCenter(index);
    let isBlocked = false;
    if (hole.outline && !pointInPolygon(center, hole.outline)) {
      isBlocked = true;
    } else if (prep.waters.some((shape) => shape && pointInShape(center, shape))) {
      isBlocked = true;
    } else {
      for (const segment of prep.segments) {
        const closest = closestPointOnSegment(center, segment.a, segment.b);
        const dx = center.x - closest.x;
        const dy = center.y - closest.y;
        if (dx * dx + dy * dy < (BALL_RADIUS + 3) ** 2) { isBlocked = true; break; }
      }
      if (!isBlocked) {
        for (const bumper of prep.bumpers) {
          const dx = center.x - bumper.x;
          const dy = center.y - bumper.y;
          if (dx * dx + dy * dy < (bumper.r + BALL_RADIUS) ** 2) { isBlocked = true; break; }
        }
      }
      if (!isBlocked) {
        for (const windmill of prep.windmills) {
          const dx = center.x - windmill.x;
          const dy = center.y - windmill.y;
          if (dx * dx + dy * dy < 26 * 26) { isBlocked = true; break; }
        }
      }
    }
    blocked[index] = isBlocked ? 1 : 0;
  }

  const cellIndexAt = (x, y) => {
    const col = clamp(Math.floor(x / CELL), 0, COLS - 1);
    const row = clamp(Math.floor(y / CELL), 0, ROWS - 1);
    return row * COLS + col;
  };

  // Teleporter shortcuts: cells near one portal link to cells near the other.
  const portalLinks = new Map();
  for (const portal of prep.teleporters) {
    const other = prep.teleporters[portal.other];
    if (!other) continue;
    const nearIndexes = [];
    const minCol = clamp(Math.floor((portal.x - portal.r) / CELL), 0, COLS - 1);
    const maxCol = clamp(Math.floor((portal.x + portal.r) / CELL), 0, COLS - 1);
    const minRow = clamp(Math.floor((portal.y - portal.r) / CELL), 0, ROWS - 1);
    const maxRow = clamp(Math.floor((portal.y + portal.r) / CELL), 0, ROWS - 1);
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        const center = cellCenter(row * COLS + col);
        const dx = center.x - portal.x;
        const dy = center.y - portal.y;
        if (dx * dx + dy * dy <= portal.r * portal.r) nearIndexes.push(row * COLS + col);
      }
    }
    const exitIndex = cellIndexAt(other.x, other.y);
    for (const nearIndex of nearIndexes) {
      if (!portalLinks.has(nearIndex)) portalLinks.set(nearIndex, []);
      portalLinks.get(nearIndex).push(exitIndex);
    }
  }

  const start = cellIndexAt(hole.cup.x, hole.cup.y);
  blocked[start] = 0;
  distances[start] = 0;
  const queue = [start];
  let head = 0;
  const directions = [
    [1, 0, CELL], [-1, 0, CELL], [0, 1, CELL], [0, -1, CELL],
    [1, 1, CELL * Math.SQRT2], [1, -1, CELL * Math.SQRT2],
    [-1, 1, CELL * Math.SQRT2], [-1, -1, CELL * Math.SQRT2],
  ];
  while (head < queue.length) {
    const index = queue[head];
    head += 1;
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const relax = (next, cost) => {
      if (next < 0 || next >= COLS * ROWS || blocked[next]) return;
      const value = distances[index] + cost;
      if (value < distances[next]) {
        distances[next] = value;
        queue.push(next);
      }
    };
    for (const [dx, dy, cost] of directions) {
      const nextCol = col + dx;
      const nextRow = row + dy;
      if (nextCol < 0 || nextCol >= COLS || nextRow < 0 || nextRow >= ROWS) continue;
      // No cutting corners through blocked diagonal cells.
      if (dx !== 0 && dy !== 0
        && (blocked[row * COLS + nextCol] || blocked[nextRow * COLS + col])) {
        continue;
      }
      relax(nextRow * COLS + nextCol, cost);
    }
    const links = portalLinks.get(index);
    if (links) {
      for (const exitIndex of links) relax(exitIndex, CELL);
    }
  }

  return { blocked, distances, hole };
}

/**
 * Get the distance grid for a hole, building and caching it on first use.
 * @param {object} hole - The hole definition.
 * @returns {object} The grid.
 */
export function getDistanceGrid(hole) {
  if (!hole) return null;
  let grid = gridCache.get(hole.id);
  if (!grid) {
    grid = buildGrid(hole);
    gridCache.set(hole.id, grid);
  }
  return grid;
}

/**
 * Grid distance to the cup at a point, searching nearby cells when the
 * point sits in a blocked cell (never far from a wall).
 * @param {object} grid - The distance grid.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @returns {number} The path distance to the cup in pixels.
 */
export function gridDistanceAt(grid, x, y) {
  if (!grid || x < 0 || y < 0 || x >= COLS * CELL || y >= ROWS * CELL) return 9999;
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  const direct = grid.distances[row * COLS + col];
  if (Number.isFinite(direct)) return direct;
  let best = Infinity;
  for (let ring = 1; ring <= 4; ring += 1) {
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const nearCol = col + dx;
        const nearRow = row + dy;
        if (nearCol < 0 || nearCol >= COLS || nearRow < 0 || nearRow >= ROWS) continue;
        const value = grid.distances[nearRow * COLS + nearCol];
        if (value < best) best = value;
      }
    }
    if (Number.isFinite(best)) return best + ring * CELL;
  }
  return 9999;
}

/**
 * Walk downhill on the grid from a point to the cup.
 * @param {object} grid - The distance grid.
 * @param {object} hole - The hole definition.
 * @param {{x: number, y: number}} from - The start point.
 * @returns {Array} Cell-center waypoints, nearest first.
 */
export function descentPath(grid, hole, from) {
  const points = [];
  const visited = new Set();
  let col = clamp(Math.floor(from.x / CELL), 0, COLS - 1);
  let row = clamp(Math.floor(from.y / CELL), 0, ROWS - 1);
  let index = row * COLS + col;
  if (!Number.isFinite(grid.distances[index])) {
    // Find the closest finite cell in expanding rings.
    let found = -1;
    for (let ring = 1; ring <= 4 && found < 0; ring += 1) {
      for (let dy = -ring; dy <= ring && found < 0; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          const nearCol = col + dx;
          const nearRow = row + dy;
          if (nearCol < 0 || nearCol >= COLS || nearRow < 0 || nearRow >= ROWS) continue;
          if (Number.isFinite(grid.distances[nearRow * COLS + nearCol])) {
            found = nearRow * COLS + nearCol;
          }
        }
      }
    }
    if (found < 0) return points;
    index = found;
    col = index % COLS;
    row = Math.floor(index / COLS);
  }

  for (let step = 0; step < 400; step += 1) {
    if (visited.has(index)) break;
    visited.add(index);
    const center = { x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 };
    points.push(center);
    if (Math.hypot(center.x - hole.cup.x, center.y - hole.cup.y) <= 30) break;
    const current = grid.distances[index];
    let bestIndex = -1;
    let bestValue = current;
    let bestCupDistance = Infinity;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nearCol = col + dx;
        const nearRow = row + dy;
        if (nearCol < 0 || nearCol >= COLS || nearRow < 0 || nearRow >= ROWS) continue;
        const nearIndex = nearRow * COLS + nearCol;
        const value = grid.distances[nearIndex];
        if (!Number.isFinite(value) || value >= bestValue) continue;
        const centerX = nearCol * CELL + CELL / 2;
        const centerY = nearRow * CELL + CELL / 2;
        const cupDistance = Math.hypot(centerX - hole.cup.x, centerY - hole.cup.y);
        if (value < bestValue || cupDistance < bestCupDistance) {
          bestValue = value;
          bestIndex = nearIndex;
          bestCupDistance = cupDistance;
        }
      }
    }
    if (bestIndex < 0) break;
    index = bestIndex;
    col = index % COLS;
    row = Math.floor(index / COLS);
  }
  return points;
}

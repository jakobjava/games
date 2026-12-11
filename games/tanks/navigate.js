// Bot navigation over the arena: a coarse grid sampled from the real
// shapes (walls, low walls, diagonals, pillars) plus solid props, with
// barrel danger as path cost and teleporter pairs as shortcut edges.
// Bots only use what a player can see: current gate and crate state.

import { blockersAt, dangerAt, travelLinks } from '../../src/props/index.js';
import { arenaBounds } from './arenas.js';
import { TANK_RADIUS } from './movement.js';

const NAV_COLS = 20;
const NAV_ROWS = 9;

/**
 * Grid node centre point at a layout scale, so the nav grid always
 * covers the playfield the round is actually using.
 * @param {number} col - Column index.
 * @param {number} row - Row index.
 * @param {number} [scale] - Layout scale (1 is the authored size).
 * @returns {{x: number, y: number}} The node centre.
 */
export function navNodePoint(col, row, scale = 1) {
  const b = arenaBounds(scale);
  return {
    x: b.x + (col + 0.5) * (b.w / NAV_COLS),
    y: b.y + (row + 0.5) * (b.h / NAV_ROWS),
  };
}

/**
 * Layout scale carried by a game state, 1 for authored-size states.
 * @param {object} state - The game state.
 * @returns {number} The scale.
 */
function stateScale(state) {
  return state && typeof state.arenaScale === 'number' && state.arenaScale > 0
    ? state.arenaScale
    : 1;
}

/**
 * Whether a point is blocked for a tank centre: inside any tank-blocking
 * wall shape grown by pad, or touching a solid prop there.
 * @param {object} state - The game state.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [pad] - Growth in pixels (tank radius margin).
 * @returns {boolean} True when a tank cannot stand there.
 */
export function pointBlockedForTank(state, x, y, pad = TANK_RADIUS - 4) {
  for (const wall of (state && state.walls) || []) {
    if (x > wall.x - pad && x < wall.x + wall.w + pad
      && y > wall.y - pad && y < wall.y + wall.h + pad) {
      return true;
    }
  }
  for (const wall of (state && state.lowWalls) || []) {
    if (x > wall.x - pad && x < wall.x + wall.w + pad
      && y > wall.y - pad && y < wall.y + wall.h + pad) {
      return true;
    }
  }
  for (const diag of (state && state.diagWalls) || []) {
    const angle = diag.angle || 0;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const relX = x - diag.cx;
    const relY = y - diag.cy;
    const lx = relX * ux + relY * uy;
    const ly = -relX * uy + relY * ux;
    if (Math.abs(lx) <= diag.w / 2 + pad && Math.abs(ly) <= diag.h / 2 + pad) {
      return true;
    }
  }
  for (const circle of (state && state.circleWalls) || []) {
    if (Math.hypot(x - circle.x, y - circle.y) < circle.r + pad) {
      return true;
    }
  }
  return blockersAt(state && state.props, x, y, { radius: pad }).length > 0;
}

/**
 * Whether the straight segment between two points stays clear for a tank
 * centre, sampling along it so thin walls are not jumped over.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} a - Start point.
 * @param {{x: number, y: number}} b - End point.
 * @param {number} [pad] - Growth in pixels.
 * @returns {boolean} True when the segment is clear.
 */
export function segmentClearForTank(state, a, b, pad = TANK_RADIUS - 8) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / 26));
  for (let index = 1; index < steps; index += 1) {
    const t = index / steps;
    if (pointBlockedForTank(state, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, pad)) {
      return false;
    }
  }
  return true;
}

/**
 * Nearest passable grid node index to a point, or -1 when none exists.
 * @param {Array<boolean>} passable - Flat passability flags.
 * @param {{x: number, y: number}} point - The point.
 * @returns {number} Flat node index, or -1.
 */
function nearestPassableNode(passable, point, scale = 1) {
  let best = -1;
  let bestDist = Infinity;
  for (let row = 0; row < NAV_ROWS; row += 1) {
    for (let col = 0; col < NAV_COLS; col += 1) {
      const index = row * NAV_COLS + col;
      if (!passable[index]) {
        continue;
      }
      const node = navNodePoint(col, row, scale);
      const dist = Math.hypot(node.x - point.x, node.y - point.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = index;
      }
    }
  }
  return best;
}

/**
 * Find a smoothed waypoint path for a tank between two points.
 * Dijkstra over the nav grid with a danger surcharge near barrels, plus
 * teleporter edges so bots route through portals when that is shorter.
 * @param {object} state - The game state.
 * @param {{x: number, y: number}} from - Start point.
 * @param {{x: number, y: number}} to - Goal point.
 * @param {object} [opts] - {dangerWeight} extra cost per danger level.
 * @returns {Array<{x: number, y: number}>} Waypoints after the start,
 *   goal last; empty when no path exists.
 */
export function findNavPath(state, from, to, opts = {}) {
  const dangerWeight = typeof opts.dangerWeight === 'number' ? opts.dangerWeight : 0;
  const scale = stateScale(state);
  const count = NAV_COLS * NAV_ROWS;
  const passable = new Array(count).fill(false);
  const nodeCost = new Array(count).fill(1);
  for (let row = 0; row < NAV_ROWS; row += 1) {
    for (let col = 0; col < NAV_COLS; col += 1) {
      const index = row * NAV_COLS + col;
      const node = navNodePoint(col, row, scale);
      passable[index] = !pointBlockedForTank(state, node.x, node.y);
      if (passable[index] && dangerWeight > 0) {
        nodeCost[index] += dangerAt(state.props, node.x, node.y).level * dangerWeight;
      }
    }
  }
  const start = nearestPassableNode(passable, from, scale);
  const goal = nearestPassableNode(passable, to, scale);
  if (start < 0 || goal < 0) {
    return [];
  }

  // Teleporter shortcut edges between the nodes nearest each portal end.
  const portalEdges = new Map();
  for (const link of travelLinks(state.props)) {
    const a = nearestPassableNode(passable, link.from, scale);
    const b = nearestPassableNode(passable, link.to, scale);
    if (a >= 0 && b >= 0 && a !== b) {
      if (!portalEdges.has(a)) portalEdges.set(a, []);
      if (!portalEdges.has(b)) portalEdges.set(b, []);
      portalEdges.get(a).push(b);
      portalEdges.get(b).push(a);
    }
  }

  const dist = new Array(count).fill(Infinity);
  const prev = new Array(count).fill(-1);
  const done = new Array(count).fill(false);
  dist[start] = 0;
  for (let iter = 0; iter < count; iter += 1) {
    let current = -1;
    let currentDist = Infinity;
    for (let index = 0; index < count; index += 1) {
      if (!done[index] && dist[index] < currentDist) {
        currentDist = dist[index];
        current = index;
      }
    }
    if (current < 0) {
      break;
    }
    done[current] = true;
    if (current === goal) {
      break;
    }
    const col = current % NAV_COLS;
    const row = Math.floor(current / NAV_COLS);
    const here = navNodePoint(col, row, scale);
    const neighbours = [];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= NAV_COLS || nr < 0 || nr >= NAV_ROWS) {
        continue;
      }
      const next = nr * NAV_COLS + nc;
      if (!passable[next]) {
        continue;
      }
      const there = navNodePoint(nc, nr, scale);
      const mid = { x: (here.x + there.x) / 2, y: (here.y + there.y) / 2 };
      if (pointBlockedForTank(state, mid.x, mid.y)) {
        continue;
      }
      neighbours.push({ next, cost: nodeCost[next] });
    }
    for (const next of portalEdges.get(current) || []) {
      neighbours.push({ next, cost: 0.6 });
    }
    for (const { next, cost } of neighbours) {
      const total = dist[current] + cost;
      if (total < dist[next]) {
        dist[next] = total;
        prev[next] = current;
      }
    }
  }
  if (!Number.isFinite(dist[goal])) {
    return [];
  }

  const nodes = [];
  let cursor = goal;
  while (cursor !== -1 && cursor !== start) {
    const col = cursor % NAV_COLS;
    const row = Math.floor(cursor / NAV_COLS);
    nodes.unshift(navNodePoint(col, row, scale));
    cursor = prev[cursor];
  }
  nodes.push({ x: to.x, y: to.y });

  // Smooth: skip waypoints the tank can drive straight at.
  const smoothed = [];
  let anchor = { x: from.x, y: from.y };
  let index = 0;
  while (index < nodes.length) {
    let furthest = index;
    for (let scan = index + 1; scan < nodes.length; scan += 1) {
      if (segmentClearForTank(state, anchor, nodes[scan])) {
        furthest = scan;
      } else {
        break;
      }
    }
    smoothed.push(nodes[furthest]);
    anchor = nodes[furthest];
    index = furthest + 1;
  }
  return smoothed;
}

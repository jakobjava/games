// Bot navigation for 3D worlds: a waypoint graph built from the world,
// A* pathfinding over it, and line-of-sight checks.
//
// buildNavGraph samples walkable top surfaces on a grid, then connects
// nearby waypoints when the real character mover can actually walk (or
// drop) from one to the other. Edges are directed: a drop connects
// downhill only. Connections are verified with moveCharacter itself, so
// a graph edge always means the game's own movement can make the trip.
//
// Graphs are plain JSON-safe data and are cached outside the game state
// (as with the golf distance grid): build once per world with
// buildNavGraph, or use getNavGraph for a per-world cache.

import {
  queryBox, aabbOverlapsBlock, isWalkableTop, surfaceYAt, surfaceTopInRect,
} from './world3d.js';
import { moveCharacter, PLAYER_RADIUS, PLAYER_HEIGHT } from './mover3d.js';
import { raycastWorld } from './ray3d.js';
import { sub, length } from './vec3.js';

const EPS = 1e-9;
const TICK = 1 / 60;
// How long the mover may flounder without getting closer before an edge
// is judged unwalkable (a wall, typically).
const STALL_TICKS = 45;

const graphCache = new WeakMap();

/**
 * Round to 4 decimal places, returning positive zero.
 * @param {number} value - The value.
 * @returns {number} The rounded value.
 */
function round4(value) {
  const rounded = Math.round(value * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Whether the character mover can walk or drop from one point to another.
 * Simulates homing movement toward the target, like a bot steering to a
 * waypoint, and succeeds when the mover gets close to the target point.
 * @param {object} world - Static world.
 * @param {object} from - Start position (feet).
 * @param {object} to - Target position (feet).
 * @param {object} sim - {speed, radius, height, stepHeight, maxDrop}.
 * @returns {boolean} True when the trip is walkable.
 */
function canTraverse(world, from, to, sim) {
  const drop = from.y - to.y;
  if (drop > sim.maxDrop) {
    return false;
  }
  const horizontal = Math.hypot(to.x - from.x, to.z - from.z);
  const fallTime = drop > 0 ? Math.sqrt((2 * drop) / 20) : 0;
  let budget = (horizontal / sim.speed) + fallTime + 1.2;
  budget = Math.max(60, Math.min(420, Math.ceil(budget / TICK)));
  let state = {
    pos: { x: from.x, y: from.y, z: from.z },
    vel: { x: 0, y: 0, z: 0 },
    grounded: true,
  };
  const moverOpts = {
    world,
    speed: sim.speed,
    radius: sim.radius,
    height: sim.height,
    stepHeight: sim.stepHeight,
  };
  let bestDist = horizontal;
  let stall = 0;
  const floorY = Math.min(from.y, to.y) - sim.maxDrop - 1;
  for (let tick = 0; tick < budget; tick++) {
    const dx = to.x - state.pos.x;
    const dz = to.z - state.pos.z;
    const dist = Math.hypot(dx, dz);
    const wish = dist > EPS
      ? { x: dx / dist, y: 0, z: dz / dist }
      : { x: 0, y: 0, z: 0 };
    state = moveCharacter(state, wish, moverOpts, TICK);
    const nowDist = Math.hypot(to.x - state.pos.x, to.z - state.pos.z);
    if (nowDist <= 0.7 && Math.abs(state.pos.y - to.y) <= 1.0) {
      return true;
    }
    if (state.pos.y < floorY) {
      return false;
    }
    if (nowDist < bestDist - 0.02) {
      bestDist = nowDist;
      stall = 0;
    } else {
      stall++;
      if (stall > STALL_TICKS) {
        return false;
      }
    }
  }
  return false;
}

/**
 * Build a navigation graph for a world by sampling walkable surfaces.
 * opts: spacing (2, grid step between waypoints), maxStep (0.4, highest
 * ledge the mover steps onto), maxDrop (5, longest drop connected),
 * radius (PLAYER_RADIUS), height (PLAYER_HEIGHT), speed (5, walking
 * speed used to verify edges), maxNodes (4000).
 * @param {object} world - World from createWorld.
 * @param {object} [opts] - Build options, see above.
 * @returns {object} Graph {nodes, adjacency, spacing, maxStep, maxDrop}:
 *   nodes are {pos} feet positions and adjacency[i] lists {to, cost}.
 */
export function buildNavGraph(world, opts = {}) {
  const options = opts || {};
  const spacing = options.spacing ?? 2;
  if (!Number.isFinite(spacing) || spacing <= 0) {
    throw new RangeError('spacing must be a positive number');
  }
  const maxStep = options.maxStep ?? 0.4;
  const maxDrop = options.maxDrop ?? 5;
  const radius = options.radius ?? PLAYER_RADIUS;
  const height = options.height ?? PLAYER_HEIGHT;
  const speed = options.speed ?? 5;
  const maxNodes = options.maxNodes ?? 4000;

  const nodes = [];
  const seen = new Set();
  if (world && world.bounds && world.blocks) {
    const xs = [];
    for (let x = round4(world.bounds.min.x + spacing / 2);
      x < world.bounds.max.x; x = round4(x + spacing)) {
      xs.push(x);
    }
    const zs = [];
    for (let z = round4(world.bounds.min.z + spacing / 2);
      z < world.bounds.max.z; z = round4(z + spacing)) {
      zs.push(z);
    }
    for (const z of zs) {
      for (const x of xs) {
        if (nodes.length >= maxNodes) {
          break;
        }
        // Every walkable surface above this column can hold a waypoint,
        // so stacked floors each get their own nodes.
        const heights = [];
        for (const block of world.blocks) {
          if (!isWalkableTop(block)) {
            continue;
          }
          if (surfaceYAt(block, x, z) === null) {
            continue;
          }
          // Feet rest at the highest surface point under the body.
          const feetY = surfaceTopInRect(block, x - radius, x + radius, z - radius, z + radius);
          if (feetY !== null) {
            heights.push(feetY);
          }
        }
        heights.sort((a, b) => a - b);
        let lastY = null;
        for (const feetY of heights) {
          if (nodes.length >= maxNodes) {
            break;
          }
          if (lastY !== null && Math.abs(feetY - lastY) <= 1e-6) {
            continue;
          }
          lastY = feetY;
          const pos = { x, y: feetY, z };
          const aabb = {
            min: { x: x - radius, y: feetY, z: z - radius },
            max: { x: x + radius, y: feetY + height, z: z + radius },
          };
          const clear = queryBox(world, aabb)
            .every((block) => !aabbOverlapsBlock(aabb, block));
          if (!clear) {
            continue;
          }
          const key = `${x.toFixed(2)},${feetY.toFixed(2)},${z.toFixed(2)}`;
          if (seen.has(key)) {
            continue;
          }
          seen.add(key);
          nodes.push({ pos });
        }
      }
    }
  }

  // Connect nearby waypoints that the mover can walk or drop between.
  const adjacency = nodes.map(() => []);
  const sim = {
    speed, radius, height, stepHeight: maxStep, maxDrop,
  };
  const searchRadius = spacing * 1.55;
  const cellSize = searchRadius;
  const grid = new Map();
  nodes.forEach((node, index) => {
    const key = `${Math.floor(node.pos.x / cellSize)},${Math.floor(node.pos.z / cellSize)}`;
    if (!grid.has(key)) {
      grid.set(key, []);
    }
    grid.get(key).push(index);
  });
  nodes.forEach((node, index) => {
    const cx = Math.floor(node.pos.x / cellSize);
    const cz = Math.floor(node.pos.z / cellSize);
    const candidates = [];
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = grid.get(`${gx},${gz}`) || [];
        for (const other of list) {
          if (other === index) {
            continue;
          }
          const target = nodes[other].pos;
          const dist = Math.hypot(target.x - node.pos.x, target.z - node.pos.z);
          if (dist <= searchRadius + EPS) {
            candidates.push(other);
          }
        }
      }
    }
    candidates.sort((a, b) => a - b);
    for (const other of candidates) {
      const target = nodes[other].pos;
      if (!canTraverse(world, node.pos, target, sim)) {
        continue;
      }
      const horizontal = Math.hypot(target.x - node.pos.x, target.z - node.pos.z);
      const drop = Math.max(0, node.pos.y - target.y);
      const rise = Math.max(0, target.y - node.pos.y);
      adjacency[index].push({
        to: other,
        cost: horizontal + drop * 0.25 + rise * 0.25,
      });
    }
  });

  return { nodes, adjacency, spacing, maxStep, maxDrop };
}

/**
 * Get the navigation graph for a world, building and caching it on first
 * use. The cache is keyed by the world object, so opts only take effect
 * on the first call for a given world.
 * @param {object} world - World from createWorld.
 * @param {object} [opts] - Build options for buildNavGraph.
 * @returns {object} The cached graph.
 */
export function getNavGraph(world, opts = {}) {
  let graph = graphCache.get(world);
  if (!graph) {
    graph = buildNavGraph(world, opts);
    graphCache.set(world, graph);
  }
  return graph;
}

/**
 * Index of the waypoint nearest a point (or the point itself when it is
 * already a node index).
 * @param {object} graph - Graph from buildNavGraph or getNavGraph.
 * @param {*} point - A node index or a position {x, y, z}.
 * @returns {number} Node index, or -1 when the graph is empty.
 */
export function nearestNode(graph, point) {
  if (!graph || !graph.nodes || graph.nodes.length === 0) {
    return -1;
  }
  if (typeof point === 'number') {
    return point >= 0 && point < graph.nodes.length ? Math.floor(point) : -1;
  }
  if (!point) {
    return -1;
  }
  let best = -1;
  let bestDistSq = Infinity;
  graph.nodes.forEach((node, index) => {
    const dx = node.pos.x - point.x;
    const dy = node.pos.y - point.y;
    const dz = node.pos.z - point.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = index;
    }
  });
  return best;
}

/**
 * Find a path through the graph with A*.
 * @param {object} graph - Graph from buildNavGraph or getNavGraph.
 * @param {*} from - Start node index or position {x, y, z}.
 * @param {*} to - Target node index or position {x, y, z}.
 * @returns {?Array<object>} Waypoint positions from start to target
 *   inclusive (fresh copies), or null when no path exists.
 */
export function findPath(graph, from, to) {
  if (!graph || !graph.nodes || graph.nodes.length === 0) {
    return null;
  }
  const start = nearestNode(graph, from);
  const goal = nearestNode(graph, to);
  if (start < 0 || goal < 0) {
    return null;
  }
  const nodes = graph.nodes;
  const adjacency = graph.adjacency || [];
  if (start === goal) {
    return [{ ...nodes[start].pos }];
  }
  const goalPos = nodes[goal].pos;
  const heuristic = (index) => {
    const p = nodes[index].pos;
    return Math.hypot(goalPos.x - p.x, goalPos.z - p.z);
  };
  const gScore = new Array(nodes.length).fill(Infinity);
  const cameFrom = new Array(nodes.length).fill(-1);
  const closed = new Array(nodes.length).fill(false);
  gScore[start] = 0;
  const open = [start];
  while (open.length > 0) {
    // Linear scan for the smallest f (then lowest index): graphs here are
    // small, and the scan keeps ties deterministic.
    let bestAt = 0;
    let bestF = gScore[open[0]] + heuristic(open[0]);
    for (let i = 1; i < open.length; i++) {
      const f = gScore[open[i]] + heuristic(open[i]);
      if (f < bestF - EPS || (Math.abs(f - bestF) <= EPS && open[i] < open[bestAt])) {
        bestAt = i;
        bestF = f;
      }
    }
    const current = open.splice(bestAt, 1)[0];
    if (closed[current]) {
      continue;
    }
    closed[current] = true;
    if (current === goal) {
      const path = [];
      for (let at = goal; at !== -1; at = cameFrom[at]) {
        path.push({ ...nodes[at].pos });
      }
      return path.reverse();
    }
    for (const edge of adjacency[current] || []) {
      if (closed[edge.to]) {
        continue;
      }
      const next = gScore[current] + edge.cost;
      if (next < gScore[edge.to] - EPS) {
        gScore[edge.to] = next;
        cameFrom[edge.to] = current;
        open.push(edge.to);
      }
    }
  }
  return null;
}

/**
 * Whether two points can see each other in the world: nothing solid
 * crosses the segment between them. Contacts at the endpoints (standing
 * on a floor and looking along it) do not block sight.
 * @param {object} world - World from createWorld.
 * @param {{x: number, y: number, z: number}} a - First point.
 * @param {{x: number, y: number, z: number}} b - Second point.
 * @returns {boolean} True when the segment is unobstructed.
 */
export function lineOfSight(world, a, b) {
  if (!world || !a || !b) {
    return false;
  }
  const delta = sub(b, a);
  const dist = length(delta);
  if (dist <= EPS) {
    return true;
  }
  const hit = raycastWorld(world, a, delta, dist);
  return !hit || hit.distance >= dist - 1e-4;
}

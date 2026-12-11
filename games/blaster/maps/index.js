import { createWorld } from '../../../src/engine/world3d.js';
import { getNavGraph } from '../../../src/engine/nav3d.js';
import { createProps, travelLinks } from '../../../src/props/index.js';
import { rooftops } from './rooftops.js';
import { toyFactory } from './toy-factory.js';
import { frostYard } from './frost-yard.js';
import { pocketYard } from './pocket-yard.js';

/** All playable maps, in lobby order. The compact pocket yard is dealt
 * only to rounds of 2 to 4 players when the map is random. */
export const MAPS = [rooftops, toyFactory, frostYard, pocketYard];

const worldCache = new Map();
const navCache = new Map();

/**
 * Look up a map definition by id.
 * @param {string} id - Map id such as 'rooftops'.
 * @returns {object} The map definition, or the first map for an unknown id.
 */
export function mapById(id) {
  return MAPS.find((map) => map.id === id) || MAPS[0];
}

/**
 * Pick the map for a round from lobby settings.
 * @param {object} settings - Lobby settings, possibly {}.
 * @param {object} rng - The seeded simulation rng.
 * @param {number} [playerCount] - Players in the round (the compact
 *   map only joins the random pool for 2 to 4 players).
 * @returns {object} The chosen map definition.
 */
export function pickMap(settings, rng, playerCount = 8) {
  const wanted = settings && settings.map;
  if (wanted && wanted !== 'random') {
    const found = MAPS.find((map) => map.id === wanted);
    if (found) {
      return found;
    }
  }
  const pool = playerCount <= 4 ? MAPS : MAPS.filter((map) => !map.compact);
  return rng.pick(pool);
}

/**
 * Get the cached collision world for a map (kept outside the game state).
 * @param {object} map - Map definition or map id.
 * @returns {object} The world3d world.
 */
export function getMapWorld(map) {
  const def = typeof map === 'string' ? mapById(map) : map;
  let world = worldCache.get(def.id);
  if (!world) {
    world = createWorld(def.blocks);
    worldCache.set(def.id, world);
  }
  return world;
}

/**
 * Get the cached bot navigation graph for a map (kept outside the
 * state): the walkable-surface graph plus prop shortcuts the static
 * graph cannot know about. Each jump pad gains an edge from its own
 * node to its authored landing point, and each teleporter pair gains
 * edges both ways through the library's travel links, so bot paths
 * really ride the pads and portals instead of only walking.
 * @param {object} map - Map definition or map id.
 * @returns {object} The nav3d graph.
 */
export function getMapNav(map) {
  const def = typeof map === 'string' ? mapById(map) : map;
  const cached = navCache.get(def.id);
  if (cached) {
    return cached;
  }
  const base = getNavGraph(getMapWorld(def), { spacing: 3, maxDrop: 5 });
  const nodes = base.nodes.map((node) => ({ pos: { ...node.pos } }));
  const adjacency = base.adjacency.map((list) => list.map((edge) => ({ ...edge })));

  /**
   * Index of the node at a point, adding an exact node when none is near.
   * @param {object} pos - Feet position {x, y, z}.
   * @returns {number} The node index.
   */
  function nodeAt(pos) {
    let best = -1;
    let bestDistSq = Infinity;
    nodes.forEach((node, index) => {
      const dx = node.pos.x - pos.x;
      const dy = node.pos.y - pos.y;
      const dz = node.pos.z - pos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = index;
      }
    });
    if (best >= 0 && bestDistSq <= 1.1 * 1.1) {
      return best;
    }
    nodes.push({ pos: { x: pos.x, y: pos.y, z: pos.z } });
    adjacency.push([]);
    const added = nodes.length - 1;
    // Tie the exact prop node into the walkable graph with short hops
    // to nearby nodes on roughly the same surface, or it would sit
    // isolated apart from its shortcut edge.
    nodes.forEach((node, index) => {
      if (index === added) return;
      const dx = node.pos.x - pos.x;
      const dy = node.pos.y - pos.y;
      const dz = node.pos.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= 3.6 && Math.abs(dy) <= 1.2) {
        adjacency[index].push({ to: added, cost: dist });
        adjacency[added].push({ to: index, cost: dist });
      }
    });
    return added;
  }

  /**
   * Add a directed shortcut edge between two nodes.
   * @param {number} from - Start node index.
   * @param {number} to - End node index.
   * @param {number} cost - Edge cost.
   * @returns {void}
   */
  function addEdge(from, to, cost) {
    if (from !== to) {
      adjacency[from].push({ to, cost });
    }
  }

  for (const defProp of def.propDefs || []) {
    if (defProp.type === 'jumpPad' && defProp.land) {
      const entry = nodeAt({ x: defProp.x, y: defProp.y, z: defProp.z || 0 });
      const landing = nodeAt(defProp.land);
      addEdge(entry, landing, 1.5);
    }
  }
  const travel = travelLinks(createProps(def.propDefs || [], { dimension: '3d' }));
  for (const link of travel) {
    const from = nodeAt({ x: link.from.x, y: link.from.y, z: link.from.z });
    const to = nodeAt({ x: link.to.x, y: link.to.y, z: link.to.z });
    addEdge(from, to, 1);
  }

  const graph = {
    nodes,
    adjacency,
    spacing: base.spacing,
    maxStep: base.maxStep,
    maxDrop: base.maxDrop,
  };
  navCache.set(def.id, graph);
  return graph;
}

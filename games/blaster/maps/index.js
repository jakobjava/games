import { createWorld } from '../../../src/engine/world3d.js';
import { getNavGraph } from '../../../src/engine/nav3d.js';
import { rooftops } from './rooftops.js';
import { toyFactory } from './toy-factory.js';
import { frostYard } from './frost-yard.js';

/** All playable maps, in lobby order. */
export const MAPS = [rooftops, toyFactory, frostYard];

const worldCache = new Map();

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
 * @returns {object} The chosen map definition.
 */
export function pickMap(settings, rng) {
  const wanted = settings && settings.map;
  if (wanted && wanted !== 'random') {
    const found = MAPS.find((map) => map.id === wanted);
    if (found) {
      return found;
    }
  }
  return rng.pick(MAPS);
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
 * Get the cached bot navigation graph for a map (kept outside the state).
 * @param {object} map - Map definition or map id.
 * @returns {object} The nav3d graph.
 */
export function getMapNav(map) {
  const def = typeof map === 'string' ? mapById(map) : map;
  return getNavGraph(getMapWorld(def), { spacing: 3, maxDrop: 5 });
}

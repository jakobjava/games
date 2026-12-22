// The town: a pure function of a seed and a size, so the host and every
// client build the same one and snapshots only carry what was eaten.
// Ground coordinates are x (right) and y (toward the camera), in meters.
import { createRng } from '../../src/engine/rng.js';
import { sceneryVariantCount } from './variants.js';
import { itemRadius, MENU } from './rules.js';
import { BLOCKS } from './blocks.js';

/** Side length of a block, sidewalk included. */
export const BLOCK = 24;
/** Road width. */
export const ROAD = 8;
/** Beach width around the town. */
export const BEACH = 7;

const cache = new Map();

/**
 * Where a moving item is on its loop: a rounded trip around a rectangle.
 * @param {object} path - x, y (centre), w, h (half sizes), speed, phase, dir.
 * @param {number} time - Seconds.
 * @returns {{x: number, y: number, a: number}} Position and heading.
 */
export function pathPosition(path, time) {
  if (path.w === path.h && path.round) {
    const angle = path.phase * Math.PI * 2 + (time * path.speed * path.dir) / path.w;
    return {
      x: path.x + Math.cos(angle) * path.w,
      y: path.y + Math.sin(angle) * path.h,
      a: Math.atan2(-Math.sin(angle) * path.dir, Math.cos(angle) * path.dir),
    };
  }
  const [w, h] = [path.w * 2, path.h * 2];
  const total = 2 * (w + h);
  let d = (path.phase * total + time * path.speed) % total;
  let place;
  if (d < w) place = [-path.w + d, -path.h, Math.PI / 2];
  else if ((d -= w) < h) place = [path.w, -path.h + d, 0];
  else if ((d -= h) < w) place = [path.w - d, path.h, -Math.PI / 2];
  else place = [-path.w, path.h - (d - w), Math.PI];
  // Driving the other way round is the same loop mirrored.
  const flip = path.dir < 0 ? -1 : 1;
  return { x: path.x + place[0] * flip, y: path.y + place[1], a: place[2] * flip };
}

/**
 * Where an item stands now.
 * @param {object} item - A town item.
 * @param {number} time - Seconds since play started.
 * @returns {{x: number, y: number, a: number}} Position and heading.
 */
export function itemPosition(item, time) {
  return item.path ? pathPosition(item.path, time) : item;
}

/**
 * Pick the block kinds: the plaza sits in the middle, every kind of block
 * appears before one repeats, and neighbors differ where possible.
 * @param {number} size - Blocks per side.
 * @param {object} rng - Seeded random source.
 * @returns {Array<string>} Kind per cell, row by row.
 */
function pickKinds(size, rng) {
  const middle = Math.floor(size / 2) * size + Math.floor(size / 2);
  const pool = Object.keys(BLOCKS).filter((kind) => kind !== 'plaza');
  const kinds = [];
  let bag = [];
  for (let cell = 0; cell < size * size; cell += 1) {
    if (cell === middle) {
      kinds.push('plaza');
      continue;
    }
    if (bag.length === 0) bag = [...pool];
    const near = [kinds[cell - 1], kinds[cell - size]];
    const options = bag.filter((kind) => !near.includes(kind));
    const kind = rng.pick(options.length > 0 ? options : bag);
    bag.splice(bag.indexOf(kind), 1);
    kinds.push(kind);
  }
  return kinds;
}

/**
 * Build the town for a seed (cached; treat the result as read-only).
 * @param {number} seed - Integer seed.
 * @param {number} size - Blocks per side.
 * @returns {{size: number, half: number, edge: number, items: Array<object>,
 *   cells: Array<object>, roads: Array<number>, movers: Array<number>,
 *   grid: Map}} The town. half is the paved half size, edge the island's.
 */
export function buildTown(seed, size) {
  const key = `${seed}:${size}`;
  if (cache.has(key)) return cache.get(key);
  const rng = createRng(`bottomless-${key}`);
  const half = (size * BLOCK + (size + 1) * ROAD) / 2;
  const items = [];
  const cells = [];
  const roads = Array.from({ length: size + 1 }, (_, i) => -half + ROAD / 2 + i * (BLOCK + ROAD));

  // Placing refuses overlaps, so layouts can scatter freely.
  const put = (type, x, y, opts = {}) => {
    const r = itemRadius(type);
    if (!opts.path && !opts.force) {
      for (let i = items.length - 1; i >= 0; i -= 1) {
        const other = items[i];
        if (other.path) continue;
        const gap = (r + other.r) * 0.92;
        if (Math.abs(other.x - x) < gap && Math.abs(other.y - y) < gap
          && Math.hypot(other.x - x, other.y - y) < gap) return false;
      }
    }
    items.push({
      i: items.length,
      type,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      a: opts.a ?? 0,
      r,
      size: MENU[type][0],
      points: MENU[type][1],
      variant: opts.variant ?? rng.int(0, sceneryVariantCount(type) - 1),
      ...(opts.path ? { path: opts.path } : {}),
    });
    return true;
  };

  pickKinds(size, rng).forEach((kind, index) => {
    const cx = roads[index % size] + (BLOCK + ROAD) / 2;
    const cy = roads[Math.floor(index / size)] + (BLOCK + ROAD) / 2;
    cells.push({ kind, x: cx, y: cy });
    BLOCKS[kind].place({
      rng,
      put: (type, x, y, opts = {}) => put(type, cx + x, cy + y, opts.path
        ? { ...opts, path: { ...opts.path, x: cx + (opts.path.x || 0), y: cy + (opts.path.y || 0) } }
        : opts),
    });
  });

  // Street furniture on the sidewalks and corners of every block.
  const rim = BLOCK / 2 - 0.95;
  for (const cell of cells) {
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      put((sx * sy > 0) ? 'trafficLight' : 'lamp', cell.x + sx * rim, cell.y + sy * rim, { a: sx > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
    for (let i = 0; i < 13; i += 1) {
      const along = rng.range(-rim + 1.6, rim - 1.6);
      const [x, y, a] = [
        [along, rim, 0], [along, -rim, Math.PI], [rim, along, Math.PI / 2], [-rim, along, -Math.PI / 2],
      ][i % 4];
      const type = rng.pick(['hydrant', 'mailbox', 'bin', 'bench', 'cone', 'flower', 'flower', 'tulips', 'parcels', 'bin', 'gnome', 'hydrant']);
      put(type, cell.x + x, cell.y + y, { a });
    }
  }

  // Road works: rows of cones, now and then guarding a barrel.
  for (let i = 0; i < size * size; i += 1) {
    const lane = rng.pick(roads);
    const at = rng.range(-half + 4, half - 4);
    const across = rng.next() < 0.5;
    const barrel = i % 5 === 0;
    for (let k = -2; k <= 2; k += 1) {
      const [x, y] = across ? [at + k * 1.15, lane] : [lane, at + k * 1.15];
      put(barrel && k === 0 ? 'barrel' : 'cone', x, y);
    }
  }

  // Beach: parasols, boats on the sand, ducks and flowers.
  const shore = half + BEACH * 0.5;
  for (let i = 0; i < size * 14; i += 1) {
    const along = rng.range(-half, half);
    const off = shore + rng.range(-1.8, 1.8);
    const [x, y] = [[along, off], [along, -off], [off, along], [-off, along]][i % 4];
    const type = rng.pick(['parasol', 'duck', 'cone', 'duck', 'boat', 'flower', 'bench', 'parcels', 'bush']);
    put(type, x, y, { a: rng.range(-0.6, 0.6) });
  }

  // Traffic: cars circle one or more blocks on the right-hand lane.
  const lane = ROAD / 4;
  for (let i = 0; i < Math.round(size * size * 0.9) + 3; i += 1) {
    const [c0, r0] = [rng.int(0, size - 1), rng.int(0, size - 1)];
    const [c1, r1] = [Math.min(size, c0 + rng.int(1, 2)), Math.min(size, r0 + rng.int(1, 2))];
    const dir = i % 2 ? 1 : -1;
    const type = rng.pick(['car', 'car', 'car', 'taxi', 'taxi', 'iceCreamVan', 'bus']);
    const inset = dir > 0 ? -lane : lane;
    put(type, 0, 0, {
      path: {
        x: (roads[c0] + roads[c1]) / 2,
        y: (roads[r0] + roads[r1]) / 2,
        w: (roads[c1] - roads[c0]) / 2 + inset,
        h: (roads[r1] - roads[r0]) / 2 + inset,
        speed: rng.range(3.4, 5.2),
        phase: rng.next(),
        dir,
      },
    });
  }

  const grid = new Map();
  const movers = [];
  for (const item of items) {
    if (item.path) {
      movers.push(item.i);
      continue;
    }
    const cell = gridKey(item.x, item.y);
    if (!grid.has(cell)) grid.set(cell, []);
    grid.get(cell).push(item.i);
  }
  const town = {
    size,
    half,
    edge: half + BEACH,
    items,
    cells,
    roads,
    movers,
    grid,
    barrels: items.filter((item) => item.type === 'barrel').map((item) => item.i),
  };
  if (cache.size >= 6) cache.delete(cache.keys().next().value);
  cache.set(key, town);
  return town;
}

const GRID = 8;

function gridKey(x, y) {
  return Math.floor(x / GRID) * 1000 + Math.floor(y / GRID);
}

/**
 * Indices of all items whose centre may lie within a radius of a point:
 * standing items from the grid plus every moving one.
 * @param {object} town - From buildTown().
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} radius - Search radius in meters.
 * @returns {Array<number>} Item indices (a superset; check the distance).
 */
export function itemsNear(town, x, y, radius) {
  const found = [...town.movers];
  for (let gx = Math.floor((x - radius) / GRID); gx <= Math.floor((x + radius) / GRID); gx += 1) {
    for (let gy = Math.floor((y - radius) / GRID); gy <= Math.floor((y + radius) / GRID); gy += 1) {
      const list = town.grid.get(gx * 1000 + gy);
      if (list) found.push(...list);
    }
  }
  return found;
}

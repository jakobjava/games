export const TILE_SIZE = 52;
export const RING_RADIUS = 5;
export const CENTER_X = 960;
export const CENTER_Y = 540;
export const TILE_COUNT = 91;
export const CRACK_TIME = 1.5;
export const FALL_TIME = 0.6;
export const FIRST_CRACK_TIME = 20;
export const FAST_CRACK_TIME = 60;
export const SUDDEN_DEATH_TIME = 80;
export const ROUND_LIMIT = 120;

const SQRT3 = Math.sqrt(3);

// Axial directions for a pointy-top hex grid.
export const DIRECTIONS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/**
 * Get the world-space center of a tile.
 * @param {number} q - Axial q coordinate.
 * @param {number} r - Axial r coordinate.
 * @returns {{x: number, y: number}} The tile center in logical pixels.
 */
export function tileCenter(q, r) {
  return {
    x: CENTER_X + TILE_SIZE * SQRT3 * (q + r / 2),
    y: CENTER_Y + TILE_SIZE * 1.5 * r,
  };
}

/**
 * Create the island tiles in a fixed row order.
 * @returns {Array<object>} Tiles with q, r, state and timer fields. State is
 *   'i' intact, 'c' cracking, 'f' falling or 'g' gone.
 */
export function createTiles() {
  const tiles = [];
  for (let r = -RING_RADIUS; r <= RING_RADIUS; r += 1) {
    const qMin = Math.max(-RING_RADIUS, -r - RING_RADIUS);
    const qMax = Math.min(RING_RADIUS, -r + RING_RADIUS);
    for (let q = qMin; q <= qMax; q += 1) {
      tiles.push({ q, r, state: 'i', timer: 0 });
    }
  }
  return tiles;
}

/**
 * Convert a world point to the nearest axial hex coordinate (pointy-top).
 * @param {number} x - World x.
 * @param {number} y - World y.
 * @returns {{q: number, r: number}} Rounded axial coordinates.
 */
export function pixelToAxial(x, y) {
  const dx = x - CENTER_X;
  const dy = y - CENTER_Y;
  const qf = (SQRT3 / 3 * dx - dy / 3) / TILE_SIZE;
  const rf = (2 / 3 * dy) / TILE_SIZE;
  const sf = -qf - rf;
  let rq = Math.round(qf);
  let rr = Math.round(rf);
  let rs = Math.round(sf);
  const dq = Math.abs(rq - qf);
  const dr = Math.abs(rr - rf);
  const ds = Math.abs(rs - sf);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  } else {
    rs = -rq - rr;
  }
  return { q: rq === 0 ? 0 : rq, r: rr === 0 ? 0 : rr };
}

/**
 * Find a tile by axial coordinates.
 * @param {Array<object>} tiles - The tiles.
 * @param {number} q - Axial q coordinate.
 * @param {number} r - Axial r coordinate.
 * @returns {?object} The tile, or null when it does not exist.
 */
export function findTile(tiles, q, r) {
  for (const tile of tiles) {
    if (tile.q === q && tile.r === r) {
      return tile;
    }
  }
  return null;
}

/**
 * Test whether a tile still supports a player.
 * @param {?object} tile - The tile, or null.
 * @returns {boolean} True for intact and cracking tiles.
 */
export function isTileGround(tile) {
  return Boolean(tile) && (tile.state === 'i' || tile.state === 'c');
}

/**
 * Get the tile under a world point.
 * @param {Array<object>} tiles - The tiles.
 * @param {number} x - World x.
 * @param {number} y - World y.
 * @returns {?object} The tile under the point, or null outside the island.
 */
export function tileAtPoint(tiles, x, y) {
  const axial = pixelToAxial(x, y);
  return findTile(tiles, axial.q, axial.r);
}

/**
 * Test whether a point is over ground a player can stand on.
 * @param {Array<object>} tiles - The tiles.
 * @param {number} x - World x.
 * @param {number} y - World y.
 * @returns {boolean} True when an intact or cracking tile is under the point.
 */
export function isPointOverGround(tiles, x, y) {
  return isTileGround(tileAtPoint(tiles, x, y));
}

/**
 * Test whether a tile is the center tile.
 * @param {?object} tile - The tile, or null.
 * @returns {boolean} True for the tile at (0, 0).
 */
export function isCenterTile(tile) {
  return Boolean(tile) && tile.q === 0 && tile.r === 0;
}

/**
 * Build a lookup set of ground tile keys.
 * @param {Array<object>} tiles - The tiles.
 * @returns {Set<string>} Keys for tiles that are present (intact or cracking).
 */
function groundKeys(tiles) {
  const keys = new Set();
  for (const tile of tiles) {
    if (tile.state === 'i' || tile.state === 'c') {
      keys.add(`${tile.q},${tile.r}`);
    }
  }
  return keys;
}

/**
 * Test whether a tile touches the void (a neighbor is missing or gone).
 * @param {Array<object>} tiles - The tiles.
 * @param {object} tile - The tile to test.
 * @returns {boolean} True when any neighbor slot has no standing tile.
 */
export function isEdgeTile(tiles, tile) {
  if (!isTileGround(tile)) {
    return false;
  }
  const present = groundKeys(tiles);
  return DIRECTIONS.some((dir) => !present.has(`${tile.q + dir.q},${tile.r + dir.r}`));
}

/**
 * List intact edge tiles that may start cracking, center excluded.
 * @param {Array<object>} tiles - The tiles.
 * @returns {Array<object>} Edge tiles in island order.
 */
export function edgeTiles(tiles) {
  const present = groundKeys(tiles);
  const result = [];
  for (const tile of tiles) {
    if (tile.state !== 'i' || isCenterTile(tile)) {
      continue;
    }
    const touchesVoid = DIRECTIONS.some(
      (dir) => !present.has(`${tile.q + dir.q},${tile.r + dir.r}`),
    );
    if (touchesVoid) {
      result.push(tile);
    }
  }
  return result;
}

/**
 * Start a tile cracking and emit the crack event.
 * @param {object} tile - The tile to crack.
 * @param {object} ctx - The simulation context, for emit.
 * @returns {void}
 */
function crackTile(tile, ctx) {
  tile.state = 'c';
  tile.timer = CRACK_TIME;
  const center = tileCenter(tile.q, tile.r);
  ctx.emit('crack', { q: tile.q, r: tile.r, x: Math.round(center.x), y: Math.round(center.y) });
}

/**
 * Advance tile timers and the crack schedule by one tick.
 * @param {object} state - The game state, with tiles and schedule fields.
 * @param {number} dt - Tick length in seconds.
 * @param {object} ctx - The simulation context, with time, rng and emit.
 * @returns {void}
 */
export function advanceTiles(state, dt, ctx) {
  for (const tile of state.tiles) {
    if (tile.state === 'c') {
      tile.timer -= dt;
      if (tile.timer <= 0) {
        tile.state = 'f';
        tile.timer = FALL_TIME;
        const center = tileCenter(tile.q, tile.r);
        ctx.emit('tileFall', { q: tile.q, r: tile.r, x: Math.round(center.x), y: Math.round(center.y) });
      }
    } else if (tile.state === 'f') {
      tile.timer -= dt;
      if (tile.timer <= 0) {
        tile.state = 'g';
        tile.timer = 0;
      }
    }
  }

  if (ctx.time >= SUDDEN_DEATH_TIME) {
    if (!state.suddenStarted) {
      state.suddenStarted = true;
      ctx.emit('feed', { text: 'Sudden death. The island has had enough.' });
    }
    if (ctx.time >= state.nextSuddenAt) {
      state.nextSuddenAt = ctx.time + 2;
      for (const tile of edgeTiles(state.tiles)) {
        crackTile(tile, ctx);
      }
    }
    return;
  }

  if (ctx.time >= FIRST_CRACK_TIME && ctx.time >= state.nextCrackAt) {
    const interval = ctx.time >= FAST_CRACK_TIME ? 1.5 : 4;
    state.nextCrackAt = ctx.time + interval;
    const edges = edgeTiles(state.tiles);
    if (edges.length > 0) {
      crackTile(ctx.rng.pick(edges), ctx);
    }
  }
}


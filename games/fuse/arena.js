// Hot Fuse arena: a rounded rectangle with round obstacles. Three layouts
// are defined here as plain data shared by the simulation, the bots and
// (later) the renderer and prediction. Obstacle kinds are 'pillar' (solid
// stone), 'pond' (a no-go pool) and 'bush' (a hedge clump); in simulation
// all three are solid circles, the kind only changes the look.

export const CENTER_X = 960;
export const CENTER_Y = 540;
export const ARENA_X = 110;
export const ARENA_Y = 90;
export const ARENA_WIDTH = 1700;
export const ARENA_HEIGHT = 900;
export const ARENA_CORNER = 140;

// The original arena size: layout definitions are written against it and
// scaled into each round's arena.
export const DEFAULT_ARENA = {
  x: ARENA_X, y: ARENA_Y, width: ARENA_WIDTH, height: ARENA_HEIGHT, corner: ARENA_CORNER,
};

/**
 * The arena size for a participant count, centred on the canvas. The
 * floor area per player stays near 245-390k px^2 from 2 to 8 players
 * instead of dropping fourfold on the fixed 1700x900 arena.
 * @param {number} count - The participant count.
 * @returns {object} The arena rectangle {x, y, width, height, corner}.
 */
export function arenaForCount(count) {
  const total = Math.max(1, Math.floor(count) || 1);
  let width = 1920;
  let height = 1020;
  if (total <= 2) {
    width = 1180;
    height = 660;
  } else if (total <= 4) {
    width = 1440;
    height = 780;
  } else if (total <= 6) {
    width = ARENA_WIDTH;
    height = ARENA_HEIGHT;
  }
  return {
    x: CENTER_X - width / 2,
    y: CENTER_Y - height / 2,
    width,
    height,
    corner: ARENA_CORNER,
  };
}

/**
 * Normalise an arena rectangle, falling back to the original size.
 * @param {object} arena - The arena rectangle from state or a view.
 * @returns {object} A complete arena rectangle.
 */
export function arenaOf(arena) {
  if (arena && typeof arena.width === 'number' && arena.width > 0
    && typeof arena.height === 'number' && arena.height > 0
    && typeof arena.x === 'number' && typeof arena.y === 'number') {
    return {
      x: arena.x,
      y: arena.y,
      width: arena.width,
      height: arena.height,
      corner: typeof arena.corner === 'number' ? arena.corner : ARENA_CORNER,
    };
  }
  return DEFAULT_ARENA;
}

const DEFINITIONS = [
  {
    name: 'pillars',
    obstacles: [
      { x: CENTER_X, y: CENTER_Y, r: 54, kind: 'pillar' },
      { x: CENTER_X - 450, y: CENTER_Y - 230, r: 46, kind: 'pillar' },
      { x: CENTER_X + 450, y: CENTER_Y - 230, r: 46, kind: 'pillar' },
      { x: CENTER_X - 450, y: CENTER_Y + 230, r: 46, kind: 'pillar' },
      { x: CENTER_X + 450, y: CENTER_Y + 230, r: 46, kind: 'pillar' },
    ],
  },
  {
    name: 'pond',
    obstacles: [
      { x: CENTER_X, y: CENTER_Y + 60, r: 150, kind: 'pond' },
      { x: CENTER_X - 540, y: CENTER_Y - 260, r: 46, kind: 'pillar' },
      { x: CENTER_X + 540, y: CENTER_Y - 260, r: 46, kind: 'pillar' },
      { x: CENTER_X, y: CENTER_Y - 330, r: 40, kind: 'pillar' },
    ],
  },
  {
    name: 'bush-ring',
    obstacles: [
      ...Array.from({ length: 8 }, (_, index) => {
        const angle = (22.5 + index * 45) * (Math.PI / 180);
        return {
          x: Math.round(CENTER_X + Math.cos(angle) * 270),
          y: Math.round(CENTER_Y + Math.sin(angle) * 270),
          r: 40,
          kind: 'bush',
        };
      }),
      { x: CENTER_X - 620, y: CENTER_Y, r: 46, kind: 'pillar' },
      { x: CENTER_X + 620, y: CENTER_Y, r: 46, kind: 'pillar' },
    ],
  },
];

const scaledCache = new Map();

/**
 * Get a layout definition by index, wrapping to a valid layout. The base
 * layouts are written on the original 1700x900 arena; for another arena
 * size the obstacles are scaled from the centre into it (positions by
 * the width and height ratios, radii by their geometric mean), which is
 * the per-size layout variant every consumer shares.
 * @param {number} index - The layout index from the state or view.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {object} The layout, with a name and its obstacles.
 */
export function getLayout(index, arena) {
  const count = DEFINITIONS.length;
  const wanted = Number.isInteger(index) ? index : 0;
  const base = DEFINITIONS[((wanted % count) + count) % count];
  const rect = arenaOf(arena);
  if (rect.width === ARENA_WIDTH && rect.height === ARENA_HEIGHT) {
    return base;
  }
  const key = `${base.name}:${rect.width}x${rect.height}`;
  const cached = scaledCache.get(key);
  if (cached) {
    return cached;
  }
  const scaleX = rect.width / ARENA_WIDTH;
  const scaleY = rect.height / ARENA_HEIGHT;
  const scaleR = Math.sqrt(scaleX * scaleY);
  const layout = {
    name: base.name,
    obstacles: base.obstacles.map((obstacle) => ({
      x: Math.round(CENTER_X + (obstacle.x - CENTER_X) * scaleX),
      y: Math.round(CENTER_Y + (obstacle.y - CENTER_Y) * scaleY),
      r: Math.round(obstacle.r * scaleR),
      kind: obstacle.kind,
    })),
  };
  scaledCache.set(key, layout);
  return layout;
}

/**
 * List the layouts, for tests and the renderer.
 * @returns {Array<object>} Every layout definition.
 */
export function layouts() {
  return DEFINITIONS;
}

/**
 * Get the obstacles of a layout by index.
 * @param {number} index - The layout index.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {Array<object>} The obstacle circles {x, y, r, kind}.
 */
export function getObstacles(index, arena) {
  return getLayout(index, arena).obstacles;
}

/**
 * Clamp a point to the arena interior for a circle of the given radius:
 * the center stays inside the rounded rectangle shrunk by that radius.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} radius - The moving circle radius.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampToArena(x, y, radius, arena) {
  const rect = arenaOf(arena);
  const left = rect.x + radius;
  const right = rect.x + rect.width - radius;
  const top = rect.y + radius;
  const bottom = rect.y + rect.height - radius;
  const corner = Math.max(0, rect.corner - radius);
  const innerLeft = left + corner;
  const innerRight = right - corner;
  const innerTop = top + corner;
  const innerBottom = bottom - corner;
  const nearX = Math.min(innerRight, Math.max(innerLeft, x));
  const nearY = Math.min(innerBottom, Math.max(innerTop, y));
  const dx = x - nearX;
  const dy = y - nearY;
  const dist = Math.hypot(dx, dy);
  if (dist <= corner || dist === 0) {
    return { x, y };
  }
  return {
    x: nearX + (dx / dist) * corner,
    y: nearY + (dy / dist) * corner,
  };
}

/**
 * Test whether a point is inside an obstacle inflated by a margin.
 * @param {object} obstacle - The obstacle circle {x, y, r}.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} margin - Extra radius beyond the obstacle.
 * @returns {boolean} True when the point is too close to the obstacle.
 */
export function isInsideObstacle(obstacle, x, y, margin = 0) {
  const reach = obstacle.r + margin;
  const dx = x - obstacle.x;
  const dy = y - obstacle.y;
  return dx * dx + dy * dy < reach * reach;
}

/**
 * Push a point out of every obstacle and clamp it into the arena. Used for
 * spawn points and bot destinations, where a point inside a solid circle is
 * corrected radially instead of by sliding.
 * @param {Array<object>} obstacles - The obstacle circles.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} radius - The moving circle radius.
 * @param {number} margin - Extra clearance kept from obstacles.
 * @param {object} [arena] - The arena rectangle (default the original).
 * @returns {{x: number, y: number}} The corrected point.
 */
export function clearPoint(obstacles, x, y, radius, margin = 0, arena) {
  let point = { x, y };
  for (const obstacle of obstacles || []) {
    const reach = obstacle.r + radius + margin;
    let dx = point.x - obstacle.x;
    let dy = point.y - obstacle.y;
    let dist = Math.hypot(dx, dy);
    if (dist >= reach) {
      continue;
    }
    if (dist < 0.001) {
      dx = 0;
      dy = -1;
      dist = 1;
    }
    point = {
      x: obstacle.x + (dx / dist) * reach,
      y: obstacle.y + (dy / dist) * reach,
    };
  }
  return clampToArena(point.x, point.y, radius, arena);
}

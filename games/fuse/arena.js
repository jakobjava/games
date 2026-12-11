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

/**
 * Get a layout definition by index, wrapping to a valid layout.
 * @param {number} index - The layout index from the state or view.
 * @returns {object} The layout, with a name and its obstacles.
 */
export function getLayout(index) {
  const count = DEFINITIONS.length;
  const wanted = Number.isInteger(index) ? index : 0;
  return DEFINITIONS[((wanted % count) + count) % count];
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
 * @returns {Array<object>} The obstacle circles {x, y, r, kind}.
 */
export function getObstacles(index) {
  return getLayout(index).obstacles;
}

/**
 * Clamp a point to the arena interior for a circle of the given radius:
 * the center stays inside the rounded rectangle shrunk by that radius.
 * @param {number} x - The point x.
 * @param {number} y - The point y.
 * @param {number} radius - The moving circle radius.
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampToArena(x, y, radius) {
  const left = ARENA_X + radius;
  const right = ARENA_X + ARENA_WIDTH - radius;
  const top = ARENA_Y + radius;
  const bottom = ARENA_Y + ARENA_HEIGHT - radius;
  const corner = Math.max(0, ARENA_CORNER - radius);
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
 * @returns {{x: number, y: number}} The corrected point.
 */
export function clearPoint(obstacles, x, y, radius, margin = 0) {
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
  return clampToArena(point.x, point.y, radius);
}

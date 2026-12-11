// Pitch geometry, pitch variants (with shared props) and kickoff
// formations for Bean Football. All positions are logical 1920x1080
// coordinates; the pitch is about 1700x900 with rounded corners and
// solid walls, so the ball always bounces back into play.

import { clamp } from '../../src/engine/math.js';

export const CENTER_X = 960;
export const CENTER_Y = 540;
export const PITCH_LEFT = 110;
export const PITCH_RIGHT = 1810;
export const PITCH_TOP = 90;
export const PITCH_BOTTOM = 990;
export const PITCH_WIDTH = PITCH_RIGHT - PITCH_LEFT;
export const PITCH_HEIGHT = PITCH_BOTTOM - PITCH_TOP;
export const CORNER_RADIUS = 70;
export const GOAL_WIDTH = 240;
export const GOAL_TOP = CENTER_Y - GOAL_WIDTH / 2;
export const GOAL_BOTTOM = CENTER_Y + GOAL_WIDTH / 2;
export const GOAL_DEPTH = 64;
export const POST_RADIUS = 11;

/** The four goal posts, as plain points on the goal lines. */
export const POSTS = [
  { x: PITCH_LEFT, y: GOAL_TOP },
  { x: PITCH_LEFT, y: GOAL_BOTTOM },
  { x: PITCH_RIGHT, y: GOAL_TOP },
  { x: PITCH_RIGHT, y: GOAL_BOTTOM },
];

/** Pitch ids in menu order (the lobby setting offers these plus Random). */
export const PITCH_IDS = ['classic', 'bumper', 'ice'];

// Kickoff formations for a team defending the left (west) goal and
// attacking east, by team size. The east team mirrors these points.
const FORMATIONS = {
  1: {
    roles: ['forward'],
    points: [[875, 540]],
  },
  2: {
    roles: ['forward', 'defender'],
    points: [[835, 540], [410, 540]],
  },
  3: {
    roles: ['forward', 'support', 'keeper'],
    points: [[835, 540], [610, 430], [310, 540]],
  },
  4: {
    roles: ['forward', 'support', 'defender', 'keeper'],
    points: [[835, 475], [635, 615], [425, 430], [280, 540]],
  },
  5: {
    roles: ['forward', 'support', 'support', 'defender', 'keeper'],
    points: [[850, 540], [665, 405], [665, 675], [410, 540], [280, 540]],
  },
  6: {
    roles: ['forward', 'forward', 'support', 'support', 'defender', 'keeper'],
    points: [[855, 455], [855, 625], [655, 400], [655, 680], [430, 540], [280, 540]],
  },
  7: {
    roles: ['forward', 'forward', 'support', 'support', 'support', 'defender', 'keeper'],
    points: [[860, 455], [860, 625], [680, 540], [600, 380], [600, 700], [400, 540], [280, 540]],
  },
  8: {
    roles: ['forward', 'forward', 'support', 'support', 'support', 'defender', 'defender', 'keeper'],
    points: [[870, 430], [870, 650], [700, 540], [620, 355], [620, 725], [450, 440], [450, 640], [280, 540]],
  },
};

/**
 * Pick the pitch for this match from the lobby setting.
 * @param {string} setting - The `pitch` setting value (may be missing).
 * @param {object} rng - The seeded simulation rng.
 * @returns {string} One of 'classic', 'bumper' or 'ice'.
 */
export function pickPitch(setting, rng) {
  if (PITCH_IDS.includes(setting)) {
    return setting;
  }
  return rng.pick(PITCH_IDS);
}

/**
 * Build one pitch variant: its id, display name and shared-props map data.
 * @param {string} id - 'classic', 'bumper' or 'ice'.
 * @returns {{id: string, name: string, propDefs: Array<object>}} The pitch.
 */
export function buildPitch(id) {
  if (id === 'bumper') {
    const propDefs = [];
    for (const x of [260, 1660]) {
      for (const y of [230, 850]) {
        propDefs.push({ type: 'bumper', x, y, r: 56, minExit: 480 });
      }
    }
    propDefs.push({ type: 'bumper', x: CENTER_X, y: 305, r: 56, minExit: 480 });
    propDefs.push({ type: 'bumper', x: CENTER_X, y: 775, r: 56, minExit: 480 });
    for (const [x, y, angle] of [
      [430, 168, 0],
      [1490, 168, Math.PI],
      [430, 912, 0],
      [1490, 912, Math.PI],
    ]) {
      propDefs.push({
        type: 'boost', x, y, angle, w: 280, h: 86, accel: 1300, maxSpeed: 720,
      });
    }
    return { id: 'bumper', name: 'Bumper Park', propDefs };
  }
  if (id === 'ice') {
    return {
      id: 'ice',
      name: 'Ice Rink',
      propDefs: [{
        type: 'ice', x: CENTER_X, y: CENTER_Y, w: PITCH_WIDTH, h: PITCH_HEIGHT,
      }],
    };
  }
  return { id: 'classic', name: 'Classic', propDefs: [] };
}

/**
 * The kickoff spot for one team member.
 * @param {number} teamSize - How many players the team has.
 * @param {number} memberIndex - This player's index inside the team.
 * @param {number} attackDir - +1 when attacking east, -1 when attacking west.
 * @returns {{x: number, y: number, role: string}} The home point and role.
 */
export function formationFor(teamSize, memberIndex, attackDir) {
  const size = clamp(Math.round(teamSize) || 1, 1, 8);
  const template = FORMATIONS[size];
  const point = template.points[memberIndex]
    || template.points[template.points.length - 1];
  return {
    x: attackDir > 0 ? point[0] : CENTER_X * 2 - point[0],
    y: point[1],
    role: template.roles[memberIndex] || 'support',
  };
}

/**
 * The goal a side defends or attacks, as a centre point.
 * @param {string} side - 'left' or 'right'.
 * @returns {{x: number, y: number}} The goal-mouth centre.
 */
export function goalPointForSide(side) {
  return { x: side === 'left' ? PITCH_LEFT : PITCH_RIGHT, y: CENTER_Y };
}

/**
 * The inside bounds of a goal net.
 * @param {string} side - 'left' or 'right'.
 * @returns {{minX: number, maxX: number, minY: number, maxY: number}} The net box.
 */
export function netBoundsForSide(side) {
  if (side === 'left') {
    return {
      minX: PITCH_LEFT - GOAL_DEPTH,
      maxX: PITCH_LEFT,
      minY: GOAL_TOP,
      maxY: GOAL_BOTTOM,
    };
  }
  return {
    minX: PITCH_RIGHT,
    maxX: PITCH_RIGHT + GOAL_DEPTH,
    minY: GOAL_TOP,
    maxY: GOAL_BOTTOM,
  };
}

/**
 * Pull an entity inside the rounded pitch corners (position only adds the
 * corner arc; callers keep their own velocity handling).
 * @param {object} entity - The entity to move, with x and y.
 * @param {number} radius - The entity radius.
 * @returns {void}
 */
export function applyRoundedCorners(entity, radius) {
  const reach = Math.max(0, CORNER_RADIUS - radius);
  const corners = [
    { cx: PITCH_LEFT + CORNER_RADIUS, cy: PITCH_TOP + CORNER_RADIUS, dx: -1, dy: -1 },
    { cx: PITCH_RIGHT - CORNER_RADIUS, cy: PITCH_TOP + CORNER_RADIUS, dx: 1, dy: -1 },
    { cx: PITCH_LEFT + CORNER_RADIUS, cy: PITCH_BOTTOM - CORNER_RADIUS, dx: -1, dy: 1 },
    { cx: PITCH_RIGHT - CORNER_RADIUS, cy: PITCH_BOTTOM - CORNER_RADIUS, dx: 1, dy: 1 },
  ];
  for (const corner of corners) {
    const inSquareX = corner.dx < 0 ? entity.x < corner.cx : entity.x > corner.cx;
    const inSquareY = corner.dy < 0 ? entity.y < corner.cy : entity.y > corner.cy;
    if (!inSquareX || !inSquareY) {
      continue;
    }
    const offsetX = entity.x - corner.cx;
    const offsetY = entity.y - corner.cy;
    const length = Math.hypot(offsetX, offsetY);
    if (length > reach && length > 0.001) {
      entity.x = corner.cx + (offsetX / length) * reach;
      entity.y = corner.cy + (offsetY / length) * reach;
    }
  }
}

/**
 * Clamp a circle centre inside the pitch rectangle and its rounded corners.
 * @param {object} entity - The entity to move, with x and y.
 * @param {number} radius - The entity radius.
 * @returns {void}
 */
export function clampToPitch(entity, radius) {
  entity.x = clamp(entity.x, PITCH_LEFT + radius, PITCH_RIGHT - radius);
  entity.y = clamp(entity.y, PITCH_TOP + radius, PITCH_BOTTOM - radius);
  applyRoundedCorners(entity, radius);
}

/**
 * Clamp a point inside the pitch with a margin, returning a fresh point.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [margin=0] - Inset from the pitch walls.
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampPointToPitch(x, y, margin = 0) {
  return {
    x: clamp(x, PITCH_LEFT + margin, PITCH_RIGHT - margin),
    y: clamp(y, PITCH_TOP + margin, PITCH_BOTTOM - margin),
  };
}

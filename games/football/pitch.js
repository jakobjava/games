// Pitch geometry, pitch variants (with shared props) and kickoff
// formations for Bean Football. The pitch grows with the team size
// (compact for 1-2 a side, medium for 3 a side, large for 4 a side), so
// the area per player stays near 276-308k px^2; every size is centred
// on the canvas with rounded corners and solid walls, so the ball
// always bounces back into play. The geometry for the round lives in
// the state as plain data and is threaded through the simulation; the
// original 1700x900 pitch remains the default for callers (and tests)
// that do not carry a geometry.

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

/**
 * Build one pitch geometry object (plain data, safe to keep in state).
 * @param {string} tier - 'compact', 'medium' or 'large'.
 * @param {number} width - The pitch width.
 * @param {number} height - The pitch height.
 * @param {number} goalWidth - The goal mouth width.
 * @param {number} goalDepth - How deep the nets are.
 * @param {number} cornerRadius - The rounded corner radius.
 * @returns {object} The geometry, centred on the canvas centre.
 */
function makeGeometry(tier, width, height, goalWidth, goalDepth, cornerRadius) {
  const left = CENTER_X - width / 2;
  const right = CENTER_X + width / 2;
  const top = CENTER_Y - height / 2;
  const bottom = CENTER_Y + height / 2;
  const goalTop = CENTER_Y - goalWidth / 2;
  const goalBottom = CENTER_Y + goalWidth / 2;
  return {
    tier,
    width,
    height,
    left,
    right,
    top,
    bottom,
    goalWidth,
    goalTop,
    goalBottom,
    goalDepth,
    cornerRadius,
    posts: [
      { x: left, y: goalTop },
      { x: left, y: goalBottom },
      { x: right, y: goalTop },
      { x: right, y: goalBottom },
    ],
  };
}

/** The original 1700x900 geometry, used when a caller carries none. */
export const DEFAULT_PITCH_GEOM = makeGeometry('classic', PITCH_WIDTH, PITCH_HEIGHT, GOAL_WIDTH, GOAL_DEPTH, CORNER_RADIUS);

/**
 * The pitch geometry for a team size: 1-2 a side play on a compact
 * 1420x780 pitch (goals 210 wide), 3 a side on a medium 1760x940 pitch
 * (goals 262 wide) and 4 a side on a large 2200x1120 pitch (goals 312
 * wide). Bigger goals on bigger pitches keep scoring alive.
 * @param {number} teamSize - Players per team.
 * @returns {object} The pitch geometry for the round.
 */
export function pitchGeometryForTeamSize(teamSize) {
  const size = Math.max(1, Math.round(teamSize) || 1);
  if (size <= 2) {
    return makeGeometry('compact', 1420, 780, 210, 56, 62);
  }
  if (size === 3) {
    return makeGeometry('medium', 1760, 940, 262, 66, 74);
  }
  return makeGeometry('large', 2200, 1120, 312, 74, 84);
}

/**
 * Normalise a geometry from state or a view, falling back to the
 * original pitch when none is carried.
 * @param {object} geom - The geometry to check.
 * @returns {object} A usable geometry.
 */
export function pitchGeomOf(geom) {
  if (geom && typeof geom.width === 'number' && geom.width > 0
    && typeof geom.height === 'number' && geom.height > 0
    && typeof geom.left === 'number' && typeof geom.right === 'number'
    && typeof geom.top === 'number' && typeof geom.bottom === 'number'
    && typeof geom.goalTop === 'number' && typeof geom.goalBottom === 'number') {
    if (Array.isArray(geom.posts)) {
      return geom;
    }
    // Views omit the posts to stay in the snapshot budget; they are
    // derived from the goal lines here.
    return {
      ...geom,
      posts: [
        { x: geom.left, y: geom.goalTop },
        { x: geom.left, y: geom.goalBottom },
        { x: geom.right, y: geom.goalTop },
        { x: geom.right, y: geom.goalBottom },
      ],
    };
  }
  return DEFAULT_PITCH_GEOM;
}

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
 * Prop spots are written on the original pitch and scaled from the
 * centre into the round's geometry, so bumpers and boost strips keep
 * their relative places at every size.
 * @param {string} id - 'classic', 'bumper' or 'ice'.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {{id: string, name: string, propDefs: Array<object>}} The pitch.
 */
export function buildPitch(id, geom) {
  const g = pitchGeomOf(geom);
  const scaleX = g.width / PITCH_WIDTH;
  const scaleY = g.height / PITCH_HEIGHT;
  const scaleR = Math.sqrt(scaleX * scaleY);
  const scaledX = (x) => CENTER_X + (x - CENTER_X) * scaleX;
  const scaledY = (y) => CENTER_Y + (y - CENTER_Y) * scaleY;
  if (id === 'bumper') {
    const propDefs = [];
    for (const x of [260, 1660]) {
      for (const y of [230, 850]) {
        propDefs.push({
          type: 'bumper', x: scaledX(x), y: scaledY(y), r: 56 * scaleR, minExit: 480,
        });
      }
    }
    propDefs.push({
      type: 'bumper', x: CENTER_X, y: scaledY(305), r: 56 * scaleR, minExit: 480,
    });
    propDefs.push({
      type: 'bumper', x: CENTER_X, y: scaledY(775), r: 56 * scaleR, minExit: 480,
    });
    for (const [x, y, angle] of [
      [430, 168, 0],
      [1490, 168, Math.PI],
      [430, 912, 0],
      [1490, 912, Math.PI],
    ]) {
      propDefs.push({
        type: 'boost',
        x: scaledX(x),
        y: scaledY(y),
        angle,
        w: 280 * scaleX,
        h: 86 * scaleY,
        accel: 1300,
        maxSpeed: 720,
      });
    }
    return { id: 'bumper', name: 'Bumper Park', propDefs };
  }
  if (id === 'ice') {
    return {
      id: 'ice',
      name: 'Ice Rink',
      propDefs: [{
        type: 'ice', x: CENTER_X, y: CENTER_Y, w: g.width, h: g.height,
      }],
    };
  }
  return { id: 'classic', name: 'Classic', propDefs: [] };
}

/**
 * The kickoff spot for one team member, scaled from the original pitch
 * into the round's geometry around the centre.
 * @param {number} teamSize - How many players the team has.
 * @param {number} memberIndex - This player's index inside the team.
 * @param {number} attackDir - +1 when attacking east, -1 when attacking west.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {{x: number, y: number, role: string}} The home point and role.
 */
export function formationFor(teamSize, memberIndex, attackDir, geom) {
  const g = pitchGeomOf(geom);
  const size = clamp(Math.round(teamSize) || 1, 1, 8);
  const template = FORMATIONS[size];
  const point = template.points[memberIndex]
    || template.points[template.points.length - 1];
  const scaledX = CENTER_X + (point[0] - CENTER_X) * (g.width / PITCH_WIDTH);
  return {
    x: attackDir > 0 ? scaledX : CENTER_X * 2 - scaledX,
    y: CENTER_Y + (point[1] - CENTER_Y) * (g.height / PITCH_HEIGHT),
    role: template.roles[memberIndex] || 'support',
  };
}

/**
 * The goal a side defends or attacks, as a centre point.
 * @param {string} side - 'left' or 'right'.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {{x: number, y: number}} The goal-mouth centre.
 */
export function goalPointForSide(side, geom) {
  const g = pitchGeomOf(geom);
  return { x: side === 'left' ? g.left : g.right, y: CENTER_Y };
}

/**
 * The inside bounds of a goal net.
 * @param {string} side - 'left' or 'right'.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {{minX: number, maxX: number, minY: number, maxY: number}} The net box.
 */
export function netBoundsForSide(side, geom) {
  const g = pitchGeomOf(geom);
  if (side === 'left') {
    return {
      minX: g.left - g.goalDepth,
      maxX: g.left,
      minY: g.goalTop,
      maxY: g.goalBottom,
    };
  }
  return {
    minX: g.right,
    maxX: g.right + g.goalDepth,
    minY: g.goalTop,
    maxY: g.goalBottom,
  };
}

/**
 * Pull an entity inside the rounded pitch corners (position only adds the
 * corner arc; callers keep their own velocity handling).
 * @param {object} entity - The entity to move, with x and y.
 * @param {number} radius - The entity radius.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {void}
 */
export function applyRoundedCorners(entity, radius, geom) {
  const g = pitchGeomOf(geom);
  const reach = Math.max(0, g.cornerRadius - radius);
  const corners = [
    { cx: g.left + g.cornerRadius, cy: g.top + g.cornerRadius, dx: -1, dy: -1 },
    { cx: g.right - g.cornerRadius, cy: g.top + g.cornerRadius, dx: 1, dy: -1 },
    { cx: g.left + g.cornerRadius, cy: g.bottom - g.cornerRadius, dx: -1, dy: 1 },
    { cx: g.right - g.cornerRadius, cy: g.bottom - g.cornerRadius, dx: 1, dy: 1 },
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
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {void}
 */
export function clampToPitch(entity, radius, geom) {
  const g = pitchGeomOf(geom);
  entity.x = clamp(entity.x, g.left + radius, g.right - radius);
  entity.y = clamp(entity.y, g.top + radius, g.bottom - radius);
  applyRoundedCorners(entity, radius, g);
}

/**
 * Clamp a point inside the pitch with a margin, returning a fresh point.
 * @param {number} x - Point x.
 * @param {number} y - Point y.
 * @param {number} [margin=0] - Inset from the pitch walls.
 * @param {object} [geom] - The pitch geometry (default the original).
 * @returns {{x: number, y: number}} The clamped point.
 */
export function clampPointToPitch(x, y, margin = 0, geom) {
  const g = pitchGeomOf(geom);
  return {
    x: clamp(x, g.left + margin, g.right - margin),
    y: clamp(y, g.top + margin, g.bottom - margin),
  };
}

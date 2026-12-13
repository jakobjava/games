// Hole geometry for Chaos Golf: shapes, prepared walls and zones,
// surfaces, and the pure time-based positions of windmills and movers.
// The stepping code in physics.js builds on these helpers.

import { pointInPolygon } from '../../src/engine/collide.js';

export const BALL_RADIUS = 12;
export const CUP_RADIUS = 20;
// A ball rolling over the cup at or below SINK_SPEED drops in. Between
// SINK_SPEED and LIP_SPEED it rattles over the top and keeps rolling;
// only clearly too fast (above LIP_SPEED) does it lip out and deflect.
export const SINK_SPEED = 260;
export const LIP_SPEED = 360;
export const REST_SPEED = 6;
export const MAX_PULL = 300;
// Full power rolls about 2.6k px on grass before stopping, comfortably
// across a whole hole, instead of dying just short of the far rooms.
export const MAX_SPEED = 1700;

// Linear rolling friction in px/s^2: grass rolls a long way, sand stops a
// ball quickly and ice barely slows it down at all.
export const SURFACE_FRICTION = { grass: 560, sand: 1700, ice: 85 };

// Centre distance between neighbouring tee balls: three ball diameters of
// clear gap between ball edges, so nobody starts on top of a rival.
export const TEE_SPACING = 96;

// From this many players the tee spreads into two columns (see
// teePositions) instead of one long row.
export const WIDE_TEE_MIN_PLAYERS = 5;

const WALL_RESTITUTION = 0.75;

const preparedCache = new Map();

/**
 * The direction along the tee row for a hole: the hole's `teeDir` when it
 * has one, otherwise across the tee-to-cup line.
 * @param {object} hole - The hole definition.
 * @returns {{x: number, y: number}} The unit direction along the row.
 */
export function teeDirection(hole) {
  let dx = hole && hole.teeDir ? hole.teeDir.x : 0;
  let dy = hole && hole.teeDir ? hole.teeDir.y : 0;
  if (!dx && !dy && hole && hole.tee && hole.cup) {
    const toCupX = hole.cup.x - hole.tee.x;
    const toCupY = hole.cup.y - hole.tee.y;
    dx = -toCupY;
    dy = toCupX;
  }
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * The starting positions for a hole's balls. Up to four balls stand in
 * one centred row along the tee direction, TEE_SPACING apart. With five
 * or more, the tee widens into two columns TEE_SPACING apart (one toward
 * the cup side, one back), each column centred on the tee: eight balls
 * then span 288 px along the row instead of 672, so the end balls are
 * no longer squeezed against the bay walls, while neighbours stay at
 * least TEE_SPACING apart.
 * @param {object} hole - The hole definition.
 * @param {number} count - The number of balls.
 * @returns {Array<{x: number, y: number}>} The tee positions, in ball order.
 */
export function teePositions(hole, count) {
  const total = Math.max(1, Math.floor(count) || 1);
  const dir = teeDirection(hole);
  const positions = [];
  const addBall = (along, perp, perpDir) => {
    positions.push({
      x: hole.tee.x + dir.x * along + perpDir.x * perp,
      y: hole.tee.y + dir.y * along + perpDir.y * perp,
    });
  };
  if (total < WIDE_TEE_MIN_PLAYERS) {
    for (let index = 0; index < total; index += 1) {
      addBall((index - (total - 1) / 2) * TEE_SPACING, 0, dir);
    }
    return positions;
  }
  // The cross direction, pointing roughly toward the cup.
  let perpDir = { x: -dir.y, y: dir.x };
  if (hole.cup && hole.tee) {
    const toCupX = hole.cup.x - hole.tee.x;
    const toCupY = hole.cup.y - hole.tee.y;
    if (perpDir.x * toCupX + perpDir.y * toCupY < 0) {
      perpDir = { x: -perpDir.x, y: -perpDir.y };
    }
  }
  const firstCount = Math.ceil(total / 2);
  const secondCount = total - firstCount;
  for (let index = 0; index < firstCount; index += 1) {
    addBall((index - (firstCount - 1) / 2) * TEE_SPACING, -TEE_SPACING / 2, perpDir);
  }
  for (let index = 0; index < secondCount; index += 1) {
    addBall((index - (secondCount - 1) / 2) * TEE_SPACING, TEE_SPACING / 2, perpDir);
  }
  return positions;
}

/**
 * Test whether a point lies inside a hole shape.
 * @param {{x: number, y: number}} point - The point to test.
 * @param {object|Array} shape - Rect, circle or polygon shape.
 * @returns {boolean} True when the point is inside or on the shape.
 */
export function pointInShape(point, shape) {
  if (!shape) return false;
  if (Array.isArray(shape)) return pointInPolygon(point, shape);
  if (shape.kind === 'rect') {
    return point.x >= shape.x && point.x <= shape.x + shape.w
      && point.y >= shape.y && point.y <= shape.y + shape.h;
  }
  if (shape.kind === 'circle') {
    const dx = point.x - shape.x;
    const dy = point.y - shape.y;
    return dx * dx + dy * dy <= shape.r * shape.r;
  }
  if (shape.kind === 'polygon') return pointInPolygon(point, shape.points);
  if (shape.points) return pointInPolygon(point, shape.points);
  return false;
}

/**
 * Work out the shape carried by a zone element.
 * @param {object} element - The hole element.
 * @returns {?object} The shape, or null when the element has none.
 */
function shapeOf(element) {
  if (element.shape) return element.shape;
  if (element.points) return { kind: 'polygon', points: element.points };
  if (element.w !== undefined) {
    return { kind: 'rect', x: element.x, y: element.y, w: element.w, h: element.h };
  }
  if (element.r !== undefined && element.x !== undefined) {
    return { kind: 'circle', x: element.x, y: element.y, r: element.r };
  }
  return null;
}

/**
 * Expand an arc wall into short straight segments.
 * @param {object} arc - Center, radius and angle range of the arc.
 * @param {Array} segments - The segment list to append to.
 * @returns {void}
 */
function addArcSegments(arc, segments) {
  const sweep = arc.end - arc.start;
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
  let previous = null;
  for (let i = 0; i <= count; i += 1) {
    const angle = arc.start + (sweep * i) / count;
    const point = {
      x: arc.x + arc.r * Math.cos(angle),
      y: arc.y + arc.r * Math.sin(angle),
    };
    if (previous) {
      segments.push({ a: previous, b: point, kind: 'wall', restitution: WALL_RESTITUTION });
    }
    previous = point;
  }
}

/**
 * Build (and cache) the lookup structures for a hole.
 * @param {object} hole - The hole definition.
 * @returns {object} The prepared hole: segments, zones and obstacles.
 */
export function prepareHole(hole) {
  if (!hole) {
    return {
      segments: [], windmills: [], bumpers: [], movers: [], teleporters: [],
      waters: [], sands: [], ices: [], slopes: [], conveyors: [],
    };
  }
  const cached = preparedCache.get(hole);
  if (cached) return cached;

  const prep = {
    segments: [], windmills: [], bumpers: [], movers: [], teleporters: [],
    waters: [], sands: [], ices: [], slopes: [], conveyors: [],
  };

  if (hole.outline && hole.outline.length > 1) {
    for (let i = 0; i < hole.outline.length; i += 1) {
      const a = hole.outline[i];
      const b = hole.outline[(i + 1) % hole.outline.length];
      prep.segments.push({ a, b, kind: 'outline', restitution: WALL_RESTITUTION });
    }
  }

  for (const element of hole.elements || []) {
    if (element.type === 'wall' && element.arc) {
      addArcSegments(element.arc, prep.segments);
    } else if (element.type === 'arc') {
      addArcSegments(element.arc || element, prep.segments);
    } else if (element.type === 'wall' && element.a && element.b) {
      prep.segments.push({ a: element.a, b: element.b, kind: 'wall', restitution: WALL_RESTITUTION });
    } else if (element.type === 'bumper') {
      prep.bumpers.push({ x: element.x, y: element.y, r: element.r || 28 });
    } else if (element.type === 'windmill') {
      prep.windmills.push(element);
    } else if (element.type === 'mover') {
      prep.movers.push(element);
    } else if (element.type === 'teleporter' && element.a && element.b) {
      const index = prep.teleporters.length;
      prep.teleporters.push({
        x: element.a.x, y: element.a.y, r: element.a.r || 32,
        angle: element.a.angle || 0, other: index + 1,
      });
      prep.teleporters.push({
        x: element.b.x, y: element.b.y, r: element.b.r || 32,
        angle: element.b.angle || 0, other: index,
      });
    } else if (element.type === 'slope' || element.type === 'conveyor') {
      const strength = element.strength || 0;
      let ax = Math.cos(element.angle || 0) * strength;
      let ay = Math.sin(element.angle || 0) * strength;
      if (element.dx !== undefined || element.dy !== undefined) {
        ax = element.dx || 0;
        ay = element.dy || 0;
      }
      const entry = { shape: shapeOf(element), ax, ay, mag: Math.hypot(ax, ay) };
      if (element.type === 'slope') prep.slopes.push(entry);
      else prep.conveyors.push(entry);
    } else if (element.type === 'water') {
      prep.waters.push(shapeOf(element));
    } else if (element.type === 'sand') {
      prep.sands.push(shapeOf(element));
    } else if (element.type === 'ice') {
      prep.ices.push(shapeOf(element));
    }
  }

  preparedCache.set(hole, prep);
  return prep;
}

/**
 * Check whether any shape in a list contains the point.
 * @param {Array} shapes - The shapes to test.
 * @param {{x: number, y: number}} point - The point to test.
 * @returns {boolean} True when the point is inside one of the shapes.
 */
export function inAnyShape(shapes, point) {
  for (const shape of shapes) {
    if (shape && pointInShape(point, shape)) return true;
  }
  return false;
}

/**
 * Describe the surface and forces at a point of a prepared hole.
 * @param {object} prep - The prepared hole.
 * @param {{x: number, y: number}} point - The point to describe.
 * @returns {object} Surface name, friction, summed acceleration and water flag.
 */
export function surfaceFromPrep(prep, point) {
  let surface = 'grass';
  let friction = SURFACE_FRICTION.grass;
  if (inAnyShape(prep.sands, point)) {
    surface = 'sand';
    friction = SURFACE_FRICTION.sand;
  } else if (inAnyShape(prep.ices, point)) {
    surface = 'ice';
    friction = SURFACE_FRICTION.ice;
  }
  let ax = 0;
  let ay = 0;
  for (const zone of prep.slopes) {
    if (zone.shape && pointInShape(point, zone.shape)) { ax += zone.ax; ay += zone.ay; }
  }
  for (const zone of prep.conveyors) {
    if (zone.shape && pointInShape(point, zone.shape)) { ax += zone.ax; ay += zone.ay; }
  }
  return {
    surface,
    friction,
    accel: { x: ax, y: ay },
    accelMag: Math.hypot(ax, ay),
    water: inAnyShape(prep.waters, point),
  };
}

/**
 * Describe the surface and forces at a point of a hole.
 * @param {object} hole - The hole definition.
 * @param {{x: number, y: number}} point - The point to describe.
 * @returns {object} Surface name, friction, summed acceleration and water flag.
 */
export function surfaceAt(hole, point) {
  return surfaceFromPrep(prepareHole(hole), point);
}

/**
 * The angle of a windmill at a given time.
 * @param {object} windmill - The windmill element.
 * @param {number} time - Seconds since the round started.
 * @returns {number} The angle of the first arm in radians.
 */
/**
 * The angle of a windmill's first arm at a given time. Pure function of
 * time, shared by the simulation, the snapshot and the renderer.
 * @param {object} windmill - The windmill element.
 * @param {number} time - Seconds since the round started.
 * @returns {number} The angle of the first arm in radians.
 */
export function windmillAngle(windmill, time) {
  const direction = windmill.direction === undefined ? 1 : windmill.direction;
  const period = windmill.period || 4;
  return (windmill.phase || 0) + (direction * Math.PI * 2 * time) / period;
}

/**
 * The segments of one windmill at a given time.
 * @param {object} windmill - The windmill element.
 * @param {number} time - Seconds since the round started.
 * @param {number} [angleOverride] - Base arm angle from a snapshot; when
 *   given it wins over the angle computed from time (clients draw the
 *   snapshot's angle so every machine sees the same blade).
 * @returns {Array} One segment per arm, with the spin for surface velocity.
 */
export function windmillSegmentsAt(windmill, time, angleOverride) {
  const arms = windmill.arms || 4;
  const base = Number.isFinite(angleOverride)
    ? angleOverride
    : windmillAngle(windmill, time);
  const period = windmill.period || 4;
  const direction = windmill.direction === undefined ? 1 : windmill.direction;
  const omega = (direction * Math.PI * 2) / period;
  const segments = [];
  for (let i = 0; i < arms; i += 1) {
    const angle = base + (i * Math.PI * 2) / arms;
    segments.push({
      a: { x: windmill.x, y: windmill.y },
      b: {
        x: windmill.x + windmill.length * Math.cos(angle),
        y: windmill.y + windmill.length * Math.sin(angle),
      },
      kind: 'windmill',
      restitution: 1,
      cx: windmill.x,
      cy: windmill.y,
      omega,
    });
  }
  return segments;
}

/**
 * The center of a mover block at a given time (a pure function of time).
 * @param {object} mover - The mover element.
 * @param {number} time - Seconds since the round started.
 * @returns {{x: number, y: number}} The center at that time.
 */
export function moverCenterAt(mover, time) {
  const period = mover.period || 4;
  let u = time / period + (mover.phase || 0);
  u -= Math.floor(u);
  const tri = u < 0.5 ? u * 2 : 2 - u * 2;
  return {
    x: mover.from.x + (mover.to.x - mover.from.x) * tri,
    y: mover.from.y + (mover.to.y - mover.from.y) * tri,
  };
}

/**
 * The velocity of a mover block at a given time.
 * @param {object} mover - The mover element.
 * @param {number} time - Seconds since the round started.
 * @returns {{x: number, y: number}} The velocity at that time.
 */
export function moverVelocityAt(mover, time) {
  const period = mover.period || 4;
  let u = time / period + (mover.phase || 0);
  u -= Math.floor(u);
  const sign = u < 0.5 ? 1 : -1;
  return {
    x: ((mover.to.x - mover.from.x) / (period / 2)) * sign,
    y: ((mover.to.y - mover.from.y) / (period / 2)) * sign,
  };
}

/**
 * All wall segments of a hole at a given time, moving ones included.
 * @param {object} hole - The hole definition.
 * @param {number} time - Seconds since the round started.
 * @returns {Array} Segments with a and b points and a restitution value.
 */
export function wallSegmentsAt(hole, time) {
  const prep = prepareHole(hole);
  const segments = prep.segments.slice();
  for (const windmill of prep.windmills) {
    segments.push(...windmillSegmentsAt(windmill, time));
  }
  return segments;
}

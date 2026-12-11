import { clamp, wrapAngle } from '../../src/engine/math.js';
import { circleRect } from '../../src/engine/collide.js';

export const TANK_RADIUS = 26;
export const TANK_SPEED = 270;
export const ACCELERATION = 1900;
export const STOP_ACCELERATION = 1600;
export const HULL_TURN_RATE = 6;
export const TURRET_TURN_RATE = 10;

/**
 * Rotate an angle toward a target by at most maxStep.
 * @param {number} angle - Current angle in radians.
 * @param {number} target - Target angle in radians.
 * @param {number} maxStep - Maximum turn this tick in radians.
 * @returns {number} The new angle wrapped to (-PI, PI].
 */
export function turnToward(angle, target, maxStep) {
  const delta = wrapAngle(target - angle);
  const step = clamp(delta, -maxStep, maxStep);
  return wrapAngle(angle + step);
}

/**
 * Push a tank-like object out of wall rectangles and cancel velocity
 * pointing into a contacted wall, so it slides along the wall instead.
 * @param {object} tank - The tank-like object to mutate (x, y, vx, vy).
 * @param {Array<object>} walls - Wall rectangles {x, y, w, h}.
 * @returns {void}
 */
export function resolveTankWalls(tank, walls) {
  if (!tank || !walls) {
    return;
  }
  for (let pass = 0; pass < 2; pass += 1) {
    for (const wall of walls) {
      const contact = circleRect(tank, TANK_RADIUS, wall);
      if (!contact || contact.depth <= 0) {
        continue;
      }
      tank.x += contact.nx * contact.depth;
      tank.y += contact.ny * contact.depth;
      const intoWall = tank.vx * contact.nx + tank.vy * contact.ny;
      if (intoWall < 0) {
        tank.vx -= intoWall * contact.nx;
        tank.vy -= intoWall * contact.ny;
      }
    }
  }
}

/**
 * Apply one tick of driving to a tank-like object.
 *
 * Shared by the host step and by client-side predictSelf so prediction
 * matches the host. The object needs x, y, vx, vy, hull, turret, fireCd
 * and mineCd; missing numeric fields are treated as zero. Wall collision
 * only runs when walls are passed, which predictSelf may skip.
 * @param {object} tank - The tank-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {number} dt - Tick length in seconds.
 * @param {Array<object>} [walls] - Optional wall rectangles to collide with.
 * @returns {void}
 */
export function applyMovement(tank, input, dt, walls) {
  if (!tank || tank.out || tank.alive === false) {
    return;
  }
  if (typeof tank.vx !== 'number') tank.vx = 0;
  if (typeof tank.vy !== 'number') tank.vy = 0;
  if (typeof tank.hull !== 'number') tank.hull = 0;
  if (typeof tank.turret !== 'number') tank.turret = 0;
  if (typeof tank.fireCd !== 'number') tank.fireCd = 0;
  if (typeof tank.mineCd !== 'number') tank.mineCd = 0;

  tank.fireCd = Math.max(0, tank.fireCd - dt);
  tank.mineCd = Math.max(0, tank.mineCd - dt);

  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = typeof move.x === 'number' ? move.x : 0;
  let moveY = typeof move.y === 'number' ? move.y : 0;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveY /= moveLen;
  }

  // The hull swings toward the driving direction; the tank still drives
  // twin-stick style toward the input direction itself.
  if (moveLen > 0.05) {
    tank.hull = turnToward(tank.hull, Math.atan2(moveY, moveX), HULL_TURN_RATE * dt);
  }

  if (input && input.aim
    && typeof input.aim.x === 'number' && typeof input.aim.y === 'number') {
    const aimDx = input.aim.x - tank.x;
    const aimDy = input.aim.y - tank.y;
    if (Math.hypot(aimDx, aimDy) > 2) {
      tank.turret = turnToward(tank.turret, Math.atan2(aimDy, aimDx), TURRET_TURN_RATE * dt);
    }
  }

  const desireX = moveX * TANK_SPEED;
  const desireY = moveY * TANK_SPEED;
  const maxDelta = (moveLen > 0.01 ? ACCELERATION : STOP_ACCELERATION) * dt;
  const diffX = desireX - tank.vx;
  const diffY = desireY - tank.vy;
  const diffLen = Math.hypot(diffX, diffY);
  if (diffLen <= maxDelta || diffLen === 0) {
    tank.vx = desireX;
    tank.vy = desireY;
  } else {
    tank.vx += (diffX / diffLen) * maxDelta;
    tank.vy += (diffY / diffLen) * maxDelta;
  }
  tank.x += tank.vx * dt;
  tank.y += tank.vy * dt;
  tank.vx = clamp(tank.vx, -10000, 10000);
  tank.vy = clamp(tank.vy, -10000, 10000);

  if (walls && walls.length > 0) {
    resolveTankWalls(tank, walls);
  }
}

/**
 * Separate overlapping alive tanks so two hulls never share a spot.
 * Pairs push apart by half the overlap each; wall overlap is left for
 * resolveTankWalls afterwards in the host step.
 * @param {Array<object>} tanks - The round tanks.
 * @returns {void}
 */
export function resolveTankPairs(tanks) {
  const alive = [];
  for (const tank of tanks || []) {
    if (tank && tank.alive && !tank.out) {
      alive.push(tank);
    }
  }
  for (let first = 0; first < alive.length; first += 1) {
    for (let second = first + 1; second < alive.length; second += 1) {
      const a = alive[first];
      const b = alive[second];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = TANK_RADIUS * 2;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) {
        if (distSq === 0) {
          a.x -= TANK_RADIUS / 2;
          b.x += TANK_RADIUS / 2;
        }
        continue;
      }
      const dist = Math.sqrt(distSq);
      const push = ((minDist - dist) / 2) * 0.9;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}

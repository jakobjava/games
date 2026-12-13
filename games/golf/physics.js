// Pure ball physics for Chaos Golf.
//
// Everything here is a plain function of (ball, hole, time): no DOM, no
// clock, no randomness. The game step and the bot shot simulations share
// this code, so a shot the bot predicts is the shot the game plays.
//
// A ball is a plain object {id, x, y, vx, vy, sunk, splashed,
// teleCooldown, cupInside, ghost}. A ghost ball (not shot yet on this hole)
// does not collide with other balls. stepBall and advanceBalls mutate it.
// Hole shapes, zones and moving-obstacle positions live in geometry.js.

import {
  circleCircle, circleRect, circleSegment, closestPointOnSegment,
  pointInPolygon, sweepCircleSegment,
} from '../../src/engine/collide.js';
import { clamp } from '../../src/engine/math.js';
import {
  BALL_RADIUS, CUP_RADIUS, LIP_SPEED, REST_SPEED, SINK_SPEED, inAnyShape,
  moverCenterAt, moverVelocityAt, prepareHole, surfaceAt, surfaceFromPrep,
  wallSegmentsAt,
} from './geometry.js';

export {
  BALL_RADIUS, CUP_RADIUS, LIP_SPEED, MAX_PULL, MAX_SPEED, REST_SPEED, SINK_SPEED,
  SURFACE_FRICTION, TEE_SPACING, WIDE_TEE_MIN_PLAYERS, moverCenterAt,
  moverVelocityAt, pointInShape, prepareHole, surfaceAt, teeDirection,
  teePositions, wallSegmentsAt, windmillAngle, windmillSegmentsAt,
} from './geometry.js';

const BUMPER_RESTITUTION = 1.3;
const MAX_BOUNCE_SPEED = 2200;
const SUBSTEP_DISTANCE = 7;
const MAX_SUBSTEPS = 6;
const TELEPORT_COOLDOWN = 1;
const BUMP_KICK = 45;

function capSpeed(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_BOUNCE_SPEED) {
    ball.vx = (ball.vx / speed) * MAX_BOUNCE_SPEED;
    ball.vy = (ball.vy / speed) * MAX_BOUNCE_SPEED;
  }
}

function segmentSurfaceVelocity(segment, point) {
  if (segment.kind !== 'windmill') return { x: 0, y: 0 };
  return {
    x: -(point.y - segment.cy) * segment.omega,
    y: (point.x - segment.cx) * segment.omega,
  };
}

function bounceOff(ball, nx, ny, restitution, surfaceVelocity) {
  const rvx = ball.vx - surfaceVelocity.x;
  const rvy = ball.vy - surfaceVelocity.y;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  const factor = (1 + restitution) * vn;
  ball.vx = rvx - factor * nx + surfaceVelocity.x;
  ball.vy = rvy - factor * ny + surfaceVelocity.y;
  capSpeed(ball);
  return -vn;
}

function moveAgainstSegments(ball, segments, dt, events) {
  let remaining = dt;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const dx = ball.vx * remaining;
    const dy = ball.vy * remaining;
    const distance = Math.hypot(dx, dy);
    if (distance === 0 || remaining <= 0) break;

    const pathMinX = Math.min(ball.x, ball.x + dx) - BALL_RADIUS;
    const pathMaxX = Math.max(ball.x, ball.x + dx) + BALL_RADIUS;
    const pathMinY = Math.min(ball.y, ball.y + dy) - BALL_RADIUS;
    const pathMaxY = Math.max(ball.y, ball.y + dy) + BALL_RADIUS;

    let bestT = null;
    let bestSegment = null;
    for (const segment of segments) {
      const segMinX = Math.min(segment.a.x, segment.b.x) - BALL_RADIUS;
      const segMaxX = Math.max(segment.a.x, segment.b.x) + BALL_RADIUS;
      const segMinY = Math.min(segment.a.y, segment.b.y) - BALL_RADIUS;
      const segMaxY = Math.max(segment.a.y, segment.b.y) + BALL_RADIUS;
      if (segMaxX < pathMinX || segMinX > pathMaxX
        || segMaxY < pathMinY || segMinY > pathMaxY) {
        continue;
      }
      const t = sweepCircleSegment(ball, { x: dx, y: dy }, BALL_RADIUS, segment.a, segment.b);
      if (t !== null && (bestT === null || t < bestT)) {
        bestT = t;
        bestSegment = segment;
      }
    }

    if (bestSegment === null) {
      ball.x += dx;
      ball.y += dy;
      break;
    }

    ball.x += dx * bestT;
    ball.y += dy * bestT;
    const contact = closestPointOnSegment(ball, bestSegment.a, bestSegment.b);
    let nx = ball.x - contact.x;
    let ny = ball.y - contact.y;
    const normalLength = Math.hypot(nx, ny);
    if (normalLength > 1e-9) {
      nx /= normalLength;
      ny /= normalLength;
    } else {
      const segX = bestSegment.b.x - bestSegment.a.x;
      const segY = bestSegment.b.y - bestSegment.a.y;
      const segLength = Math.hypot(segX, segY) || 1;
      nx = -segY / segLength;
      ny = segX / segLength;
      if (nx * ball.vx + ny * ball.vy > 0) { nx = -nx; ny = -ny; }
    }
    ball.x += nx * 0.05;
    ball.y += ny * 0.05;

    const surfaceVelocity = segmentSurfaceVelocity(bestSegment, contact);
    const impact = bounceOff(ball, nx, ny, bestSegment.restitution, surfaceVelocity);
    if (impact > 0) {
      events.push({
        type: 'wallHit', ballId: ball.id, kind: bestSegment.kind,
        x: contact.x, y: contact.y, speed: impact,
      });
      remaining *= 1 - bestT;
    } else {
      // Touching but already moving away: finish the move and stop here.
      ball.x += ball.vx * remaining * (1 - bestT);
      ball.y += ball.vy * remaining * (1 - bestT);
      break;
    }
  }

  // Resolve any leftover penetration (for example after a bumper pushed
  // the ball into a wall) so the ball never ends a step inside a wall.
  for (const segment of segments) {
    const hit = circleSegment(ball, BALL_RADIUS, segment.a, segment.b);
    if (!hit || hit.depth <= 0) continue;
    ball.x += hit.nx * (hit.depth + 0.05);
    ball.y += hit.ny * (hit.depth + 0.05);
    const surfaceVelocity = segmentSurfaceVelocity(segment, { x: hit.px, y: hit.py });
    const impact = bounceOff(ball, hit.nx, hit.ny, segment.restitution, surfaceVelocity);
    if (impact > 0) {
      events.push({
        type: 'wallHit', ballId: ball.id, kind: segment.kind,
        x: hit.px, y: hit.py, speed: impact,
      });
    }
  }
}

function collideBumpers(ball, prep, events) {
  for (const bumper of prep.bumpers) {
    const hit = circleCircle(ball, BALL_RADIUS, bumper, bumper.r);
    if (!hit) continue;
    ball.x += hit.nx * (hit.depth + 0.05);
    ball.y += hit.ny * (hit.depth + 0.05);
    const impact = bounceOff(ball, hit.nx, hit.ny, BUMPER_RESTITUTION, { x: 0, y: 0 });
    if (impact > 0) {
      events.push({
        type: 'bumperHit', ballId: ball.id, x: bumper.x, y: bumper.y, speed: impact,
      });
    }
  }
}

function collideMovers(ball, prep, time, events) {
  for (const mover of prep.movers) {
    const center = moverCenterAt(mover, time);
    const rect = {
      x: center.x - (mover.w || 44) / 2,
      y: center.y - (mover.h || 44) / 2,
      w: mover.w || 44,
      h: mover.h || 44,
    };
    const hit = circleRect(ball, BALL_RADIUS, rect);
    if (!hit) continue;
    ball.x += hit.nx * (hit.depth + 0.05);
    ball.y += hit.ny * (hit.depth + 0.05);
    const velocity = moverVelocityAt(mover, time);
    const impact = bounceOff(ball, hit.nx, hit.ny, 0.95, velocity);
    if (impact > 0) {
      events.push({
        type: 'wallHit', ballId: ball.id, kind: 'mover',
        x: ball.x, y: ball.y, speed: impact,
      });
    }
  }
}

function checkCup(ball, hole, events) {
  if (!hole || !hole.cup) return false;
  const dx = ball.x - hole.cup.x;
  const dy = ball.y - hole.cup.y;
  const distance = Math.hypot(dx, dy);
  const inside = distance <= CUP_RADIUS;
  const speed = Math.hypot(ball.vx, ball.vy);

  // A slow ball inside the cup drops in from every direction, even when it
  // entered fast and slowed down over the hole (sand, a lip-out rattle), so
  // sinking never depends on having crossed the rim slowly on first entry.
  if (inside && speed <= SINK_SPEED) {
    ball.sunk = true;
    ball.cupInside = true;
    ball.x = hole.cup.x;
    ball.y = hole.cup.y;
    ball.vx = 0;
    ball.vy = 0;
    events.push({
      type: 'sink', ballId: ball.id, x: hole.cup.x, y: hole.cup.y, speed,
    });
    return true;
  }

  // Clearly too fast on entry: lip out once. The ball keeps most of its
  // sideways (tangential) motion so it rattles around the rim and past
  // the hole, while the part heading into the cup centre is mostly
  // absorbed and weakly reversed. A merely brisk ball (between the sink
  // and lip speeds) simply rolls over the top with no deflection, and a
  // lipped-out ball that then slows while still over the hole sinks via
  // the first branch on a later sub-step.
  if (inside && !ball.cupInside && speed > LIP_SPEED) {
    let nx = dx / distance;
    let ny = dy / distance;
    if (distance < 1e-9) {
      nx = speed > 0 ? -ball.vx / speed : 1;
      ny = speed > 0 ? -ball.vy / speed : 0;
    }
    const radial = ball.vx * nx + ball.vy * ny;
    const tangentX = ball.vx - radial * nx;
    const tangentY = ball.vy - radial * ny;
    ball.vx = (tangentX * 0.85 - radial * 0.4 * nx) * 0.92;
    ball.vy = (tangentY * 0.85 - radial * 0.4 * ny) * 0.92;
    // Eject the ball to just outside the rim along the same radial, so
    // the deflection itself cannot be read next sub-step as a slow ball
    // settling over the hole (which would wrongly sink it).
    ball.x = hole.cup.x + nx * (CUP_RADIUS + 1);
    ball.y = hole.cup.y + ny * (CUP_RADIUS + 1);
    events.push({
      type: 'lipOut', ballId: ball.id, x: ball.x, y: ball.y, speed,
    });
  }

  ball.cupInside = inside;
  return false;
}

function checkWater(ball, hole, prep, events) {
  const inWater = inAnyShape(prep.waters, ball);
  const outside = hole && hole.outline && hole.outline.length >= 3
    ? !pointInPolygon(ball, hole.outline)
    : false;
  if (!inWater && !outside) return false;
  ball.splashed = true;
  ball.vx = 0;
  ball.vy = 0;
  events.push({
    type: 'splash', ballId: ball.id, reason: inWater ? 'water' : 'out',
    x: ball.x, y: ball.y,
  });
  return true;
}

function checkTeleporter(ball, prep, events) {
  if (ball.teleCooldown > 0) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 40) return;
  for (const portal of prep.teleporters) {
    const dx = ball.x - portal.x;
    const dy = ball.y - portal.y;
    if (dx * dx + dy * dy > portal.r * portal.r) continue;
    const exit = prep.teleporters[portal.other];
    if (!exit) return;
    const fromX = ball.x;
    const fromY = ball.y;
    ball.x = exit.x + Math.cos(exit.angle) * (BALL_RADIUS + 6);
    ball.y = exit.y + Math.sin(exit.angle) * (BALL_RADIUS + 6);
    ball.vx = Math.cos(exit.angle) * speed;
    ball.vy = Math.sin(exit.angle) * speed;
    ball.teleCooldown = TELEPORT_COOLDOWN;
    ball.cupInside = false;
    events.push({
      type: 'teleport', ballId: ball.id, x: ball.x, y: ball.y,
      fromX, fromY, toX: exit.x, toY: exit.y,
    });
    return;
  }
}

function stepBallSubstep(ball, hole, prep, segments, time, dt, events) {
  if (ball.sunk || ball.splashed) return;
  if (ball.teleCooldown > 0) {
    ball.teleCooldown = Math.max(0, ball.teleCooldown - dt);
  }

  const surface = surfaceFromPrep(prep, ball);
  ball.vx += surface.accel.x * dt;
  ball.vy += surface.accel.y * dt;

  let friction = surface.friction;
  if (surface.accelMag > 0) {
    const speed = Math.hypot(ball.vx, ball.vy);
    const aligned = speed < 40
      || ball.vx * surface.accel.x + ball.vy * surface.accel.y > 0;
    if (aligned) friction = Math.min(friction, surface.accelMag * 0.55);
  }

  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const reduced = Math.max(0, speed - friction * dt);
    ball.vx = (ball.vx / speed) * reduced;
    ball.vy = (ball.vy / speed) * reduced;
  }

  moveAgainstSegments(ball, segments, dt, events);
  collideBumpers(ball, prep, events);
  collideMovers(ball, prep, time, events);
  if (checkCup(ball, hole, events)) return;
  if (checkWater(ball, hole, prep, events)) return;
  checkTeleporter(ball, prep, events);
}

function substepCount(maxSpeed, dt) {
  const steps = Math.ceil((maxSpeed * dt) / SUBSTEP_DISTANCE);
  return clamp(steps, 1, MAX_SUBSTEPS);
}

/**
 * Advance one ball for one tick (with sub-steps).
 * @param {object} ball - The ball; mutated in place.
 * @param {object} hole - The hole definition.
 * @param {number} time - Seconds since the round started, at the tick start.
 * @param {number} dt - The tick length in seconds.
 * @param {Array} [events] - Optional array to append physics events to.
 * @returns {Array} The physics events from this tick.
 */
export function stepBall(ball, hole, time, dt, events) {
  const output = events || [];
  const prep = prepareHole(hole);
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
  const steps = substepCount(speed, dt);
  const dtSub = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const subTime = time + dtSub * i;
    const segments = wallSegmentsAt(hole, subTime);
    stepBallSubstep(ball, hole, prep, segments, subTime, dtSub, output);
    if (ball.sunk || ball.splashed) break;
  }
  return output;
}

/**
 * Resolve collisions between balls: equal masses swap their normal velocity
 * components, and the knocked ball gets a small extra kick.
 * @param {Array} balls - The balls.
 * @param {Array} [events] - Optional array to append bump events to.
 * @returns {Array} The bump events (also appended to the given array).
 */
export function collideBalls(balls, events) {
  const output = events || [];
  for (let i = 0; i < balls.length; i += 1) {
    for (let j = i + 1; j < balls.length; j += 1) {
      const a = balls[i];
      const b = balls[j];
      if (a.sunk || a.splashed || b.sunk || b.splashed) continue;
      // Ghost balls (not shot yet on this hole) let other balls pass through.
      if (a.ghost || b.ghost) continue;
      const hit = circleCircle(a, BALL_RADIUS, b, BALL_RADIUS);
      if (!hit) continue;

      a.x += hit.nx * hit.depth * 0.5;
      a.y += hit.ny * hit.depth * 0.5;
      b.x -= hit.nx * hit.depth * 0.5;
      b.y -= hit.ny * hit.depth * 0.5;

      const rvx = a.vx - b.vx;
      const rvy = a.vy - b.vy;
      const vn = rvx * hit.nx + rvy * hit.ny;
      if (vn >= 0) continue;

      const speedA = Math.hypot(a.vx, a.vy);
      const speedB = Math.hypot(b.vx, b.vy);
      const attacker = speedA >= speedB ? a : b;
      const receiver = attacker === a ? b : a;
      const awayX = receiver === a ? hit.nx : -hit.nx;
      const awayY = receiver === a ? hit.ny : -hit.ny;

      const impulse = vn; // equal masses: exchange normal components
      a.vx -= impulse * hit.nx;
      a.vy -= impulse * hit.ny;
      b.vx += impulse * hit.nx;
      b.vy += impulse * hit.ny;

      receiver.vx += awayX * BUMP_KICK;
      receiver.vy += awayY * BUMP_KICK;
      capSpeed(a);
      capSpeed(b);

      output.push({
        type: 'bump',
        ballId: a.id,
        otherId: b.id,
        attackerId: attacker.id,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        speed: -vn,
      });
    }
  }
  return output;
}

/**
 * Advance every ball for one tick, sub-stepped together so ball-ball
 * collisions are resolved inside the tick too.
 * @param {Array} balls - The balls; mutated in place.
 * @param {object} hole - The hole definition.
 * @param {number} time - Seconds since the round started, at the tick start.
 * @param {number} dt - The tick length in seconds.
 * @param {object} [options] - Set collisions to false to skip ball-ball hits.
 * @param {Array} [events] - Optional array to append physics events to.
 * @returns {Array} The physics events from this tick.
 */
export function advanceBalls(balls, hole, time, dt, options, events) {
  const output = events || [];
  const opts = options || {};
  const prep = prepareHole(hole);
  let maxSpeed = 0;
  for (const ball of balls) {
    if (ball.sunk || ball.splashed) continue;
    maxSpeed = Math.max(maxSpeed, Math.hypot(ball.vx || 0, ball.vy || 0));
  }
  const steps = substepCount(maxSpeed, dt);
  const dtSub = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    const subTime = time + dtSub * i;
    const segments = wallSegmentsAt(hole, subTime);
    for (const ball of balls) {
      stepBallSubstep(ball, hole, prep, segments, subTime, dtSub, output);
    }
    if (opts.collisions !== false) collideBalls(balls, output);
  }
  return output;
}

/**
 * Whether a ball counts as resting: slow enough, and not being pushed by a
 * slope or a conveyor right now.
 * @param {object} ball - The ball.
 * @param {object} hole - The hole definition.
 * @returns {boolean} True when the ball is at rest.
 */
export function isResting(ball, hole) {
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
  if (speed >= REST_SPEED) return false;
  return surfaceAt(hole, ball).accelMag === 0;
}

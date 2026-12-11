import { clamp } from '../../src/engine/math.js';
import { SHIP_R } from './flight.js';

const BUMP_COOLDOWN = 0.5;
const ROCK_RESTITUTION = 0.55;
const WALL_RESTITUTION = 0.55;

/**
 * Register one bump on a ship:book the hit, pop the shield when held (a
 * free bump with no speed penalty), and emit the bump event. Ships get at
 * most one counted bump per cooldown window, so grinding along a rock
 * does not drain a shield or spam events.
 * @param {object} state - The game state.
 * @param {object} ship - The ship that bumped.
 * @param {object} ctx - The simulation context.
 * @param {string} kind - 'rock', 'wall', 'block' or 'ship'.
 * @param {object} [extra] - Extra event fields (otherId).
 * @returns {boolean} True when the bump was shielded (free).
 */
export function registerBump(state, ship, ctx, kind, extra = {}) {
  if ((ship.bumpCd || 0) > 0) {
    return false;
  }
  ship.bumpCd = BUMP_COOLDOWN;
  ship.stats.bumps += 1;
  let free = false;
  if (ship.shield) {
    ship.shield = false;
    free = true;
    ctx.emit('shieldPop', {
      playerId: ship.id, x: ship.x, y: ship.y, kind,
    });
  }
  ctx.emit('bump', {
    playerId: ship.id, x: ship.x, y: ship.y, kind, free, ...extra,
  });
  return free;
}

/**
 * Reflect a ship's velocity off a contact normal, costing speed unless
 * the bump was shielded. The forward penalty is what makes bumps hurt:
 * the camera keeps coming even when you do not.
 * @param {object} ship - The ship.
 * @param {number} nx - Contact normal x (from obstacle toward ship).
 * @param {number} ny - Contact normal y.
 * @param {number} restitution - Bounce factor for the normal component.
 * @param {boolean} free - True when a shield soaked the bump.
 * @param {number} [pushX] - Extra velocity from a moving obstacle.
 * @param {number} [pushY] - Extra velocity from a moving obstacle.
 * @returns {void}
 */
function bounceOff(ship, nx, ny, restitution, free, pushX = 0, pushY = 0) {
  const vn = ship.vx * nx + ship.vy * ny;
  if (vn < 0) {
    ship.vx -= (1 + restitution) * vn * nx;
    ship.vy -= (1 + restitution) * vn * ny;
  }
  if (!free) {
    ship.vx *= 0.85;
    ship.vy *= 0.85;
    ship.vx = Math.max(140, ship.vx - 35);
  }
  ship.vx += pushX;
  ship.vy += pushY;
}

/**
 * Circle contact against one rock: separation and miss distance.
 * @param {object} ship - The ship.
 * @param {object} rock - The rock ({x, y, r}).
 * @returns {?{nx: number, ny: number, depth: number}} The contact, or null.
 */
function rockContact(ship, rock) {
  const dx = ship.x - rock.x;
  const dy = ship.y - rock.y;
  const radii = SHIP_R + rock.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radii * radii) {
    return null;
  }
  if (distSq <= 0.0001) {
    return { nx: 1, ny: 0, depth: radii };
  }
  const dist = Math.sqrt(distSq);
  return { nx: dx / dist, ny: dy / dist, depth: radii - dist };
}

/**
 * Circle contact against one axis-aligned rectangle (wall or block).
 * @param {object} ship - The ship.
 * @param {object} rect - The rectangle ({x, y, w, h} centre and size).
 * @returns {?{nx: number, ny: number, depth: number}} The contact, or null.
 */
function rectContact(ship, rect) {
  const halfW = rect.w / 2;
  const halfH = rect.h / 2;
  const dx = ship.x - rect.x;
  const dy = ship.y - rect.y;
  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
    // Centre inside: leave by the nearest edge, plus the ship radius.
    const exits = [
      { nx: -1, ny: 0, depth: dx + halfW + SHIP_R },
      { nx: 1, ny: 0, depth: halfW - dx + SHIP_R },
      { nx: 0, ny: -1, depth: dy + halfH + SHIP_R },
      { nx: 0, ny: 1, depth: halfH - dy + SHIP_R },
    ];
    exits.sort((a, b) => a.depth - b.depth);
    return exits[0];
  }
  const closestX = clamp(ship.x, rect.x - halfW, rect.x + halfW);
  const closestY = clamp(ship.y, rect.y - halfH, rect.y + halfH);
  const offX = ship.x - closestX;
  const offY = ship.y - closestY;
  const distSq = offX * offX + offY * offY;
  if (distSq >= SHIP_R * SHIP_R) {
    return null;
  }
  const dist = Math.sqrt(distSq);
  if (dist <= 0.0001) {
    return { nx: 1, ny: 0, depth: SHIP_R };
  }
  return { nx: offX / dist, ny: offY / dist, depth: SHIP_R - dist };
}

/**
 * Resolve ship contacts with rocks in one tick. Bumps bounce and cost
 * speed; they never kill outright.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collideRocks(state, ctx) {
  for (const ship of state.ships) {
    if (ship.out) {
      continue;
    }
    for (const rock of state.rocks) {
      if (Math.abs(rock.x - ship.x) > rock.r + SHIP_R + 4) {
        continue;
      }
      const contact = rockContact(ship, rock);
      if (!contact) {
        continue;
      }
      ship.x += contact.nx * contact.depth;
      ship.y += contact.ny * contact.depth;
      const impacting = ship.vx * contact.nx + ship.vy * contact.ny < -10;
      const counted = impacting && (ship.bumpCd || 0) <= 0;
      const free = counted ? registerBump(state, ship, ctx, 'rock') : false;
      bounceOff(ship, contact.nx, contact.ny, ROCK_RESTITUTION, free || !counted);
    }
  }
}

/**
 * Resolve ship contacts with walls and drifting blocks in one tick.
 * Moving blocks hand a little of their drift to the ship they shove.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collideRects(state, ctx) {
  const rects = [];
  for (const wall of state.walls) {
    rects.push({ rect: wall, kind: 'wall', pushX: 0, pushY: 0 });
  }
  for (const prop of state.props) {
    if (prop.type === 'movingBlock') {
      rects.push({
        rect: prop, kind: 'block',
        pushX: (prop.pvx || 0) * 0.45, pushY: (prop.pvy || 0) * 0.45,
      });
    }
  }
  for (const ship of state.ships) {
    if (ship.out) {
      continue;
    }
    for (const entry of rects) {
      const rect = entry.rect;
      if (Math.abs(rect.x - ship.x) > rect.w / 2 + SHIP_R + 4) {
        continue;
      }
      const contact = rectContact(ship, rect);
      if (!contact) {
        continue;
      }
      ship.x += contact.nx * contact.depth;
      ship.y += contact.ny * contact.depth;
      const impacting = ship.vx * contact.nx + ship.vy * contact.ny < -10;
      const counted = impacting && (ship.bumpCd || 0) <= 0;
      const free = counted ? registerBump(state, ship, ctx, entry.kind) : false;
      bounceOff(
        ship, contact.nx, contact.ny, WALL_RESTITUTION,
        free || !counted, entry.pushX, entry.pushY,
      );
    }
  }
}

/**
 * Resolve ship-versus-ship bumps: push the ships apart, exchange the normal
 * velocity component with a soft restitution, and remember the last
 * bumper for elimination credit.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function collideShips(state, ctx) {
  const ships = state.ships;
  for (let i = 0; i < ships.length; i += 1) {
    const a = ships[i];
    if (a.out) {
      continue;
    }
    for (let j = i + 1; j < ships.length; j += 1) {
      const b = ships[j];
      if (b.out) {
        continue;
      }
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      const minDist = SHIP_R * 2;
      if (dist >= minDist) {
        continue;
      }
      if (dist <= 0.001) {
        dx = 1;
        dy = 0;
        dist = 1;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      const van = a.vx * nx + a.vy * ny;
      const vbn = b.vx * nx + b.vy * ny;
      if (van <= vbn) {
        continue;
      }
      const impulse = ((1 + 0.6) * (van - vbn)) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;
      a.lastHitBy = b.id;
      a.lastHitAt = ctx.time;
      b.lastHitBy = a.id;
      b.lastHitAt = ctx.time;
      const freeA = registerBump(state, a, ctx, 'ship', { otherId: b.id });
      const freeB = registerBump(state, b, ctx, 'ship', { otherId: a.id });
      if (!freeA) {
        a.vx = Math.max(140, a.vx * 0.94 - 12);
      }
      if (!freeB) {
        b.vx = Math.max(140, b.vx * 0.94 - 12);
      }
    }
  }
}

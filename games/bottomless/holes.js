// Holes: movement (shared with the client's prediction), eating the town,
// swallowing each other, and coming back.
import { approach, clamp } from '../../src/engine/math.js';
import { itemPosition, itemsNear } from './town.js';
import * as R from './rules.js';

/**
 * Where a player wants to go: the movement keys, or the mouse while the
 * button is held (the camera keeps the own hole at the screen centre).
 * @param {object} input - Tick input.
 * @returns {{x: number, y: number}} Direction, length at most 1.
 */
export function wantedDirection(input) {
  const move = (input && input.move) || { x: 0, y: 0 };
  if (input && input.down && input.down.primary && !move.x && !move.y && input.aim) {
    const x = input.aim.x - 960;
    const y = input.aim.y - 540;
    const length = Math.hypot(x, y);
    if (length < 24) return { x: 0, y: 0 };
    const strength = Math.min(1, length / 170) / length;
    return { x: x * strength, y: y * strength };
  }
  const length = Math.max(1, Math.hypot(move.x || 0, move.y || 0));
  return { x: (move.x || 0) / length, y: (move.y || 0) / length };
}

/**
 * Move one hole for one tick. Works on simulation holes and on snapshot
 * copies (prediction): it only uses x, y, vx, vy, z, lunge, cool and sick.
 * @param {object} hole - The hole to mutate.
 * @param {object} input - Tick input.
 * @param {number} dt - Seconds.
 * @param {number} edge - Half size of the island.
 * @returns {boolean} True when a lunge started this tick.
 */
export function moveHole(hole, input, dt, edge) {
  const want = wantedDirection(input);
  let started = false;
  hole.lunge = Math.max(0, (hole.lunge || 0) - dt);
  hole.cool = Math.max(0, (hole.cool || 0) - dt);
  hole.sick = Math.max(0, (hole.sick || 0) - dt);
  const pressed = input && input.pressed && (input.pressed.dash || input.pressed.jump);
  let speed = R.BASE_SPEED + R.SPEED_PER_SIZE * (hole.z - 1);
  if (pressed && hole.cool <= 0 && hole.sick <= 0) {
    hole.lunge = R.LUNGE_SECONDS;
    hole.cool = R.LUNGE_COOLDOWN;
    started = true;
    const length = Math.hypot(want.x, want.y);
    const moving = Math.hypot(hole.vx, hole.vy);
    const [dx, dy] = length > 0.1 ? [want.x / length, want.y / length]
      : moving > 0.1 ? [hole.vx / moving, hole.vy / moving] : [0, 1];
    hole.vx = dx * speed * R.LUNGE_BOOST;
    hole.vy = dy * speed * R.LUNGE_BOOST;
  }
  if (hole.sick > 0) speed *= R.SICK_SPEED;
  // During a lunge steering only bends the path; afterwards it eases back.
  const rate = 1 - Math.exp(-dt * (hole.lunge > 0 ? 1.6 : R.ACCELERATION));
  hole.vx += (want.x * speed - hole.vx) * rate;
  hole.vy += (want.y * speed - hole.vy) * rate;
  hole.x = clamp(hole.x + hole.vx * dt, -edge, edge);
  hole.y = clamp(hole.y + hole.vy * dt, -edge, edge);
  return started;
}

/**
 * Whether two holes are on the same side.
 * @param {object} a - A hole.
 * @param {object} b - Another hole.
 * @returns {boolean} True for teammates.
 */
export function sameSide(a, b) {
  return a.team !== null && a.team !== undefined && a.team === b.team;
}

/**
 * Give points to a hole and grow it when it reaches the next size.
 * @param {object} state - Game state.
 * @param {object} hole - The hole.
 * @param {number} points - Points to add (before the rush bonus).
 * @param {object} ctx - Simulation context.
 * @returns {number} The points really added.
 */
function award(state, hole, points, ctx) {
  const gained = Math.round(points * (state.rush ? 2 : 1));
  hole.points += gained;
  const size = R.sizeFor(hole.points);
  if (size > hole.z) {
    ctx.emit('grow', { id: hole.id, z: size });
    if (size === R.MAX_SIZE && !state.topReached) {
      state.topReached = true;
      ctx.emit('feed', { text: `${hole.name} can now eat the clock tower.` });
    }
  }
  hole.z = size;
  hole.best = Math.max(hole.best, size);
  return gained;
}

/**
 * Let a hole swallow every town item it can reach this tick.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} hole - The hole.
 * @param {object} ctx - Simulation context.
 * @returns {void}
 */
export function eatItems(state, town, hole, ctx) {
  for (const index of itemsNear(town, hole.x, hole.y, hole.r)) {
    if (state.eaten[index] !== 0) continue;
    const item = town.items[index];
    if (item.size > hole.z) continue;
    const place = itemPosition(item, ctx.time);
    // It drops once its centre of mass hangs well over the edge.
    const reach = hole.r - item.r * 0.3;
    const [dx, dy] = [place.x - hole.x, place.y - hole.y];
    if (dx * dx + dy * dy > reach * reach) continue;
    state.eaten[index] = item.size <= R.REGROW_MAX_SIZE ? ctx.time + R.REGROW_SECONDS : -1;
    if (item.type === 'barrel') {
      const lost = Math.round(hole.points * R.BARREL_SHARE);
      hole.points -= lost;
      hole.z = R.sizeFor(hole.points);
      hole.sick = R.SICK_SECONDS;
      hole.combo = 0;
      hole.barrels += 1;
      ctx.emit('barrel', { id: hole.id, x: hole.x, y: hole.y, lost });
      continue;
    }
    hole.combo = ctx.time < hole.comboUntil ? hole.combo + 1 : 1;
    hole.comboUntil = ctx.time + R.COMBO_WINDOW;
    hole.bestCombo = Math.max(hole.bestCombo, hole.combo);
    hole.items += 1;
    hole.menu[item.type] = (hole.menu[item.type] || 0) + 1;
    award(state, hole, item.points * R.comboMultiplier(hole.combo), ctx);
    if (item.type === 'clockTower') {
      hole.tower = true;
      ctx.emit('feed', { text: `${hole.name} ate the clock tower. Nobody knows what time it is.` });
    }
  }
}

/**
 * Let bigger holes swallow smaller ones.
 * @param {object} state - Game state.
 * @param {object} ctx - Simulation context.
 * @returns {void}
 */
export function swallowHoles(state, ctx) {
  for (const big of state.holes) {
    if (big.out > 0) continue;
    for (const small of state.holes) {
      if (small === big || small.out > 0 || small.shield > 0 || big.out > 0) continue;
      if (big.z <= small.z || sameSide(big, small)) continue;
      const reach = big.r - small.r * 0.35;
      if (Math.hypot(big.x - small.x, big.y - small.y) > reach) continue;
      const taken = Math.round(small.points * R.SWALLOW_SHARE);
      small.points -= taken;
      small.z = R.sizeFor(small.points);
      small.out = R.OUT_SECONDS;
      small.by = big.id;
      small.combo = 0;
      small.swallowed += 1;
      small.vx = 0;
      small.vy = 0;
      big.meals += 1;
      const gained = award(state, big, taken + R.SWALLOW_BASE * small.best, ctx);
      ctx.emit('swallow', { id: big.id, victim: small.id, x: small.x, y: small.y, gained });
      ctx.emit('feed', { text: `${big.name} swallowed ${small.name}` });
    }
  }
}

/**
 * A spot to come back: a crossing far from every bigger hole.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} hole - The returning hole.
 * @param {object} rng - Seeded random source.
 * @returns {{x: number, y: number}} The spot.
 */
export function returnSpot(state, town, hole, rng) {
  let best = { x: 0, y: 0 };
  let bestScore = -Infinity;
  for (const x of town.roads) {
    for (const y of town.roads) {
      let nearest = 90;
      for (const other of state.holes) {
        if (other === hole || other.out > 0) continue;
        nearest = Math.min(nearest, Math.hypot(other.x - x, other.y - y));
      }
      const score = nearest + rng.range(0, 6);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * Ease the drawn radius toward the radius of the current size.
 * @param {object} hole - The hole.
 * @param {number} dt - Seconds.
 * @returns {void}
 */
export function growRadius(hole, dt) {
  const goal = R.radiusFor(hole.z);
  hole.r = approach(hole.r, goal, dt * Math.max(1.2, Math.abs(goal - hole.r) * 5));
}

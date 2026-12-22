// Bots: they look for the richest patch of food they can see, run from
// bigger holes and hunt smaller ones. They only use what the screen shows:
// items and holes within the view distance of their size.
import { itemPosition, itemsNear } from './town.js';
import { sameSide } from './holes.js';
import * as R from './rules.js';

const SKILL = {
  easy: {
    think: 0.62, noise: 0.6, greed: 0.35, hunt: 0, flee: 7, barrels: false, lunge: 0, speed: 0.8,
  },
  normal: {
    think: 0.36, noise: 0.25, greed: 0.8, hunt: 0.6, flee: 11, barrels: true, lunge: 0.5, speed: 0.95,
  },
  hard: {
    think: 0.18, noise: 0.06, greed: 1, hunt: 1, flee: 15, barrels: true, lunge: 1, speed: 1,
  },
};

/**
 * How far a hole of this size can see (about half a screen).
 * @param {object} hole - The bot's hole.
 * @returns {number} Meters.
 */
function sight(hole) {
  return 13 + hole.r * 3.4;
}

/**
 * Pick the item worth walking to: points per second, counting what lies
 * around it, with some misjudgment on lower skill.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} hole - The bot's hole.
 * @param {object} skill - Skill numbers.
 * @param {object} ctx - Bot context.
 * @returns {?{x: number, y: number, index: number}} The target.
 */
function pickFood(state, town, hole, skill, ctx) {
  const range = sight(hole);
  const speed = R.BASE_SPEED + R.SPEED_PER_SIZE * (hole.z - 1);
  const seen = [];
  for (const index of itemsNear(town, hole.x, hole.y, range)) {
    const item = town.items[index];
    if (state.eaten[index] !== 0 || item.size > hole.z || item.points === 0) continue;
    const place = itemPosition(item, ctx.time);
    const d = Math.hypot(place.x - hole.x, place.y - hole.y);
    if (d <= range) seen.push({ item, place, d, index });
  }
  let best = null;
  let bestValue = 0;
  // Judge the closest and the richest candidates by their surroundings.
  const step = Math.max(1, Math.floor(seen.length / 45));
  for (let i = 0; i < seen.length; i += step) {
    const target = seen[i];
    let worth = target.item.points;
    for (let k = 0; k < seen.length; k += step) {
      const other = seen[k];
      if (k !== i && Math.abs(other.place.x - target.place.x) < hole.r * 1.6
        && Math.abs(other.place.y - target.place.y) < hole.r * 1.6) {
        worth += other.item.points * skill.greed;
      }
    }
    const seconds = Math.max(0, target.d - hole.r) / speed + 0.25;
    const value = (worth / seconds) * (1 + ctx.rng.range(-skill.noise, skill.noise));
    if (value > bestValue) {
      bestValue = value;
      best = { x: target.place.x, y: target.place.y, index: target.index };
    }
  }
  return best;
}

/**
 * Decide what to do next: flee, hunt, fetch the duck or eat.
 * @param {object} state - Game state.
 * @param {object} town - The town.
 * @param {object} hole - The bot's hole.
 * @param {object} skill - Skill numbers.
 * @param {object} ctx - Bot context.
 * @returns {object} Plan: x, y, lunge.
 */
function think(state, town, hole, skill, ctx) {
  let away = null;
  let prey = null;
  for (const other of state.holes) {
    if (other === hole || other.out > 0 || sameSide(hole, other)) continue;
    const [dx, dy] = [other.x - hole.x, other.y - hole.y];
    const gap = Math.hypot(dx, dy) - other.r - hole.r * 0.4;
    if (other.z > hole.z && hole.shield <= 0 && gap < skill.flee * (0.55 + other.r * 0.08)) {
      if (!away) away = { x: 0, y: 0, gap };
      const weight = 1 / Math.max(0.5, gap);
      away.x -= (dx / (Math.hypot(dx, dy) || 1)) * weight;
      away.y -= (dy / (Math.hypot(dx, dy) || 1)) * weight;
      away.gap = Math.min(away.gap, gap);
    } else if (other.z < hole.z && other.shield <= 0 && gap < sight(hole) * skill.hunt * 0.75) {
      const value = (other.points * R.SWALLOW_SHARE + R.SWALLOW_BASE) / (gap + 4);
      if (!prey || value > prey.value) prey = { value, other, gap };
    }
  }
  if (away) {
    // Run along the shore instead of into it.
    const length = Math.hypot(away.x, away.y) || 1;
    let [x, y] = [away.x / length, away.y / length];
    if (Math.abs(hole.x + x * 6) > town.edge) [x, y] = [0, y >= 0 ? 1 : -1];
    if (Math.abs(hole.y + y * 6) > town.edge) [x, y] = [hole.x > 0 ? -1 : 1, 0];
    return { x: hole.x + x * 12, y: hole.y + y * 12, lunge: away.gap < 3.5 && ctx.rng.next() < skill.lunge };
  }
  const duck = state.duck;
  if (duck && Math.hypot(duck.x - hole.x, duck.y - hole.y) < (skill.hunt > 0 ? 60 : 16)) {
    return { x: duck.x, y: duck.y, lunge: skill.lunge > 0.9 };
  }
  if (prey) {
    const lead = Math.min(0.7, prey.gap / 14) * skill.hunt;
    return {
      x: prey.other.x + prey.other.vx * lead,
      y: prey.other.y + prey.other.vy * lead,
      lunge: prey.gap < 5 && prey.gap > 0.5 && ctx.rng.next() < skill.lunge,
    };
  }
  const food = pickFood(state, town, hole, skill, ctx);
  if (food) return { ...food, lunge: false };
  // Nothing edible in sight: walk to another crossing.
  return { x: ctx.rng.pick(town.roads), y: ctx.rng.pick(town.roads), lunge: false, keep: 2.5 };
}

/**
 * The bot's input for this tick.
 * @param {object} state - Game state.
 * @param {string} playerId - The bot's id.
 * @param {object} town - The town.
 * @param {object} ctx - Bot context (memory, rng, time, players).
 * @returns {object} The input.
 */
export function botInput(state, playerId, town, ctx) {
  const hole = state.holes.find((entry) => entry.id === playerId);
  if (!hole || hole.out > 0 || state.finaleAt > 0) return {};
  const info = ctx.players.find((player) => player.id === playerId);
  const skill = SKILL[info && info.difficulty] || SKILL.normal;
  const memory = ctx.memory;
  const reached = memory.plan
    && Math.hypot(memory.plan.x - hole.x, memory.plan.y - hole.y) < Math.max(0.4, hole.r * 0.3);
  const gone = memory.plan && memory.plan.index !== undefined && state.eaten[memory.plan.index] !== 0;
  let lunge = false;
  if (!memory.plan || ctx.time >= memory.nextAt || reached || gone) {
    memory.plan = think(state, town, hole, skill, ctx);
    memory.nextAt = ctx.time + (memory.plan.keep || skill.think * ctx.rng.range(0.8, 1.3));
    lunge = memory.plan.lunge;
  }
  let [x, y] = [memory.plan.x - hole.x, memory.plan.y - hole.y];
  const length = Math.hypot(x, y) || 1;
  [x, y] = [x / length, y / length];
  // Careful bots bend around barrels.
  if (skill.barrels && hole.z >= 2) {
    for (const index of town.barrels) {
      if (state.eaten[index] !== 0) continue;
      const item = town.items[index];
      const [bx, by] = [item.x - hole.x, item.y - hole.y];
      const d = Math.hypot(bx, by);
      if (d > hole.r + 2.4 || bx * x + by * y < 0) continue;
      // Turn away from the side the barrel is on, and brake a little.
      const side = x * by - y * bx > 0 ? 1 : -1;
      [x, y] = [x + y * side * 1.8 - (bx / d) * 0.6, y - x * side * 1.8 - (by / d) * 0.6];
      const fixed = Math.hypot(x, y) || 1;
      [x, y] = [x / fixed, y / fixed];
    }
  }
  return {
    move: { x: x * skill.speed, y: y * skill.speed },
    pressed: { dash: lunge && hole.cool <= 0 },
  };
}

import { clamp } from '../../src/engine/math.js';
import { findPath, lineOfSight } from '../../src/engine/nav3d.js';
import { groundHeightAt } from '../../src/engine/world3d.js';
import { getMapNav } from './maps/index.js';
import { groundVectors } from './movement.js';
import { eyePosition } from './combat.js';

const SETTINGS = {
  easy: {
    reactTicks: 27, aimError: 0.06, turnRate: 2.2, speedScale: 0.9,
    trackingRate: 0.35, fireAngle: 0.32, headChance: 0.1, slideChance: 0,
    retreatChance: 0.15, crouchChance: 0.05, recoilCompensation: 0.25,
    loadoutWeights: [0.6, 0.25, 0.15],
  },
  normal: {
    reactTicks: 17, aimError: 0.03, turnRate: 3.6, speedScale: 0.95,
    trackingRate: 0.75, fireAngle: 0.2, headChance: 0.45, slideChance: 0.15,
    retreatChance: 0.85, crouchChance: 0.15, recoilCompensation: 0.65,
    loadoutWeights: [0.4, 0.3, 0.3],
  },
  hard: {
    reactTicks: 11, aimError: 0.028, turnRate: 5.5, speedScale: 1,
    trackingRate: 0.9, fireAngle: 0.12, headChance: 0.55, slideChance: 0.4,
    retreatChance: 1, crouchChance: 0.3, recoilCompensation: 0.95,
    loadoutWeights: [0.25, 0.25, 0.5],
  },
};

/**
 * Bot settings for a difficulty name.
 * @param {string} difficulty - 'easy', 'normal' or 'hard'.
 * @returns {object} The settings row.
 */
export function settingsFor(difficulty) {
  return SETTINGS[difficulty] || SETTINGS.normal;
}

/**
 * Yaw that faces from one point toward another.
 * @param {object} from - Start point {x, z}.
 * @param {object} to - Target point {x, z}.
 * @returns {number} The yaw in radians.
 */
export function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/**
 * Convert a desired world direction into a move vector for a yaw.
 * @param {object} dir - Desired horizontal direction {x, z}.
 * @param {number} yaw - Current heading.
 * @returns {{x: number, y: number}} Move input (y negative is forward).
 */
export function worldToMove(dir, yaw) {
  const { forward, right } = groundVectors(yaw);
  return {
    x: dir.x * right.x + dir.z * right.z,
    y: -(dir.x * forward.x + dir.z * forward.z),
  };
}

/**
 * Whether a candidate can be seen by the bot (line of sight to body or head).
 * @param {object} world - The collision world.
 * @param {object} me - The bot player.
 * @param {object} other - The candidate target.
 * @returns {boolean} True when visible.
 */
function canSee(world, me, other) {
  const eye = eyePosition(me);
  const chest = { x: other.pos.x, y: other.pos.y + 1.0, z: other.pos.z };
  if (lineOfSight(world, eye, chest)) return true;
  const headY = other.pos.y + (other.crouch ? 0.93 : 1.48);
  return lineOfSight(world, eye, { x: other.pos.x, y: headY, z: other.pos.z });
}

/**
 * Refresh the bot's snapshot decisions: who it can see, where to aim, where
 * to go. Runs on the reaction timer, so decisions lag behind the world.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The bot context (rng, memory, tick).
 * @param {object} settings - Difficulty settings.
 * @param {object} map - The map definition.
 * @param {object} world - The collision world.
 * @returns {void}
 */
export function decideBot(state, me, ctx, settings, map, world) {
  const memory = ctx.memory;
  const candidates = [];
  for (const other of state.players) {
    if (other.id === me.id || !other.alive) continue;
    if (ctx.mode === 'teams' && me.team !== null && me.team !== undefined
      && other.team === me.team) continue;
    candidates.push({
      player: other,
      dist: Math.hypot(other.pos.x - me.pos.x, other.pos.y - me.pos.y, other.pos.z - me.pos.z),
    });
  }
  candidates.sort((a, b) => a.dist - b.dist);

  let visible = null;
  for (const candidate of candidates) {
    if (canSee(world, me, candidate.player)) {
      visible = candidate;
      break;
    }
  }

  if (visible) {
    if (memory.targetId !== visible.player.id) {
      memory.targetId = visible.player.id;
      memory.targetSinceTick = ctx.tick;
      memory.trackTicks = 0;
    } else {
      memory.trackTicks = (memory.trackTicks || 0) + settings.reactTicks;
    }
    memory.visibleId = visible.player.id;
    memory.visibleDist = visible.dist;
    memory.targetPos = { ...visible.player.pos };
    memory.targetCrouch = Boolean(visible.player.crouch);
    memory.lastSeenPos = { ...visible.player.pos };
    memory.lastSeenTick = ctx.tick;
    const targetSpeed = Math.hypot(visible.player.vel.x, visible.player.vel.z);
    const trackFactor = clamp(
      1 - (memory.trackTicks / 60) * settings.trackingRate, 0.35, 1,
    );
    const error = settings.aimError
      * (1 + visible.dist * 0.025) * (1 + targetSpeed * 0.22) * trackFactor;
    if (memory.aimTargetId !== visible.player.id) {
      memory.aimTargetId = visible.player.id;
      memory.aimHead = ctx.rng.chance(settings.headChance);
    }
    memory.aimErrYaw = ctx.rng.range(-error, error);
    memory.aimErrPitch = ctx.rng.range(-error * 0.6, error * 0.6);
    memory.intent = 'fight';
    if (ctx.rng.chance(0.4)) {
      memory.strafeDir = ctx.rng.chance(0.5) ? 1 : -1;
    }
    memory.crouchMode = visible.dist > 14 && ctx.rng.chance(settings.crouchChance);
  } else {
    memory.visibleId = null;
    memory.visibleDist = 0;
    memory.chargingBot = false;
    memory.crouchMode = false;
    // Low health means a trip to a health pack (easy bots rarely bother).
    let pack = null;
    if (me.hp < 40 && ctx.rng.chance(settings.retreatChance)) {
      let bestDist = Infinity;
      for (const entry of state.packs) {
        if (!entry.active) continue;
        const dist = Math.hypot(entry.x - me.pos.x, entry.z - me.pos.z);
        if (dist < bestDist) {
          bestDist = dist;
          pack = entry;
        }
      }
    }
    const destReached = memory.dest && Math.hypot(
      memory.dest.x - me.pos.x, memory.dest.z - me.pos.z,
    ) < 2 && Math.abs(memory.dest.y - me.pos.y) < 1.5;
    if (pack && !(destReached && memory.intent === 'pack')) {
      memory.intent = 'pack';
      memory.dest = { x: pack.x, y: pack.y, z: pack.z };
    } else if (memory.lastSeenPos && ctx.tick - (memory.lastSeenTick || 0) < 300
      && !(memory.intent === 'hunt' && destReached)) {
      memory.intent = 'hunt';
      memory.dest = { ...memory.lastSeenPos };
    } else {
      if (memory.intent !== 'roam' || !memory.dest || destReached) {
        pickRoamDest(state, memory, ctx, settings, map);
      }
      memory.intent = 'roam';
    }
  }

  // Swap to the Pop pistol while the main blaster is empty (not on easy).
  const mainAmmo = me.ammo[me.weaponMain] || 0;
  const popAmmo = me.ammo.pop || 0;
  if (settings !== SETTINGS.easy && ctx.tick - (memory.lastSwapTick || -1000) > 90) {
    if (me.currentWeapon === me.weaponMain && mainAmmo <= 0 && popAmmo > 0) {
      memory.wantSwap = true;
    } else if (me.currentWeapon === 'pop' && popAmmo <= 0 && mainAmmo > 0) {
      memory.wantSwap = true;
    }
  }

  refreshPath(state, me, ctx, memory, map);
}

/**
 * Choose a roaming destination: a random nav node, a high point on hard, or
 * a spawn point for variety.
 * @param {object} state - The game state.
 * @param {object} memory - The bot memory to fill.
 * @param {object} ctx - The bot context.
 * @param {object} settings - Difficulty settings.
 * @param {object} map - The map definition.
 * @returns {void}
 */
function pickRoamDest(state, memory, ctx, settings, map) {
  const roll = ctx.rng.next();
  if (settings === SETTINGS.hard && roll < 0.4 && map.highPoints.length > 0) {
    memory.dest = { ...ctx.rng.pick(map.highPoints) };
    return;
  }
  if (roll < 0.55) {
    const graph = getMapNav(map);
    if (graph.nodes.length > 0) {
      const node = graph.nodes[ctx.rng.int(0, graph.nodes.length - 1)];
      memory.dest = { ...node.pos };
      return;
    }
  }
  const spots = map.spawns.concat(map.highPoints || []);
  memory.dest = { ...ctx.rng.pick(spots) };
  void state;
}

/**
 * Rebuild the nav path to the current destination when it changed or ended.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} ctx - The bot context.
 * @param {object} memory - The bot memory.
 * @param {object} map - The map definition.
 * @returns {void}
 */
function refreshPath(state, me, ctx, memory, map) {
  const dest = memory.dest;
  const key = dest ? `${dest.x.toFixed(1)},${dest.y.toFixed(1)},${dest.z.toFixed(1)}` : '';
  const reached = memory.pathIndex !== undefined && memory.path
    && memory.pathIndex >= memory.path.length;
  if (!dest || (key === memory.pathKey && !reached)) {
    return;
  }
  if (key !== memory.pathKey || reached) {
    const graph = getMapNav(map);
    const path = findPath(graph, me.pos, dest) || [];
    path.push({ x: dest.x, y: dest.y, z: dest.z });
    memory.path = path;
    memory.pathIndex = 0;
    memory.pathKey = key;
  }
  void state;
}

/**
 * Pick a sidestep direction when the bot is pressed against a wall, scored
 * by clear ground ahead and rough alignment with the intended direction.
 * @param {object} me - The bot player.
 * @param {object} world - The collision world.
 * @param {object} memory - The bot memory (holds the intended direction).
 * @param {object} ctx - The bot context.
 * @returns {{x: number, z: number}} A unit horizontal direction.
 */
export function pickRecoveryDirection(me, world, memory, ctx) {
  const base = memory.moveDirWorld && Math.hypot(memory.moveDirWorld.x, memory.moveDirWorld.z) > 0.01
    ? memory.moveDirWorld
    : { x: -Math.sin(memory.aimYaw || 0), z: -Math.cos(memory.aimYaw || 0) };
  const baseLen = Math.hypot(base.x, base.z) || 1;
  const baseX = base.x / baseLen;
  const baseZ = base.z / baseLen;
  const toCentreLen = Math.hypot(-me.pos.x, -me.pos.z) || 1;
  let best = { x: -baseZ, z: baseX };
  let bestScore = -Infinity;
  for (const degrees of [90, -90, 45, -45, 135, -135, 180]) {
    const rad = (degrees * Math.PI) / 180;
    const dir = {
      x: baseX * Math.cos(rad) - baseZ * Math.sin(rad),
      z: baseX * Math.sin(rad) + baseZ * Math.cos(rad),
    };
    const aheadX = me.pos.x + dir.x * 3;
    const aheadZ = me.pos.z + dir.z * 3;
    let score = ctx.rng.next() * 0.4 + (dir.x * -me.pos.x + dir.z * -me.pos.z) / toCentreLen * 0.3;
    const ground = groundHeightAt(world, aheadX, aheadZ, me.pos.y + 1.2);
    if (ground !== null && Math.abs(ground - me.pos.y) < 1.3) {
      score += 2;
    }
    const eye = eyePosition(me);
    if (lineOfSight(world, eye, { x: aheadX, y: me.pos.y + 1.2, z: aheadZ })) {
      score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = dir;
    }
  }
  return { x: best.x, z: best.z };
}


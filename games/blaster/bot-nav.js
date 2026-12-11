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
    barrelChance: 0.15, contestChance: 0.2,
    loadoutWeights: [0.6, 0.25, 0.15],
  },
  normal: {
    reactTicks: 17, aimError: 0.03, turnRate: 3.6, speedScale: 0.95,
    trackingRate: 0.75, fireAngle: 0.2, headChance: 0.45, slideChance: 0.15,
    retreatChance: 0.85, crouchChance: 0.15, recoilCompensation: 0.65,
    barrelChance: 0.55, contestChance: 0.55,
    loadoutWeights: [0.4, 0.3, 0.3],
  },
  hard: {
    reactTicks: 11, aimError: 0.028, turnRate: 5.5, speedScale: 1,
    trackingRate: 0.9, fireAngle: 0.12, headChance: 0.55, slideChance: 0.4,
    retreatChance: 1, crouchChance: 0.3, recoilCompensation: 0.95,
    barrelChance: 0.8, contestChance: 0.9,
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
    // A barrel standing next to the target is worth a shot of its own:
    // the bot aims at it instead (only what it can actually see).
    memory.propTargetId = null;
    memory.propTargetPos = null;
    const eye = eyePosition(me);
    for (const prop of state.props || []) {
      if (prop.type !== 'barrel' || prop.hidden || prop.fusing) continue;
      const enemyDist = Math.hypot(
        visible.player.pos.x - prop.x, visible.player.pos.z - (prop.z || 0),
      );
      const blast = (prop.blastRadius || 4.6) - 0.4;
      if (enemyDist > blast) continue;
      const barrelDist = Math.hypot(prop.x - me.pos.x, prop.z - (prop.z || 0));
      if (barrelDist > 30) continue;
      const centre = { x: prop.x, y: prop.y + 0.6, z: prop.z || 0 };
      if (!lineOfSight(world, eye, centre)) continue;
      if (!ctx.rng.chance(settings.barrelChance || 0)) continue;
      memory.propTargetId = prop.id;
      memory.propTargetPos = centre;
      memory.propDist = barrelDist;
      memory.propTargetSinceTick = ctx.tick;
      break;
    }
    memory.intent = 'fight';
    if (ctx.rng.chance(0.4)) {
      memory.strafeDir = ctx.rng.chance(0.5) ? 1 : -1;
    }
    memory.crouchMode = visible.dist > 14 && ctx.rng.chance(settings.crouchChance);
  } else {
    memory.visibleId = null;
    memory.visibleDist = 0;
    memory.propTargetId = null;
    memory.propTargetPos = null;
    memory.chargingBot = false;
    memory.crouchMode = false;
    // Supplies: low health means a health pedestal (easy bots rarely
    // bother); otherwise a ready overcharge is worth contesting.
    let supply = null;
    let supplyIntent = 'pack';
    const pedestals = (state.props || []).filter(
      (prop) => prop.type === 'pedestal' && prop.ready,
    );
    if (me.hp < 40 && ctx.rng.chance(settings.retreatChance)) {
      let bestDist = Infinity;
      for (const entry of pedestals) {
        if (entry.item !== 'health') continue;
        const dist = Math.hypot(entry.x - me.pos.x, entry.z - (entry.z || 0));
        if (dist < bestDist) {
          bestDist = dist;
          supply = entry;
        }
      }
    }
    if (!supply) {
      const overcharge = pedestals.find((prop) => prop.item === 'overcharge') || null;
      if (overcharge) {
        const dist = Math.hypot(
          overcharge.x - me.pos.x, (overcharge.z || 0) - me.pos.z,
        );
        if ((settings === SETTINGS.hard || dist < 20)
          && ctx.rng.chance(settings.contestChance || 0)) {
          supply = overcharge;
          supplyIntent = 'contest';
        }
      }
    }
    const destReached = memory.dest && Math.hypot(
      memory.dest.x - me.pos.x, memory.dest.z - me.pos.z,
    ) < 2 && Math.abs(memory.dest.y - me.pos.y) < 1.5;
    if (supply && !(destReached && memory.intent === supplyIntent)) {
      memory.intent = supplyIntent;
      memory.dest = { x: supply.x, y: supply.y, z: supply.z || 0 };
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
 * Whether two XZ segments touch or cross (collinear overlaps included,
 * since a lane can run straight through a gate gap).
 * @param {number} ax - First segment start x. @param {number} az - Start z.
 * @param {number} bx - First segment end x. @param {number} bz - End z.
 * @param {number} cx - Second segment start x. @param {number} cz - Start z.
 * @param {number} dx - Second segment end x. @param {number} dz - End z.
 * @returns {boolean} True when the segments meet.
 */
function segmentsCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const cross = (ox, oz, px, pz, qx, qz) => (px - ox) * (qz - oz) - (pz - oz) * (qx - ox);
  const onSegment = (px, pz, qx, qz, rx, rz) => qx >= Math.min(px, rx) - 1e-9
    && qx <= Math.max(px, rx) + 1e-9 && qz >= Math.min(pz, rz) - 1e-9
    && qz <= Math.max(pz, rz) + 1e-9;
  const d1 = cross(cx, cz, dx, dz, ax, az);
  const d2 = cross(cx, cz, dx, dz, bx, bz);
  const d3 = cross(ax, az, bx, bz, cx, cz);
  const d4 = cross(ax, az, bx, bz, dx, dz);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))
    && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  if (Math.abs(d1) < 1e-9 && onSegment(cx, cz, ax, az, dx, dz)) return true;
  if (Math.abs(d2) < 1e-9 && onSegment(cx, cz, bx, bz, dx, dz)) return true;
  if (Math.abs(d3) < 1e-9 && onSegment(ax, az, cx, cz, bx, bz)) return true;
  return Math.abs(d4) < 1e-9 && onSegment(ax, az, dx, dz, bx, bz);
}

/**
 * Whether a nav edge would walk through a closed gate: the edge's XZ
 * segment crosses the gate panel and both ends are at gate height.
 * @param {object} a - Edge start {x, y, z}.
 * @param {object} b - Edge end {x, y, z}.
 * @param {object} gate - The closed gate prop.
 * @returns {boolean} True when the edge is blocked by the gate.
 */
function edgeCrossesGate(a, b, gate) {
  if (a.y > gate.y + 1.8 || b.y > gate.y + 1.8) return false;
  const angle = gate.angle || 0;
  const half = (gate.w || 2.7) / 2;
  const gx = gate.x;
  const gz = gate.z || 0;
  return segmentsCross(
    a.x, a.z, b.x, b.z,
    gx - Math.cos(angle) * half, gz - Math.sin(angle) * half,
    gx + Math.cos(angle) * half, gz + Math.sin(angle) * half,
  );
}

/**
 * The nav graph with edges through currently closed gates removed, so
 * bots route around a shut flank (and use it again once a switch --
 * touched or shot -- opens it). The base graph is never mutated.
 * @param {object} graph - The cached augmented graph.
 * @param {Array<object>} props - The live props.
 * @returns {object} The graph to path on.
 */
function graphWithClosedGates(graph, props) {
  const closed = (props || []).filter(
    (prop) => prop.type === 'gate' && (prop.open01 || 0) < 0.8,
  );
  if (closed.length === 0) {
    return graph;
  }
  const adjacency = graph.adjacency.map((list, index) => list.filter(
    (edge) => !closed.some(
      (gate) => edgeCrossesGate(graph.nodes[index].pos, graph.nodes[edge.to].pos, gate),
    ),
  ));
  return { ...graph, adjacency };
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
    const graph = graphWithClosedGates(getMapNav(map), state.props);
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


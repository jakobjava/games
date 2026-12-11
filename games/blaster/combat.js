import { raycast } from '../../src/engine/ray3d.js';
import { fromYawPitch, normalize } from '../../src/engine/vec3.js';
import { CROUCH_HEIGHT } from './movement.js';
import { PLAYER_HEIGHT } from '../../src/engine/mover3d.js';
import { WEAPONS, damageForShot, spreadFor } from './weapons.js';
import { applyDamage, isOpponent } from './rules.js';

const MAX_RANGE = 160;
const HEAD_RADIUS = 0.32;

/**
 * Eye position for a player-like object (feet pos, crouch-aware height).
 * @param {object} player - Player with pos and crouch.
 * @returns {{x: number, y: number, z: number}} The eye point.
 */
export function eyePosition(player) {
  const height = player.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT;
  return {
    x: player.pos.x,
    y: player.pos.y + height - 0.25,
    z: player.pos.z,
  };
}

/**
 * Snapshot of where everyone stood, for lag compensation. Prefer the
 * framework history (ctx.historyAt) when the simulation provides it, then
 * fall back to the buffer recorded in the state, then to current positions.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {number} tick - The tick the shooter was looking at.
 * @returns {object} Map of player id to {x, y, z, crouch, alive}.
 */
export function historyPositions(state, ctx, tick) {
  if (ctx && typeof ctx.historyAt === 'function') {
    const recorded = ctx.historyAt(tick);
    if (recorded) return recorded;
  }
  const buffer = state.positionHistory || [];
  if (buffer.length > 0) {
    let chosen = buffer[0];
    for (const entry of buffer) {
      if (entry.tick <= tick) chosen = entry;
      else break;
    }
    return chosen.positions;
  }
  return snapshotPositions(state);
}

/**
 * Current positions of every player, in the lag-compensation format.
 * @param {object} state - The game state.
 * @returns {object} Map of player id to {x, y, z, crouch, alive}.
 */
export function snapshotPositions(state) {
  const positions = {};
  for (const player of state.players) {
    positions[player.id] = {
      x: player.pos.x,
      y: player.pos.y,
      z: player.pos.z,
      crouch: Boolean(player.crouch),
      alive: Boolean(player.alive),
    };
  }
  return positions;
}

/**
 * Record one tick of positions in the state's fallback history buffer
 * (kept to just over a second, mirroring the framework's 60 tick ring).
 * @param {object} state - The game state.
 * @param {number} tick - The tick being recorded.
 * @returns {void}
 */
export function recordHistory(state, tick) {
  if (!state.positionHistory) state.positionHistory = [];
  state.positionHistory.push({ tick, positions: snapshotPositions(state) });
  while (state.positionHistory.length > 61) {
    state.positionHistory.shift();
  }
}

/**
 * Perturb a unit direction by a random cone angle, using the seeded rng.
 * @param {object} dir - Unit look direction.
 * @param {number} yaw - Shooter yaw (for the right vector).
 * @param {number} spread - Cone radius in radians.
 * @param {object} rng - The seeded simulation rng.
 * @returns {object} A new unit direction.
 */
function spreadDirection(dir, yaw, spread, rng) {
  if (spread <= 0) return dir;
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = {
    x: right.y * dir.z - right.z * dir.y,
    y: right.z * dir.x - right.x * dir.z,
    z: right.x * dir.y - right.y * dir.x,
  };
  const a = rng.range(-spread, spread);
  const b = rng.range(-spread, spread);
  return normalize({
    x: dir.x + right.x * a + up.x * b,
    y: dir.y + right.y * a + up.y * b,
    z: dir.z + right.z * a + up.z * b,
  });
}

/**
 * Resolve one shot (one trigger pull, Boomer pellets included) against
 * lag-compensated target positions and the world. Emits shot, hit and
 * headshot events; knockouts are announced by the damage rules.
 * @param {object} state - The game state.
 * @param {object} shooter - The player firing.
 * @param {object} shot - {weapon, chargeFrac} from weapons update.
 * @param {object} input - The shooter's input (viewTick for lag comp).
 * @param {object} ctx - The simulation context.
 * @param {object} world - The collision world.
 * @returns {void}
 */
export function resolveShot(state, shooter, shot, input, ctx, world) {
  const def = WEAPONS[shot.weapon] || WEAPONS.zapper;
  const chargeFrac = typeof shot.chargeFrac === 'number' ? shot.chargeFrac : 1;
  const origin = eyePosition(shooter);
  const baseDir = fromYawPitch(shooter.yaw || 0, shooter.pitch || 0);
  const viewTick = input && typeof input.viewTick === 'number'
    ? input.viewTick
    : (typeof ctx.tick === 'number' ? ctx.tick : 0);
  const past = historyPositions(state, ctx, viewTick);

  const targets = [];
  const byId = {};
  for (const player of state.players) {
    byId[player.id] = player;
    if (player.id === shooter.id || !player.alive) continue;
    if (!isOpponent(shooter, player, ctx)) continue;
    const seen = past[player.id];
    if (!seen || !seen.alive) continue;
    targets.push({
      kind: 'player',
      id: player.id,
      pos: { x: seen.x, y: seen.y, z: seen.z },
      height: seen.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT,
      radius: 0.4,
      headRadius: HEAD_RADIUS,
    });
  }

  const spread = spreadFor(shooter, shot.weapon, chargeFrac);
  for (let pellet = 0; pellet < def.pellets; pellet += 1) {
    const dir = spreadDirection(baseDir, shooter.yaw || 0, spread, ctx.rng);
    const hit = raycast(origin, dir, {
      world,
      targets,
      maxDist: MAX_RANGE,
      ignoreId: shooter.id,
    });
    const end = hit ? hit.point : {
      x: origin.x + dir.x * MAX_RANGE,
      y: origin.y + dir.y * MAX_RANGE,
      z: origin.z + dir.z * MAX_RANGE,
    };
    ctx.emit('shot', {
      playerId: shooter.id,
      weapon: shot.weapon,
      from: { x: origin.x, y: origin.y, z: origin.z },
      to: { x: end.x, y: end.y, z: end.z },
      charge: chargeFrac,
    });
    if (!hit || (hit.kind !== 'head' && hit.kind !== 'body')) {
      continue;
    }
    const victim = byId[hit.id];
    if (!victim) continue;
    const damage = damageForShot(shot.weapon, hit.kind === 'head', hit.distance, chargeFrac);
    applyDamage(state, victim, shooter, damage, ctx, shot.weapon, hit.kind === 'head', hit.point);
  }
}

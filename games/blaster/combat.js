import { raycast } from '../../src/engine/ray3d.js';
import { fromYawPitch, normalize } from '../../src/engine/vec3.js';
import { CROUCH_HEIGHT } from './movement.js';
import { PLAYER_HEIGHT } from '../../src/engine/mover3d.js';
import { WEAPONS, damageForShot, moveFracForPlayer, shotOffsetFor } from './weapons.js';
import { applyDamage, isOpponent } from './rules.js';
import { damageShotProp, raycastProps } from './prop-shots.js';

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
 * Snapshot of where everyone stood, for lag compensation: the framework
 * history at the shooter's view tick (recorded by the simulation outside
 * the state). Falls back to current positions when there is no recorded
 * history (for example when step runs outside a simulation).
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
 * Perturb a unit direction by a fixed recoil or pellet-pattern offset.
 * Deterministic by design: the same burst position always lands the same way.
 * @param {object} dir - Unit look direction.
 * @param {number} yaw - Shooter yaw (for the right vector).
 * @param {{x: number, y: number}} offset - Offset in radians (right, up).
 * @returns {object} A new unit direction.
 */
function offsetDirection(dir, yaw, offset) {
  if (!offset || (offset.x === 0 && offset.y === 0)) return dir;
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = {
    x: right.y * dir.z - right.z * dir.y,
    y: right.z * dir.x - right.x * dir.z,
    z: right.x * dir.y - right.y * dir.x,
  };
  return normalize({
    x: dir.x + right.x * offset.x + up.x * offset.y,
    y: dir.y + right.y * offset.x + up.y * offset.y,
    z: dir.z + right.z * offset.x + up.z * offset.y,
  });
}

/**
 * Resolve one shot (one trigger pull, Boomer pellets included) against
 * lag-compensated target positions, the world and any library props a
 * shot can hit (barrels, crates, switches, gates, moving platforms).
 * Emits shot, hit and headshot events; knockouts are announced by the
 * damage rules.
 * @param {object} state - The game state.
 * @param {object} shooter - The player firing.
 * @param {object} shot - {weapon, chargeFrac} from weapons update.
 * @param {object} input - The shooter's input (viewTick for lag comp).
 * @param {object} ctx - The simulation context.
 * @param {object} world - The collision world.
 * @param {Array<object>} [props] - The map props in state.
 * @returns {void}
 */
export function resolveShot(state, shooter, shot, input, ctx, world, props = []) {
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

  const recoilIndex = typeof shot.recoilIndex === 'number' ? shot.recoilIndex : 0;
  const moveFrac = moveFracForPlayer(shooter);
  for (let pellet = 0; pellet < def.pellets; pellet += 1) {
    const offset = shotOffsetFor(shot.weapon, recoilIndex, moveFrac, pellet, chargeFrac);
    const dir = offsetDirection(baseDir, shooter.yaw || 0, offset);
    const hit = raycast(origin, dir, {
      world,
      targets,
      maxDist: MAX_RANGE,
      ignoreId: shooter.id,
    });
    const propHit = raycastProps(props, origin, dir, MAX_RANGE);
    const propNearer = propHit && (!hit || propHit.dist < hit.distance - 1e-6);
    const end = propNearer ? propHit.point : (hit ? hit.point : {
      x: origin.x + dir.x * MAX_RANGE,
      y: origin.y + dir.y * MAX_RANGE,
      z: origin.z + dir.z * MAX_RANGE,
    });
    ctx.emit('shot', {
      playerId: shooter.id,
      weapon: shot.weapon,
      from: { x: origin.x, y: origin.y, z: origin.z },
      to: { x: end.x, y: end.y, z: end.z },
      charge: chargeFrac,
    });
    if (propNearer) {
      // A multi-pellet blast should not toggle a switch many times.
      if (!(propHit.prop.type === 'switch' && def.pellets > 1)) {
        damageShotProp(state, shooter, propHit.prop, ctx);
      }
      continue;
    }
    if (!hit || (hit.kind !== 'head' && hit.kind !== 'body')) {
      continue;
    }
    const victim = byId[hit.id];
    if (!victim) continue;
    const damage = damageForShot(shot.weapon, hit.kind === 'head', hit.distance, chargeFrac);
    applyDamage(state, victim, shooter, damage, ctx, shot.weapon, hit.kind === 'head', hit.point);
  }
}

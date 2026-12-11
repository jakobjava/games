import { movingBlockPosition } from '../../src/props/index.js';

// Moving-platform support for the character mover, plus client-side
// prediction of map jump pads and teleporters. The static world knows
// nothing of moving floors, so a player who starts a tick on a
// platform top is carried by its delta and set down on the new top.

/**
 * Moving-platform snapshots for one movement tick: where each platform
 * is now, where it moves this tick, and its old and new top heights.
 * @param {object} state - The game state.
 * @param {number} time - Simulation time in seconds.
 * @returns {Array<object>} Platform records for applyMovement.
 */
export function platformsForTick(state, time) {
  const platforms = [];
  for (const prop of state.props || []) {
    if (prop.type !== 'movingBlock') continue;
    const next = movingBlockPosition(prop, time);
    const height = prop.h || 0.9;
    platforms.push({
      x: prop.x,
      y: prop.y,
      z: prop.z || 0,
      w: prop.w || 2.2,
      d: prop.d || 2.2,
      angle: prop.angle || 0,
      topOld: prop.y + height,
      top: next.y + height,
      dx: next.x - prop.x,
      dy: next.y - prop.y,
      dz: next.z - (prop.z || 0),
    });
  }
  return platforms;
}

/**
 * Moving-platform snapshots from a client view (for predictSelf): the
 * latest snapshot row gives each platform's place; one tick of travel
 * is a few centimetres, so the carry delta is left at zero here.
 * @param {object} view - The latest snapshot.
 * @param {object} map - The map definition named by the view.
 * @returns {Array<object>} Platform records for applyMovement.
 */
export function platformsFromView(view, map) {
  const defs = (map && map.propDefs) || [];
  const rows = (view && view.props) || [];
  const platforms = [];
  defs.forEach((def, index) => {
    if (def.type !== 'movingBlock') return;
    const row = rows[index];
    const x = row ? row[1] : def.x;
    const y = row ? row[2] : def.y;
    const z = row ? row[3] : (def.z || 0);
    const height = def.h !== undefined ? def.h : 0.9;
    platforms.push({
      x,
      y,
      z,
      w: def.w !== undefined ? def.w : 2.2,
      d: def.d !== undefined ? def.d : 2.2,
      angle: def.angle || 0,
      topOld: y + height,
      top: y + height,
      dx: 0,
      dy: 0,
      dz: 0,
    });
  });
  return platforms;
}

/**
 * Predicate and movement for the map's library jump pads and
 * teleporters on a predicted player, mirroring the host rules.
 * @param {object} defs - The map propDefs.
 * @param {object} player - The player-like object to mutate.
 * @returns {void}
 */
export function predictMapProps(defs, player) {
  if (!player || !player.pos) return;
  const list = defs || [];
  if ((player.padCooldown || 0) <= 0 && (player.grounded || player.vel.y <= 0)) {
    for (const def of list) {
      if (def.type !== 'jumpPad') continue;
      const angle = def.angle || 0;
      const dx = player.pos.x - def.x;
      const dz = player.pos.z - (def.z || 0);
      const along = dx * Math.cos(angle) + dz * Math.sin(angle);
      const across = -dx * Math.sin(angle) + dz * Math.cos(angle);
      if (Math.abs(along) > (def.w !== undefined ? def.w : 2.6) / 2 + 0.16) continue;
      if (Math.abs(across) > (def.d !== undefined ? def.d : 1.8) / 2 + 0.16) continue;
      if (Math.abs(player.pos.y - def.y) > 1.1) continue;
      const power = def.power !== undefined ? def.power : 7;
      player.vel.x = Math.cos(angle) * power;
      player.vel.z = Math.sin(angle) * power;
      player.vel.y = def.vy !== undefined ? def.vy : 10;
      player.grounded = false;
      player.slideJump = false;
      player.slideTime = 0;
      player.sliding = false;
      player.padCooldown = 0.6;
      break;
    }
  }
  for (const def of list) {
    if (def.type !== 'teleporter') continue;
    const radius = (def.r !== undefined ? def.r : 1.15) + 0.1;
    const dx = player.pos.x - def.x;
    const dz = player.pos.z - (def.z || 0);
    if (dx * dx + dz * dz > radius * radius) continue;
    if (Math.abs(player.pos.y - def.y) > 1.6) continue;
    const partner = list.find((other) => other.type === 'teleporter'
      && other.id !== def.id
      && (other.link || null) === (def.link || null));
    if (!partner) return;
    player.pos.x = partner.x;
    player.pos.z = partner.z || 0;
    player.pos.y = partner.y;
    player.grounded = false;
    return;
  }
}

/**
 * Advance moving-block positions to the current time (their carry and
 * support already happened inside movement for this tick).
 * @param {object} state - The game state.
 * @param {number} time - Simulation time in seconds.
 * @returns {void}
 */
export function updateMovingBlocks(state, time) {
  for (const prop of state.props || []) {
    if (prop.type !== 'movingBlock') continue;
    const next = movingBlockPosition(prop, time);
    prop.px = prop.x;
    prop.py = prop.y;
    prop.pz = prop.z || 0;
    prop.x = next.x;
    prop.y = next.y;
    prop.z = next.z;
  }
}

/**
 * Push players out of a moving platform's sides when their bodies
 * overlap it vertically but they are not riding or stepping onto it.
 * @param {object} state - The game state.
 * @returns {void}
 */
export function pushOutMovingBlocks(state) {
  for (const prop of state.props || []) {
    if (prop.type !== 'movingBlock') continue;
    const top = prop.y + (prop.h || 0.9);
    const angle = prop.angle || 0;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const vx = -uz;
    const vz = ux;
    const halfU = (prop.w || 2.2) / 2;
    const halfV = (prop.d || 2.2) / 2;
    for (const player of state.players) {
      if (!player.alive) continue;
      const feet = player.pos.y;
      const head = feet + (player.crouch ? 1.25 : 1.8);
      if (feet >= top - 0.05 || head <= prop.y || feet >= top - 0.55) continue;
      const dx = player.pos.x - prop.x;
      const dz = player.pos.z - (prop.z || 0);
      const localU = dx * ux + dz * uz;
      const localV = dx * vx + dz * vz;
      const reachU = halfU + 0.4;
      const reachV = halfV + 0.4;
      if (Math.abs(localU) >= reachU || Math.abs(localV) >= reachV) continue;
      const pushU = reachU - Math.abs(localU);
      const pushV = reachV - Math.abs(localV);
      const signU = localU >= 0 ? 1 : -1;
      const signV = localV >= 0 ? 1 : -1;
      if (pushU <= pushV) {
        player.pos.x += ux * signU * pushU;
        player.pos.z += uz * signU * pushU;
      } else {
        player.pos.x += vx * signV * pushV;
        player.pos.z += vz * signV * pushV;
      }
    }
  }
}


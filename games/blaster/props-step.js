import {
  createProps, movingBlockPosition, propsView,
  stepProps, takePedestal,
} from '../../src/props/index.js';
import { pushOutMovingBlocks, updateMovingBlocks } from './prop-platforms.js';
import {
  applyDamage, isOpponent, knockOut, playerName,
} from './rules.js';
import { OVERCHARGE_TIME } from './weapons.js';
import { CROUCH_HEIGHT } from './movement.js';
import { PLAYER_HEIGHT, PLAYER_RADIUS } from '../../src/engine/mover3d.js';
import {
  aabbOverlapsBlock, queryBox, surfaceTopInRect,
} from '../../src/engine/world3d.js';
import { getMapWorld, mapById } from './maps/index.js';

// How the shared props library plugs into Blaster's 3D movement, combat
// and health rules. The library owns prop behaviour and timers; this
// module owns the parts only a first-person game knows: standing on a
// moving platform (the static world mover has no dynamic floors),
// teleport exits at deck height, jump-pad launches leaving the ground,
// explosion damage and credit, and what a pedestal pickup does.
// Moving blocks are stepped here instead of inside stepProps because
// the character mover must treat their tops as floors; every other
// prop goes through stepProps in one call.

const STATIC_ROW_TYPES = new Set(['jumpPad', 'teleporter']);
const BLAST_DAMAGE_CENTER = 75;
const BLAST_DAMAGE_EDGE = 18;

/**
 * Create a map's props as fresh plain state for a round.
 * @param {object} map - The map definition, with library propDefs.
 * @returns {Array<object>} The props in state.
 */
export function createMapProps(map) {
  const props = createProps(map.propDefs || [], { dimension: '3d' });
  for (const prop of props) {
    if (prop.type === 'movingBlock') {
      const atZero = movingBlockPosition(prop, 0);
      prop.x = atZero.x;
      prop.y = atZero.y;
      prop.z = atZero.z;
      prop.px = atZero.x;
      prop.py = atZero.y;
      prop.pz = atZero.z;
    }
  }
  return props;
}

/**
 * Compact snapshot rows for the view: static props (jump pads and
 * teleporters) ride in the map definition every client already has,
 * so their rows are null and only changing props take snapshot space.
 * Every row is absolute (a client may apply it over any earlier
 * snapshot), and element 0 is a digit instead of the type name, which
 * the row index already carries.
 * @param {Array<object>} props - The live props in state.
 * @returns {Array} Rows aligned with the props array, or null entries.
 */
export function propRowsForView(props) {
  const list = props || [];
  const rows = propsView(list);
  return rows.map((row, index) => {
    const prop = list[index];
    if (!row || (prop && STATIC_ROW_TYPES.has(prop.type))) {
      return null;
    }
    row[0] = 0;
    // Trailing zeroes (b and the hit flash) can be dropped: absent
    // reads back as unset/false in applyPropsView and the builders.
    if (row[6] === 0 && row[7] === 0) {
      row.length = 6;
    } else if (row[7] === 0) {
      row.length = 7;
    }
    return row;
  });
}

/**
 * Apply direct blast damage (self-damage at half without credit, or a
 * no-attacker blast), crediting knockouts through knockOut.
 * @param {object} state - The game state.
 * @param {object} victim - The player taking damage.
 * @param {number} amount - Damage amount.
 * @param {object} ctx - The simulation context.
 * @param {object} point - Blast centre, for the hit event.
 * @returns {void}
 */
function directBlastDamage(state, victim, amount, ctx, point) {
  victim.hp = Math.max(0, victim.hp - amount);
  victim.lastDamageAt = ctx.time;
  victim.lastHitBy = victim.id;
  ctx.emit('hit', {
    playerId: victim.id,
    byId: victim.id,
    weapon: 'barrel',
    damage: Math.round(amount * 10) / 10,
    headshot: false,
    x: point.x,
    y: point.y,
    z: point.z,
  });
  if (victim.hp <= 0) {
    knockOut(state, victim, null, ctx, 'barrel', false);
  }
}

/**
 * Damage and chain credit for one barrel explosion. The library has
 * already pushed bodies away; player damage stays with the game.
 * @param {object} state - The game state.
 * @param {object} source - The barrel prop that exploded.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function applyExplosion(state, source, ctx) {
  const radius = source.blastRadius || 4.6;
  const centre = { x: source.x, y: source.y + 0.6, z: source.z || 0 };
  const attackerId = state.propAttackers[source.id] || null;
  delete state.propAttackers[source.id];
  const attacker = attackerId
    ? state.players.find((player) => player.id === attackerId) || null
    : null;
  // Barrels caught in the blast inherit the credit when their own
  // staggered fuses run out.
  if (attacker) {
    for (const prop of state.props) {
      if (prop.type !== 'barrel' || prop.hidden || prop.id === source.id) continue;
      const dist = Math.hypot(prop.x - source.x, (prop.z || 0) - (source.z || 0));
      if (dist <= radius + (prop.r || 0.55) && !state.propAttackers[prop.id]) {
        state.propAttackers[prop.id] = attacker.id;
      }
    }
  }
  for (const player of state.players) {
    if (!player.alive) continue;
    const dist = Math.hypot(
      player.pos.x - centre.x,
      (player.pos.y + 0.95) - centre.y,
      player.pos.z - centre.z,
    );
    if (dist >= radius) continue;
    const amount = BLAST_DAMAGE_EDGE
      + (BLAST_DAMAGE_CENTER - BLAST_DAMAGE_EDGE) * (1 - dist / radius);
    if (attacker && attacker.id === player.id) {
      directBlastDamage(state, player, amount * 0.5, ctx, centre);
    } else if (attacker && isOpponent(attacker, player, ctx)) {
      applyDamage(state, player, attacker, amount, ctx, 'barrel', false, centre);
    } else if (!attacker) {
      directBlastDamage(state, player, amount, ctx, centre);
    }
  }
}

/**
 * Pick up ready pedestals under alive players: health heals 50 (only
 * when hurt), overcharge empowers blasters for a few seconds.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function takePedestalPickups(state, ctx) {
  for (const player of state.players) {
    if (!player.alive) continue;
    for (const prop of state.props) {
      if (prop.type !== 'pedestal' || !prop.ready) continue;
      const dist = Math.hypot(player.pos.x - prop.x, player.pos.z - (prop.z || 0));
      if (dist > 1.35 || Math.abs(player.pos.y - prop.y) > 1.7) continue;
      if (prop.item === 'health' && player.hp >= 100) continue;
      const item = takePedestal(state.props, ctx, prop, { bodyId: player.id });
      if (!item) continue;
      if (item === 'overcharge') {
        player.overcharge = OVERCHARGE_TIME;
        ctx.emit('pickup', {
          playerId: player.id, item: 'overcharge', hp: Math.round(player.hp),
          x: prop.x, y: prop.y, z: prop.z || 0,
        });
        ctx.emit('feed', { text: `${playerName(ctx, player.id)} grabbed overcharge.` });
      } else {
        player.hp = Math.min(100, player.hp + 50);
        ctx.emit('pickup', {
          playerId: player.id, item: 'health', hp: Math.round(player.hp),
          x: prop.x, y: prop.y, z: prop.z || 0,
        });
      }
      break;
    }
  }
}

/**
 * Blocks a player's body AABB penetrates at a position.
 * @param {object} world - The collision world.
 * @param {object} pos - Feet position.
 * @param {number} height - Body height.
 * @returns {Array<object>} Overlapping blocks.
 */
function bodyOverlapsAt(world, pos, height) {
  const aabb = {
    min: { x: pos.x - PLAYER_RADIUS, y: pos.y, z: pos.z - PLAYER_RADIUS },
    max: { x: pos.x + PLAYER_RADIUS, y: pos.y + height, z: pos.z + PLAYER_RADIUS },
  };
  return queryBox(world, aabb).filter((block) => aabbOverlapsBlock(aabb, block));
}

/**
 * Safety net after prop push-outs: a crate, barrel, gate or ferry can
 * shove a player a few centimetres into a world block (for example a
 * ferry arriving beside a deck corner). Move any such player to the
 * nearest spot clear of the world blocks, trying up onto the surface
 * first, so a body never ends a tick inside a solid.
 * @param {object} state - The game state.
 * @returns {void}
 */
function resolveWorldOverlaps(state) {
  const world = getMapWorld(mapById(state.mapId));
  for (const player of state.players) {
    if (!player.alive) continue;
    const height = player.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT;
    for (let pass = 0; pass < 3; pass += 1) {
      const blocks = bodyOverlapsAt(world, player.pos, height);
      if (blocks.length === 0) break;
      const candidates = [];
      for (const block of blocks) {
        const top = surfaceTopInRect(
          block,
          player.pos.x - PLAYER_RADIUS, player.pos.x + PLAYER_RADIUS,
          player.pos.z - PLAYER_RADIUS, player.pos.z + PLAYER_RADIUS,
        );
        if (top !== null && top >= player.pos.y) {
          candidates.push({ x: player.pos.x, y: top, z: player.pos.z });
        }
        candidates.push({ x: block.min.x - PLAYER_RADIUS - 0.01, y: player.pos.y, z: player.pos.z });
        candidates.push({ x: block.max.x + PLAYER_RADIUS + 0.01, y: player.pos.y, z: player.pos.z });
        candidates.push({ x: player.pos.x, y: player.pos.y, z: block.min.z - PLAYER_RADIUS - 0.01 });
        candidates.push({ x: player.pos.x, y: player.pos.y, z: block.max.z + PLAYER_RADIUS + 0.01 });
      }
      let best = null;
      for (const candidate of candidates) {
        const count = bodyOverlapsAt(world, candidate, height).length;
        const dist = Math.hypot(
          candidate.x - player.pos.x,
          candidate.y - player.pos.y,
          candidate.z - player.pos.z,
        );
        if (!best || count < best.count || (count === best.count && dist < best.dist)) {
          best = { candidate, count, dist };
        }
      }
      if (!best) break;
      player.pos.x = best.candidate.x;
      player.pos.y = best.candidate.y;
      player.pos.z = best.candidate.z;
      if (best.count === 0) break;
    }
  }
}

/**
 * Run one tick of map props after movement and combat: the library
 * steps every prop except moving blocks, then launches, teleports,
 * explosions and pedestal pickups get their first-person fixes.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {Array<object>} The library events this tick.
 */
export function applyPropsTick(state, ctx) {
  if (!state.propAttackers) state.propAttackers = {};
  const bodies = state.players.filter((player) => player.alive);
  const stepped = (state.props || []).filter((prop) => prop.type !== 'movingBlock');
  const events = stepProps(stepped, ctx, bodies, { dimension: '3d' });
  const byId = {};
  const playerById = {};
  for (const prop of state.props || []) byId[prop.id] = prop;
  for (const player of state.players) playerById[player.id] = player;

  for (const event of events) {
    const prop = byId[event.propId] || null;
    if (event.type === 'propHit' && event.kind === 'jump' && event.bodyId) {
      const player = playerById[event.bodyId];
      if (player && player.alive) {
        player.grounded = false;
        player.slideJump = false;
        player.slideTime = 0;
        player.sliding = false;
        player.padCooldown = 0.6;
      }
    } else if (event.type === 'teleport' && event.bodyId) {
      const player = playerById[event.bodyId];
      const partner = byId[event.toPropId] || null;
      if (player && player.alive && partner) {
        // The library keeps the entry height; a portal to a deck must
        // put the player on that deck, not inside its block.
        player.pos.y = partner.y;
        player.grounded = false;
      }
    } else if (event.type === 'propHit' && prop && prop.type === 'barrel'
      && event.bodyId && playerById[event.bodyId]) {
      if (!state.propAttackers[prop.id]) {
        state.propAttackers[prop.id] = event.bodyId;
      }
    } else if (event.type === 'explode' && prop) {
      applyExplosion(state, prop, ctx);
    }
  }

  updateMovingBlocks(state, ctx.time);
  pushOutMovingBlocks(state);
  resolveWorldOverlaps(state);
  takePedestalPickups(state, ctx);
  return events;
}

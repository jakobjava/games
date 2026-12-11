import { clamp, lerp } from '../../src/engine/math.js';
import { fromYawPitch } from '../../src/engine/vec3.js';
import { blockContainsPoint, groundHeightAt } from '../../src/engine/world3d.js';
import { GRAVITY } from './movement.js';
import { RECOVERY_TIME } from './recoil.js';

export { BOOMER_PATTERN, moveFracForPlayer, recoilOffset, shotOffsetFor, spreadFor } from './recoil.js';
export { RECOVERY_TIME };

export const MAIN_WEAPONS = ['zapper', 'boomer', 'longshot'];
export const SWAP_TIME = 0.35;
export const SPRINT_READY_TIME = 0.15;
export const ABILITY_COOLDOWN = 12;
export const PAD_LIFETIME = 8;
export const LONGSHOT_CHARGE_TIME = 0.8;
export const OVERCHARGE_TIME = 8;
export const OVERCHARGE_DAMAGE_MUL = 1.5;
export const OVERCHARGE_INTERVAL_MUL = 0.75;

export const WEAPONS = {
  zapper: {
    id: 'zapper',
    label: 'Zapper',
    interval: 0.1,
    auto: true,
    damageBody: 12,
    damageHead: 18,
    pellets: 1,
    magazine: 30,
    reloadTime: 1.8,
    falloffStart: 25,
    falloffEnd: 45,
    falloffMin: 0.6,
  },
  boomer: {
    id: 'boomer',
    label: 'Boomer',
    interval: 0.6,
    auto: true,
    damageBody: 9,
    damageHead: 13.5,
    pellets: 8,
    magazine: 2,
    reloadTime: 2.2,
    falloffStart: 8,
    falloffEnd: 20,
    falloffMin: 0.2,
  },
  longshot: {
    id: 'longshot',
    label: 'Longshot',
    interval: 0.1,
    auto: false,
    chargeShot: true,
    damageMin: 40,
    damageMax: 90,
    pellets: 1,
    magazine: 5,
    reloadTime: 2.4,
    falloffStart: Infinity,
    falloffEnd: Infinity,
    falloffMin: 1,
  },
  pop: {
    id: 'pop',
    label: 'Pop pistol',
    interval: 0.2,
    auto: false,
    damageBody: 22,
    damageHead: 33,
    pellets: 1,
    magazine: 10,
    reloadTime: 1.2,
    falloffStart: Infinity,
    falloffEnd: Infinity,
    falloffMin: 1,
  },
};

/**
 * Shrink a damage value for range, linearly between the falloff bounds.
 * @param {object} def - The weapon definition.
 * @param {number} distance - Shot distance in meters.
 * @param {number} damage - Undiminished damage.
 * @returns {number} The damage after falloff.
 */
export function falloffDamage(def, distance, damage) {
  if (!Number.isFinite(def.falloffStart) || distance <= def.falloffStart) {
    return damage;
  }
  if (distance >= def.falloffEnd) {
    return damage * def.falloffMin;
  }
  const frac = (distance - def.falloffStart) / (def.falloffEnd - def.falloffStart);
  return damage * (1 + (def.falloffMin - 1) * frac);
}

/**
 * Damage of one pellet at a range, before any health rules.
 * @param {string} weaponId - The blaster id.
 * @param {boolean} isHead - True for a head hit.
 * @param {number} distance - Shot distance in meters.
 * @param {number} [chargeFrac=1] - Longshot charge fraction 0..1.
 * @returns {number} The damage.
 */
export function damageForShot(weaponId, isHead, distance, chargeFrac = 1) {
  const def = WEAPONS[weaponId] || WEAPONS.zapper;
  let damage;
  if (def.chargeShot) {
    const base = lerp(def.damageMin, def.damageMax, clamp(chargeFrac, 0, 1));
    damage = isHead ? base * 2 : base;
  } else {
    damage = isHead ? def.damageHead : def.damageBody;
  }
  return falloffDamage(def, distance, damage);
}

/**
 * Reset a player's weapon fields for a fresh life.
 * @param {object} player - The player to reset.
 * @returns {void}
 */
export function resetWeapons(player) {
  player.weaponMain = player.loadout;
  player.currentWeapon = player.loadout;
  player.ammo = {
    zapper: WEAPONS.zapper.magazine,
    boomer: WEAPONS.boomer.magazine,
    longshot: WEAPONS.longshot.magazine,
    pop: WEAPONS.pop.magazine,
  };
  player.fireTimer = 0;
  player.reloadTimer = 0;
  player.swapTimer = 0;
  player.chargeTime = 0;
  player.charging = false;
  player.recoilIndex = 0;
  player.lastShotAt = -100;
  player.overcharge = 0;
  player.readyTimer = 0;
  player.wasSprinting = false;
  player.zooming = false;
}

/**
 * Read a held-button flag from a full or network-style input.
 * @param {object} input - The input object.
 * @param {string} name - The button name.
 * @returns {boolean} True when held.
 */
function downFlag(input, name) {
  if (input && input.down && input.down[name] === true) return true;
  return Boolean(input && input.buttons && input.buttons[name] === true);
}

/**
 * Read a pressed-button flag from a full or network-style input.
 * @param {object} input - The input object.
 * @param {string} name - The button name.
 * @returns {boolean} True when it went down this tick.
 */
function pressedFlag(input, name) {
  return Boolean(input && input.pressed && input.pressed[name] === true);
}

/**
 * Decrease a timer field toward zero.
 * @param {object} player - The player-like object to mutate.
 * @param {string} field - The timer field name.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function tickDown(player, field, dt) {
  if (typeof player[field] === 'number' && player[field] > 0) {
    player[field] = Math.max(0, player[field] - dt);
  }
}

/**
 * Start a reload of the current blaster.
 * @param {object} state - The game state (unused, kept for symmetry).
 * @param {object} player - The shooter.
 * @param {object} ctx - The simulation context.
 * @param {boolean} [announce=true] - Emit the reload-start event (false when
 *   an empty-click already announced the attempt this tick).
 * @returns {boolean} True when the reload started.
 */
function startReload(state, player, ctx, announce = true) {
  const def = WEAPONS[player.currentWeapon];
  if (!def || player.reloadTimer > 0) return false;
  if ((player.ammo[player.currentWeapon] || 0) >= def.magazine) return false;
  player.reloadTimer = def.reloadTime;
  player.charging = false;
  player.chargeTime = 0;
  if (announce) {
    ctx.emit('reload', { playerId: player.id, weapon: player.currentWeapon, done: false });
  }
  return true;
}

/**
 * Advance one player's blasters by a tick and collect the shots to fire.
 *
 * Handles reload and swap timers, Longshot charging (a shot is returned on
 * release), semi-automatic Pop pistol clicks, automatic fire, the sprint
 * ready delay, spawn protection ending on the first shot, and throwing the
 * bounce pad ability. Shots come back as {weapon, chargeFrac} for combat
 * to resolve; ammo is spent here.
 * @param {object} state - The game state.
 * @param {object} player - The shooter (must be alive; movement already ran).
 * @param {object} input - The player's sanitized input.
 * @param {object} ctx - The simulation context.
 * @returns {Array<object>} Shots fired this tick.
 */
export function updateWeapons(state, player, input, ctx) {
  const shots = [];
  if (!player || !player.alive) return shots;
  const dt = ctx.dt;

  tickDown(player, 'fireTimer', dt);
  tickDown(player, 'swapTimer', dt);
  tickDown(player, 'readyTimer', dt);
  tickDown(player, 'abilityCd', dt);
  if (typeof player.recoilIndex !== 'number') player.recoilIndex = 0;
  const now = typeof ctx.time === 'number' && Number.isFinite(ctx.time) ? ctx.time : 0;
  if (now > 0 && typeof player.lastShotAt === 'number'
    && now - player.lastShotAt > RECOVERY_TIME) {
    player.recoilIndex = 0;
  }

  // Sprinting puts the blaster away; it needs a short ready time after.
  if (player.wasSprinting && !player.sprinting) {
    player.readyTimer = SPRINT_READY_TIME;
  }
  player.wasSprinting = Boolean(player.sprinting);

  // Reload running for the current blaster.
  if (player.reloadTimer > 0) {
    player.reloadTimer = Math.max(0, player.reloadTimer - dt);
    if (player.reloadTimer <= 0) {
      const def = WEAPONS[player.currentWeapon];
      player.ammo[player.currentWeapon] = def.magazine;
      ctx.emit('reload', { playerId: player.id, weapon: player.currentWeapon, done: true });
    }
  }

  // Swap main and sidearm.
  if (pressedFlag(input, 'alt')) {
    const other = player.currentWeapon === 'pop' ? player.weaponMain : 'pop';
    if (other !== player.currentWeapon) {
      player.currentWeapon = other;
      player.swapTimer = SWAP_TIME;
      player.reloadTimer = 0;
      player.charging = false;
      player.chargeTime = 0;
      player.recoilIndex = 0;
      player.fireTimer = Math.max(player.fireTimer || 0, SWAP_TIME);
      ctx.emit('swap', { playerId: player.id, weapon: other });
    }
  }

  if (pressedFlag(input, 'reload')) {
    startReload(state, player, ctx);
  }

  // Bounce pad ability: throw an arcing pad that lands as a jump pad.
  if (pressedFlag(input, 'ability') && (player.abilityCd || 0) <= 0) {
    player.abilityCd = ABILITY_COOLDOWN;
    const dir = fromYawPitch(player.yaw || 0, player.pitch || 0);
    const eye = {
      x: player.pos.x + dir.x * 0.6,
      y: player.pos.y + 1.4 + dir.y * 0.6,
      z: player.pos.z + dir.z * 0.6,
    };
    state.projectiles.push({
      id: state.nextProjectileId,
      ownerId: player.id,
      x: eye.x,
      y: eye.y,
      z: eye.z,
      vx: dir.x * 11,
      vy: dir.y * 11 + 5.5,
      vz: dir.z * 11,
      yaw: player.yaw || 0,
    });
    state.nextProjectileId += 1;
    ctx.emit('throwPad', {
      playerId: player.id, x: eye.x, y: eye.y, z: eye.z,
    });
  }

  const def = WEAPONS[player.currentWeapon];
  if (!def) return shots;
  const busy = (player.reloadTimer || 0) > 0 || (player.swapTimer || 0) > 0
    || player.sprinting || (player.readyTimer || 0) > 0;
  const primaryDown = downFlag(input, 'primary');
  const primaryPressed = pressedFlag(input, 'primary');
  const pushShot = (weapon, chargeFrac) => {
    shots.push({ weapon, chargeFrac, recoilIndex: player.recoilIndex || 0 });
    player.recoilIndex = (player.recoilIndex || 0) + 1;
    player.lastShotAt = now;
  };

  // Longshot: charge while held, fire on release.
  if (def.chargeShot) {
    if (busy) {
      player.charging = false;
      player.chargeTime = 0;
      return shots;
    }
    if (primaryDown && (player.ammo.longshot || 0) > 0) {
      player.charging = true;
      player.chargeTime = Math.min(LONGSHOT_CHARGE_TIME, (player.chargeTime || 0) + dt);
      return shots;
    }
    if (player.charging) {
      const chargeFrac = clamp((player.chargeTime || 0) / LONGSHOT_CHARGE_TIME, 0, 1);
      player.charging = false;
      player.chargeTime = 0;
      if ((player.ammo.longshot || 0) > 0) {
        player.ammo.longshot -= 1;
        player.fireTimer = def.interval * ((player.overcharge || 0) > 0 ? OVERCHARGE_INTERVAL_MUL : 1);
        player.protection = 0;
        pushShot('longshot', chargeFrac);
      }
    }
    if (primaryDown && primaryPressed && (player.ammo.longshot || 0) <= 0) {
      ctx.emit('emptyClick', { playerId: player.id, weapon: 'longshot' });
      startReload(state, player, ctx, false);
    }
    return shots;
  }

  // Other blasters: automatic fire while held, Pop pistol on each click.
  if (busy) return shots;
  const wantsFire = def.auto ? primaryDown : primaryPressed;
  if (!wantsFire) return shots;
  if ((player.fireTimer || 0) > 0) return shots;
  if ((player.ammo[player.currentWeapon] || 0) <= 0) {
    ctx.emit('emptyClick', { playerId: player.id, weapon: player.currentWeapon });
    startReload(state, player, ctx, false);
    return shots;
  }
  player.ammo[player.currentWeapon] -= 1;
  player.fireTimer = def.interval * ((player.overcharge || 0) > 0 ? OVERCHARGE_INTERVAL_MUL : 1);
  player.protection = 0;
  pushShot(player.currentWeapon, 1);
  return shots;
}

/**
 * Move thrown bounce pads through the air and land them as pads.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {object} world - The collision world.
 * @returns {void}
 */
export function updateProjectiles(state, ctx, world) {
  const dt = ctx.dt;
  const remaining = [];
  for (const shot of state.projectiles) {
    const prevX = shot.x;
    const prevY = shot.y;
    const prevZ = shot.z;
    shot.vy -= GRAVITY * dt;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.z += shot.vz * dt;
    // A pad that flies into a wall lands where it was thrown from instead
    // of tunnelling through (or on top of) the block it hit.
    const insideBlock = world.blocks.some((block) => blockContainsPoint(block, shot));
    if (insideBlock) {
      const ground = groundHeightAt(world, prevX, prevZ, prevY + 1);
      state.pads.push({
        id: state.nextPadId,
        ownerId: shot.ownerId,
        x: prevX,
        y: ground === null ? prevY : ground,
        z: prevZ,
        yaw: shot.yaw,
        life: PAD_LIFETIME,
      });
      state.nextPadId += 1;
      continue;
    }
    const ground = groundHeightAt(world, shot.x, shot.z, shot.y + 1);
    if (ground !== null && shot.y <= ground + 0.15) {
      state.pads.push({
        id: state.nextPadId,
        ownerId: shot.ownerId,
        x: shot.x,
        y: ground,
        z: shot.z,
        yaw: shot.yaw,
        life: PAD_LIFETIME,
      });
      state.nextPadId += 1;
      continue;
    }
    if (shot.y < -20 || shot.y > 80 || Math.abs(shot.x) > 80 || Math.abs(shot.z) > 80) {
      continue;
    }
    remaining.push(shot);
  }
  state.projectiles = remaining;
}

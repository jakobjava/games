import { clamp } from '../../src/engine/math.js';

/** Seconds without firing before the recoil pattern resets to the first shot. */
export const RECOVERY_TIME = 0.35;

/**
 * Fixed Boomer pellet offsets in radians (right, up). One pellet sits exactly
 * on the crosshair; the rest form a learnable diamond around it.
 */
export const BOOMER_PATTERN = [
  { x: 0, y: 0 },
  { x: 0.045, y: 0 },
  { x: -0.045, y: 0 },
  { x: 0, y: 0.045 },
  { x: 0, y: -0.045 },
  { x: 0.032, y: 0.032 },
  { x: -0.032, y: 0.032 },
  { x: 0.032, y: -0.032 },
];

/**
 * Movement amount (0 standing, about 1 at sprint speed) for accuracy scaling.
 * @param {object} player - The shooter (needs vel).
 * @returns {number} The movement fraction, clamped to 0..1.3.
 */
export function moveFracForPlayer(player) {
  const speed = player && player.vel ? Math.hypot(player.vel.x, player.vel.z) : 0;
  return clamp(speed / 9, 0, 1.3);
}

/**
 * Fixed recoil offset (radians, right and up) for a single-pellet blaster.
 * The first shot of a burst (recoilIndex 0) and a full-charge Longshot land
 * exactly on the crosshair; sustained fire climbs in a fixed pattern that
 * grows while moving, so it can be learned and pulled against. Boomer
 * pellets use BOOMER_PATTERN instead (see shotOffsetFor).
 * @param {string} weaponId - The blaster id.
 * @param {number} recoilIndex - Consecutive shots already fired in this burst.
 * @param {number} [moveFrac=0] - Movement fraction from moveFracForPlayer.
 * @param {number} [chargeFrac=1] - Longshot charge fraction 0..1.
 * @returns {{x: number, y: number}} The offset to apply to the aim direction.
 */
export function recoilOffset(weaponId, recoilIndex, moveFrac = 0, chargeFrac = 1) {
  const move = clamp(typeof moveFrac === 'number' && Number.isFinite(moveFrac) ? moveFrac : 0, 0, 1.3);
  const count = Math.max(0, Math.floor(recoilIndex || 0));
  if (weaponId === 'longshot') {
    const charge = clamp(typeof chargeFrac === 'number' && Number.isFinite(chargeFrac) ? chargeFrac : 1, 0, 1);
    return { x: 0, y: (1 - charge) * 0.009 * (1 + move * 0.5) };
  }
  if (count <= 0 || weaponId === 'boomer') {
    return { x: 0, y: 0 };
  }
  if (weaponId === 'pop') {
    const steps = Math.min(count, 4);
    return {
      x: (count % 2 === 1 ? -1 : 1) * 0.0016 * (1 + move * 0.8),
      y: steps * 0.0022 * (1 + move * 0.8),
    };
  }
  return {
    x: Math.sin(count * 0.9) * 0.0032 * (1 + move * 0.9),
    y: Math.min(count * 0.0018, 0.012) * (1 + move * 0.9),
  };
}

/**
 * Fixed angular offset (radians, right and up) for one pellet of a shot.
 * Pure and deterministic: the same burst position always shoots the same way.
 * @param {string} weaponId - The blaster id.
 * @param {number} recoilIndex - Consecutive shots already fired in this burst.
 * @param {number} [moveFrac=0] - Movement fraction from moveFracForPlayer.
 * @param {number} [pelletIndex=0] - Pellet number within the shot.
 * @param {number} [chargeFrac=1] - Longshot charge fraction 0..1.
 * @returns {{x: number, y: number}} The offset to apply to the aim direction.
 */
export function shotOffsetFor(weaponId, recoilIndex, moveFrac = 0, pelletIndex = 0, chargeFrac = 1) {
  const move = clamp(typeof moveFrac === 'number' && Number.isFinite(moveFrac) ? moveFrac : 0, 0, 1.3);
  const count = Math.max(0, Math.floor(recoilIndex || 0));
  if (weaponId === 'boomer') {
    const base = BOOMER_PATTERN[Math.abs(Math.floor(pelletIndex || 0)) % BOOMER_PATTERN.length];
    const climb = count > 0 ? Math.min(count * 0.004, 0.012) * (1 + move * 0.6) : 0;
    return { x: base.x, y: base.y + climb };
  }
  return recoilOffset(weaponId, count, move, chargeFrac);
}

/**
 * Angular offset magnitude of the next shot right now, for callers that only
 * need a size (no random spread is applied anywhere any more).
 * @param {object} player - The shooter (needs vel and recoilIndex).
 * @param {string} weaponId - The blaster id.
 * @param {number} [chargeFrac=1] - Longshot charge fraction 0..1.
 * @returns {number} The offset magnitude in radians.
 */
export function spreadFor(player, weaponId, chargeFrac = 1) {
  const offset = shotOffsetFor(
    weaponId,
    player && typeof player.recoilIndex === 'number' ? player.recoilIndex : 0,
    moveFracForPlayer(player),
    0,
    chargeFrac,
  );
  return Math.hypot(offset.x, offset.y);
}


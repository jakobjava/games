import { raycastWorld } from '../../src/engine/ray3d.js';

/** Eye height above the feet, in meters. */
export const EYE_HEIGHT = 1.62;

/** Chest height above the feet, in meters (aim and visibility point). */
export const CHEST_HEIGHT = 1.1;

/**
 * Horizontal forward direction for a yaw (yaw 0 looks down -Z, positive
 * yaw turns left).
 * @param {number} yaw - The look yaw in radians.
 * @returns {{x: number, z: number}} The forward vector on the floor.
 */
export function forwardFromYaw(yaw) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

/**
 * Horizontal right direction for a yaw.
 * @param {number} yaw - The look yaw in radians.
 * @returns {{x: number, z: number}} The right vector on the floor.
 */
export function rightFromYaw(yaw) {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

/**
 * Turn a tick input into a world-space wish direction: move.y is forward
 * (WASD up is negative), move.x strafes right, both relative to the look.
 * @param {object} input - The tick input, possibly partial.
 * @returns {{x: number, z: number}} The wish direction.
 */
export function wishDir(input) {
  const move = input && input.move ? input.move : { x: 0, y: 0 };
  const look = input && input.look ? input.look : { yaw: 0, pitch: 0 };
  const forward = forwardFromYaw(look.yaw || 0);
  const right = rightFromYaw(look.yaw || 0);
  const forwardAmount = -(move.y || 0);
  const rightAmount = move.x || 0;
  return {
    x: forward.x * forwardAmount + right.x * rightAmount,
    z: forward.z * forwardAmount + right.z * rightAmount,
  };
}

/**
 * The yaw that faces from one floor point toward another.
 * @param {{x: number, z: number}} from - The start point.
 * @param {{x: number, z: number}} to - The target point.
 * @returns {number} The yaw in radians.
 */
export function yawToFace(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/**
 * The 3D look direction for yaw and pitch.
 * @param {number} yaw - Yaw in radians (0 looks down -Z).
 * @param {number} pitch - Pitch in radians (positive looks up).
 * @returns {{x: number, y: number, z: number}} The unit look direction.
 */
export function lookDir(yaw, pitch) {
  const cosPitch = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

/**
 * Eye position for a player state.
 * @param {object} player - The player entity.
 * @returns {{x: number, y: number, z: number}} The eye point.
 */
export function eyePos(player) {
  return { x: player.pos.x, y: player.pos.y + EYE_HEIGHT, z: player.pos.z };
}

/**
 * Chest position for a player state.
 * @param {object} player - The player entity.
 * @returns {{x: number, y: number, z: number}} The chest point.
 */
export function chestPos(player) {
  return { x: player.pos.x, y: player.pos.y + CHEST_HEIGHT, z: player.pos.z };
}

/**
 * Whether the straight line from one player's eyes to another's chest is
 * clear of arena blocks (what a first-person player could actually see).
 * @param {object} world - The collision world.
 * @param {object} from - The looking player.
 * @param {object} to - The target player.
 * @returns {boolean} True when nothing blocks the view.
 */
export function hasLineOfSight(world, from, to) {
  const origin = eyePos(from);
  const target = chestPos(to);
  const direction = {
    x: target.x - origin.x,
    y: target.y - origin.y,
    z: target.z - origin.z,
  };
  const distance = Math.hypot(direction.x, direction.y, direction.z);
  if (distance <= 0) {
    return false;
  }
  const hit = raycastWorld(world, origin, direction, distance);
  return !hit || hit.distance >= distance - 0.05;
}

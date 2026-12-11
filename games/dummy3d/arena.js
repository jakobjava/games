import { createWorld } from '../../src/engine/world3d.js';

// The block arena, shared by the simulation world and the 3D meshes.
// `color` and `outline` are render-only; createWorld keeps just the box.
export const ARENA_BLOCKS = [
  { min: { x: -13, y: -1, z: -13 }, max: { x: 13, y: 0, z: 13 }, color: 'grass', outline: false },
  { min: { x: -13, y: 0, z: -13 }, max: { x: 13, y: 2.5, z: -12 }, color: 'stone', outline: false },
  { min: { x: -13, y: 0, z: 12 }, max: { x: 13, y: 2.5, z: 13 }, color: 'stone', outline: false },
  { min: { x: -13, y: 0, z: -12 }, max: { x: -12, y: 2.5, z: 12 }, color: 'stone', outline: false },
  { min: { x: 12, y: 0, z: -12 }, max: { x: 13, y: 2.5, z: 12 }, color: 'stone', outline: false },
  { min: { x: 3, y: 0, z: -5 }, max: { x: 5, y: 2, z: -3 }, color: 'wood', outline: 5 },
  { min: { x: 3.5, y: 2, z: -4.5 }, max: { x: 4.5, y: 3, z: -3.5 }, color: 'sand', outline: 5 },
  { min: { x: -6, y: 0, z: 3 }, max: { x: -3, y: 2, z: 5 }, color: 'wood', outline: 5 },
  { min: { x: -7, y: 0, z: -6 }, max: { x: -4, y: 0.4, z: -3 }, color: 'sand', outline: false },
  { min: { x: 5, y: 0, z: 4 }, max: { x: 8, y: 0.4, z: 6 }, color: 'sand', outline: false },
  { min: { x: -3.5, y: 0, z: -3.5 }, max: { x: -2.5, y: 3, z: -2.5 }, color: 'stone', outline: 5 },
  { min: { x: 2.5, y: 0, z: 2.5 }, max: { x: 3.5, y: 3, z: 3.5 }, color: 'stone', outline: 5 },
  { min: { x: -3.5, y: 0, z: 6 }, max: { x: -2.5, y: 1.2, z: 7 }, color: 'wood', outline: 5 },
];

// Spawn points on the floor (x, z), facing the arena center. The first
// slots start along the south edge, facing across the arena (yaw 0 looks
// down -Z, so a human sees the whole block arena on joining).
export const SPAWN_POINTS = [
  { x: 0, z: 10 },
  { x: -8, z: 10 },
  { x: 8, z: 10 },
  { x: -9, z: -9 },
  { x: 9, z: -9 },
  { x: -9, z: 9 },
  { x: 9, z: 9 },
  { x: 0, z: -10 },
];

let cachedWorld = null;

/**
 * Get the shared collision world for the arena, built once and reused
 * outside the game state like other static worlds.
 * @returns {object} The world from createWorld.
 */
export function getWorld() {
  if (!cachedWorld) {
    cachedWorld = createWorld(ARENA_BLOCKS);
  }
  return cachedWorld;
}

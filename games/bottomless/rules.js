// The numbers of Bottomless: hole sizes, the menu (what each size can
// swallow and what it is worth), speeds and timings.
import { SCENERY } from '../../src/props/scenery.js';

/** Seconds of play before the finale. */
export const PLAY_SECONDS = 120;
/** Finale length: 1.5 s settle, then the weigh-in. */
export const FINALE_SECONDS = 7.6;
/** Seconds the world keeps settling before the weigh-in starts. */
export const SETTLE_SECONDS = 1.5;
/** Double points during the last seconds. */
export const RUSH_SECONDS = 20;

/** Points needed to reach each size. Index 0 is size 1. */
export const SIZE_POINTS = [0, 15, 55, 150, 350, 720, 1350, 2350, 3700, 5400];
/** Hole radius in meters per size. */
export const SIZE_RADIUS = [0.95, 1.3, 1.75, 2.3, 3.0, 3.8, 4.8, 6.0, 7.2, 8.6];
/** The largest size. */
export const MAX_SIZE = SIZE_POINTS.length;

/** What each size unlocks: model name to [size needed, points]. */
export const MENU = {
  cone: [1, 1],
  flower: [1, 1],
  mushroom: [1, 1],
  pumpkin: [1, 2],
  duck: [1, 3],
  gnome: [1, 2],
  tulips: [1, 1],
  hydrant: [1, 2],
  mailbox: [2, 3],
  bin: [2, 3],
  bush: [2, 3],
  parcels: [2, 4],
  barrel: [2, 0],
  bench: [3, 6],
  sheep: [3, 8],
  hay: [3, 6],
  lamp: [3, 6],
  trafficLight: [3, 7],
  picnic: [3, 7],
  parasol: [4, 10],
  tree: [4, 11],
  pine: [4, 11],
  phoneBooth: [4, 13],
  slide: [4, 14],
  snackCart: [4, 15],
  car: [5, 22],
  taxi: [5, 26],
  statue: [5, 26],
  boat: [5, 24],
  tractor: [5, 28],
  fountain: [6, 40],
  iceCreamVan: [6, 45],
  digger: [6, 48],
  kiosk: [6, 45],
  bus: [7, 65],
  greenhouse: [7, 65],
  house: [8, 90],
  windmill: [8, 100],
  waterTower: [8, 100],
  barn: [9, 120],
  shop: [9, 130],
  crane: [9, 135],
  ferrisWheel: [10, 200],
  tower: [10, 180],
  clockTower: [10, 500],
};

/** Models that grow back after a while, so small holes never starve. */
export const REGROW_MAX_SIZE = 4;
export const REGROW_SECONDS = 24;

/** Movement. */
export const BASE_SPEED = 8.4;
export const SPEED_PER_SIZE = 0.72;
export const ACCELERATION = 9;
export const LUNGE_SECONDS = 0.34;
export const LUNGE_BOOST = 2.3;
export const LUNGE_COOLDOWN = 4;

/** Combo: keep eating within the window and every bite counts more. */
export const COMBO_WINDOW = 1.7;
export const COMBO_STEP = 7;
export const COMBO_MAX = 2;

/** Being swallowed: how long you are out and what it costs. */
export const OUT_SECONDS = 2.6;
export const SHIELD_SECONDS = 2.5;
export const SWALLOW_SHARE = 0.25;
export const SWALLOW_BASE = 12;

/** Barrels give indigestion: lost points and a slow, wobbly hole. */
export const BARREL_SHARE = 0.08;
export const SICK_SECONDS = 2;
export const SICK_SPEED = 0.5;

/** The golden duck: appears a few times per round, any size can take it. */
export const DUCK_TIMES = [25, 58, 92];
export const DUCK_SHARE = 0.15;
export const DUCK_MIN = 25;

/** The barrel comes from the props library with its own size. */
export const BARREL_RADIUS = 0.55;

/**
 * The size (1 to 10) for a number of points.
 * @param {number} points - The hole's points.
 * @returns {number} The size.
 */
export function sizeFor(points) {
  let size = 1;
  while (size < MAX_SIZE && points >= SIZE_POINTS[size]) size += 1;
  return size;
}

/**
 * The hole radius of a size.
 * @param {number} size - 1 to 10.
 * @returns {number} Radius in meters.
 */
export function radiusFor(size) {
  return SIZE_RADIUS[Math.min(MAX_SIZE, Math.max(1, Math.round(size))) - 1];
}

/**
 * Footprint radius of a menu item.
 * @param {string} type - Model name or 'barrel'.
 * @returns {number} Radius in meters.
 */
export function itemRadius(type) {
  return type === 'barrel' ? BARREL_RADIUS : SCENERY[type].r;
}

/**
 * The point multiplier of a combo count.
 * @param {number} combo - Items eaten in a row.
 * @returns {number} 1 to COMBO_MAX in quarter steps.
 */
export function comboMultiplier(combo) {
  return Math.min(COMBO_MAX, 1 + Math.floor((combo || 0) / COMBO_STEP) * 0.25);
}

/**
 * How many blocks along each side the town has.
 * @param {number} players - Participant count.
 * @returns {number} Blocks per side.
 */
export function townSize(players) {
  if (players <= 2) return 3;
  if (players <= 4) return 4;
  if (players <= 6) return 5;
  return 6;
}

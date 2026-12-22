// How many looks each model has. The simulation only needs the count (to
// pick one per item from the seed), so it does not import drawing code;
// tests check that it matches src/gfx/scenery/.
const COUNTS = {
  flower: 3, mushroom: 2, bush: 2, tree: 2, gnome: 3, parasol: 3, car: 4, house: 4, shop: 3, tower: 3,
};

/**
 * The number of variants of a model.
 * @param {string} type - Model name.
 * @returns {number} At least 1.
 */
export function sceneryVariantCount(type) {
  return COUNTS[type] ?? 1;
}

/**
 * Deep-copy lobby state, which is plain JSON data.
 * @param {object} state - The lobby state to copy.
 * @returns {object} A new copy.
 */
export function cloneLobby(state) {
  return JSON.parse(JSON.stringify(state));
}

/**
 * Copy a setting value so registry data is never shared with lobby state.
 * @param {*} value - The value to copy.
 * @returns {*} The copied value.
 */
export function cloneValue(value) {
  return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
}

/**
 * Clamp a number to an integer range.
 * @param {number} value - The value to clamp.
 * @param {number} min - The lowest allowed value.
 * @param {number} max - The highest allowed value.
 * @param {number} fallback - Used when the value is not a number.
 * @returns {number} The clamped integer.
 */
export function clampInt(value, min, max, fallback) {
  const number = Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, number));
}

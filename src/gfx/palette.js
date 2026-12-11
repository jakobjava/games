export const palette = {
  ink: '#1e1a2e',
  night: '#221f36',
  surface: '#2e2a47',
  surface2: '#3d3860',
  text: '#fff7ea',
  textMuted: '#b4aed3',
  accent: '#ffc93c',
  danger: '#ff4d5e',
  success: '#3ddc97',
  grass: '#5bc46a',
  sand: '#f2cf8a',
  stone: '#8c88a8',
  water: '#3fa7e0',
  wood: '#b9784a',
  lava: '#ff6b2d',
  ice: '#bfe9ff',
  void: '#14111f',
  p0: '#ff5a5f',
  p1: '#4f7cff',
  p2: '#ffd23f',
  p3: '#3ddc84',
  p4: '#ff9f1c',
  p5: '#a66cff',
  p6: '#2ec4d6',
  p7: '#ff7eb6',
  team0: '#ff5a5f',
  team1: '#4f7cff',
  team2: '#ffd23f',
  team3: '#3ddc84',
  // Prop families (see docs/props.md). Deeper and less saturated than the
  // player colors so a prop is never mistaken for a player; every prop also
  // carries a pattern (chevrons, swirl, stripes) so it reads without color.
  props: {
    movement: '#178a8c',
    travel: '#7a4fd3',
    danger: '#d84c2a',
    control: '#e3a81c',
    bounce: '#4668c9',
    reward: '#2f9e5f',
  },
};

export const SLOT_SYMBOLS = [
  'circle', 'triangle', 'square', 'diamond', 'star', 'cross', 'hexagon', 'ring',
];

const colorCache = new Map();

/**
 * Clamp a mixing amount to the 0 to 1 range.
 * @param {number} amount - The amount to clamp.
 * @returns {number} The clamped amount.
 */
function clampAmount(amount) {
  return Math.min(1, Math.max(0, amount));
}

/**
 * Parse a hex color string into red, green and blue channels.
 * @param {string} color - A color in rrggbb hex form.
 * @returns {{r: number, g: number, b: number}} The color channels.
 */
function parseColor(color) {
  return {
    r: Number.parseInt(color.slice(1, 3), 16),
    g: Number.parseInt(color.slice(3, 5), 16),
    b: Number.parseInt(color.slice(5, 7), 16),
  };
}

/**
 * Format color channels as a lowercase hex color string.
 * @param {number} r - The red channel, 0 to 255.
 * @param {number} g - The green channel, 0 to 255.
 * @param {number} b - The blue channel, 0 to 255.
 * @returns {string} The formatted hex color.
 */
function formatColor(r, g, b) {
  const channel = (value) => Math.round(value).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/**
 * Mix a color toward black.
 * @param {string} color - The color to darken.
 * @param {number} amount - How much to darken, 0 to 1.
 * @returns {string} The darkened color.
 */
export function shade(color, amount) {
  const clamped = clampAmount(amount);
  const key = `shade:${color}:${clamped}`;
  if (colorCache.has(key)) {
    return colorCache.get(key);
  }
  const { r, g, b } = parseColor(color);
  const factor = 1 - clamped;
  const result = formatColor(r * factor, g * factor, b * factor);
  colorCache.set(key, result);
  return result;
}

/**
 * Mix a color toward white.
 * @param {string} color - The color to lighten.
 * @param {number} amount - How much to lighten, 0 to 1.
 * @returns {string} The lightened color.
 */
export function tint(color, amount) {
  const clamped = clampAmount(amount);
  const key = `tint:${color}:${clamped}`;
  if (colorCache.has(key)) {
    return colorCache.get(key);
  }
  const { r, g, b } = parseColor(color);
  const result = formatColor(
    r + (255 - r) * clamped,
    g + (255 - g) * clamped,
    b + (255 - b) * clamped,
  );
  colorCache.set(key, result);
  return result;
}

/**
 * Blend two colors.
 * @param {string} colorA - The color at amount 0.
 * @param {string} colorB - The color at amount 1.
 * @param {number} amount - How far to blend toward the second color, 0 to 1.
 * @returns {string} The blended color.
 */
export function mix(colorA, colorB, amount) {
  const clamped = clampAmount(amount);
  const key = `mix:${colorA}:${colorB}:${clamped}`;
  if (colorCache.has(key)) {
    return colorCache.get(key);
  }
  const first = parseColor(colorA);
  const second = parseColor(colorB);
  const result = formatColor(
    first.r + (second.r - first.r) * clamped,
    first.g + (second.g - first.g) * clamped,
    first.b + (second.b - first.b) * clamped,
  );
  colorCache.set(key, result);
  return result;
}

/**
 * Format a color with an alpha channel.
 * @param {string} color - The color to format.
 * @param {number} amount - The alpha value, 0 to 1.
 * @returns {string} The color as an rgba string.
 */
export function alpha(color, amount) {
  const clamped = clampAmount(amount);
  const key = `alpha:${color}:${clamped}`;
  if (colorCache.has(key)) {
    return colorCache.get(key);
  }
  const { r, g, b } = parseColor(color);
  const result = `rgba(${r}, ${g}, ${b}, ${clamped})`;
  colorCache.set(key, result);
  return result;
}

/**
 * Get the color of a player slot.
 * @param {number} slot - The slot index, 0 to 7.
 * @returns {string} The slot color.
 */
export function playerColor(slot) {
  return palette[`p${slot}`];
}

/**
 * Get the color of a team index.
 * @param {number} index - The team index, 0 to 3.
 * @returns {string} The team color.
 */
export function teamColor(index) {
  return palette[`team${index}`];
}

/**
 * Get the display color for a player in a mode.
 * @param {{slot: number, team: string|number|null}} player - The player.
 * @param {string} mode - The mode, 'ffa' or 'teams'.
 * @returns {string} The slot color, or the team color in teams mode.
 */
export function colorFor(player, mode) {
  if (mode === 'teams' && player.team !== null && player.team !== undefined) {
    const index = typeof player.team === 'string'
      ? Number.parseInt(player.team.replace(/^t/, ''), 10)
      : player.team;
    const color = teamColor(index);
    if (color !== undefined) {
      return color;
    }
  }
  return playerColor(player.slot);
}

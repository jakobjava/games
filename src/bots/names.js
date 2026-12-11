export const BOT_NAMES = [
  'Biscuit',
  'Pickles',
  'Noodle',
  'Waffles',
  'Miso',
  'Pebbles',
  'Tater',
  'Mochi',
  'Bubbles',
  'Sprout',
  'Pudding',
  'Wicket',
  'Buttons',
  'Marmalade',
  'Socks',
  'Pepper',
  'Clover',
  'Dumpling',
  'Maple',
  'Orbit',
  'Pixel',
  'Rascal',
  'Twinkle',
  'Figaro',
];

/**
 * Give bots friendly names that do not collide with human names.
 * @param {number} count - How many names are needed.
 * @param {Array<string>} [takenNames=[]] - Names already in use.
 * @returns {Array<string>} The bot names, in order.
 */
export function botNames(count, takenNames = []) {
  const wanted = Math.max(0, Math.floor(count) || 0);
  const taken = new Set(takenNames.map((name) => String(name).toLowerCase()));
  const available = BOT_NAMES.filter((name) => !taken.has(name.toLowerCase()));
  const pool = available.length > 0 ? available : BOT_NAMES;
  const names = [];
  for (let index = 0; index < wanted; index += 1) {
    const base = pool[index % pool.length];
    const round = Math.floor(index / pool.length);
    names.push(round === 0 ? base : `${base} ${round + 1}`);
  }
  return names;
}

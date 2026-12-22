// A compact set of eaten items for snapshots: six flags per character.
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Pack a list into a string: a flag is set where the value is not 0.
 * @param {Array<number>} values - The values.
 * @returns {string} One character per six values.
 */
export function packBits(values) {
  let out = '';
  for (let index = 0; index < values.length; index += 6) {
    let code = 0;
    for (let bit = 0; bit < 6; bit += 1) if (values[index + bit]) code |= 1 << bit;
    out += CHARS[code];
  }
  return out;
}

/**
 * Unpack a string from packBits into an array of 0 and 1.
 * @param {string} text - The packed flags.
 * @param {Uint8Array} target - Receives the flags; its length limits them.
 * @returns {Uint8Array} The target.
 */
export function unpackBits(text, target) {
  for (let index = 0; index < target.length; index += 1) {
    const code = CHARS.indexOf(text[Math.floor(index / 6)]);
    target[index] = (code >> (index % 6)) & 1;
  }
  return target;
}

// Seeded randomness. The same seed always produces the same sequence, so
// games and tests are reproducible. String seeds are hashed with xmur3
// (a small, well-known string hash) down to a 32-bit number, and the
// generator itself is mulberry32.

/**
 * Hash a string to an unsigned 32-bit number (xmur3).
 * @param {string} value - The string to hash.
 * @returns {number} An unsigned 32-bit integer.
 */
function hashStringTo32(value) {
  let hash = 1779033703 ^ value.length;
  for (let i = 0; i < value.length; i++) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/**
 * Scramble a 32-bit number so similar seeds do not give similar streams
 * (murmur3 finalizer).
 * @param {number} value - The number to scramble.
 * @returns {number} An unsigned 32-bit integer.
 */
function mix32(value) {
  let mixed = value >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 0x85ebca6b);
  mixed ^= mixed >>> 13;
  mixed = Math.imul(mixed, 0xc2b2ae5b);
  mixed ^= mixed >>> 16;
  return mixed >>> 0;
}

/**
 * Reduce a seed (number or string) to the stored 32-bit base seed.
 * @param {number|string} seed - The user supplied seed.
 * @returns {number} An unsigned 32-bit integer.
 */
function toBaseSeed(seed) {
  if (typeof seed === 'string') {
    return hashStringTo32(seed);
  }
  return mix32(seed >>> 0);
}

/**
 * Create a seeded random number generator (mulberry32).
 * @param {number|string} seed - Same seed always gives the same sequence.
 * @returns {{next: Function, int: Function, range: Function, pick: Function,
 *   shuffle: Function, chance: Function, fork: Function}} The generator.
 */
export function createRng(seed) {
  const baseSeed = toBaseSeed(seed);
  let state = baseSeed;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    const low = Math.ceil(Math.min(min, max));
    const high = Math.floor(Math.max(min, max));
    if (high < low) {
      return low;
    }
    return low + Math.floor(next() * (high - low + 1));
  }

  function range(min, max) {
    return min + next() * (max - min);
  }

  function pick(array) {
    if (!array || array.length === 0) {
      return undefined;
    }
    const index = Math.min(array.length - 1, Math.floor(next() * array.length));
    return array[index];
  }

  function shuffle(array) {
    const result = array.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const held = result[i];
      result[i] = result[j];
      result[j] = held;
    }
    return result;
  }

  function chance(probability) {
    return next() < probability;
  }

  function fork(label) {
    // Derived from the original seed and the label only, so advancing the
    // parent afterwards does not change the forked stream.
    const derived = mix32(baseSeed ^ hashStringTo32(String(label)));
    return createRng(derived);
  }

  return { next, int, range, pick, shuffle, chance, fork };
}

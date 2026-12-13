// Player looks: the hat, face and accessory a player picks in the lobby.
// A look is plain JSON data ({ hat, face, accessory }) carried on the
// participant object, so it travels through the lobby's shared state and
// the match participants to every peer, and both avatar drawers (the 2D
// `r.avatar` and the 3D `createAvatar3d`) read it from there. This module
// is pure data and validation: it touches no DOM except the optional
// localStorage helpers at the bottom, which guard every access.

export const HATS = [
  { id: 'none', label: 'No hat' },
  { id: 'wizard', label: 'Wizard hat' },
  { id: 'cap', label: 'Cap' },
  { id: 'crown', label: 'Crown' },
  { id: 'party', label: 'Party hat' },
  { id: 'flower', label: 'Flower' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'propeller', label: 'Propeller' },
  { id: 'halo', label: 'Halo' },
];

export const FACES = [
  { id: 'round', label: 'Classic' },
  { id: 'wink', label: 'Wink' },
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'starry', label: 'Starry' },
  { id: 'dots', label: 'Dot eyes' },
];

export const ACCESSORIES = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'blush', label: 'Blush' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'bowtie', label: 'Bow tie' },
  { id: 'scarf', label: 'Scarf' },
];

export const DEFAULT_LOOK = { hat: 'none', face: 'round', accessory: 'none' };

const HAT_IDS = new Set(HATS.map((hat) => hat.id));
const FACE_IDS = new Set(FACES.map((face) => face.id));
const ACCESSORY_IDS = new Set(ACCESSORIES.map((accessory) => accessory.id));

export const LOOK_STORAGE_KEY = 'game-night:look';

/**
 * Check whether a value is one of the known look ids for a group.
 * @param {string} group - 'hat', 'face' or 'accessory'.
 * @param {*} value - The value to check.
 * @returns {boolean} True when the id exists in that group.
 */
export function isLookId(group, value) {
  if (typeof value !== 'string') return false;
  if (group === 'hat') return HAT_IDS.has(value);
  if (group === 'face') return FACE_IDS.has(value);
  if (group === 'accessory') return ACCESSORY_IDS.has(value);
  return false;
}

/**
 * Normalize any value into a complete, valid look, falling back to the
 * default for each missing or unknown part.
 * @param {*} look - The look to normalize.
 * @returns {{hat: string, face: string, accessory: string}} A fresh look.
 */
export function normalizeLook(look) {
  const source = look && typeof look === 'object' ? look : {};
  return {
    hat: HAT_IDS.has(source.hat) ? source.hat : DEFAULT_LOOK.hat,
    face: FACE_IDS.has(source.face) ? source.face : DEFAULT_LOOK.face,
    accessory: ACCESSORY_IDS.has(source.accessory) ? source.accessory : DEFAULT_LOOK.accessory,
  };
}

/**
 * Check a partial look patch (the lobby's look request): every field that
 * is present must be a known id, and no unknown fields are allowed.
 * @param {*} patch - The patch to check.
 * @returns {boolean} True when the patch can be applied.
 */
export function isValidLookPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  for (const key of Object.keys(patch)) {
    if (key === 'hat' && !HAT_IDS.has(patch.hat)) return false;
    if (key === 'face' && !FACE_IDS.has(patch.face)) return false;
    if (key === 'accessory' && !ACCESSORY_IDS.has(patch.accessory)) return false;
    if (key !== 'hat' && key !== 'face' && key !== 'accessory') return false;
  }
  return true;
}

/**
 * Merge a validated patch over a look, returning a fresh normalized look.
 * @param {*} look - The current look.
 * @param {object} patch - The partial patch to apply.
 * @returns {{hat: string, face: string, accessory: string}} The merged look.
 */
export function applyLookPatch(look, patch) {
  const base = normalizeLook(look);
  if (!isValidLookPatch(patch)) return base;
  return normalizeLook({ ...base, ...patch });
}

/**
 * Whether two looks are the same after normalization.
 * @param {*} first - The first look.
 * @param {*} second - The second look.
 * @returns {boolean} True when both describe the same look.
 */
export function looksEqual(first, second) {
  const a = normalizeLook(first);
  const b = normalizeLook(second);
  return a.hat === b.hat && a.face === b.face && a.accessory === b.accessory;
}

/**
 * Hash a slot and bot name into a small deterministic picker, so every
 * machine derives the same random-looking bot outfit without sharing it.
 * @param {number} slot - The bot's slot.
 * @param {string} name - The bot's name.
 * @returns {Function} A function returning the next index for a given count.
 */
function botPicker(slot, name) {
  let hash = 2166136261;
  const text = `${slot}:${name || ''}`;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let state = (hash >>> 0) || 1;
  return (count) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % count;
  };
}

/**
 * A deterministic, fitting random look for a bot, derived from its slot
 * and name so the lobby, the host and every client agree on it.
 * @param {number} slot - The bot's slot, 0 to 7.
 * @param {string} [name] - The bot's name.
 * @returns {{hat: string, face: string, accessory: string}} The bot's look.
 */
export function botLookFor(slot, name) {
  const pick = botPicker(slot, name);
  return {
    hat: HATS[pick(HATS.length)].id,
    face: FACES[pick(FACES.length)].id,
    accessory: ACCESSORIES[pick(ACCESSORIES.length)].id,
  };
}

/**
 * The default storage for a saved look: localStorage when available.
 * @returns {object|null} The storage, or null when unavailable.
 */
function defaultStorage() {
  // Browser windows only: touching the experimental Node localStorage
  // global would just warn, and there is no storage to read there.
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch (error) {
    return null;
  }
  return null;
}

/**
 * Load the locally saved look, normalized, or null when none is saved.
 * @param {object} [storage] - Storage with getItem; defaults to localStorage.
 * @returns {?object} The saved look, or null.
 */
export function loadStoredLook(storage = defaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(LOOK_STORAGE_KEY);
    if (!raw) return null;
    return normalizeLook(JSON.parse(raw));
  } catch (error) {
    return null;
  }
}

/**
 * Save a look locally so the next visit starts with the same outfit.
 * @param {*} look - The look to save.
 * @param {object} [storage] - Storage with setItem; defaults to localStorage.
 * @returns {boolean} True when the look was saved.
 */
export function saveStoredLook(look, storage = defaultStorage()) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(LOOK_STORAGE_KEY, JSON.stringify(normalizeLook(look)));
    return true;
  } catch (error) {
    return false;
  }
}

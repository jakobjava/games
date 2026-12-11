import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette } from '../gfx/palette.js';

let gradientMap = null;
const materialCache = new Map();

/**
 * Resolve a palette token name (or a hex string derived from the palette,
 * such as the result of shade/tint/mix) to its hex string.
 * @param {string} tokenOrHex - A palette token like 'grass', or a hex string.
 * @returns {string} The hex color string.
 * @throws {Error} When the value is neither a token nor a hex string.
 */
export function paletteHex(tokenOrHex) {
  if (typeof tokenOrHex === 'string' && palette[tokenOrHex]) {
    return palette[tokenOrHex];
  }
  if (typeof tokenOrHex === 'string' && /^#[0-9a-f]{6}$/i.test(tokenOrHex)) {
    return tokenOrHex.toLowerCase();
  }
  throw new Error(`Unknown palette color: ${tokenOrHex}`);
}

/**
 * Convert a palette color to a three.js color in linear working space.
 * setStyle interprets the hex as sRGB and converts it to the working
 * (linear) space, so the sRGB output of the renderer round-trips back
 * to the exact palette color.
 * @param {string} tokenOrHex - A palette token or a palette-derived hex string.
 * @returns {THREE.Color} The color in linear working space.
 */
export function toThreeColor(tokenOrHex) {
  const color = new THREE.Color();
  color.setStyle(paletteHex(tokenOrHex));
  return color;
}

/**
 * Create the shared 3-step gradient map for toon shading. Nearest
 * filtering keeps the bands hard-edged: no smooth falloff.
 * @returns {THREE.DataTexture} The gradient texture.
 */
function createGradientMap() {
  const data = new Uint8Array([100, 175, 255]);
  const texture = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Get the shared gradient map, creating it on first use.
 * @returns {THREE.DataTexture} The gradient texture.
 */
function getGradientMap() {
  if (!gradientMap) {
    gradientMap = createGradientMap();
  }
  return gradientMap;
}

/**
 * Create (or reuse) a toon material for a palette color. Materials are
 * cached per color and opacity so meshes sharing a look also share one
 * material instance.
 * @param {string} colorToken - A palette token, or a palette-derived hex string.
 * @param {object} [opts] - Optional opacity (0 to 1, default 1).
 * @returns {THREE.MeshToonMaterial} The toon material.
 */
export function toonMaterial(colorToken, opts = {}) {
  const hex = paletteHex(colorToken);
  const opacity = Math.min(1, Math.max(0, opts.opacity ?? 1));
  const key = `${hex}:${opacity}`;
  if (materialCache.has(key)) {
    return materialCache.get(key);
  }
  const material = new THREE.MeshToonMaterial({
    color: toThreeColor(hex),
    gradientMap: getGradientMap(),
    transparent: opacity < 1,
    opacity,
  });
  materialCache.set(key, material);
  return material;
}

import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette, mix, alpha } from '../gfx/palette.js';
import { paletteHex, toThreeColor, toonMaterial } from './toon.js';
import { outline } from './outlines.js';

let blobGeometry = null;
let blobTexture = null;
const blobMaterials = new Map();

/**
 * Create a vertical gradient background texture from two palette colors
 * (top color first). Used as the scene background.
 * @param {string} [topToken] - Palette token at the top (default 'night').
 * @param {string} [bottomToken] - Palette token at the bottom (default 'surface2').
 * @returns {THREE.CanvasTexture} The gradient texture.
 */
export function createSkyBackground(topToken = 'night', bottomToken = 'surface2') {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, paletteHex(topToken));
  gradient.addColorStop(1, paletteHex(bottomToken));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Give a scene the standard sky: a night-to-surface2 gradient background
 * with fog that fades distant geometry toward a blend of the two.
 * @param {THREE.Scene} scene - The scene to style.
 * @param {object} [opts] - Optional top/bottom/fog colors and fog distances.
 * @returns {THREE.Scene} The scene.
 */
export function addSkyAndFog(scene, opts = {}) {
  scene.background = createSkyBackground(opts.top ?? 'night', opts.bottom ?? 'surface2');
  const fogHex = opts.fogColor
    ? paletteHex(opts.fogColor)
    : mix(palette.night, palette.surface2, 0.6);
  scene.fog = new THREE.Fog(
    toThreeColor(fogHex),
    opts.near ?? 28,
    opts.far ?? 75,
  );
  return scene;
}

/**
 * Create the soft radial texture shared by all blob shadows.
 * @returns {THREE.CanvasTexture} The radial gradient texture.
 */
function createBlobTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, alpha(palette.ink, 0.34));
  gradient.addColorStop(0.65, alpha(palette.ink, 0.18));
  gradient.addColorStop(1, alpha(palette.ink, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Get the shared blob shadow material for an opacity.
 * @param {number} opacity - The material opacity, 0 to 1.
 * @returns {THREE.MeshBasicMaterial} The blob shadow material.
 */
function blobMaterial(opacity) {
  if (!blobMaterials.has(opacity)) {
    if (!blobTexture) {
      blobTexture = createBlobTexture();
    }
    blobMaterials.set(opacity, new THREE.MeshBasicMaterial({
      map: blobTexture,
      transparent: true,
      opacity,
      depthWrite: false,
    }));
  }
  return blobMaterials.get(opacity);
}

/**
 * Create a soft blob shadow disc lying flat on the ground, like the 2D
 * ground shadow. Position it slightly above the floor (y around 0.02)
 * so it does not z-fight. Geometry and material are shared between all
 * blob shadows; only the mesh scale differs.
 * @param {number} [size] - The disc radius in world units (default 1).
 * @param {object} [opts] - Optional opacity (0 to 1, default 1).
 * @returns {THREE.Mesh} The shadow disc, already rotated flat.
 */
export function blobShadow(size = 1, opts = {}) {
  if (!blobGeometry) {
    blobGeometry = new THREE.CircleGeometry(1, 40);
  }
  const opacity = Math.min(1, Math.max(0, opts.opacity ?? 1));
  const mesh = new THREE.Mesh(blobGeometry, blobMaterial(opacity));
  mesh.name = 'blob-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(size, size, 1);
  mesh.renderOrder = 1;
  mesh.raycast = () => undefined;
  return mesh;
}

/**
 * Create a toon-shaded mesh, with an ink outline unless told otherwise.
 * @param {THREE.BufferGeometry} geometry - The geometry to draw.
 * @param {string} colorToken - A palette token, or a palette-derived hex string.
 * @param {object} [opts] - outline (rim width in pixels, or false for none,
 *   default 5) and material options for toonMaterial.
 * @returns {THREE.Mesh} The mesh.
 */
export function toonMesh(geometry, colorToken, opts = {}) {
  const mesh = new THREE.Mesh(geometry, toonMaterial(colorToken, opts.material ?? {}));
  const outlineWidth = opts.outline ?? 5;
  if (outlineWidth !== false && outlineWidth > 0) {
    outline(mesh, outlineWidth);
  }
  return mesh;
}

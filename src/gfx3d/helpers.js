import * as THREE from '../../assets/vendor/three/three.module.js';
import { palette, mix, alpha, shade, tint } from '../gfx/palette.js';
import { paletteHex, toThreeColor, toonMaterial } from './toon.js';
import { outline } from './outlines.js';

let blobGeometry = null;
let blobTexture = null;
const blobMaterials = new Map();
const patternCache = new Map();

/**
 * Small deterministic random source for canvas pattern speckle, so the
 * painted details are identical on every load.
 * @param {number} seed - Seed value.
 * @returns {Function} A function returning numbers in [0, 1).
 */
function patternRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Create a canvas texture by painting with a callback. Game render code
 * builds its decals through here so the shared 3D layer owns the canvas.
 * @param {number} width - Canvas width in pixels.
 * @param {number} height - Canvas height in pixels.
 * @param {Function} draw - Paints with (ctx, width, height).
 * @returns {THREE.CanvasTexture} The finished texture.
 */
export function createCanvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Create a shared, tileable canvas texture with a simple painted pattern
 * (tiles, planks, panels, gravel, snow speckle or hazard stripes) in shades
 * of one palette color. Textures are cached per kind and color and shared
 * between every material that asks for them; callers dispose materials,
 * never these textures.
 * @param {string} kind - Pattern kind.
 * @param {string} token - Palette token or derived hex the pattern paints in.
 * @returns {THREE.CanvasTexture} The repeating pattern texture.
 */
export function createPatternTexture(kind, token) {
  const hex = paletteHex(token);
  const key = `${kind}:${hex}`;
  if (patternCache.has(key)) {
    return patternCache.get(key);
  }
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  let seed = 2166136261;
  for (const ch of key) {
    seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  }
  const rnd = patternRandom(seed);
  const base = hex;
  const dark = shade(base, 0.3);
  const mid = shade(base, 0.15);
  const light = tint(base, 0.2);

  function speckle(count, colors, maxSize, alphaValue) {
    ctx.save();
    ctx.globalAlpha = alphaValue;
    for (let i = 0; i < count; i += 1) {
      ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
      const r = 1 + rnd() * maxSize;
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (kind === 'planks') {
    const rowTints = [base, mid, shade(base, 0.22), tint(base, 0.08)];
    for (let row = 0; row < 4; row += 1) {
      const y0 = row * 64;
      ctx.fillStyle = rowTints[row];
      ctx.fillRect(0, y0, size, 64);
      ctx.strokeStyle = dark;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i += 1) {
        const gy = y0 + 8 + rnd() * 48;
        const gx = rnd() * 160;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 40 + rnd() * 120, gy + (rnd() - 0.5) * 4);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = dark;
      ctx.fillRect(0, y0 + 60, size, 4);
      ctx.fillStyle = light;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(0, y0, size, 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = dark;
      ctx.fillRect((row * 97) % size, y0, 3, 64);
      for (const nx of [14, size - 14]) {
        ctx.beginPath();
        ctx.arc(nx, y0 + 32, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'panels') {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    speckle(260, [dark, light], 2, 0.12);
    for (let py = 0; py < 2; py += 1) {
      for (let px = 0; px < 2; px += 1) {
        const x0 = px * 128;
        const y0 = py * 128;
        ctx.strokeStyle = light;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 3;
        ctx.strokeRect(x0 + 10, y0 + 10, 108, 108);
        ctx.globalAlpha = 1;
        ctx.fillStyle = dark;
        for (const [rx, ry] of [[18, 18], [110, 18], [18, 110], [110, 110]]) {
          ctx.beginPath();
          ctx.arc(x0 + rx, y0 + ry, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.fillStyle = dark;
    for (const vy of [154, 166, 178]) {
      ctx.fillRect(152, vy, 72, 6);
    }
    ctx.fillRect(0, 0, size, 5);
    ctx.fillRect(0, 128, size, 5);
    ctx.fillRect(0, 0, 5, size);
    ctx.fillRect(128, 0, 5, size);
  } else if (kind === 'gravel') {
    ctx.fillStyle = shade(base, 0.06);
    ctx.fillRect(0, 0, size, size);
    speckle(1000, [dark, mid, light, tint(base, 0.3)], 3.5, 0.55);
    speckle(90, [dark, shade(base, 0.42)], 6, 0.5);
  } else if (kind === 'snow') {
    ctx.fillStyle = tint(base, 0.22);
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = shade(base, 0.1);
    for (let i = 0; i < 9; i += 1) {
      ctx.beginPath();
      ctx.ellipse(rnd() * size, rnd() * size, 24 + rnd() * 42, 8 + rnd() * 14, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    speckle(750, [tint(base, 0.5), shade(base, 0.12), light], 2, 0.5);
  } else if (kind === 'hazard') {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = shade(base, 0.78);
    for (let x = -360; x < 360; x += 72) {
      ctx.fillRect(x, -360, 36, 720);
    }
    ctx.restore();
    speckle(160, [dark, light], 2, 0.1);
  } else {
    // Default: floor tiles with grout lines and a faint inner bevel.
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    speckle(520, [dark, light], 2, 0.16);
    ctx.fillStyle = dark;
    for (let i = 0; i <= size; i += 64) {
      ctx.fillRect(i - 2, 0, 4, size);
      ctx.fillRect(0, i - 2, size, 4);
    }
    ctx.fillStyle = light;
    ctx.globalAlpha = 0.45;
    for (let i = 0; i <= size; i += 64) {
      ctx.fillRect(i + 2, 0, 2, size);
      ctx.fillRect(0, i + 2, size, 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = dark;
    for (let ix = 0; ix < 4; ix += 1) {
      for (let iy = 0; iy < 4; iy += 1) {
        ctx.beginPath();
        ctx.arc(ix * 64 + 32, iy * 64 + 32, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  patternCache.set(key, texture);
  return texture;
}

/**
 * Create a toon material painted with a shared procedural pattern. The
 * material is a fresh clone owned by the caller (dispose it with the mesh);
 * the pattern texture itself is cached and shared. With vertexColors, the
 * per-face tint of merged map geometry multiplies the pattern.
 * @param {string} token - Palette token or derived hex for the pattern.
 * @param {string} kind - Pattern kind (see createPatternTexture).
 * @param {object} [opts] - Optional vertexColors flag.
 * @returns {THREE.MeshToonMaterial} The owned material clone.
 */
export function patternMaterial(token, kind, opts = {}) {
  const material = toonMaterial('text').clone();
  material.map = createPatternTexture(kind, token);
  material.vertexColors = Boolean(opts && opts.vertexColors);
  material.needsUpdate = true;
  return material;
}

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

// Canvas textures for 3D props (crate planks, chevron belts, teleporter
// swirl, water ripples). Guarded so the builders also run headless in Node
// tests, where they fall back to plain toon materials.
import * as THREE from '../../../assets/vendor/three/three.module.js';
import { palette, shade, tint, alpha } from '../../gfx/palette.js';

/**
 * Whether canvas textures can be created in this runtime.
 * @returns {boolean} True in a browser.
 */
function canMakeCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

/**
 * Create a canvas texture and paint it.
 * @param {number} w - Canvas width.
 * @param {number} h - Canvas height.
 * @param {Function} paint - Callback(ctx, w, h) that draws.
 * @returns {?THREE.CanvasTexture} The texture, or null headless.
 */
function makeTexture(w, h, paint) {
  if (!canMakeCanvas()) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Plank-and-cross-brace texture for crates (one shared texture).
 * @returns {?THREE.CanvasTexture} The crate texture.
 */
export function crateTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = palette.wood;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = shade(palette.wood, 0.32);
    ctx.lineWidth = 5;
    for (const fy of [1 / 3, 2 / 3]) {
      ctx.beginPath();
      ctx.moveTo(0, h * fy);
      ctx.lineTo(w, h * fy);
      ctx.stroke();
    }
    ctx.strokeStyle = shade(palette.wood, 0.22);
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();
    ctx.strokeStyle = shade(palette.wood, 0.42);
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = palette.ink;
    for (const [nx, ny] of [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/**
 * Repeating chevron tile pointing along +x, for boost strips and jump pads.
 * @param {string} bg - Background hex.
 * @param {string} fg - Chevron hex.
 * @returns {?THREE.CanvasTexture} The tile.
 */
export function chevronTexture(bg, fg) {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 30;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h * 0.22);
    ctx.lineTo(w * 0.72, h * 0.5);
    ctx.lineTo(w * 0.3, h * 0.78);
    ctx.stroke();
  });
}

/**
 * Repeating roller stripes tile for conveyors (stripes across the belt).
 * @param {string} bg - Background hex.
 * @param {string} fg - Stripe hex.
 * @returns {?THREE.CanvasTexture} The tile.
 */
export function beltTexture(bg, fg) {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w * 0.32, h);
    ctx.fillStyle = tint(bg, 0.35);
    ctx.fillRect(w * 0.36, 0, 10, h);
  });
}

/**
 * A single bold arrow tile for jump-pad tops.
 * @param {string} bg - Background hex.
 * @param {string} fg - Arrow hex.
 * @returns {?THREE.CanvasTexture} The arrow texture.
 */
export function arrowTexture(bg, fg) {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 0.36);
    ctx.lineTo(w * 0.52, h * 0.36);
    ctx.lineTo(w * 0.52, h * 0.2);
    ctx.lineTo(w * 0.88, h * 0.5);
    ctx.lineTo(w * 0.52, h * 0.8);
    ctx.lineTo(w * 0.52, h * 0.64);
    ctx.lineTo(w * 0.14, h * 0.64);
    ctx.closePath();
    ctx.fill();
  });
}

/**
 * Rotating swirl for teleporter discs (transparent background).
 * @returns {?THREE.CanvasTexture} The swirl texture.
 */
export function swirlTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = tint(palette.props.travel, 0.5);
    ctx.lineWidth = 21;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const start = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.31, start, start + 1.75);
      ctx.stroke();
    }
    ctx.fillStyle = tint(palette.props.travel, 0.6);
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.11, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Soft ripple rings and bubbles for water tops (transparent background),
 * matching the 2D water: expanding ripple ellipses plus bright bubbles.
 * @returns {?THREE.CanvasTexture} The ripple texture.
 */
export function rippleTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = tint(palette.water, 0.55);
    ctx.lineWidth = 6;
    for (const [cx, cy, r] of [[70, 80, 26], [180, 160, 34], [120, 200, 20]]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.5, r * 0.75, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Bubbles: pale rings with a bright highlight dot.
    for (const [cx, cy, r] of [[48, 190, 13], [150, 60, 10], [215, 110, 15], [95, 130, 8]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = alpha(palette.text, 0.85);
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - r * 0.35, cy - r * 0.35, Math.max(2, r * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = alpha(palette.text, 0.9);
      ctx.fill();
    }
  });
}

/**
 * Ice top texture matching the 2D ice: pale base, scratch streaks and a
 * sparkle. Tiles at repeat 1 to 2.
 * @returns {?THREE.CanvasTexture} The ice texture.
 */
export function iceTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = palette.ice;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = alpha(palette.text, 0.75);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const [sx, sy, len] of [[30, 60, 70], [120, 110, 90], [60, 190, 60], [170, 220, 80]]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + len, sy - 10);
      ctx.stroke();
    }
    // Sparkle plus.
    ctx.strokeStyle = alpha(palette.text, 0.95);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(190, 60);
    ctx.lineTo(190, 96);
    ctx.moveTo(172, 78);
    ctx.lineTo(208, 78);
    ctx.stroke();
    ctx.strokeStyle = alpha(shade(palette.ice, 0.25), 0.5);
    ctx.lineWidth = 3;
    for (const [sx, sy] of [[40, 140], [210, 170]]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 34, sy + 22);
      ctx.lineTo(sx + 58, sy + 12);
      ctx.stroke();
    }
  });
}

/**
 * Diagonal shine streaks on a transparent background, for glass panels
 * and mirror faces (the same ticks the 2D versions draw).
 * @returns {?THREE.CanvasTexture} The streak texture.
 */
export function streakTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = alpha(palette.text, 0.8);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = -40; x < w + 80; x += 58) {
      ctx.moveTo(x, h + 10);
      ctx.lineTo(x + 70, -10);
    }
    ctx.stroke();
    ctx.strokeStyle = alpha(palette.text, 0.45);
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = -10; x < w + 80; x += 58) {
      ctx.moveTo(x + 24, h + 10);
      ctx.lineTo(x + 94, -10);
    }
    ctx.stroke();
  });
}

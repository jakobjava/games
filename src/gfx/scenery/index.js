// The scenery library's look: part lists per model (one source for 2D and
// 3D), cached meshes, and the 2D drawing. The 3D builder that uses the
// same meshes is src/gfx3d/props/scenery.js; sizes for the simulation are
// in src/props/scenery.js.
import { SCENERY } from '../../props/scenery.js';
import { clamp } from '../../engine/math.js';
import { palette, shade } from '../palette.js';
import { meshParts } from './mesh.js';
import { BUILDINGS } from './buildings.js';
import { NATURE } from './nature.js';
import { STREET } from './street.js';
import { VEHICLES } from './vehicles.js';

const PARTS = { ...NATURE, ...STREET, ...VEHICLES, ...BUILDINGS };

const VARIANTS = {
  flower: 3, mushroom: 2, bush: 2, tree: 2, gnome: 3, parasol: 3, car: 4, house: 4, shop: 3, tower: 3,
};

const meshCache = new Map();
const spriteCache = new Map();

// The 2D pose: turned a little and seen from slightly above, like the
// 3D games look at the same models.
const YAW = -0.5;
const PITCH = 0.42;
const LIGHT = [-0.42, 0.78, 0.46];

/**
 * How many color or shape variants a model has.
 * @param {string} model - Scenery model name.
 * @returns {number} At least 1.
 */
export function sceneryVariants(model) {
  return VARIANTS[model] ?? 1;
}

/**
 * The polygon faces of a model (cached).
 * @param {string} model - Scenery model name.
 * @param {number} [variant] - Variant index, wrapped into range.
 * @returns {Array<object>} Faces from meshParts().
 * @throws {TypeError} For an unknown model.
 */
export function sceneryMesh(model, variant = 0) {
  if (!PARTS[model] || !SCENERY[model]) {
    throw new TypeError(`Unknown scenery model: ${model}`);
  }
  const index = Math.abs(Math.round(variant)) % sceneryVariants(model);
  const key = `${model}:${index}`;
  if (!meshCache.has(key)) {
    meshCache.set(key, meshParts(PARTS[model](index).flat(2)));
  }
  return meshCache.get(key);
}

/**
 * Project a model onto a plane: sorted, shaded polygons in model meters,
 * with y pointing down and the ground contact at (0, 0).
 * @param {string} model - Scenery model name.
 * @param {number} variant - Variant index.
 * @param {number} yaw - Turn around the vertical axis.
 * @returns {{faces: Array<object>, box: object}} Polygons and their bounds.
 */
function project(model, variant, yaw) {
  const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
  const [sp, cp] = [Math.sin(PITCH), Math.cos(PITCH)];
  const turn = ([x, y, z]) => {
    const tx = x * cy + z * sy;
    const tz = -x * sy + z * cy;
    return [tx, y * cp - tz * sp, y * sp + tz * cp];
  };
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const faces = [];
  for (const face of sceneryMesh(model, variant)) {
    const normal = turn(face.flat);
    if (normal[2] <= 0.01) continue;
    const pts = face.pts.map(turn);
    let depth = 0;
    for (const [x, y, z] of pts) {
      depth += z / pts.length;
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, -y);
      box.y1 = Math.max(box.y1, -y);
    }
    // Toon bands from the true (unturned) normal, like the 3D key light.
    const lit = normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2];
    const color = lit > 0.5 ? face.color : shade(face.color, lit > 0.12 ? 0.13 : 0.27);
    // Details lie on their parent surface: nudge them toward the viewer.
    faces.push({
      pts, color, detail: face.detail, depth: depth + (face.detail ? 0.05 + SCENERY[model].r * 0.22 : 0),
    });
  }
  faces.sort((a, b) => a.depth - b.depth);
  return { faces, box };
}

function trace(ctx, pts, scale) {
  ctx.beginPath();
  pts.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x * scale, -y * scale);
    else ctx.lineTo(x * scale, -y * scale);
  });
  ctx.closePath();
}

/**
 * Paint a projected model at the context's origin.
 * @param {CanvasRenderingContext2D} ctx - The context.
 * @param {Array<object>} faces - Faces from project().
 * @param {number} scale - Pixels per meter.
 * @param {number} outline - Ink outline width in pixels (0 for none).
 * @returns {void}
 */
function paintFaces(ctx, faces, scale, outline) {
  ctx.lineJoin = 'round';
  if (outline > 0) {
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = outline * 2;
    for (const face of faces) {
      if (face.detail) continue;
      trace(ctx, face.pts, scale);
      ctx.stroke();
    }
  }
  for (const face of faces) {
    trace(ctx, face.pts, scale);
    ctx.fillStyle = face.color;
    ctx.strokeStyle = face.color;
    ctx.lineWidth = 0.8;
    ctx.fill();
    ctx.stroke();
  }
}

/**
 * A cached sprite of a model, or null without a canvas (tests).
 * @param {string} model - Scenery model name.
 * @param {number} variant - Variant index.
 * @param {number} yaw - Turn in radians.
 * @param {number} scale - Pixels per meter.
 * @param {number} outline - Outline width in pixels.
 * @returns {?{canvas: HTMLCanvasElement, x: number, y: number, k: number}} The sprite.
 */
function spriteFor(model, variant, yaw, scale, outline) {
  if (typeof document === 'undefined') return null;
  // Render at twice the size, in coarse size steps, so scaling stays crisp.
  const size = Math.max(4, Math.ceil(scale / 6) * 6) * 2;
  const key = `${model}:${variant}:${yaw.toFixed(2)}:${size}:${outline}`;
  if (!spriteCache.has(key)) {
    const { faces, box } = project(model, variant, yaw);
    const pad = outline * 2 + 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((box.x1 - box.x0) * size + pad * 2);
    canvas.height = Math.ceil((box.y1 - box.y0) * size + pad * 2);
    const ctx = canvas.getContext('2d');
    const [x, y] = [pad - box.x0 * size, pad - box.y0 * size];
    ctx.translate(x, y);
    paintFaces(ctx, faces, size, outline * (size / scale));
    if (spriteCache.size > 240) spriteCache.clear();
    spriteCache.set(key, { canvas, x, y, k: size });
  }
  return spriteCache.get(key);
}

/**
 * Draw a scenery model in 2D, standing on (x, y).
 * @param {object} r - The renderer kit.
 * @param {string} model - Scenery model name.
 * @param {number} x - Ground contact x.
 * @param {number} y - Ground contact y.
 * @param {object} [opts] - scale (pixels per meter) or size (fit into a square
 *   of this many pixels), variant, yaw, angle (roll), alpha, outline, shadow.
 * @returns {void}
 */
export function drawSceneryModel(r, model, x, y, opts = {}) {
  const ctx = r && r.ctx;
  const info = SCENERY[model];
  if (!ctx || !info) return;
  const variant = Math.abs(Math.round(opts.variant ?? 0)) % sceneryVariants(model);
  const yaw = opts.yaw ?? YAW;
  const scale = opts.size
    ? opts.size / Math.max(info.h * 0.95 + info.r * 0.7, info.r * 2.1)
    : (opts.scale ?? 40);
  const outline = opts.outline ?? clamp(scale * info.h * 0.03, 1.5, 5);
  if (opts.shadow !== false && r.shadow && !opts.angle) {
    r.shadow(x, y, info.r * scale * 0.95);
  }
  ctx.save();
  ctx.translate(x, y);
  if (opts.angle) ctx.rotate(opts.angle);
  if (opts.alpha !== undefined) ctx.globalAlpha *= clamp(opts.alpha, 0, 1);
  const sprite = spriteFor(model, variant, yaw, scale, outline);
  if (sprite) {
    const k = scale / sprite.k;
    ctx.scale(k, k);
    ctx.drawImage(sprite.canvas, -sprite.x, -sprite.y);
  } else {
    paintFaces(ctx, project(model, variant, yaw).faces, scale, outline);
  }
  ctx.restore();
}

/**
 * Draw a scenery prop (see createProps) in 2D.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The prop: x, y, model, r, variant.
 * @returns {void}
 */
export function drawScenery(r, prop) {
  const info = SCENERY[prop.model];
  if (!info || prop.hidden) return;
  drawSceneryModel(r, prop.model, prop.x, prop.y + (prop.r || 0) * 0.4, {
    scale: (prop.r || 60) / info.r, variant: prop.variant || 0,
  });
}

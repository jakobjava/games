// Junk Tower object drawing: every catalog object as a bold cartoon
// shape whose outline is exactly its physics polygon, with the details
// (planks, pages, stripes, beaks and so on) clipped inside that outline.

import { clamp } from '../../../src/engine/math.js';
import { alpha, shade, tint } from '../../../src/gfx/palette.js';

/**
 * Build the screen-space brush used to paint object details. All detail
 * coordinates are in the object's own metres (y up) and are mapped
 * through the object's rotation and landing squash.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {Function} toX - Maps local x,y to screen x.
 * @param {Function} toY - Maps local x,y to screen y.
 * @param {number} scale - Pixels per metre.
 * @returns {object} The brush helpers.
 */
function makeBrush(ctx, toX, toY, scale) {
  /**
   * Stroke a straight detail line.
   * @param {number} x1 - Start x in metres.
   * @param {number} y1 - Start y in metres.
   * @param {number} x2 - End x in metres.
   * @param {number} y2 - End y in metres.
   * @param {string} color - The stroke color.
   * @param {number} widthM - The width in metres.
   * @returns {void}
   */
  function line(x1, y1, x2, y2, color, widthM) {
    ctx.beginPath();
    ctx.moveTo(toX(x1, y1), toY(x1, y1));
    ctx.lineTo(toX(x2, y2), toY(x2, y2));
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.4, widthM * scale);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /**
   * Fill a polygon given in local metres.
   * @param {Array<Array<number>>} points - The local points.
   * @param {string} color - The fill color.
   * @returns {void}
   */
  function poly(points, color) {
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) ctx.moveTo(toX(x, y), toY(x, y));
      else ctx.lineTo(toX(x, y), toY(x, y));
    });
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /**
   * Fill a circle given in local metres.
   * @param {number} x - The centre x in metres.
   * @param {number} y - The centre y in metres.
   * @param {number} radius - The radius in metres.
   * @param {string} color - The fill color.
   * @returns {void}
   */
  function circle(x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(toX(x, y), toY(x, y), Math.max(1, radius * scale), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /**
   * Fill an ellipse given in local metres.
   * @param {number} x - The centre x in metres.
   * @param {number} y - The centre y in metres.
   * @param {number} radiusX - The horizontal radius in metres.
   * @param {number} radiusY - The vertical radius in metres.
   * @param {string} color - The fill color.
   * @returns {void}
   */
  function ellipse(x, y, radiusX, radiusY, color) {
    const points = [];
    for (let index = 0; index < 20; index += 1) {
      const angle = (index / 20) * Math.PI * 2;
      points.push([x + Math.cos(angle) * radiusX, y + Math.sin(angle) * radiusY]);
    }
    poly(points, color);
  }

  /**
   * Stroke an elliptical arc given in local metres.
   * @param {number} x - The centre x in metres.
   * @param {number} y - The centre y in metres.
   * @param {number} radiusX - The horizontal radius in metres.
   * @param {number} radiusY - The vertical radius in metres.
   * @param {number} startAngle - The start angle in radians.
   * @param {number} endAngle - The end angle in radians.
   * @param {string} color - The stroke color.
   * @param {number} widthM - The width in metres.
   * @returns {void}
   */
  function arcStroke(x, y, radiusX, radiusY, startAngle, endAngle, color, widthM) {
    ctx.beginPath();
    for (let index = 0; index <= 16; index += 1) {
      const angle = startAngle + ((endAngle - startAngle) * index) / 16;
      const localX = x + Math.cos(angle) * radiusX;
      const localY = y + Math.sin(angle) * radiusY;
      if (index === 0) ctx.moveTo(toX(localX, localY), toY(localX, localY));
      else ctx.lineTo(toX(localX, localY), toY(localX, localY));
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.4, widthM * scale);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  return { line, poly, circle, ellipse, arcStroke };
}

/**
 * Paint the recognisable details for one object inside its clipped
 * physics outline.
 * @param {object} def - The object definition.
 * @param {object} brush - The detail brush.
 * @param {object} pal - The palette tokens.
 * @param {string} base - The object's base fill color.
 * @returns {void}
 */
function paintDetails(def, brush, pal, base) {
  const dark = shade(base, 0.3);
  const darker = shade(base, 0.42);
  switch (def.id) {
    case 'crate': {
      brush.poly([[-0.95, -0.75], [-0.7, -0.75], [-0.7, 0.75], [-0.95, 0.75]], shade(base, 0.14));
      brush.poly([[0.7, -0.75], [0.95, -0.75], [0.95, 0.75], [0.7, 0.75]], shade(base, 0.14));
      brush.line(-1.08, -0.25, 1.08, -0.25, dark, 0.07);
      brush.line(-1.08, 0.25, 1.08, 0.25, dark, 0.07);
      brush.line(-0.7, -0.5, 0.7, 0.5, dark, 0.09);
      for (const nailX of [-0.82, 0.82]) {
        for (const nailY of [-0.58, 0.58]) brush.circle(nailX, nailY, 0.055, pal.ink);
      }
      break;
    }
    case 'book': {
      brush.poly([[-0.95, -0.2], [1.12, -0.2], [1.12, 0.2], [-0.95, 0.2]], pal.text);
      brush.poly([[-1.25, -0.325], [-0.95, -0.325], [-0.95, 0.325], [-1.25, 0.325]], shade(base, 0.3));
      brush.line(0.72, -0.2, 0.72, 0.2, shade(pal.text, 0.3), 0.045);
      brush.line(0.95, -0.2, 0.95, 0.2, shade(pal.text, 0.3), 0.045);
      brush.line(-0.9, 0.325, 1.2, 0.325, tint(base, 0.25), 0.05);
      break;
    }
    case 'pancake': {
      brush.ellipse(0, 0.05, 1.25, 0.2, tint(base, 0.22));
      brush.ellipse(0.12, 0.09, 0.55, 0.13, pal.wood);
      brush.poly([[-0.2, 0.1], [0.14, 0.19], [0.22, -0.03], [-0.12, -0.1]], pal.accent);
      break;
    }
    case 'plank': {
      brush.poly([[-1.6, -0.25], [-1.34, -0.25], [-1.34, 0.25], [-1.6, 0.25]], shade(base, 0.2));
      brush.poly([[1.34, -0.25], [1.6, -0.25], [1.6, 0.25], [1.34, 0.25]], shade(base, 0.2));
      brush.line(-1.3, 0.08, 1.3, 0.08, dark, 0.05);
      brush.line(-1.3, -0.09, 1.3, -0.09, dark, 0.05);
      brush.circle(-0.8, 0, 0.06, darker);
      brush.circle(0.75, 0.05, 0.06, darker);
      break;
    }
    case 'brick': {
      brush.poly([[-1, 0.28], [1, 0.28], [1, 0.45], [-1, 0.45]], tint(base, 0.18));
      brush.line(-0.98, 0, 0.98, 0, shade(base, 0.32), 0.07);
      brush.line(-0.33, -0.43, -0.33, 0.43, shade(base, 0.32), 0.07);
      brush.line(0.33, -0.43, 0.33, 0.43, shade(base, 0.32), 0.07);
      break;
    }
    case 'fish': {
      brush.ellipse(0.05, -0.16, 1.15, 0.24, tint(base, 0.28));
      brush.arcStroke(0.55, 0.02, 0.38, 0.42, Math.PI * 0.62, Math.PI * 1.38, dark, 0.07);
      brush.line(-0.85, -0.34, -0.85, 0.42, dark, 0.06);
      brush.circle(0.98, 0.14, 0.13, pal.text);
      brush.circle(1.01, 0.14, 0.06, pal.ink);
      brush.line(1.24, -0.06, 1.4, 0.02, pal.ink, 0.06);
      break;
    }
    case 'duck': {
      brush.ellipse(-0.28, -0.1, 0.62, 0.25, shade(base, 0.15));
      brush.poly([[0.9, 0.2], [1.28, 0.02], [0.94, -0.16]], pal.lava);
      brush.circle(0.72, 0.24, 0.11, pal.text);
      brush.circle(0.74, 0.24, 0.055, pal.ink);
      brush.line(-0.95, 0.32, -1.14, 0.5, dark, 0.07);
      break;
    }
    case 'teapot': {
      brush.poly([[-1.28, 0.08], [-0.88, 0.48], [-0.62, 0.02]], shade(base, 0.18));
      brush.arcStroke(0.8, 0.02, 0.34, 0.36, -1.25, 1.25, dark, 0.09);
      brush.line(-0.95, 0.34, 0.95, 0.34, dark, 0.09);
      brush.circle(0, 0.5, 0.12, darker);
      brush.circle(0, 0.5, 0.05, pal.ink);
      break;
    }
    case 'cone': {
      const halfAt = (y) => 1.05 - ((y + 0.9) * 0.65) / 1.85;
      brush.poly([
        [-halfAt(0.42), 0.42], [halfAt(0.42), 0.42], [halfAt(0.02), 0.02], [-halfAt(0.02), 0.02],
      ], pal.text);
      brush.poly([
        [-1.05, -0.9], [1.05, -0.9], [halfAt(-0.62), -0.62], [-halfAt(-0.62), -0.62],
      ], shade(base, 0.22));
      brush.poly([
        [-halfAt(0.95), 0.95], [halfAt(0.95), 0.95], [halfAt(0.8), 0.8], [-halfAt(0.8), 0.8],
      ], tint(base, 0.2));
      break;
    }
    case 'anvil': {
      const halfAt = (y) => 1.2 + ((y + 0.7) * 0.25) / 1.35;
      brush.poly([
        [-halfAt(0.65), 0.65], [halfAt(0.65), 0.65], [halfAt(0.34), 0.34], [-halfAt(0.34), 0.34],
      ], tint(base, 0.3));
      brush.poly([
        [-halfAt(-0.7), -0.7], [halfAt(-0.7), -0.7], [halfAt(-0.42), -0.42], [-halfAt(-0.42), -0.42],
      ], shade(base, 0.22));
      brush.poly([[0.68, 0.65], [1.45, 0.65], [1.08, 0.36]], shade(base, 0.14));
      brush.line(-0.55, -0.42, -0.55, 0.34, dark, 0.08);
      brush.line(0.55, -0.42, 0.55, 0.34, dark, 0.08);
      break;
    }
    case 'cactus': {
      const halfAt = (y) => 0.85 + ((y + 1) * 0.2) / 2.05;
      brush.poly([
        [-halfAt(-1), -1], [halfAt(-1), -1], [halfAt(0.02), 0.02], [-halfAt(0.02), 0.02],
      ], pal.lava);
      brush.poly([
        [-halfAt(0.26), 0.26], [halfAt(0.26), 0.26], [halfAt(0.02), 0.02], [-halfAt(0.02), 0.02],
      ], shade(pal.lava, 0.18));
      brush.line(-halfAt(-0.45), -0.45, halfAt(-0.45), -0.45, shade(pal.lava, 0.32), 0.06);
      for (const ribX of [-0.45, 0, 0.45]) brush.line(ribX, 0.28, ribX, 0.94, dark, 0.06);
      brush.circle(0, 0.92, 0.11, pal.accent);
      break;
    }
    case 'watermelon': {
      for (const stripeX of [-0.72, 0, 0.72]) {
        brush.arcStroke(stripeX, 0, 0.17, 0.8, 0, Math.PI * 2, dark, 0.13);
      }
      brush.line(0, 0.6, 0.13, 0.8, pal.wood, 0.09);
      break;
    }
    default: {
      brush.ellipse(-0.3, 0.25, 0.45, 0.18, alpha(pal.text, 0.35));
      break;
    }
  }
}

/**
 * Draw one junk object: its exact physics outline filled with the
 * catalog color, details clipped inside, and an ink outline on top.
 * @param {object} r - The renderer drawing kit.
 * @param {object} def - The object definition.
 * @param {number} centreX - The screen centre x.
 * @param {number} centreY - The screen centre y.
 * @param {number} angle - The rotation in radians (counter-clockwise).
 * @param {number} scale - Pixels per metre.
 * @param {object} [opts] - Alpha, squash (0 to 1 landing squash) and outlineWidth options.
 * @returns {void}
 */
export function drawJunkObject(r, def, centreX, centreY, angle, scale, opts = {}) {
  if (!r || !def || !r.ctx) return;
  const ctx = r.ctx;
  const pal = r.palette;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const squash = clamp(opts.squash || 0, 0, 1);
  const squashX = 1 + squash * 0.1;
  const squashY = 1 - squash * 0.16;
  const toX = (x, y) => centreX + (x * cosine - y * sine) * squashX * scale;
  const toY = (x, y) => centreY - (x * sine + y * cosine) * squashY * scale;

  let localPoints = def.points;
  if (def.shape === 'circle') {
    localPoints = [];
    for (let index = 0; index < 28; index += 1) {
      const circleAngle = (index / 28) * Math.PI * 2;
      localPoints.push([Math.cos(circleAngle) * def.radius, Math.sin(circleAngle) * def.radius]);
    }
  }
  if (!localPoints || localPoints.length === 0) return;

  const outlineWidth = opts.outlineWidth ?? clamp(scale * 0.16, 2.5, 5);
  const base = pal[def.color] || pal.text;

  /**
   * Trace the physics outline path.
   * @returns {void}
   */
  function traceOutline() {
    ctx.beginPath();
    localPoints.forEach(([x, y], index) => {
      if (index === 0) ctx.moveTo(toX(x, y), toY(x, y));
      else ctx.lineTo(toX(x, y), toY(x, y));
    });
    ctx.closePath();
  }

  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  traceOutline();
  ctx.fillStyle = base;
  ctx.fill();
  ctx.clip();
  paintDetails(def, makeBrush(ctx, toX, toY, scale), pal, base);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  traceOutline();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = outlineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

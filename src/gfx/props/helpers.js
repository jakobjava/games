// Shared drawing helpers for props: local transforms, chevrons, hazard
// stripes, bolts and cracks. All colors come from the palette.
import { palette, shade, tint, alpha } from '../palette.js';

/**
 * The fixed family color of a prop type (props.md color code).
 * @param {string} type - The prop type.
 * @returns {string} A palette color.
 */
export function propFamilyColor(type) {
  switch (type) {
    case 'jumpPad': case 'boost': case 'conveyor': case 'spinner':
      return palette.props.movement;
    case 'teleporter':
      return palette.props.travel;
    case 'barrel': case 'spikes': case 'pit':
      return palette.props.danger;
    case 'switch': case 'plate': case 'gate': case 'capture':
      return palette.props.control;
    case 'bumper': case 'mirror':
      return palette.props.bounce;
    case 'pedestal':
      return palette.props.reward;
    case 'crate':
      return palette.wood;
    case 'glass':
      return palette.ice;
    case 'movingBlock':
      return palette.stone;
    case 'ice':
      return palette.ice;
    case 'mud':
      return palette.wood;
    case 'water':
      return palette.water;
    default:
      return palette.surface2;
  }
}

/**
 * Run a drawing callback in a prop's local frame (translated to its centre,
 * rotated by its angle, so local +x is the prop's forward).
 * @param {object} r - The renderer kit.
 * @param {object} prop - The prop.
 * @param {Function} fn - Callback with no arguments, drawing in local space.
 * @returns {void}
 */
export function inLocal(r, prop, fn) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(prop.x, prop.y);
  ctx.rotate(prop.angle || 0);
  fn();
  ctx.restore();
}

/**
 * A rounded-rectangle path in local coordinates.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} x - Left.
 * @param {number} y - Top.
 * @param {number} w - Width.
 * @param {number} h - Height.
 * @param {number} radius - Corner radius.
 * @returns {void}
 */
export function roundedRectPath(ctx, x, y, w, h, radius) {
  const rr = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

/**
 * Fill and stroke the current path in the shared outlined style.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {?string} fill - Fill color or null.
 * @param {?string} outline - Outline color or null.
 * @param {number} [width=5] - Outline width.
 * @returns {void}
 */
export function fillStroke(ctx, fill, outline, width = 5) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/**
 * A circle path in local coordinates.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} radius - The radius.
 * @returns {void}
 */
export function circlePath(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

/**
 * Soft ground shadow under a prop.
 * @param {object} r - The renderer kit.
 * @param {object} prop - The prop.
 * @param {number} radius - Shadow radius (half the width).
 * @param {number} [drop=0] - Extra downward offset.
 * @returns {void}
 */
export function propShadow(r, prop, radius, drop = 0) {
  r.shadow(prop.x, prop.y + drop, radius);
}

/**
 * Streaming chevrons pointing along local +x (boost strips, conveyors).
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} w - Width to fill.
 * @param {number} h - Height available (chevron size derives from it).
 * @param {number} time - Animation time in seconds.
 * @param {number} speed - Scroll speed in px per second.
 * @param {string} color - Stroke color.
 * @param {number} [lineWidth=7] - Stroke width.
 * @returns {void}
 */
export function streamingChevrons(ctx, w, h, time, speed, color, lineWidth = 7) {
  const spacing = 54;
  const size = Math.min(30, h * 0.3);
  const offset = ((time * speed) % spacing + spacing) % spacing;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let x = -w / 2 + offset - spacing; x < w / 2 + spacing; x += spacing) {
    ctx.moveTo(x, -size);
    ctx.lineTo(x + size * 0.85, 0);
    ctx.lineTo(x, size);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Diagonal hazard stripes clipped to a local rect.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} x - Left.
 * @param {number} y - Top.
 * @param {number} w - Width.
 * @param {number} h - Height.
 * @param {string} color - Stripe color.
 * @param {number} [stripeW=16] - Stripe thickness.
 * @param {number} [alphaValue=1] - Stripe alpha.
 * @returns {void}
 */
export function hazardStripes(ctx, x, y, w, h, color, stripeW = 16, alphaValue = 1) {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, 6);
  ctx.clip();
  ctx.globalAlpha = alphaValue;
  ctx.strokeStyle = color;
  ctx.lineWidth = stripeW * 0.55;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  for (let sx = x - h; sx < x + w + h; sx += stripeW) {
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Four bolt dots near the corners of a local rect.
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} w - Rect width.
 * @param {number} h - Rect height.
 * @param {number} inset - Distance from the corners.
 * @returns {void}
 */
export function cornerBolts(ctx, w, h, inset) {
  const spots = [
    [-w / 2 + inset, -h / 2 + inset],
    [w / 2 - inset, -h / 2 + inset],
    [-w / 2 + inset, h / 2 - inset],
    [w / 2 - inset, h / 2 - inset],
  ];
  for (const [bx, by] of spots) {
    circlePath(ctx, bx, by, 5);
    ctx.fillStyle = palette.ink;
    ctx.fill();
    circlePath(ctx, bx - 1.5, by - 1.5, 1.8);
    ctx.fillStyle = palette.text;
    ctx.fill();
  }
}

/**
 * Deterministic small hash of a prop id, for stable decorative scratches.
 * @param {string} id - The prop id.
 * @returns {number} A number in [0, 1).
 */
export function idHash(id) {
  let hash = 0;
  const text = String(id || '');
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return (hash % 1000) / 1000;
}

/**
 * Jagged crack lines across a local rect (damaged crate or glass).
 * @param {CanvasRenderingContext2D} ctx - The 2D context.
 * @param {number} w - Rect width.
 * @param {number} h - Rect height.
 * @param {number} count - Number of cracks.
 * @param {number} seed - Phase from idHash so cracks are stable per prop.
 * @returns {void}
 */
export function crackLines(ctx, w, h, count, seed) {
  ctx.save();
  ctx.strokeStyle = alpha(palette.ink, 0.55);
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < count; i++) {
    const phase = seed * 7 + i * 2.3;
    const startX = -w / 2 + w * (0.2 + 0.6 * ((Math.sin(phase * 12.9) * 0.5) + 0.5) * 0.2 + i * 0.18);
    let x = Math.min(w / 2 - 8, startX);
    let y = -h / 2 + 6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 4; step++) {
      x += Math.sin(phase * 7 + step * 2.1) * w * 0.09;
      y += h * 0.22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    // A short branch off the middle of each crack.
    ctx.beginPath();
    ctx.moveTo(x - w * 0.05, y - h * 0.22);
    ctx.lineTo(x + w * 0.13, y - h * 0.05);
    ctx.stroke();
  }
  ctx.restore();
}

export { shade, tint, alpha };

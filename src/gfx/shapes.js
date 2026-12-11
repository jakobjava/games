import { palette } from './palette.js';

/**
 * Create the basic shape drawing helpers bound to a canvas context.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @returns {{circle: Function, rect: Function, roundRect: Function, polygon: Function, line: Function}} The shape helpers.
 */
export function createShapes(ctx) {
  /**
   * Normalize shape options with their defaults.
   * @param {object} [opts] - The raw shape options.
   * @returns {{fill: string|null, outline: string|null, width: number, alpha: number}} The normalized options.
   */
  function normalizeOptions(opts) {
    const options = opts || {};
    return {
      fill: options.fill ?? null,
      outline: options.outline === undefined ? palette.ink : options.outline,
      width: options.width ?? 5,
      alpha: options.alpha ?? 1,
    };
  }

  /**
   * Fill and outline the current path after it is built.
   * @param {{fill: string|null, outline: string|null, width: number}} options - The normalized options.
   * @returns {void}
   */
  function fillAndOutline(options) {
    if (options.fill !== null) {
      ctx.fillStyle = options.fill;
      ctx.fill();
    }
    if (options.outline !== null) {
      ctx.strokeStyle = options.outline;
      ctx.lineWidth = options.width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  /**
   * Draw a circle.
   * @param {number} x - The center x.
   * @param {number} y - The center y.
   * @param {number} radius - The radius.
   * @param {object} [opts] - Fill, outline, width and alpha options.
   * @returns {void}
   */
  function circle(x, y, radius, opts) {
    const options = normalizeOptions(opts);
    ctx.save();
    ctx.globalAlpha = options.alpha;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    fillAndOutline(options);
    ctx.restore();
  }

  /**
   * Draw a rectangle.
   * @param {number} x - The left x.
   * @param {number} y - The top y.
   * @param {number} w - The width.
   * @param {number} h - The height.
   * @param {object} [opts] - Fill, outline, width and alpha options.
   * @returns {void}
   */
  function rect(x, y, w, h, opts) {
    const options = normalizeOptions(opts);
    ctx.save();
    ctx.globalAlpha = options.alpha;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    fillAndOutline(options);
    ctx.restore();
  }

  /**
   * Draw a rounded rectangle.
   * @param {number} x - The left x.
   * @param {number} y - The top y.
   * @param {number} w - The width.
   * @param {number} h - The height.
   * @param {number} radius - The corner radius.
   * @param {object} [opts] - Fill, outline, width and alpha options.
   * @returns {void}
   */
  function roundRect(x, y, w, h, radius, opts) {
    const options = normalizeOptions(opts);
    const cornerRadius = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.save();
    ctx.globalAlpha = options.alpha;
    ctx.beginPath();
    ctx.moveTo(x + cornerRadius, y);
    ctx.lineTo(x + w - cornerRadius, y);
    ctx.arcTo(x + w, y, x + w, y + cornerRadius, cornerRadius);
    ctx.lineTo(x + w, y + h - cornerRadius);
    ctx.arcTo(x + w, y + h, x + w - cornerRadius, y + h, cornerRadius);
    ctx.lineTo(x + cornerRadius, y + h);
    ctx.arcTo(x, y + h, x, y + h - cornerRadius, cornerRadius);
    ctx.lineTo(x, y + cornerRadius);
    ctx.arcTo(x, y, x + cornerRadius, y, cornerRadius);
    ctx.closePath();
    fillAndOutline(options);
    ctx.restore();
  }

  /**
   * Draw a closed polygon.
   * @param {Array<{x: number, y: number}>} points - The polygon points.
   * @param {object} [opts] - Fill, outline, width and alpha options.
   * @returns {void}
   */
  function polygon(points, opts) {
    const options = normalizeOptions(opts);
    ctx.save();
    ctx.globalAlpha = options.alpha;
    if (points && points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) {
        ctx.lineTo(points[index].x, points[index].y);
      }
      ctx.closePath();
      fillAndOutline(options);
    }
    ctx.restore();
  }

  /**
   * Draw an open polyline.
   * @param {Array<{x: number, y: number}>} points - The line points.
   * @param {object} [opts] - Outline, width and alpha options.
   * @returns {void}
   */
  function line(points, opts) {
    const options = normalizeOptions(opts);
    ctx.save();
    ctx.globalAlpha = options.alpha;
    if (points && points.length > 0 && options.outline !== null) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) {
        ctx.lineTo(points[index].x, points[index].y);
      }
      ctx.strokeStyle = options.outline;
      ctx.lineWidth = options.width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  return { circle, rect, roundRect, polygon, line };
}

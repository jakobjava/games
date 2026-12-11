// Small canvas painting helpers for the Drift Derby renderer. Everything
// draws in the coordinate space the caller set up, so the same code paints
// the main canvas and the cached track tiles.

/**
 * Trace a path through points.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array<object>} points - The points to trace.
 * @param {boolean} close - True to close the path back to the first point.
 * @returns {void}
 */
export function tracePath(ctx, points, close) {
  ctx.beginPath();
  if (!points || points.length === 0) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    ctx.lineTo(points[index].x, points[index].y);
  }
  if (close) ctx.closePath();
}

/**
 * Fill a polygon with no outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array<object>} points - The polygon points.
 * @param {string} fill - The fill color.
 * @param {number} [alphaValue] - The opacity from 0 to 1.
 * @returns {void}
 */
export function fillPoints(ctx, points, fill, alphaValue = 1) {
  ctx.save();
  ctx.globalAlpha = alphaValue;
  tracePath(ctx, points, true);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Stroke a polyline or closed polygon.
 * @param {object} ctx - The 2D context to draw with.
 * @param {Array<object>} points - The points to trace.
 * @param {number} width - The stroke width.
 * @param {string} color - The stroke color.
 * @param {object} [opts] - Close, alpha and dash options.
 * @returns {void}
 */
export function strokePoints(ctx, points, width, color, opts = {}) {
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (Array.isArray(opts.dash)) ctx.setLineDash(opts.dash);
  tracePath(ctx, points, opts.close ?? false);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Fill a circle, optionally with an outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The radius.
 * @param {string} fill - The fill color, or null for no fill.
 * @param {string} [outline] - The outline color, or null for no outline.
 * @param {number} [width] - The outline width.
 * @param {number} [alphaValue] - The opacity from 0 to 1.
 * @returns {void}
 */
export function fillCircle(ctx, x, y, radius, fill, outline = null, width = 0, alphaValue = 1) {
  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Fill an ellipse with no outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radiusX - The horizontal radius.
 * @param {number} radiusY - The vertical radius.
 * @param {string} fill - The fill color.
 * @param {number} [alphaValue] - The opacity from 0 to 1.
 * @param {number} [rotation] - The ellipse rotation in radians.
 * @returns {void}
 */
export function ellipseShape(ctx, x, y, radiusX, radiusY, fill, alphaValue = 1, rotation = 0) {
  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, rotation, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Stroke one straight segment with round caps.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} from - The start point.
 * @param {object} to - The end point.
 * @param {number} width - The stroke width.
 * @param {string} color - The stroke color.
 * @param {number} [alphaValue] - The opacity from 0 to 1.
 * @returns {void}
 */
export function segmentLine(ctx, from, to, width, color, alphaValue = 1) {
  strokePoints(ctx, [from, to], width, color, { alpha: alphaValue });
}

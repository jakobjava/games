// Small canvas painting helpers shared by the Chaos Golf render modules.
// Everything draws in logical 1920x1080 coordinates on a context the caller
// supplies, so the same code can paint the main canvas or a cached course.

/**
 * Trace the path of a hole shape (rect, circle or polygon).
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {object} shape - The shape to trace.
 * @returns {void}
 */
export function shapePath(ctx, shape) {
  ctx.beginPath();
  if (!shape) return;
  if (shape.kind === 'rect') {
    ctx.rect(shape.x, shape.y, shape.w, shape.h);
  } else if (shape.kind === 'circle') {
    ctx.arc(shape.x, shape.y, shape.r, 0, Math.PI * 2);
  } else if (shape.kind === 'polygon' && shape.points) {
    tracePoints(ctx, shape.points, true);
  } else if (shape.points) {
    tracePoints(ctx, shape.points, true);
  }
}

/**
 * Trace a polyline or polygon through points.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {Array<{x: number, y: number}>} points - The points to trace.
 * @param {boolean} close - True to close the path back to the first point.
 * @returns {void}
 */
export function tracePoints(ctx, points, close) {
  if (!points || points.length === 0) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    ctx.lineTo(points[index].x, points[index].y);
  }
  if (close) ctx.closePath();
}

/**
 * Trace a rounded rectangle path.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} w - The width.
 * @param {number} h - The height.
 * @param {number} radius - The corner radius.
 * @returns {void}
 */
export function roundRectPath(ctx, x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Stroke one straight segment with round caps.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x1 - The start x.
 * @param {number} y1 - The start y.
 * @param {number} x2 - The end x.
 * @param {number} y2 - The end y.
 * @param {number} width - The stroke width.
 * @param {string} color - The stroke color.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
export function segment(ctx, x1, y1, x2, y2, width, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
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
 * @param {number} r - The radius.
 * @param {string} fill - The fill color, or null for no fill.
 * @param {string} [outline] - The outline color, or null for none.
 * @param {number} [width] - The outline width.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
export function circle(ctx, x, y, r, fill, outline = null, width = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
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
 * @param {number} rx - The horizontal radius.
 * @param {number} ry - The vertical radius.
 * @param {string} fill - The fill color.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @param {number} [rotation] - The ellipse rotation in radians.
 * @returns {void}
 */
export function ellipse(ctx, x, y, rx, ry, fill, alpha = 1, rotation = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Fill a shape with no outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} shape - The shape to fill.
 * @param {string} fill - The fill color.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
export function fillShape(ctx, shape, fill, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  shapePath(ctx, shape);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Stroke the outline of a shape.
 * @param {object} ctx - The 2D context to draw with.
 * @param {object} shape - The shape to stroke.
 * @param {string} color - The stroke color.
 * @param {number} width - The stroke width.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
export function strokeShape(ctx, shape, color, width, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  shapePath(ctx, shape);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Fill a rounded rectangle, optionally with an outline.
 * @param {object} ctx - The 2D context to draw with.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} w - The width.
 * @param {number} h - The height.
 * @param {number} radius - The corner radius.
 * @param {string} fill - The fill color, or null for no fill.
 * @param {string} [outline] - The outline color, or null for none.
 * @param {number} [width] - The outline width.
 * @param {number} [alpha] - The opacity from 0 to 1.
 * @returns {void}
 */
export function roundRect(ctx, x, y, w, h, radius, fill, outline = null, width = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRectPath(ctx, x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Bounding box of a hole shape.
 * @param {object} shape - The shape to measure.
 * @returns {{minX: number, minY: number, maxX: number, maxY: number}} The box.
 */
export function shapeBounds(shape) {
  if (!shape) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  if (shape.kind === 'rect') {
    return { minX: shape.x, minY: shape.y, maxX: shape.x + shape.w, maxY: shape.y + shape.h };
  }
  if (shape.kind === 'circle') {
    return { minX: shape.x - shape.r, minY: shape.y - shape.r, maxX: shape.x + shape.r, maxY: shape.y + shape.r };
  }
  const points = shape.points || [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

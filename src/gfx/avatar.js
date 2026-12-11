import { palette, SLOT_SYMBOLS, shade, tint, mix, colorFor } from './palette.js';

const EYE_Y = -60;
const MOUTH_Y = -41;
const BELLY_Y = -25;

/**
 * Build the bean-shaped body path, centered on x with the feet at y=0.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @returns {void}
 */
function buildBodyPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(-24, -11);
  ctx.bezierCurveTo(-30, -11, -33, -20, -33, -34);
  ctx.bezierCurveTo(-33, -58, -25, -84, 0, -84);
  ctx.bezierCurveTo(25, -84, 33, -58, 33, -34);
  ctx.bezierCurveTo(33, -20, 30, -11, 24, -11);
  ctx.bezierCurveTo(12, -8, -12, -8, -24, -11);
  ctx.closePath();
}

/**
 * Draw a belly symbol centered on a point.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} symbol - The symbol name.
 * @param {string} color - The symbol color.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} width - The stroke width for the ring symbol.
 * @returns {void}
 */
function drawSymbolShape(ctx, symbol, color, cx, cy, width) {
  switch (symbol) {
    case 'triangle':
      ctx.beginPath();
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx + 9, cy + 8);
      ctx.lineTo(cx - 9, cy + 8);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'square':
      ctx.fillStyle = color;
      ctx.fillRect(cx - 8.5, cy - 8.5, 17, 17);
      break;
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'star':
      ctx.beginPath();
      for (let index = 0; index < 10; index += 1) {
        const angle = -Math.PI / 2 + (index * Math.PI) / 5;
        const radius = index % 2 === 0 ? 11 : 4.6;
        const pointX = cx + Math.cos(angle) * radius;
        const pointY = cy + Math.sin(angle) * radius;
        if (index === 0) {
          ctx.moveTo(pointX, pointY);
        } else {
          ctx.lineTo(pointX, pointY);
        }
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'cross':
      ctx.beginPath();
      ctx.moveTo(cx - 3.5, cy - 9.5);
      ctx.lineTo(cx + 3.5, cy - 9.5);
      ctx.lineTo(cx + 3.5, cy - 3.5);
      ctx.lineTo(cx + 9.5, cy - 3.5);
      ctx.lineTo(cx + 9.5, cy + 3.5);
      ctx.lineTo(cx + 3.5, cy + 3.5);
      ctx.lineTo(cx + 3.5, cy + 9.5);
      ctx.lineTo(cx - 3.5, cy + 9.5);
      ctx.lineTo(cx - 3.5, cy + 3.5);
      ctx.lineTo(cx - 9.5, cy + 3.5);
      ctx.lineTo(cx - 9.5, cy - 3.5);
      ctx.lineTo(cx - 3.5, cy - 3.5);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'hexagon':
      ctx.beginPath();
      for (let index = 0; index < 6; index += 1) {
        const angle = -Math.PI / 2 + (index * Math.PI) / 3;
        const pointX = cx + Math.cos(angle) * 10;
        const pointY = cy + Math.sin(angle) * 10;
        if (index === 0) {
          ctx.moveTo(pointX, pointY);
        } else {
          ctx.lineTo(pointX, pointY);
        }
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'ring':
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      break;
  }
}

/**
 * Draw a slot symbol centred on a point at the requested size.
 * The internal shapes span about 22 px, so size is their overall width.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} symbol - The symbol name.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} size - The overall symbol size in pixels.
 * @param {string} color - The symbol color.
 * @returns {void}
 */
export function drawSymbol(ctx, symbol, x, y, size, color) {
  if (!ctx) {
    return;
  }
  const scaleFactor = typeof size === 'number' && size > 0 ? size / 22 : 1;
  if (
    typeof ctx.save === 'function'
    && typeof ctx.translate === 'function'
    && typeof ctx.scale === 'function'
    && typeof ctx.restore === 'function'
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scaleFactor, scaleFactor);
    drawSymbolShape(ctx, symbol, color, 0, 0, 3.5);
    ctx.restore();
  } else {
    drawSymbolShape(ctx, symbol, color, x, y, 3.5);
  }
}

/**
 * Draw a dizzy spiral inside an eye.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} cx - The eye centre x.
 * @param {number} cy - The eye centre y.
 * @param {number} rotation - The spiral rotation in radians.
 * @param {number} width - The stroke width.
 * @returns {void}
 */
function drawSpiral(ctx, cx, cy, rotation, width) {
  const steps = 24;
  ctx.beginPath();
  for (let index = 0; index <= steps; index += 1) {
    const fraction = index / steps;
    const angle = rotation + fraction * Math.PI * 3.5;
    const radius = fraction * 6;
    const pointX = cx + Math.cos(angle) * radius;
    const pointY = cy + Math.sin(angle) * radius;
    if (index === 0) {
      ctx.moveTo(pointX, pointY);
    } else {
      ctx.lineTo(pointX, pointY);
    }
  }
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Draw one open eye with a pupil, or a spiral for the dizzy expression.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} cx - The eye centre x.
 * @param {number} pupilX - The pupil offset x.
 * @param {number} pupilY - The pupil offset y.
 * @param {number} eyeWidth - The eye outline width.
 * @param {number} spiralWidth - The spiral stroke width.
 * @param {string} expression - The facial expression.
 * @param {number} time - The animation time in seconds.
 * @returns {void}
 */
function drawOpenEye(ctx, cx, pupilX, pupilY, eyeWidth, spiralWidth, expression, time) {
  ctx.beginPath();
  ctx.ellipse(cx, EYE_Y, 8, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.text;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = eyeWidth;
  ctx.stroke();
  if (expression === 'dizzy') {
    drawSpiral(ctx, cx, EYE_Y, time * 4 + cx, spiralWidth);
  } else {
    ctx.beginPath();
    ctx.arc(cx + pupilX, EYE_Y + pupilY, 4, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
  }
}

/**
 * Stroke a straight ink line with round caps.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x1 - The start x.
 * @param {number} y1 - The start y.
 * @param {number} x2 - The end x.
 * @param {number} y2 - The end y.
 * @param {number} width - The stroke width.
 * @returns {void}
 */
function drawLine(ctx, x1, y1, x2, y2, width) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Draw the shared player character with its feet at (x, y).
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The ground contact x, between the feet.
 * @param {number} y - The ground contact y.
 * @param {object} opts - Player, mode, facing, expression, scale, squash, tilt, alpha, time and blink options.
 * @returns {void}
 */
export function avatar(ctx, x, y, opts = {}) {
  const player = opts.player;
  if (!ctx || !player || typeof player.slot !== 'number') {
    return;
  }
  const scaleValue = typeof opts.scale === 'number' && opts.scale > 0 ? opts.scale : 1;
  const squash = Math.max(-1, Math.min(1, typeof opts.squash === 'number' ? opts.squash : 0));
  const tilt = typeof opts.tilt === 'number' ? opts.tilt : 0;
  const alphaValue = Math.max(0, Math.min(1, typeof opts.alpha === 'number' ? opts.alpha : 1));
  const time = typeof opts.time === 'number' ? opts.time : 0;
  const expression = typeof opts.expression === 'string' ? opts.expression : 'normal';
  const facing = typeof opts.facing === 'number' ? opts.facing : null;

  const baseColor = colorFor(player, opts.mode ?? 'ffa');
  const bodyColor = expression === 'ko' ? mix(baseColor, palette.stone, 0.4) : baseColor;
  const minimumWidth = 2 / scaleValue;
  const bodyWidth = Math.max(5, minimumWidth);
  const smallWidth = Math.max(3, minimumWidth);
  const faceWidth = Math.max(3.5, minimumWidth);
  const browWidth = Math.max(4, minimumWidth);
  const spiralWidth = Math.max(2.2, minimumWidth);

  const widthFactor = 1 + squash * 0.35;
  const heightFactor = 1 - squash * 0.35;

  const blinkPeriod = 3 + (((player.slot + 1) * 0.61803398875) % 1) * 2;
  const blinkPhase = ((time + (player.slot + 1) * 0.83) % blinkPeriod + blinkPeriod) % blinkPeriod;
  const canBlink = expression !== 'ko' && expression !== 'happy' && expression !== 'hurt';
  const isBlinking = (opts.blink ?? true) && canBlink && blinkPhase < 0.12;

  const pupilX = facing === null ? 0 : Math.cos(facing) * 4;
  const pupilY = facing === null ? 0 : Math.sin(facing) * 4;

  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scaleValue * widthFactor, scaleValue * heightFactor);

  buildBodyPath(ctx);
  ctx.fillStyle = bodyColor;
  ctx.fill();

  ctx.save();
  buildBodyPath(ctx);
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(-19, -68, 15, 18, -0.45, 0, Math.PI * 2);
  ctx.fillStyle = tint(bodyColor, 0.35);
  ctx.fill();
  ctx.restore();

  buildBodyPath(ctx);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = bodyWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.fillStyle = shade(bodyColor, 0.35);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = smallWidth;
  ctx.beginPath();
  ctx.ellipse(-16, -6.5, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(16, -6.5, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const symbol = SLOT_SYMBOLS[player.slot] ?? 'circle';
  drawSymbolShape(ctx, symbol, shade(bodyColor, 0.25), 0, BELLY_Y, faceWidth);

  if (expression === 'happy') {
    ctx.beginPath();
    ctx.ellipse(-11, EYE_Y, 7, 8, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(11, EYE_Y, 7, 8, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (expression === 'hurt') {
    ctx.beginPath();
    ctx.moveTo(-17, EYE_Y - 6);
    ctx.lineTo(-6, EYE_Y);
    ctx.lineTo(-17, EYE_Y + 6);
    ctx.moveTo(17, EYE_Y - 6);
    ctx.lineTo(6, EYE_Y);
    ctx.lineTo(17, EYE_Y + 6);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (expression === 'ko') {
    drawLine(ctx, -16, EYE_Y - 5, -6, EYE_Y + 5, faceWidth);
    drawLine(ctx, -16, EYE_Y + 5, -6, EYE_Y - 5, faceWidth);
    drawLine(ctx, 6, EYE_Y - 5, 16, EYE_Y + 5, faceWidth);
    drawLine(ctx, 6, EYE_Y + 5, 16, EYE_Y - 5, faceWidth);
  } else if (isBlinking) {
    ctx.beginPath();
    ctx.moveTo(-18, EYE_Y);
    ctx.quadraticCurveTo(-11, EYE_Y + 3, -4, EYE_Y);
    ctx.moveTo(4, EYE_Y);
    ctx.quadraticCurveTo(11, EYE_Y + 3, 18, EYE_Y);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    drawOpenEye(ctx, -11, pupilX, pupilY, smallWidth, spiralWidth, expression, time);
    drawOpenEye(ctx, 11, pupilX, pupilY, smallWidth, spiralWidth, expression, time);
  }

  if (expression === 'determined') {
    drawLine(ctx, -21, EYE_Y - 14, -4, EYE_Y - 9, browWidth);
    drawLine(ctx, 21, EYE_Y - 14, 4, EYE_Y - 9, browWidth);
  }

  if (expression === 'happy') {
    ctx.beginPath();
    ctx.moveTo(-11, MOUTH_Y - 4);
    ctx.quadraticCurveTo(0, MOUTH_Y + 12, 11, MOUTH_Y - 4);
    ctx.closePath();
    ctx.fillStyle = palette.ink;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (expression === 'hurt') {
    ctx.beginPath();
    for (let index = 0; index <= 12; index += 1) {
      const pointX = -9 + index * 1.5;
      const pointY = MOUTH_Y + Math.sin((index / 12) * Math.PI * 4) * 2.2;
      if (index === 0) {
        ctx.moveTo(pointX, pointY);
      } else {
        ctx.lineTo(pointX, pointY);
      }
    }
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (expression === 'dizzy') {
    const offsetX = Math.sin(time * 2) * 1.5;
    ctx.beginPath();
    for (let index = 0; index <= 12; index += 1) {
      const pointX = offsetX - 9 + index * 1.5;
      const pointY = MOUTH_Y + Math.sin((index / 12) * Math.PI * 4 + time * 6) * 3;
      if (index === 0) {
        ctx.moveTo(pointX, pointY);
      } else {
        ctx.lineTo(pointX, pointY);
      }
    }
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (expression === 'ko' || expression === 'determined') {
    drawLine(ctx, -8, MOUTH_Y, 8, MOUTH_Y, faceWidth);
  } else {
    ctx.beginPath();
    ctx.moveTo(-7, MOUTH_Y - 1);
    ctx.quadraticCurveTo(0, MOUTH_Y + 3, 7, MOUTH_Y - 1);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = faceWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

export default avatar;

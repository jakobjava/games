import { palette, alpha, colorFor, SLOT_SYMBOLS } from './palette.js';
import { drawSymbol } from './avatar.js';

const NAME_TAG_HEIGHT = 34;
const NAME_TAG_PADDING_X = 12;
const NAME_TAG_SYMBOL_SIZE = 12;
const NAME_TAG_SYMBOL_GAP = 8;
const NAME_TAG_FONT_SIZE = 22;
const NAME_TAG_MAX_LENGTH = 16;

/**
 * Draw a soft ground shadow: an ellipse 2r wide and 0.8r tall, with no outline.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {number} radius - The shadow radius (half the width).
 * @param {object} [opts] - Optional alpha (0 to 1, default 0.22).
 * @returns {void}
 */
export function shadow(ctx, x, y, radius, opts = {}) {
  const alphaValue = opts.alpha ?? 0.22;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = alpha(palette.ink, alphaValue);
  ctx.fill();
  ctx.restore();
}

/**
 * Shorten a display name to the name tag limit, with an ellipsis when cut.
 * @param {string} name - The full name.
 * @returns {string} The name to show (at most 16 characters).
 */
function shortenName(name) {
  const text = typeof name === 'string' ? name : '';
  if (text.length <= NAME_TAG_MAX_LENGTH) {
    return text;
  }
  return `${text.slice(0, NAME_TAG_MAX_LENGTH - 1)}…`;
}

/**
 * Measure text at the name tag font, tolerating contexts without measureText.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} text - The text to measure.
 * @returns {number} The text width in pixels.
 */
function measureName(ctx, text) {
  ctx.font = `800 ${NAME_TAG_FONT_SIZE}px 'Nunito', sans-serif`;
  if (typeof ctx.measureText === 'function') {
    return ctx.measureText(text).width;
  }
  return text.length * NAME_TAG_FONT_SIZE * 0.5;
}

/**
 * Draw a rounded pill path. Corners use arcTo so no roundRect support is needed.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} width - The pill width.
 * @param {number} height - The pill height.
 * @param {number} radius - The corner radius.
 * @returns {void}
 */
function buildPillPath(ctx, x, y, width, height, radius) {
  const cornerRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + cornerRadius, y);
  ctx.lineTo(x + width - cornerRadius, y);
  ctx.arcTo(x + width, y, x + width, y + cornerRadius, cornerRadius);
  ctx.lineTo(x + width, y + height - cornerRadius);
  ctx.arcTo(x + width, y + height, x + width - cornerRadius, y + height, cornerRadius);
  ctx.lineTo(x + cornerRadius, y + height);
  ctx.arcTo(x, y + height, x, y + height - cornerRadius, cornerRadius);
  ctx.lineTo(x, y + cornerRadius);
  ctx.arcTo(x, y, x + cornerRadius, y, cornerRadius);
  ctx.closePath();
}

/**
 * Draw the name tag above an avatar: a dark pill centred on x with its bottom
 * at y, holding the slot symbol and the name. The local player gets accent
 * text and a small triangle pointing down below the pill.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The centre x of the pill.
 * @param {number} y - The bottom of the pill.
 * @param {object} [opts] - Name, slot, team, mode, isMe and alpha options.
 * @returns {void}
 */
export function nameTag(ctx, x, y, opts = {}) {
  const slot = typeof opts.slot === 'number' ? opts.slot : 0;
  const team = opts.team ?? null;
  const mode = opts.mode ?? 'ffa';
  const isMe = opts.isMe ?? false;
  const tagAlpha = opts.alpha ?? 1;
  const displayName = shortenName(opts.name ?? '');

  const textWidth = measureName(ctx, displayName);
  const contentWidth = NAME_TAG_SYMBOL_SIZE + NAME_TAG_SYMBOL_GAP + textWidth;
  const pillWidth = contentWidth + NAME_TAG_PADDING_X * 2;
  const pillX = x - pillWidth / 2;
  const pillY = y - NAME_TAG_HEIGHT;
  const centreY = pillY + NAME_TAG_HEIGHT / 2;
  const symbolX = pillX + NAME_TAG_PADDING_X + NAME_TAG_SYMBOL_SIZE / 2;
  const textX = pillX + NAME_TAG_PADDING_X + NAME_TAG_SYMBOL_SIZE + NAME_TAG_SYMBOL_GAP;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, tagAlpha));

  buildPillPath(ctx, pillX, pillY, pillWidth, NAME_TAG_HEIGHT, NAME_TAG_HEIGHT / 2);
  ctx.fillStyle = alpha(palette.ink, 0.65);
  ctx.fill();

  const symbol = SLOT_SYMBOLS[slot] ?? 'circle';
  drawSymbol(ctx, symbol, symbolX, centreY, NAME_TAG_SYMBOL_SIZE, colorFor({ slot, team }, mode));

  ctx.font = `800 ${NAME_TAG_FONT_SIZE}px 'Nunito', sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isMe ? palette.accent : palette.text;
  ctx.fillText(displayName, textX, centreY + 1);

  if (isMe) {
    ctx.beginPath();
    ctx.moveTo(x - 8, y);
    ctx.lineTo(x + 8, y);
    ctx.lineTo(x, y + 9);
    ctx.closePath();
    ctx.fillStyle = palette.accent;
    ctx.fill();
  }

  ctx.restore();
}

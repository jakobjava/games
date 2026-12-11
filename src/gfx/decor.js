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

const YOU_MARKER_RING_RADIUS = 50;
const YOU_MARKER_RING_SQUASH = 0.36;
const YOU_MARKER_RING_WIDTH = 6;
const YOU_MARKER_RING_DISC_ALPHA = 0.25;
const YOU_MARKER_HEAD_HEIGHT = 84;
const YOU_MARKER_CHEVRON_HALF_WIDTH = 23;
const YOU_MARKER_CHEVRON_HALF_HEIGHT = 9;
const YOU_MARKER_CHEVRON_INNER_HALF_WIDTH = 13;
const YOU_MARKER_CHEVRON_INNER_TIP = -1;
const YOU_MARKER_CHEVRON_TIP_GAP = 6;
const YOU_MARKER_CHEVRON_OUTLINE_WIDTH = 3;
const YOU_MARKER_BOB = 4;
const YOU_MARKER_SPEED = 2;

/**
 * Normalize the shared "you" marker options.
 * @param {object} opts - Scale, alpha and time options.
 * @returns {{scale: number, alpha: number, time: number}} The usable options.
 */
function youMarkerOptions(opts) {
  const scale = opts && typeof opts.scale === 'number' && opts.scale > 0 ? opts.scale : 1;
  const rawAlpha = opts && typeof opts.alpha === 'number' ? opts.alpha : 1;
  const time = opts && typeof opts.time === 'number' && Number.isFinite(opts.time) ? opts.time : 0;
  return {
    scale,
    alpha: Math.max(0, Math.min(1, rawAlpha)),
    time,
  };
}

/**
 * Draw the ground half of the "you" marker: a soft accent disc on the
 * ground with a pulsing accent ring around the feet, and a thin ink edge
 * so the accent stays readable on bright floors. Draw this before the
 * avatar it belongs to.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The centre x, between the feet.
 * @param {number} y - The ground contact y.
 * @param {object} [opts] - Scale, alpha and time options.
 * @returns {void}
 */
export function youMarkerGround(ctx, x, y, opts = {}) {
  if (!ctx) {
    return;
  }
  const { scale, alpha: baseAlpha, time } = youMarkerOptions(opts);
  const pulse = 0.8 + 0.2 * Math.sin(time * YOU_MARKER_SPEED);
  const ringAlpha = Math.max(0, Math.min(1, baseAlpha * pulse));
  if (ringAlpha <= 0) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    x, y,
    YOU_MARKER_RING_RADIUS * scale,
    YOU_MARKER_RING_RADIUS * scale * YOU_MARKER_RING_SQUASH,
    0, 0, Math.PI * 2,
  );
  ctx.fillStyle = alpha(palette.accent, baseAlpha * YOU_MARKER_RING_DISC_ALPHA);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    x, y,
    YOU_MARKER_RING_RADIUS * scale,
    YOU_MARKER_RING_RADIUS * scale * YOU_MARKER_RING_SQUASH,
    0, 0, Math.PI * 2,
  );
  ctx.strokeStyle = alpha(palette.ink, ringAlpha * 0.85);
  ctx.lineWidth = YOU_MARKER_RING_WIDTH + 3 * scale;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(
    x, y,
    YOU_MARKER_RING_RADIUS * scale,
    YOU_MARKER_RING_RADIUS * scale * YOU_MARKER_RING_SQUASH,
    0, 0, Math.PI * 2,
  );
  ctx.strokeStyle = alpha(palette.accent, ringAlpha);
  ctx.lineWidth = YOU_MARKER_RING_WIDTH;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw the top half of the "you" marker: a filled accent chevron
 * pointing down just above the head, with a thin ink outline, bobbing gently.
 * Draw this after the avatar (and its held items) so the chevron is never
 * covered.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The centre x, between the feet.
 * @param {number} y - The ground contact y.
 * @param {object} [opts] - Scale, alpha and time options.
 * @returns {void}
 */
export function youMarkerTop(ctx, x, y, opts = {}) {
  if (!ctx) {
    return;
  }
  const { scale, alpha: baseAlpha, time } = youMarkerOptions(opts);
  if (baseAlpha <= 0) {
    return;
  }
  const bob = Math.sin(time * YOU_MARKER_SPEED) * YOU_MARKER_BOB * scale;
  const halfHeight = YOU_MARKER_CHEVRON_HALF_HEIGHT * scale;
  // The chevron tip sits just above the head, so it points at its own
  // avatar even in a pile.
  const tipY = y - YOU_MARKER_HEAD_HEIGHT * scale - YOU_MARKER_CHEVRON_TIP_GAP * scale + bob;
  const centreY = tipY - halfHeight;
  const halfWidth = YOU_MARKER_CHEVRON_HALF_WIDTH * scale;
  const innerHalfWidth = YOU_MARKER_CHEVRON_INNER_HALF_WIDTH * scale;
  const innerTipY = centreY + YOU_MARKER_CHEVRON_INNER_TIP * scale;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - halfWidth, centreY - halfHeight);
  ctx.lineTo(x, centreY + halfHeight);
  ctx.lineTo(x + halfWidth, centreY - halfHeight);
  ctx.lineTo(x + innerHalfWidth, centreY - halfHeight);
  ctx.lineTo(x, innerTipY);
  ctx.lineTo(x - innerHalfWidth, centreY - halfHeight);
  ctx.closePath();
  ctx.fillStyle = alpha(palette.accent, baseAlpha);
  ctx.fill();
  ctx.strokeStyle = alpha(palette.ink, baseAlpha);
  ctx.lineWidth = YOU_MARKER_CHEVRON_OUTLINE_WIDTH;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw the whole "you" marker in one call: the ground ring, then the
 * chevron. Games that draw an avatar between the two halves should call
 * `youMarker.ground` before the avatar and `youMarker.top` after it.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {number} x - The centre x, between the feet.
 * @param {number} y - The ground contact y.
 * @param {object} [opts] - Scale, alpha and time options.
 * @returns {void}
 */
export function youMarker(ctx, x, y, opts = {}) {
  youMarkerGround(ctx, x, y, opts);
  youMarkerTop(ctx, x, y, opts);
}

youMarker.ground = youMarkerGround;
youMarker.top = youMarkerTop;

import { palette, shade } from './palette.js';

const KEY_HEIGHT = 44;
const ROW_GAP = 14;
const KEY_PADDING_X = 16;
const KEY_FONT = `800 22px 'Nunito', sans-serif`;
const MOUSE_KEY_WIDTH = 68;
const MOUSE_WIDTH = 30;
const MOUSE_HEIGHT = 42;

// The fixed control scheme from docs/architecture.md: which key or mouse
// button each game input is drawn with on intro cards.
const CONTROL_KEYS = {
  move: { label: 'WASD' },
  aim: { mouse: 'none' },
  look: { mouse: 'none' },
  primary: { mouse: 'left' },
  secondary: { mouse: 'right' },
  jump: { label: 'Space' },
  dash: { label: 'Shift' },
  ability: { label: 'E' },
  alt: { label: 'Q' },
  crouch: { label: 'Ctrl' },
  reload: { label: 'R' },
};

/**
 * Accept either a raw canvas context or a renderer and return the context.
 * @param {object} input - A CanvasRenderingContext2D or a renderer with .ctx.
 * @returns {object|null} The raw canvas context, or null when missing.
 */
function unwrapContext(input) {
  if (!input || typeof input !== 'object') {
    return null;
  }
  if (input.ctx && typeof input.ctx === 'object') {
    return input.ctx;
  }
  return input;
}

/**
 * Measure text width with a font, falling back to a rough estimate when the
 * context cannot measure (for example a minimal test double).
 * @param {object} ctx - The canvas context.
 * @param {string} text - The text to measure.
 * @param {string} font - The canvas font string.
 * @returns {number} The measured width in pixels.
 */
function measureWithFont(ctx, text, font) {
  if (!ctx) {
    return text.length * 12;
  }
  const canSave = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
  if (canSave) {
    ctx.save();
  }
  ctx.font = font;
  let width;
  if (typeof ctx.measureText === 'function') {
    width = ctx.measureText(text).width;
  } else {
    width = text.length * 12;
  }
  if (canSave) {
    ctx.restore();
  }
  return typeof width === 'number' && Number.isFinite(width) ? width : text.length * 12;
}

/**
 * Build a rounded rectangle path.
 * @param {object} ctx - The canvas context.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} width - The width.
 * @param {number} height - The height.
 * @param {number} radius - The corner radius.
 * @returns {void}
 */
function roundRectPath(ctx, x, y, width, height, radius) {
  const corner = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + corner, y);
  ctx.lineTo(x + width - corner, y);
  ctx.arcTo(x + width, y, x + width, y + corner, corner);
  ctx.lineTo(x + width, y + height - corner);
  ctx.arcTo(x + width, y + height, x + width - corner, y + height, corner);
  ctx.lineTo(x + corner, y + height);
  ctx.arcTo(x, y + height, x, y + height - corner, corner);
  ctx.lineTo(x, y + corner);
  ctx.arcTo(x, y, x + corner, y, corner);
  ctx.closePath();
}

/**
 * Normalize a mouse side option ('left'/'primary', 'right'/'secondary').
 * @param {*} side - The raw side option.
 * @returns {string} 'left', 'right' or 'none'.
 */
function normalizeSide(side) {
  if (side === 'left' || side === 'primary') {
    return 'left';
  }
  if (side === 'right' || side === 'secondary') {
    return 'right';
  }
  return 'none';
}

/**
 * Draw a small mouse icon centred on a point, with one button half
 * highlighted in accent. Side 'none' highlights neither half.
 * @param {object} input - The canvas context or renderer.
 * @param {string} side - 'left'/'primary', 'right'/'secondary' or 'none'.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @param {object} [opts] - Width, height and alpha options.
 * @returns {{width: number, height: number}} The drawn mouse size.
 */
export function mouseIcon(input, side, x, y, opts = {}) {
  const ctx = unwrapContext(input);
  const width = typeof opts.width === 'number' && opts.width > 0 ? opts.width : MOUSE_WIDTH;
  const height = typeof opts.height === 'number' && opts.height > 0 ? opts.height : MOUSE_HEIGHT;
  if (!ctx) {
    return { width, height };
  }
  const highlighted = normalizeSide(side);
  const left = x - width / 2;
  const top = y - height / 2;
  const alphaValue = typeof opts.alpha === 'number' ? opts.alpha : 1;

  ctx.save();
  ctx.globalAlpha = alphaValue;
  roundRectPath(ctx, left, top, width, height, width / 2);
  ctx.fillStyle = palette.text;
  ctx.fill();
  ctx.clip();
  if (highlighted !== 'none') {
    ctx.fillStyle = palette.accent;
    const highlightX = highlighted === 'left' ? left : x;
    ctx.fillRect(highlightX, top, width / 2, height);
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alphaValue;
  roundRectPath(ctx, left, top, width, height, width / 2);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, top + 6);
  ctx.lineTo(x, top + 15);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  return { width, height };
}

/**
 * Draw a rounded keycap with its top-left corner at (x, y): a surface2 key
 * with a 3 px ink outline and a 4 px darker bottom edge for depth, holding
 * the label in body text (22 px, weight 800). With opts.mouse set to
 * 'left'/'primary', 'right'/'secondary' or 'none', a mouse icon is drawn
 * inside instead of text.
 * @param {object} input - The canvas context or renderer.
 * @param {string} label - The key label.
 * @param {number} x - The left x of the key.
 * @param {number} y - The top y of the key.
 * @param {object} [opts] - Width, height, mouse and alpha options.
 * @returns {{width: number, height: number}} The drawn key size.
 */
export function keycap(input, label, x, y, opts = {}) {
  const ctx = unwrapContext(input);
  const text = typeof label === 'string' ? label : String(label ?? '');
  const height = typeof opts.height === 'number' && opts.height > 0 ? opts.height : KEY_HEIGHT;
  const isMouse = opts.mouse !== undefined && opts.mouse !== null;
  let width = opts.width;
  if (typeof width !== 'number' || !(width > 0)) {
    width = isMouse
      ? MOUSE_KEY_WIDTH
      : measureWithFont(ctx, text, KEY_FONT) + KEY_PADDING_X * 2;
  }
  if (!ctx) {
    return { width, height };
  }
  const alphaValue = typeof opts.alpha === 'number' ? opts.alpha : 1;

  ctx.save();
  ctx.globalAlpha = alphaValue;

  // The darker bottom edge peeks out below the key face.
  roundRectPath(ctx, x, y + 4, width, height, 10);
  ctx.fillStyle = shade(palette.surface2, 0.3);
  ctx.fill();

  roundRectPath(ctx, x, y, width, height, 10);
  ctx.fillStyle = palette.surface2;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();

  if (isMouse) {
    mouseIcon(ctx, opts.mouse, x + width / 2, y + height / 2 - 2, { alpha: alphaValue });
  } else {
    ctx.save();
    ctx.globalAlpha = alphaValue;
    ctx.font = KEY_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.text;
    ctx.fillText(text, x + width / 2, y + height / 2 - 1);
    ctx.restore();
  }

  return { width, height };
}

/**
 * Get the keycap drawing for a contract input name, per the architecture
 * control table.
 * @param {string} input - The input name (for example 'move' or 'primary').
 * @returns {{label: string}|{mouse: string}} The label or mouse spec.
 */
export function keySpecForInput(input) {
  const spec = CONTROL_KEYS[input];
  if (spec) {
    return { ...spec };
  }
  return { label: typeof input === 'string' && input !== '' ? input : '?' };
}

/**
 * Lay controls out into rows: keycap, gap, label, repeated, wrapping to a
 * new row when the next item would exceed opts.maxWidth (no limit by
 * default). A single item wider than maxWidth still gets its own row.
 * @param {object} ctx - The canvas context (may be null for estimates).
 * @param {Array<object|string>} controls - Contract controls ({input, label}).
 * @param {object} [opts] - labelSize, gap, itemGap, rowGap and maxWidth options.
 * @returns {{rows: Array<{items: Array<object>, width: number}>, width: number, height: number, rowGap: number}} The laid-out rows.
 */
function layoutControls(ctx, controls, opts = {}) {
  const labelSize = typeof opts.labelSize === 'number' && opts.labelSize > 0 ? opts.labelSize : 28;
  const labelFont = `700 ${labelSize}px 'Nunito', sans-serif`;
  const keyGap = typeof opts.gap === 'number' ? opts.gap : 12;
  const itemGap = typeof opts.itemGap === 'number' ? opts.itemGap : 36;
  const rowGap = typeof opts.rowGap === 'number' ? opts.rowGap : ROW_GAP;
  const maxWidth = typeof opts.maxWidth === 'number' && opts.maxWidth > 0 ? opts.maxWidth : Infinity;

  const items = controls.map((control) => {
    const entry = typeof control === 'string' ? { input: control, label: control } : (control || {});
    const spec = keySpecForInput(entry.input);
    const keyWidth = spec.mouse !== undefined
      ? MOUSE_KEY_WIDTH
      : measureWithFont(ctx, spec.label, KEY_FONT) + KEY_PADDING_X * 2;
    const labelText = typeof entry.label === 'string' ? entry.label : String(entry.label ?? entry.input ?? '');
    const labelWidth = measureWithFont(ctx, labelText, labelFont);
    return { spec, keyWidth, labelText, width: keyWidth + keyGap + labelWidth };
  });

  const rows = [];
  let row = [];
  let rowWidth = 0;
  for (const item of items) {
    const needed = row.length > 0 ? rowWidth + itemGap + item.width : item.width;
    if (row.length > 0 && needed > maxWidth) {
      rows.push({ items: row, width: rowWidth });
      row = [item];
      rowWidth = item.width;
    } else {
      row.push(item);
      rowWidth = needed;
    }
  }
  if (row.length > 0) {
    rows.push({ items: row, width: rowWidth });
  }

  const width = rows.reduce((widest, entry) => Math.max(widest, entry.width), 0);
  const height = rows.length > 0 ? rows.length * KEY_HEIGHT + (rows.length - 1) * rowGap : 0;
  return { rows, width, height, rowGap, labelFont, keyGap, itemGap };
}

/**
 * Measure a game's controls as a block: the widest row, the total height
 * and the row count for the given opts (see controlsRow). Callers use the
 * height to grow their panel before drawing, so nothing is cut off.
 * @param {object} input - The canvas context or renderer.
 * @param {Array<object|string>} controls - Contract controls ({input, label}).
 * @param {object} [opts] - labelSize, gap, itemGap, rowGap and maxWidth options.
 * @returns {{width: number, height: number, rows: number}} The measured block.
 */
export function measureControls(input, controls, opts = {}) {
  if (!Array.isArray(controls) || controls.length === 0) {
    return { width: 0, height: 0, rows: 0 };
  }
  const layout = layoutControls(unwrapContext(input), controls, opts);
  return { width: layout.width, height: layout.height, rows: layout.rows.length };
}

/**
 * Lay out a game's controls in a row: keycap, gap, label, repeated. By
 * default the row is centred on x; pass opts.center === false to start at x.
 * The row top is y. Labels use opts.labelSize (default 28). Pass
 * opts.maxWidth to wrap into as many centred rows as needed (rows stack
 * with opts.rowGap between them); measureControls reports the height.
 * @param {object} input - The canvas context or renderer.
 * @param {Array<object|string>} controls - Contract controls ({input, label}).
 * @param {number} x - The centre x (or left x when not centred).
 * @param {number} y - The top y of the keys.
 * @param {object} [opts] - center, labelSize, gap, itemGap, rowGap, maxWidth and alpha options.
 * @returns {number} The widest row width drawn.
 */
export function controlsRow(input, controls, x, y, opts = {}) {
  const ctx = unwrapContext(input);
  if (!ctx || !Array.isArray(controls) || controls.length === 0) {
    return 0;
  }
  const alphaValue = typeof opts.alpha === 'number' ? opts.alpha : 1;
  const layout = layoutControls(ctx, controls, opts);

  layout.rows.forEach((row, rowIndex) => {
    const rowY = y + rowIndex * (KEY_HEIGHT + layout.rowGap);
    let cursorX = opts.center === false ? x : x - row.width / 2;
    for (const item of row.items) {
      keycap(ctx, item.spec.label ?? '', cursorX, rowY, {
        mouse: item.spec.mouse,
        alpha: alphaValue,
      });
      ctx.save();
      ctx.globalAlpha = alphaValue;
      ctx.font = layout.labelFont;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.text;
      ctx.fillText(item.labelText, cursorX + item.keyWidth + layout.keyGap, rowY + KEY_HEIGHT / 2);
      ctx.restore();
      cursorX += item.width + layout.itemGap;
    }
  });

  return layout.width;
}

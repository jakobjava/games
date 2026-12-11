// Hot Fuse HUD, drawn in screen space so camera shake never moves it: the
// players-still-in panel at top left, the local player's status pill at
// bottom center (bomb warning and dash cooldown), and the shaking danger
// edge shown only to a carrier in the last seconds of a fuse.

import { SLOT_SYMBOLS, alpha, colorFor, palette, shade } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { clamp } from '../../../src/engine/math.js';

const PANEL_X = 24;
const PANEL_Y = 24;
const PANEL_PADDING = 16;
const ROW_HEIGHT = 36;
const STATUS_HEIGHT = 64;
const DASH_TOTAL = 1.5;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area
 * for renderer fakes that have no view.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Measure text with the renderer's text helper, tolerating fakes.
 * @param {object} r - The renderer drawing kit.
 * @param {string} text - The text to measure.
 * @param {object} opts - Text size, weight and font options.
 * @returns {number} The measured width in pixels.
 */
function measureText(r, text, opts) {
  if (r.text && typeof r.text.measure === 'function') {
    return r.text.measure(text, opts);
  }
  return text.length * (opts.size || 24) * 0.52;
}

/**
 * Shorten a display name for a HUD row, with an ellipsis when cut.
 * @param {string} name - The full name.
 * @returns {string} The name to show (at most 14 characters).
 */
function shortenName(name) {
  const text = typeof name === 'string' ? name : '';
  if (text.length <= 14) {
    return text;
  }
  return `${text.slice(0, 13)}…`;
}

/**
 * Draw a tiny bomb glyph for a panel row or status pill.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The glyph center x.
 * @param {number} y - The glyph center y.
 * @param {number} radius - The bomb circle radius.
 * @returns {void}
 */
function drawMiniBomb(r, x, y, radius) {
  r.shape.circle(x, y, radius, {
    fill: shade(palette.surface2, 0.5), outline: palette.ink, width: 3,
  });
  r.shape.line([
    { x: x + radius * 0.4, y: y - radius * 0.85 },
    { x: x + radius * 0.95, y: y - radius * 1.3 },
  ], { outline: palette.accent, width: 3 });
  r.shape.circle(x + radius * 0.95, y - radius * 1.3, 2.6, {
    fill: palette.accent, outline: null, width: 0,
  });
}

/**
 * Draw the top-left panel: how many are still in, then one row per player
 * with slot symbol and name. Bomb carriers get a bomb glyph and a danger
 * name; knocked-out players are greyed out.
 * @param {object} r - The renderer drawing kit.
 * @param {Array<object>} rows - Prepared HUD rows.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawStandings(r, rows, ctx) {
  const rect = visibleRect(r);
  const panelX = rect.x + PANEL_X;
  const panelY = rect.y + PANEL_Y;
  const pad = PANEL_PADDING;
  const alive = rows.filter((row) => !row.out).length;
  const header = `Still in: ${alive}`;
  let width = 252;
  for (const row of rows) {
    const nameWidth = measureText(r, row.name, { size: 24, weight: 700 });
    width = Math.max(width, pad * 2 + 24 + 12 + nameWidth + 52);
  }
  width = Math.min(width, 420);
  const height = pad * 2 + (rows.length + 1) * ROW_HEIGHT;

  r.shape.roundRect(panelX, panelY, width, height, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });

  const headerY = panelY + pad + ROW_HEIGHT / 2;
  r.text(header, panelX + pad, headerY, {
    size: 24, weight: 800, align: 'left', baseline: 'middle', color: palette.text,
  });

  rows.forEach((row, index) => {
    const centerY = panelY + pad + (index + 1) * ROW_HEIGHT + ROW_HEIGHT / 2;
    const rowAlpha = row.out ? 0.45 : 1;
    const slot = typeof row.info.slot === 'number' ? row.info.slot : 0;
    const symbol = SLOT_SYMBOLS[slot] || 'circle';

    r.ctx.save();
    r.ctx.globalAlpha = rowAlpha;
    drawSymbol(r.ctx, symbol, panelX + pad + 12, centerY, 18, colorFor(row.info, ctx.mode));
    r.ctx.restore();

    const nameX = panelX + pad + 24 + 12;
    const nameColor = row.out
      ? palette.textMuted
      : (row.carrier ? palette.danger : (row.isMe ? palette.accent : palette.text));
    r.text(row.name, nameX, centerY, {
      size: 24, weight: 700, align: 'left', baseline: 'middle',
      color: nameColor, alpha: rowAlpha,
    });

    if (row.out) {
      r.text('Out', panelX + width - pad, centerY, {
        size: 24, weight: 700, align: 'right', baseline: 'middle',
        color: palette.textMuted, alpha: rowAlpha,
      });
    } else if (row.carrier) {
      drawMiniBomb(r, panelX + width - pad - 10, centerY, 10);
    }
  });
}

/**
 * Draw the bottom-center status pill for the local player: a bomb warning
 * while carrying, and the dash cooldown meter.
 * @param {object} r - The renderer drawing kit.
 * @param {object} me - The local player from the view.
 * @param {object} bomb - The bomb carried by the local player, or null.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawLocalStatus(r, me, bomb, time) {
  const danger = bomb && typeof bomb.danger === 'number' ? bomb.danger : 0;
  const tier = clamp(Math.round(danger), 0, 4);
  const dashFrac = 1 - clamp((me.dashCd || 0) / DASH_TOTAL, 0, 1);
  const carrying = Boolean(bomb || me.carrier);

  let label = '';
  let labelColor = palette.text;
  if (me.out) {
    label = 'You are out';
    labelColor = palette.textMuted;
  } else if (carrying && tier >= 3) {
    label = 'Pass the bomb!';
    labelColor = palette.danger;
  } else if (carrying) {
    label = 'You have the bomb';
    labelColor = palette.text;
  }

  const labelWidth = label ? measureText(r, label, { size: 28, weight: 800 }) : 0;
  const dashLabelWidth = measureText(r, 'Dash', { size: 24, weight: 700 });
  const contentWidth = (carrying && !me.out ? 34 : 0) + labelWidth
    + (label ? 28 : 0) + dashLabelWidth + 14 + 118;
  const rect = visibleRect(r);
  const width = contentWidth + 44;
  const x = rect.x + rect.w / 2 - width / 2;
  const y = rect.y + rect.h - 24 - STATUS_HEIGHT;

  let fill = alpha(palette.surface, 0.92);
  let fillAlpha = 1;
  if (carrying && !me.out && tier >= 3) {
    const pulse = 0.85 + 0.15 * Math.sin(time * Math.PI * 2 * 2.4);
    fill = palette.danger;
    fillAlpha = 0.32 * pulse;
  }
  r.shape.roundRect(x, y, width, STATUS_HEIGHT, 16, {
    fill, outline: null, width: 0, alpha: fillAlpha,
  });

  let cursorX = x + 22;
  const centerY = y + STATUS_HEIGHT / 2;
  if (carrying && !me.out) {
    drawMiniBomb(r, cursorX + 12, centerY, 13);
    cursorX += 34;
  }
  if (label) {
    r.text(label, cursorX, centerY, {
      size: 28, weight: 800, align: 'left', baseline: 'middle', color: labelColor,
    });
    cursorX += labelWidth + 28;
  }

  r.text('Dash', cursorX, centerY, {
    size: 24, weight: 700, align: 'left', baseline: 'middle', color: palette.textMuted,
  });
  cursorX += dashLabelWidth + 14;
  const barWidth = 118;
  const barHeight = 13;
  r.shape.roundRect(cursorX, centerY - barHeight / 2, barWidth, barHeight, barHeight / 2, {
    fill: alpha(palette.ink, 0.55), outline: null, width: 0,
  });
  const filled = barWidth * dashFrac;
  if (filled > 2) {
    r.shape.roundRect(cursorX, centerY - barHeight / 2, filled, barHeight, barHeight / 2, {
      fill: dashFrac >= 1 ? palette.success : palette.accent, outline: null, width: 0,
    });
  }
}

/**
 * Draw the shaking danger edge for a local carrier in the last 4 seconds
 * of a fuse. The alpha pulse stays at 2.4 cycles a second, under the
 * style guide flashing limit, with a small positional jitter.
 * @param {object} r - The renderer drawing kit.
 * @param {number} danger - The danger tier, 0 to 4.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawCarrierEdge(r, danger, time) {
  const tier = clamp(Math.round(danger || 0), 0, 4);
  if (tier < 3) {
    return;
  }
  const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 2.4);
  const alphaOuter = 0.22 + 0.2 * pulse;
  const alphaInner = 0.35 + 0.25 * pulse;
  const jitter = Math.sin(time * 31) * 2.5;
  const thick = 16;
  const inner = 5;
  const innerOffset = 22;

  const rect = visibleRect(r);
  r.shape.rect(rect.x + jitter, rect.y, rect.w, thick, {
    fill: alpha(palette.danger, alphaOuter), outline: null, width: 0,
  });
  r.shape.rect(rect.x - jitter, rect.y + rect.h - thick, rect.w, thick, {
    fill: alpha(palette.danger, alphaOuter), outline: null, width: 0,
  });
  r.shape.rect(rect.x, rect.y + jitter, thick, rect.h, {
    fill: alpha(palette.danger, alphaOuter), outline: null, width: 0,
  });
  r.shape.rect(rect.x + rect.w - thick, rect.y - jitter, thick, rect.h, {
    fill: alpha(palette.danger, alphaOuter), outline: null, width: 0,
  });
  r.shape.rect(rect.x + jitter, rect.y + innerOffset, rect.w, inner, {
    fill: alpha(palette.danger, alphaInner), outline: null, width: 0,
  });
  r.shape.rect(rect.x - jitter, rect.y + rect.h - innerOffset - inner, rect.w, inner, {
    fill: alpha(palette.danger, alphaInner), outline: null, width: 0,
  });
  r.shape.rect(rect.x + innerOffset, rect.y + jitter, inner, rect.h, {
    fill: alpha(palette.danger, alphaInner), outline: null, width: 0,
  });
  r.shape.rect(rect.x + rect.w - innerOffset - inner, rect.y - jitter, inner, rect.h, {
    fill: alpha(palette.danger, alphaInner), outline: null, width: 0,
  });
}

/**
 * Draw the whole HUD: standings top left, the local status pill at bottom
 * center, and the carrier danger edge when it applies.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawHud(r, view, ctx) {
  const infos = (ctx && ctx.players) || [];
  const byId = new Map();
  for (const player of (view && view.players) || []) {
    byId.set(player.id, player);
  }
  const bombByCarrier = new Map();
  for (const bomb of (view && view.bombs) || []) {
    if (bomb && bomb.carrierId) {
      bombByCarrier.set(bomb.carrierId, bomb);
    }
  }
  const rows = infos.map((info) => {
    const player = byId.get(info.id);
    return {
      info,
      name: shortenName(info.name || ''),
      out: Boolean(player && player.out),
      carrier: Boolean(player && player.carrier) || bombByCarrier.has(info.id),
      isMe: Boolean(ctx) && ctx.myId === info.id,
    };
  });
  if (rows.length > 0) {
    drawStandings(r, rows, ctx || {});
  }

  const myId = ctx && ctx.myId;
  const me = myId ? byId.get(myId) : null;
  if (me) {
    const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
    const bomb = bombByCarrier.get(myId) || null;
    drawLocalStatus(r, me, bomb, time);
    if (bomb && !me.out) {
      drawCarrierEdge(r, bomb.danger, time);
    }
  }
}

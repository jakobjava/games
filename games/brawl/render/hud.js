// Brawl HUD, drawn in screen space: the standings panel at top left with
// slot symbols, names and damage (knocked-out players greyed out), and the
// timer pill at top center with a sudden-death notice when it starts.

import { SLOT_SYMBOLS, alpha, colorFor, palette } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { ROUND_LIMIT, SUDDEN_DEATH_TIME } from '../island.js';

const PANEL_X = 24;
const PANEL_Y = 24;
const PANEL_PADDING = 16;
const ROW_HEIGHT = 36;
const TIMER_HEIGHT = 64;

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
 * Format a remaining time as minutes and seconds.
 * @param {number} seconds - Seconds left.
 * @returns {string} The formatted time, for example "1:23".
 */
function formatTime(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/**
 * Draw the top-left standings panel: symbol, name and damage per player.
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
  let width = 248;
  for (const row of rows) {
    const nameWidth = measureText(r, row.name, { size: 24, weight: 700 });
    const damageWidth = measureText(r, row.damageText, { size: 24, weight: 700 });
    width = Math.max(width, pad * 2 + 24 + 12 + nameWidth + 16 + damageWidth);
  }
  width = Math.min(width, 420);
  const height = pad * 2 + rows.length * ROW_HEIGHT;

  r.shape.roundRect(panelX, panelY, width, height, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });

  rows.forEach((row, index) => {
    const centerY = panelY + pad + index * ROW_HEIGHT + ROW_HEIGHT / 2;
    const rowAlpha = row.out ? 0.45 : 1;
    const slot = typeof row.info.slot === 'number' ? row.info.slot : 0;
    const symbol = SLOT_SYMBOLS[slot] || 'circle';

    r.ctx.save();
    r.ctx.globalAlpha = rowAlpha;
    drawSymbol(r.ctx, symbol, panelX + pad + 12, centerY, 18, colorFor(row.info, ctx.mode));
    r.ctx.restore();

    const nameX = panelX + pad + 24 + 12;
    r.text(row.name, nameX, centerY, {
      size: 24, weight: 700, align: 'left', baseline: 'middle',
      color: row.out ? palette.textMuted : (row.isMe ? palette.accent : palette.text),
      alpha: rowAlpha,
    });
    r.text(row.damageText, panelX + width - pad, centerY, {
      size: 24, weight: 700, align: 'right', baseline: 'middle',
      color: row.out ? palette.textMuted : (row.damage > 100 ? palette.danger : palette.textMuted),
      alpha: rowAlpha,
    });
  });
}

/**
 * Draw the top-center timer pill, plus the sudden-death notice.
 * @param {object} r - The renderer drawing kit.
 * @param {number} timeLeft - Seconds left in the round.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawTimer(r, timeLeft, time) {
  const left = typeof timeLeft === 'number' && Number.isFinite(timeLeft) ? Math.max(0, timeLeft) : 0;
  const label = formatTime(left);
  const labelWidth = measureText(r, label, { size: 40, weight: 700, font: 'display' });
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const width = labelWidth + 56;
  const x = centreX - width / 2;
  const y = rect.y + 22;

  r.shape.roundRect(x, y, width, TIMER_HEIGHT, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  r.text(label, centreX, y + TIMER_HEIGHT / 2, {
    size: 40, weight: 700, font: 'display', align: 'center', baseline: 'middle',
    color: left <= 10 ? palette.danger : palette.text,
  });

  const sudden = ROUND_LIMIT - left >= SUDDEN_DEATH_TIME;
  if (sudden) {
    const notice = 'Sudden death';
    const noticeWidth = measureText(r, notice, { size: 24, weight: 800 });
    const noticeW = noticeWidth + 40;
    const pulse = 0.9 + 0.1 * Math.sin(time * 2);
    r.shape.roundRect(centreX - noticeW / 2, y + TIMER_HEIGHT + 10, noticeW, 42, 16, {
      fill: palette.danger, outline: null, width: 0, alpha: pulse,
    });
    r.text(notice, centreX, y + TIMER_HEIGHT + 10 + 21, {
      size: 24, weight: 800, align: 'center', baseline: 'middle', color: palette.ink, alpha: pulse,
    });
  }
}

/**
 * Draw the whole brawl HUD: standings top left, timer top center.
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
  const rows = infos.map((info) => {
    const player = byId.get(info.id);
    const damage = player && typeof player.damage === 'number' ? Math.round(player.damage) : 0;
    return {
      info,
      name: shortenName(info.name || ''),
      damage,
      damageText: player && player.out ? 'Out' : `${damage}%`,
      out: Boolean(player && player.out),
      isMe: Boolean(ctx) && ctx.myId === info.id,
    };
  });
  if (rows.length > 0) {
    drawStandings(r, rows, ctx || {});
  }
  if (view && typeof view.timeLeft === 'number') {
    const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
    drawTimer(r, view.timeLeft, time);
  }
}

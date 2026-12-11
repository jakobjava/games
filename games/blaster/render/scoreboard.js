import { SLOT_SYMBOLS, colorFor } from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { formatTimeLeft } from '../../../src/match/hud.js';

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
  return { x: 0, y: 0, w: (r && r.width) || 1920, h: (r && r.height) || 1080 };
}

/**
 * Draw one score race row: slot symbol, name and knockouts.
 * @param {object} r - The renderer drawing kit.
 * @param {object} info - Participant info.
 * @param {number} score - Knockout count.
 * @param {number} x - Panel left x.
 * @param {number} y - Row centre y.
 * @param {number} panelWidth - Panel width.
 * @param {object} opts - Mode, isMe and rank label.
 * @returns {void}
 */
function drawScoreRow(r, info, score, x, y, panelWidth, opts) {
  const slot = typeof info.slot === 'number' ? info.slot : 0;
  const symbol = SLOT_SYMBOLS[slot] || 'circle';
  drawSymbol(r.ctx, symbol, x + 30, y, 24, colorFor(info, opts.mode || 'ffa'));
  const nameColor = opts.isMe ? r.palette.accent : r.palette.text;
  r.text(opts.prefix ? `${opts.prefix} ${info.name || info.id}` : (info.name || info.id), x + 54, y, {
    size: 26,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: nameColor,
    maxWidth: panelWidth - 150,
  });
  r.text(`${Math.round(score)}`, x + panelWidth - 24, y, {
    size: 30,
    weight: 800,
    align: 'right',
    baseline: 'middle',
    color: nameColor,
  });
}

/**
 * Draw the top-left score race: the top three in free-for-all (plus the
 * local player when outside them) or the team scores in teams mode.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawScoreRace(r, view, ctx) {
  const rect = visibleRect(r);
  const panelX = rect.x + 32;
  const panelY = rect.y + 28;
  const panelWidth = 340;
  const rowHeight = 42;
  const headerHeight = 36;
  const scores = view.scores || {};
  const target = view.target ? `First to ${view.target}` : 'Blaster Arena';
  let rows = 0;

  if (ctx.mode === 'teams' && Array.isArray(ctx.teams) && ctx.teams.length > 0) {
    const teamRows = ctx.teams.map((team) => {
      let total = 0;
      for (const memberId of team.members || []) {
        total += scores[memberId] || 0;
      }
      return { team, total };
    }).sort((a, b) => b.total - a.total);
    rows = teamRows.length;
    r.shape.roundRect(panelX, panelY, panelWidth, headerHeight + rows * rowHeight + 18, 16, {
      fill: r.palette.surface,
      outline: null,
      width: 0,
      alpha: 0.88,
    });
    r.text(target, panelX + 24, panelY + 30, {
      size: 24,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: r.palette.textMuted,
    });
    teamRows.forEach((row, index) => {
      const y = panelY + headerHeight + 16 + index * rowHeight;
      const colorIndex = typeof row.team.colorIndex === 'number' ? row.team.colorIndex : 0;
      r.shape.circle(panelX + 30, y, 11, {
        fill: r.palette[`team${colorIndex}`] || r.palette.p0,
        outline: null,
        width: 0,
      });
      const mine = (row.team.members || []).includes(ctx.myId);
      r.text(row.team.name || row.team.id, panelX + 54, y, {
        size: 26,
        weight: 700,
        align: 'left',
        baseline: 'middle',
        color: mine ? r.palette.accent : r.palette.text,
        maxWidth: panelWidth - 150,
      });
      r.text(`${row.total}`, panelX + panelWidth - 24, y, {
        size: 30,
        weight: 800,
        align: 'right',
        baseline: 'middle',
        color: mine ? r.palette.accent : r.palette.text,
      });
    });
    return;
  }

  const entries = (ctx.players || []).map((info, index) => ({
    info,
    index,
    score: scores[info.id] || 0,
  })).sort((a, b) => (b.score - a.score) || (a.index - b.index));
  const shown = entries.slice(0, 3);
  const myRank = entries.findIndex((entry) => entry.info.id === ctx.myId);
  if (myRank >= 3 && entries[myRank]) {
    shown.push(entries[myRank]);
  }
  rows = shown.length;
  r.shape.roundRect(panelX, panelY, panelWidth, headerHeight + rows * rowHeight + 18, 16, {
    fill: r.palette.surface,
    outline: null,
    width: 0,
    alpha: 0.88,
  });
  r.text(target, panelX + 24, panelY + 30, {
    size: 24,
    weight: 700,
    align: 'left',
    baseline: 'middle',
    color: r.palette.textMuted,
  });

  shown.forEach((entry, index) => {
    const y = panelY + headerHeight + 16 + index * rowHeight;
    const isExtra = index >= 3;
    const prefix = isExtra ? `#${myRank + 1}` : '';
    drawScoreRow(r, entry.info, entry.score, panelX, y, panelWidth, {
      mode: ctx.mode || 'ffa',
      isMe: entry.info.id === ctx.myId,
      prefix,
    });
  });
}

/**
 * Draw the round timer at the top centre.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @returns {void}
 */
export function drawTimer(r, view) {
  if (typeof view.timeLeft !== 'number') {
    return;
  }
  const low = view.timeLeft < 30;
  const rect = visibleRect(r);
  r.text(formatTimeLeft(view.timeLeft), rect.x + rect.w / 2, rect.y + 62, {
    font: 'display',
    size: 52,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: low ? r.palette.danger : r.palette.text,
    outline: { color: r.palette.ink, width: 8 },
  });
}

// Screen-space HUD for Chaos Golf: the hole banner up top, strokes this
// hole at the top left, the local power bar while pulling, and the
// between-holes scorecard panel.

import { clamp } from '../../../src/engine/math.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { SLOT_SYMBOLS, alpha, colorFor, mix, palette, shade } from '../../../src/gfx/palette.js';
import { MAX_PULL } from '../geometry.js';
import * as paint from './paint.js';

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
 * Find a ball in the view by player id.
 * @param {object} view - The interpolated snapshot.
 * @param {string} id - The player id.
 * @returns {?object} The ball, or null.
 */
function ballOf(view, id) {
  for (const ball of view.balls || []) {
    if (ball.id === id) return ball;
  }
  return null;
}

/**
 * Draw a chunky check mark shape.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The centre x.
 * @param {number} y - The centre y.
 * @returns {void}
 */
function drawCheck(r, x, y) {
  const points = [
    { x: x - 11, y: y + 1 },
    { x: x - 3, y: y + 9 },
    { x: x + 12, y: y - 10 },
  ];
  r.shape.line(points, { outline: palette.success, width: 6, alpha: 1 });
}

/**
 * Draw the top-center banner: hole name, par and the hole timer.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} hole - The hole definition.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function drawBanner(r, view, hole, now) {
  const paletteRef = r.palette;
  const hurry = Boolean(view.hurryUp) && view.phase === 'play';
  const seconds = Math.max(0, Math.ceil(view.timeLeft || 0));
  const lowTime = view.phase === 'play' && seconds <= 10;
  const timerColor = hurry || lowTime ? paletteRef.danger : paletteRef.text;

  const nameW = r.text.measure(hole.name, { font: 'display', size: 40, weight: 700 });
  const parText = `Par ${hole.par}`;
  const parW = r.text.measure(parText, { size: 26, weight: 800 });
  const hurryText = 'Hurry up';
  const hurryW = hurry ? r.text.measure(hurryText, { font: 'display', size: 30, weight: 700 }) : 0;
  const timerText = view.phase === 'play' ? `${seconds}` : '';
  const timerW = timerText ? r.text.measure(timerText, { font: 'display', size: 46, weight: 700 }) : 0;
  const secW = timerText ? r.text.measure('sec', { size: 22, weight: 800 }) : 0;

  let innerW = nameW + 18 + parW;
  if (timerText) innerW += 34 + hurryW + (hurryW ? 16 : 0) + timerW + 8 + secW;
  const rect = visibleRect(r);
  const panelW = clamp(innerW + 72, 520, 880);
  const panelX = rect.x + rect.w / 2 - panelW / 2;
  const panelY = rect.y + 14;
  const panelH = 80;
  const fill = hurry ? mix(paletteRef.surface, paletteRef.danger, 0.3) : paletteRef.surface;

  r.shape.roundRect(panelX + 4, panelY + 7, panelW, panelH, 18, {
    fill: paletteRef.ink, outline: null, width: 0, alpha: 0.3,
  });
  r.shape.roundRect(panelX, panelY, panelW, panelH, 18, {
    fill, outline: null, width: 0, alpha: 0.96,
  });

  const centreY = panelY + panelH / 2;
  let cursorX = panelX + 36;
  r.text(hole.name, cursorX, centreY + 2, {
    size: 40, font: 'display', weight: 700, align: 'left', baseline: 'middle', color: paletteRef.text,
  });
  cursorX += nameW + 18;
  r.text(parText, cursorX, centreY + 3, {
    size: 26, weight: 800, align: 'left', baseline: 'middle', color: paletteRef.textMuted,
  });
  cursorX += parW;

  if (timerText) {
    cursorX += 24;
    r.shape.line(
      [{ x: cursorX, y: panelY + 16 }, { x: cursorX, y: panelY + panelH - 16 }],
      { outline: paletteRef.surface2, width: 4 },
    );
    cursorX += 18;
    if (hurry) {
      const pulse = 0.78 + 0.22 * Math.sin(now * 4);
      r.text(hurryText, cursorX, centreY + 2, {
        size: 30, font: 'display', weight: 700, align: 'left', baseline: 'middle',
        color: paletteRef.danger, alpha: pulse,
      });
      cursorX += hurryW + 14;
    }
    r.text(timerText, cursorX, centreY + 2, {
      size: 46, font: 'display', weight: 700, align: 'left', baseline: 'middle', color: timerColor,
    });
    cursorX += timerW + 8;
    r.text('sec', cursorX, centreY + 8, {
      size: 22, weight: 800, align: 'left', baseline: 'middle', color: paletteRef.textMuted,
    });
  }
}

/**
 * Draw the top-left strokes panel for this hole, two players per row.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawStrokes(r, view, ctx) {
  const paletteRef = r.palette;
  const players = ctx.players || [];
  if (players.length === 0) return;
  const mode = ctx.mode || 'ffa';
  const columns = 2;
  const rows = Math.ceil(players.length / columns);
  // Compact panel: with 8 players it ends at y=172, and every hole outline
  // cuts away its top-left corner (see holes/index.js), so the panel sits
  // over the backdrop instead of covering the course.
  const rect = visibleRect(r);
  const panelX = rect.x + 16;
  const panelY = rect.y + 14;
  const panelW = 336;
  const headerH = 28;
  const rowH = 30;
  const panelH = headerH + rows * rowH + 10;

  r.shape.roundRect(panelX + 4, panelY + 6, panelW, panelH, 16, {
    fill: paletteRef.ink, outline: null, width: 0, alpha: 0.3,
  });
  r.shape.roundRect(panelX, panelY, panelW, panelH, 16, {
    fill: paletteRef.surface, outline: null, width: 0, alpha: 0.96,
  });
  r.text('Strokes', panelX + 20, panelY + 22, {
    size: 20, weight: 800, align: 'left', baseline: 'middle', color: paletteRef.textMuted,
  });

  const colW = panelW / columns;
  players.forEach((player, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cellX = panelX + column * colW;
    const centreY = panelY + headerH + row * rowH + rowH / 2 + 1;
    const ball = ballOf(view, player.id);
    const strokes = ball ? ball.strokes : 0;
    const sunk = ball && ball.state === 'sunk';
    const capped = ball && ball.state === 'capped';
    const isMe = ctx.myId === player.id;

    const symbol = SLOT_SYMBOLS[player.slot] || 'circle';
    drawSymbol(r.ctx, symbol, cellX + 26, centreY, 17, colorFor(player, mode));
    r.text(player.name, cellX + 42, centreY + 1, {
      size: 20, weight: 800, align: 'left', baseline: 'middle',
      color: isMe ? paletteRef.accent : paletteRef.text, maxWidth: 70,
    });
    if (sunk) {
      drawCheck(r, cellX + colW - 52, centreY);
      r.text(`${strokes}`, cellX + colW - 16, centreY + 1, {
        size: 24, font: 'display', weight: 700, align: 'center', baseline: 'middle',
        color: paletteRef.success,
      });
    } else {
      r.text(`${strokes}`, cellX + colW - 20, centreY + 1, {
        size: 24, font: 'display', weight: 700, align: 'center', baseline: 'middle',
        color: capped ? paletteRef.danger : paletteRef.text,
      });
    }
  });
}

/**
 * Draw the local player's power bar while they pull back a shot.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawPowerBar(r, view, ctx) {
  if (!ctx || !ctx.input || !ctx.myId) return;
  if (!ctx.input.down || !ctx.input.down.primary) return;
  if (!ctx.input.aim) return;
  const ball = ballOf(view, ctx.myId);
  if (!ball || ball.state !== 'rest') return;
  const pull = Math.hypot(ball.x - ctx.input.aim.x, ball.y - ctx.input.aim.y);
  if (pull < 15) return;
  const power = clamp(pull, 0, MAX_PULL) / MAX_PULL;

  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const barW = 360;
  const barH = 32;
  const x = centreX - barW / 2;
  const y = rect.y + rect.h - 58;
  const paletteRef = r.palette;
  const fillColor = power < 0.5 ? paletteRef.success
    : power < 0.82 ? paletteRef.accent : paletteRef.danger;

  r.shape.roundRect(x + 3, y + 5, barW, barH, 16, {
    fill: paletteRef.ink, outline: null, width: 0, alpha: 0.35,
  });
  r.shape.roundRect(x, y, barW, barH, 16, {
    fill: paletteRef.surface2, outline: paletteRef.ink, width: 4,
  });
  const innerW = (barW - 12) * power;
  if (innerW > 0) {
    r.shape.roundRect(x + 6, y + 6, Math.max(20, innerW), barH - 12, 10, {
      fill: fillColor, outline: null, width: 0,
    });
  }
  r.text(`${Math.round(power * 100)}%`, centreX, y + barH / 2 + 1, {
    size: 24, font: 'display', weight: 700, align: 'center', baseline: 'middle',
    color: paletteRef.text, outline: { color: paletteRef.ink, width: 4 },
  });
}

/**
 * Draw the centered between-holes scorecard.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawScorecard(r, view, ctx) {
  const paletteRef = r.palette;
  const players = (ctx.players || []).slice();
  if (players.length === 0) return;
  const mode = ctx.mode || 'ffa';
  const holeScores = view.holeScores || {};
  const totals = view.totals || view.scores || {};

  let holeCount = 0;
  for (const player of players) {
    holeCount = Math.max(holeCount, (holeScores[player.id] || []).length);
  }
  holeCount = Math.max(1, holeCount);

  const sorted = players.slice().sort((a, b) => {
    const totalDiff = (totals[a.id] || 0) - (totals[b.id] || 0);
    if (totalDiff !== 0) return totalDiff;
    return a.slot - b.slot;
  });
  const bestTotal = totals[sorted[0].id] || 0;

  const padX = 44;
  const playerColW = 330;
  const holeColW = 98;
  const totalColW = 128;
  const panelW = padX * 2 + playerColW + holeCount * holeColW + totalColW;
  const rowH = 54;
  const headerY = 150;
  const panelH = headerY + 48 + sorted.length * rowH + 34;
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const panelX = centreX - panelW / 2;
  const panelY = Math.max(rect.y + 120, rect.y + rect.h / 2 - panelH / 2);

  // Dim the course a little so the panel reads as a moment of its own.
  paint.roundRect(r.ctx, rect.x, rect.y, rect.w, rect.h, 0, paletteRef.ink, null, 0, 0.32);
  r.shape.roundRect(panelX + 6, panelY + 10, panelW, panelH, 16, {
    fill: paletteRef.ink, outline: null, width: 0, alpha: 0.35,
  });
  r.shape.roundRect(panelX, panelY, panelW, panelH, 16, {
    fill: paletteRef.surface, outline: null, width: 0, alpha: 0.98,
  });

  r.text('Scorecard', centreX, panelY + 66, {
    size: 56, font: 'display', weight: 700, align: 'center', baseline: 'middle', color: paletteRef.text,
  });
  r.text(`Hole ${view.holeIndex + 1} complete`, centreX, panelY + 110, {
    size: 24, weight: 800, align: 'center', baseline: 'middle', color: paletteRef.textMuted,
  });

  const tableX = panelX + padX;
  const headerCentreY = panelY + headerY + 24;
  const holeStartX = tableX + playerColW;
  const totalX = holeStartX + holeCount * holeColW;
  r.text('Player', tableX, headerCentreY, {
    size: 24, weight: 800, align: 'left', baseline: 'middle', color: paletteRef.textMuted,
  });
  for (let holeIndex = 0; holeIndex < holeCount; holeIndex += 1) {
    r.text(`${holeIndex + 1}`, holeStartX + holeIndex * holeColW + holeColW / 2, headerCentreY, {
      size: 24, weight: 800, align: 'center', baseline: 'middle', color: paletteRef.textMuted,
    });
  }
  r.text('Total', totalX + totalColW - 8, headerCentreY, {
    size: 24, weight: 800, align: 'right', baseline: 'middle', color: paletteRef.textMuted,
  });

  sorted.forEach((player, rowIndex) => {
    const rowY = panelY + headerY + 48 + rowIndex * rowH;
    const centreY = rowY + rowH / 2;
    const total = totals[player.id] || 0;
    const isLeader = total === bestTotal;

    if (isLeader) {
      r.shape.roundRect(tableX - 14, rowY + 4, panelW - padX * 2 + 28, rowH - 8, 12, {
        fill: paletteRef.accent, outline: null, width: 0, alpha: 0.16,
      });
    }
    if (rowIndex % 2 === 1 && !isLeader) {
      r.shape.roundRect(tableX - 14, rowY + 4, panelW - padX * 2 + 28, rowH - 8, 12, {
        fill: paletteRef.surface2, outline: null, width: 0, alpha: 0.45,
      });
    }

    const symbol = SLOT_SYMBOLS[player.slot] || 'circle';
    drawSymbol(r.ctx, symbol, tableX + 26, centreY, 24, colorFor(player, mode));
    if (isLeader) {
      r.shape.polygon([
        { x: tableX - 10, y: centreY - 10 },
        { x: tableX - 10, y: centreY + 10 },
        { x: tableX - 1, y: centreY },
      ], { fill: paletteRef.accent, outline: null, width: 0 });
    }
    r.text(player.name, tableX + 54, centreY + 1, {
      size: 28, weight: 800, align: 'left', baseline: 'middle',
      color: isLeader ? paletteRef.accent : paletteRef.text,
      maxWidth: playerColW - 70,
    });

    const scores = holeScores[player.id] || [];
    for (let holeIndex = 0; holeIndex < holeCount; holeIndex += 1) {
      const score = scores[holeIndex];
      if (score === undefined) continue;
      r.text(`${score}`, holeStartX + holeIndex * holeColW + holeColW / 2, centreY + 1, {
        size: 28, font: 'display', weight: 700, align: 'center', baseline: 'middle',
        color: paletteRef.text,
      });
    }
    r.text(`${total}`, totalX + totalColW - 8, centreY + 1, {
      size: 32, font: 'display', weight: 700, align: 'right', baseline: 'middle',
      color: isLeader ? paletteRef.accent : paletteRef.text,
    });
  });

  // A quiet footer line under the table.
  const footY = panelY + panelH - 22;
  r.shape.line(
    [{ x: tableX, y: footY - 12 }, { x: tableX + playerColW + holeCount * holeColW + totalColW, y: footY - 12 }],
    { outline: shade(paletteRef.surface2, 0.1), width: 3 },
  );
  r.text('Lowest total wins', centreX, footY + 8, {
    size: 20, weight: 700, align: 'center', baseline: 'middle',
    color: alpha(paletteRef.textMuted, 0.85),
  });
}

/**
 * Draw the whole HUD in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} hole - The hole definition.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
export function drawHud(r, view, ctx, hole, now) {
  const draw = () => {
    if (view.phase === 'scorecard') {
      // The scorecard dims the course; the banner draws over the dim.
      drawScorecard(r, view, ctx);
      drawBanner(r, view, hole, now);
    } else {
      drawBanner(r, view, hole, now);
      drawStrokes(r, view, ctx);
    }
    drawPowerBar(r, view, ctx);
  };
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(draw);
  } else {
    draw();
  }
}

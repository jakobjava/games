// Hook Rush HUD (screen space): the progress bar with every racer
// and the gate ticks, the race clock, the local place with the gap
// to the leader, and short status hints (respawn wait, first-seconds
// controls reminder). Hidden during the finale phases.

import { clamp } from '../../../src/engine/math.js';
import { alpha, colorFor, palette } from '../../../src/gfx/palette.js';
import { ordinal } from '../../../src/gfx/finale.js';

/**
 * Participant info for a racer id.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {object} The participant info (slot 0 fallback).
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || { id, slot: 0, team: null };
}

/**
 * Format seconds left as m:ss.
 * @param {number} seconds - Seconds left.
 * @returns {string} The clock text.
 */
function formatClock(seconds) {
  const whole = Math.max(0, Math.ceil(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Draw the place panel at the top left.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} focus - The focus racer, or null.
 * @param {object} rect - The visible rectangle.
 * @returns {void}
 */
function drawPlacePanel(r, view, focus, rect) {
  if (!focus) return;
  const panelX = rect.x + 24;
  const panelY = rect.y + 24;
  r.shape.roundRect(panelX + 4, panelY + 6, 272, 96, 16, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.3,
  });
  r.shape.roundRect(panelX, panelY, 272, 96, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  const place = clamp(Math.round(focus.pos || 1), 1, 99);
  const placeText = ordinal(place);
  r.text(placeText, panelX + 24, panelY + 44, {
    font: 'display', size: 44, weight: 700, align: 'left', baseline: 'middle',
    color: place === 1 ? palette.accent : palette.text,
  });
  let suffixX = panelX + 150;
  if (typeof r.text.measure === 'function') {
    suffixX = panelX + 24
      + r.text.measure(placeText, { font: 'display', size: 44, weight: 700 }).width + 10;
  }
  r.text(`of ${(view.racers || []).length}`, suffixX, panelY + 52, {
    size: 24, weight: 800, align: 'left', baseline: 'middle', color: palette.textMuted,
  });
  let sub = null;
  if (focus.fin) {
    sub = 'Finished';
  } else if (place === 1) {
    sub = 'Leading the race';
  } else {
    let leaderProg = focus.prog || 0;
    for (const racer of view.racers || []) {
      leaderProg = Math.max(leaderProg, racer.prog || 0);
    }
    const gap = Math.round((leaderProg - (focus.prog || 0)) / 10);
    if (gap > 0) sub = `${gap} m behind`;
  }
  if (sub) {
    r.text(sub, panelX + 24, panelY + 80, {
      size: 21, weight: 800, align: 'left', baseline: 'middle',
      color: place === 1 && !focus.fin ? palette.success : palette.textMuted,
    });
  }
}

/**
 * Draw the progress bar and clock at the top centre.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition.
 * @param {object} focus - The focus racer, or null.
 * @param {object} rect - The visible rectangle.
 * @returns {void}
 */
function drawProgressBar(r, view, ctx, course, focus, rect) {
  const barW = clamp(rect.w * 0.4, 520, 860);
  const panelW = barW + 40;
  const panelX = rect.x + rect.w / 2 - panelW / 2;
  const panelY = rect.y + 20;
  r.shape.roundRect(panelX + 4, panelY + 6, panelW, 84, 16, {
    fill: palette.ink, outline: null, width: 0, alpha: 0.3,
  });
  r.shape.roundRect(panelX, panelY, panelW, 84, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  const anyFinished = (view.racers || []).some((racer) => racer.fin);
  r.text(anyFinished ? 'Finish window' : course.label, rect.x + rect.w / 2, panelY + 20, {
    size: 19, weight: 800, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
  const barX = panelX + 20;
  const barY = panelY + 34;
  const fracOf = (x) => clamp((x || 0) / course.finishX, 0, 1);
  r.shape.roundRect(barX, barY, barW, 16, 8, {
    fill: palette.void, outline: null, width: 0,
  });
  r.shape.roundRect(barX, barY, Math.max(0, barW * fracOf(focus && focus.prog)), 16, 8, {
    fill: palette.accent, outline: null, width: 0,
  });
  for (const gateX of course.gates) {
    const gx = barX + barW * fracOf(gateX);
    const isFinish = gateX >= course.finishX;
    r.shape.line([
      { x: gx, y: barY - 4 },
      { x: gx, y: barY + 20 },
    ], {
      outline: isFinish ? palette.accent : palette.textMuted,
      width: isFinish ? 5 : 3, alpha: 0.85,
    });
  }
  for (const racer of view.racers || []) {
    const info = infoOf(ctx, racer.id);
    const isMine = Boolean(ctx && racer.id === ctx.myId);
    r.shape.circle(barX + barW * fracOf(racer.prog), barY + 8, isMine ? 12 : 9, {
      fill: colorFor(info, (ctx && ctx.mode) || 'ffa'),
      outline: isMine ? palette.accent : palette.ink,
      width: isMine ? 5 : 3,
    });
  }
  r.text(formatClock(view.timeLeft), rect.x + rect.w / 2, panelY + 72, {
    size: 23, weight: 800, align: 'center', baseline: 'middle',
    color: anyFinished && (view.timeLeft || 0) <= 10 ? palette.danger : palette.text,
  });
}

/**
 * Draw the bottom-centre status pill: respawn wait, or the controls
 * reminder during the first seconds of the race.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} focus - The focus racer, or null.
 * @param {object} rect - The visible rectangle.
 * @returns {void}
 */
function drawStatusPill(r, view, focus, rect) {
  if (!focus) return;
  let text = null;
  if ((focus.wait || 0) > 0) {
    text = `Back at your checkpoint in ${Math.max(1, Math.ceil(focus.wait))}s`;
  } else if (typeof view.time === 'number' && view.time < 6) {
    text = 'Hold Space or left click to swing, release to fly';
  }
  if (!text) return;
  const pillW = Math.min(760, text.length * 15 + 56);
  const pillX = rect.x + rect.w / 2 - pillW / 2;
  const pillY = rect.y + rect.h - 76;
  r.shape.roundRect(pillX, pillY, pillW, 48, 24, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  r.text(text, rect.x + rect.w / 2, pillY + 25, {
    size: 24, weight: 800, align: 'center', baseline: 'middle', color: palette.text,
  });
}

/**
 * Draw the race HUD in screen space. Hidden during finale phases.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition.
 * @param {object} focus - The focus racer, or null.
 * @returns {void}
 */
export function drawHud(r, view, ctx, course, focus) {
  if (view.phase && view.phase !== 'race') return;
  const draw = () => {
    const rect = visibleRect(r);
    drawPlacePanel(r, view, focus, rect);
    drawProgressBar(r, view, ctx, course, focus, rect);
    drawStatusPill(r, view, focus, rect);
  };
  if (typeof r.screenSpace === 'function') r.screenSpace(draw);
  else draw();
}

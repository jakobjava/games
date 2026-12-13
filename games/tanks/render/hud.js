// HUD in screen space: round wins at top left (per player, or per team
// in teams mode), the round pill at top center, the local tank's fire
// and mine status at bottom center, and the between-rounds banner.

import {
  alpha, colorFor, palette, SLOT_SYMBOLS, teamColor,
} from '../../../src/gfx/palette.js';
import { drawSymbol } from '../../../src/gfx/avatar.js';
import { clamp } from '../../../src/engine/math.js';
import { BETWEEN_SECONDS, ROUND_TIME_LIMIT } from '../rounds.js';
import { RELOAD_SECONDS } from '../shells.js';
import { MAX_TANK_HP } from '../movement.js';
import { ROUND_HELP_SECONDS, roundAnnouncement, roundHelp, shrinkAnnouncement } from './state.js';

const PANEL_X = 20;
const PANEL_Y = 12;
const PANEL_PAD = 12;
const ROW_HEIGHT = 26;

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
 * @param {number} limit - Maximum characters kept.
 * @returns {string} The shortened name.
 */
function shortenName(name, limit) {
  const text = typeof name === 'string' ? name : '';
  if (text.length <= limit) {
    return text;
  }
  return `${text.slice(0, limit - 1)}…`;
}

/**
 * Format a remaining time as minutes and seconds.
 * @param {number} seconds - Seconds left.
 * @returns {string} The formatted time, for example "0:24".
 */
function formatTime(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Rows for the standings panel: per team in teams mode, else per player.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {Array<object>} Rows with label, score, color and flags.
 */
function scoreRows(view, ctx) {
  const scores = (view && view.scores) || {};
  const tanksById = new Map();
  for (const tank of (view && view.tanks) || []) {
    tanksById.set(tank.id, tank);
  }
  if (ctx && ctx.mode === 'teams' && Array.isArray(ctx.teams) && ctx.teams.length > 0) {
    return ctx.teams.map((team) => {
      const membersOut = team.members.every((id) => {
        const tank = tanksById.get(id);
        return tank && tank.out;
      });
      const teamWins = view.teamWins && typeof view.teamWins[team.id] === 'number'
        ? view.teamWins[team.id]
        : (scores[team.members[0]] || 0);
      let mine = false;
      const myInfo = (ctx.players || []).find((player) => player.id === ctx.myId);
      if (myInfo) {
        mine = myInfo.team === team.id;
      }
      return {
        label: shortenName(team.name || '', 12),
        score: teamWins,
        color: teamColor(typeof team.colorIndex === 'number' ? team.colorIndex : 0),
        out: membersOut,
        mine,
        symbol: null,
      };
    });
  }
  return ((ctx && ctx.players) || []).map((info) => {
    const tank = tanksById.get(info.id);
    return {
      label: shortenName(info.name || '', 11),
      score: scores[info.id] || 0,
      color: colorFor(info, ctx ? ctx.mode : 'ffa'),
      out: Boolean(tank && tank.out),
      mine: Boolean(ctx) && ctx.myId === info.id,
      symbol: SLOT_SYMBOLS[typeof info.slot === 'number' ? info.slot : 0] || 'circle',
    };
  });
}

/**
 * Draw the top-left round-wins panel.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawScorePanel(r, view, ctx) {
  const rect = visibleRect(r);
  const panelX = rect.x + PANEL_X;
  const panelY = rect.y + PANEL_Y;
  const rows = scoreRows(view, ctx);
  if (rows.length === 0) {
    return;
  }
  const teamsMode = Boolean(ctx && ctx.mode === 'teams');
  const columns = !teamsMode && rows.length > 4 ? 2 : 1;
  const rowsPerColumn = Math.ceil(rows.length / columns);
  const header = teamsMode ? 'Team wins' : 'Round wins';
  const headerHeight = 24;
  const columnWidth = 212;
  const columnGap = columns > 1 ? 20 : 0;
  const width = PANEL_PAD * 2 + columns * columnWidth + (columns - 1) * columnGap;
  const height = PANEL_PAD * 2 + headerHeight + rowsPerColumn * ROW_HEIGHT;

  r.shape.roundRect(panelX, panelY, width, height, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  r.text(header, panelX + PANEL_PAD, panelY + PANEL_PAD + 4, {
    size: 20, weight: 800, align: 'left', baseline: 'top',
    color: palette.textMuted,
  });

  if (columns > 1) {
    const dividerX = panelX + PANEL_PAD + columnWidth + columnGap / 2;
    r.shape.line([
      { x: dividerX, y: panelY + PANEL_PAD + headerHeight - 4 },
      { x: dividerX, y: panelY + height - PANEL_PAD + 4 },
    ], { outline: alpha(palette.text, 0.18), width: 2 });
  }

  rows.forEach((row, index) => {
    const column = Math.floor(index / rowsPerColumn);
    const rowInColumn = index % rowsPerColumn;
    const rowX = panelX + PANEL_PAD + column * (columnWidth + columnGap);
    const centerY = panelY + PANEL_PAD + headerHeight + rowInColumn * ROW_HEIGHT + ROW_HEIGHT / 2;
    const rowAlpha = row.out ? 0.5 : 1;

    r.ctx.save();
    r.ctx.globalAlpha = rowAlpha;
    if (row.symbol) {
      drawSymbol(r.ctx, row.symbol, rowX + 10, centerY, 17, row.color);
    } else {
      r.shape.circle(rowX + 10, centerY, 8, {
        fill: row.color, outline: palette.ink, width: 2,
      });
    }
    r.ctx.restore();

    r.text(row.label, rowX + 28, centerY, {
      size: 22, weight: 700, align: 'left', baseline: 'middle',
      color: row.out ? palette.textMuted : (row.mine ? palette.accent : palette.text),
      alpha: rowAlpha,
    });
    r.text(`${row.score}`, rowX + columnWidth - PANEL_PAD, centerY, {
      size: 24, weight: 800, align: 'right', baseline: 'middle',
      color: row.out ? palette.textMuted : palette.accent,
      alpha: rowAlpha,
    });
  });
}

/**
 * Draw the top-center round pill with the round number and timer.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
function drawRoundPill(r, view) {
  const round = view && typeof view.round === 'number' ? view.round : 1;
  const between = view && view.phase === 'between';
  const timeLeft = view && typeof view.timeLeft === 'number' ? Math.max(0, view.timeLeft) : ROUND_TIME_LIMIT;
  const main = `Round ${round}`;
  const sub = between
    ? 'Next round soon'
    : (view && view.zone
      ? `Arena shrinking · ${formatTime(timeLeft)}`
      : (view && view.sudden
        ? 'Sudden death soon'
        : `First to 3 · ${formatTime(timeLeft)}`));
  const mainWidth = measureText(r, main, { size: 38, weight: 700, font: 'display' });
  const subWidth = measureText(r, sub, { size: 22, weight: 700 });
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const width = Math.max(mainWidth, subWidth) + 56;
  const height = 78;
  const x = centreX - width / 2;
  const y = rect.y + 16;

  r.shape.roundRect(x, y, width, height, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });
  r.text(main, centreX, y + 30, {
    size: 38, weight: 700, font: 'display', align: 'center', baseline: 'middle',
    color: palette.text,
  });
  r.text(sub, centreX, y + 60, {
    size: 22, weight: 700, align: 'center', baseline: 'middle',
    color: !between && (timeLeft <= 10 || (view && (view.zone || view.sudden)))
      ? palette.danger
      : palette.textMuted,
  });
}

/**
 * Draw the bottom-center status of the local tank: fire readiness and
 * mines laid. Nothing is drawn for spectators.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawLocalStatus(r, view, ctx) {
  if (!ctx || !ctx.myId) {
    return;
  }
  const mine = ((view && view.tanks) || []).find((tank) => tank.id === ctx.myId);
  if (!mine) {
    return;
  }
  const info = (ctx.players || []).find((player) => player.id === ctx.myId);
  const color = info ? colorFor(info, ctx.mode) : palette.accent;
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const chips = [];
  if (typeof mine.sh === 'number' && mine.sh > 0) {
    chips.push({ label: `Shield ${Math.ceil(mine.sh)}s`, color: palette.props.bounce });
  }
  if (typeof mine.tr === 'number' && mine.tr > 0) {
    chips.push({ label: `Triple ${Math.ceil(mine.tr)}s`, color: palette.accent });
  }
  if (typeof mine.bo === 'number' && mine.bo > 0) {
    chips.push({ label: `Speed ${Math.ceil(mine.bo)}s`, color: palette.props.movement });
  }
  if (mine.hm) {
    chips.push({ label: 'Homing ready', color: palette.danger });
  }
  const chipsWidth = chips.reduce(
    (total, chip) => total + measureText(r, chip.label, { size: 19, weight: 800 }) + 34,
    0,
  );
  const width = Math.max(480, chips.length > 0 ? chipsWidth + 52 : 480);
  const height = chips.length > 0 ? 88 : 52;
  const x = centreX - width / 2;
  const y = rect.y + rect.h - height - 12;

  r.shape.roundRect(x, y, width, height, 16, {
    fill: alpha(palette.surface, 0.92), outline: null, width: 0,
  });

  const centerY = y + (chips.length > 0 ? 27 : height / 2);
  r.shape.circle(x + 24, centerY, 11, {
    fill: color, outline: palette.ink, width: 2,
  });
  const myHp = typeof mine.hp === 'number' ? mine.hp : MAX_TANK_HP;
  for (let index = 0; index < MAX_TANK_HP; index += 1) {
    r.shape.circle(x + 52 + index * 19, centerY, 6.5, {
      fill: index < myHp
        ? (myHp === 1 ? palette.danger : palette.success)
        : alpha(palette.ink, 0.55),
      outline: palette.ink, width: 2,
    });
  }

  if (mine.out) {
    r.text('Knocked out', centreX, centerY, {
      size: 24, weight: 800, align: 'center', baseline: 'middle',
      color: palette.danger,
    });
    return;
  }

  r.text('Fire', x + 112, centerY, {
    size: 20, weight: 800, align: 'left', baseline: 'middle',
    color: palette.textMuted,
  });
  const barX = x + 158;
  const barWidth = 108;
  const barY = centerY - 6;
  const cooldown = typeof mine.cd === 'number' ? mine.cd : 0;
  const reloading = cooldown > 0;
  const cap = typeof mine.tr === 'number' && mine.tr > 0 ? 3 : 2;
  const capBlocked = !reloading && (mine.own || 0) >= cap;
  const ready = !reloading && !capBlocked;
  const fraction = reloading ? clamp(1 - cooldown / RELOAD_SECONDS, 0.08, 1) : 1;
  r.shape.roundRect(barX, barY, barWidth, 12, 6, {
    fill: alpha(palette.ink, 0.6), outline: null, width: 0,
  });
  r.shape.roundRect(barX, barY, Math.max(10, barWidth * fraction), 12, 6, {
    fill: ready ? palette.success : (reloading ? palette.accent : palette.textMuted),
    outline: null, width: 0,
  });

  r.text('Mines', x + 284, centerY, {
    size: 20, weight: 800, align: 'left', baseline: 'middle',
    color: palette.textMuted,
  });
  const laid = typeof mine.mines === 'number' ? mine.mines : 0;
  for (let index = 0; index < 2; index += 1) {
    r.shape.circle(x + 358 + index * 30, centerY, 10, {
      fill: index < laid ? palette.danger : palette.surface2,
      outline: palette.ink,
      width: 2,
    });
  }
  r.text(`${laid}/2`, x + width - 18, centerY, {
    size: 20, weight: 800, align: 'right', baseline: 'middle',
    color: palette.textMuted,
  });

  let chipX = x + 26;
  const chipY = y + height - 24;
  for (const chip of chips) {
    const chipTextW = measureText(r, chip.label, { size: 19, weight: 800 });
    const chipW = chipTextW + 26;
    r.shape.roundRect(chipX, chipY - 14, chipW, 28, 14, {
      fill: alpha(chip.color, 0.85), outline: palette.ink, width: 2,
    });
    r.text(chip.label, chipX + chipW / 2, chipY, {
      size: 19, weight: 800, align: 'center', baseline: 'middle',
      color: palette.ink,
    });
    chipX += chipW + 10;
  }
}

/**
 * Winner line for the between-rounds banner.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {string} The winner sentence.
 */
function winnerLine(view, ctx) {
  const winners = (view && view.winners) || [];
  if (winners.length === 0) {
    return 'No winner this time';
  }
  if (ctx && ctx.mode === 'teams' && view.winnerTeam) {
    const team = (ctx.teams || []).find((entry) => entry.id === view.winnerTeam);
    return `${team ? team.name : 'A team'} wins the round`;
  }
  const names = winners.map((id) => {
    const info = (ctx.players || []).find((player) => player.id === id);
    return info ? info.name : id;
  });
  return `${names.join(' and ')} wins the round`;
}

/**
 * Draw the center announcements: round start flash and the
 * between-rounds winner banner.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawAnnouncements(r, view, ctx) {
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const centreY = rect.y + rect.h / 2;
  const time = ctx && typeof ctx.time === 'number' ? ctx.time : 0;
  if (view && view.phase === 'between') {
    const timeLeft = typeof view.timeLeft === 'number' ? view.timeLeft : BETWEEN_SECONDS;
    const progress = clamp(1 - timeLeft / BETWEEN_SECONDS, 0, 1);
    const fadeIn = clamp(progress / 0.16, 0, 1);
    const fadeOut = clamp((1 - progress) / 0.14, 0, 1);
    const bannerAlpha = Math.min(fadeIn, fadeOut);
    if (bannerAlpha <= 0) {
      return;
    }
    const heading = `Round ${view.round} finished`;
    const line = winnerLine(view, ctx);
    const headingWidth = measureText(r, heading, { size: 44, weight: 700, font: 'display' });
    const lineWidth = measureText(r, line, { size: 28, weight: 700 });
    const width = Math.max(headingWidth, lineWidth) + 72;
    const height = 128;
    const x = centreX - width / 2;
    const y = centreY - 88;
    r.shape.roundRect(x, y, width, height, 16, {
      fill: alpha(palette.surface, 0.9 * bannerAlpha), outline: null, width: 0,
    });
    r.text(heading, centreX, y + 42, {
      size: 44, weight: 700, font: 'display', align: 'center', baseline: 'middle',
      color: palette.text, alpha: bannerAlpha,
    });
    r.text(line, centreX, y + 86, {
      size: 28, weight: 700, align: 'center', baseline: 'middle',
      color: palette.accent, alpha: bannerAlpha,
    });
    return;
  }

  const shrink = shrinkAnnouncement(time);
  if (shrink) {
    const fade = clamp((1.4 - shrink.age) / 0.4, 0, 1);
    r.text('Sudden death', centreX, centreY - 210, {
      size: 56, weight: 700, font: 'display', align: 'center', baseline: 'middle',
      color: palette.danger,
      outline: { color: palette.ink, width: 7 },
      alpha: fade,
    });
    r.text('Get to the middle', centreX, centreY - 155, {
      size: 28, weight: 800, align: 'center', baseline: 'middle',
      color: palette.text,
      outline: { color: palette.ink, width: 5 },
      alpha: fade,
    });
    return;
  }

  const announcement = roundAnnouncement(time);
  if (announcement) {
    const fade = clamp((0.9 - announcement.age) / 0.35, 0, 1);
    r.text(`Round ${announcement.round}`, centreX, centreY - 210, {
      size: 56, weight: 700, font: 'display', align: 'center', baseline: 'middle',
      color: palette.text,
      outline: { color: palette.ink, width: 7 },
      alpha: fade,
    });
  }

  // The one rule new players guess wrong: shown every round start, so
  // nobody has to learn it by dying to their own shell.
  const help = roundHelp(time);
  if (help) {
    const fade = clamp((ROUND_HELP_SECONDS - help.age) / 0.8, 0, 1);
    r.text("Your own shells can't hurt you.", centreX, centreY - 148, {
      size: 30, weight: 800, align: 'center', baseline: 'middle',
      color: palette.text,
      outline: { color: palette.ink, width: 6 },
      alpha: fade,
    });
  }
}

/**
 * Draw the whole HUD in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawHud(r, view, ctx) {
  drawScorePanel(r, view, ctx || {});
  drawRoundPill(r, view);
  drawLocalStatus(r, view, ctx || {});
}

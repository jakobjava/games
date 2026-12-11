import { palette, teamColor } from '../gfx/palette.js';
import { controlsRow } from '../gfx/ui.js';
import { clamp, ease } from '../engine/math.js';

/**
 * Draw the translucent dim drawn behind cards.
 * @param {object} r - The renderer drawing kit.
 * @param {number} alpha - The dim alpha, 0 to 1.
 * @returns {void}
 */
function drawDim(r, alpha) {
  r.shape.rect(0, 0, r.width, r.height, {
    fill: palette.ink,
    outline: null,
    width: 0,
    alpha,
  });
}

/**
 * Draw a card panel: a rounded surface rectangle with no outline.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The left x.
 * @param {number} y - The top y.
 * @param {number} width - The width.
 * @param {number} height - The height.
 * @param {number} alpha - The alpha, 0 to 1.
 * @returns {void}
 */
function drawPanel(r, x, y, width, height, alpha) {
  r.shape.roundRect(x, y, width, height, 16, {
    fill: palette.surface,
    outline: null,
    width: 0,
    alpha,
  });
}

/**
 * Flatten ranking groups into rows with cumulative place numbers.
 * @param {Array<Array<string>>} ranking - Groups best first.
 * @returns {Array<{id: string, place: number, groupIndex: number}>} The rows.
 */
function rankingRows(ranking) {
  const rows = [];
  let place = 1;
  (ranking || []).forEach((group, groupIndex) => {
    const ids = Array.isArray(group) ? group : [group];
    for (const id of ids) {
      rows.push({ id, place, groupIndex });
    }
    place += ids.length;
  });
  return rows;
}

/**
 * Draw the intro card: dimmed arena behind, then a centered panel with the
 * game title, tagline, controls as keycaps, the mode and the participant
 * avatars in a row.
 * @param {object} r - The renderer drawing kit.
 * @param {object} opts - Game, mode, participants or players, alpha and time.
 * @returns {void}
 */
export function drawIntro(r, opts = {}) {
  const participants = opts.participants || opts.players || [];
  const mode = opts.mode || 'ffa';
  const game = opts.game || {};
  const alpha = clamp(typeof opts.alpha === 'number' ? opts.alpha : 1, 0, 1);
  const time = typeof opts.time === 'number' ? opts.time : 0;

  drawDim(r, 0.62 * alpha);

  const panelWidth = 1320;
  const panelHeight = 680;
  const panelX = (r.width - panelWidth) / 2;
  const panelY = (r.height - panelHeight) / 2;
  drawPanel(r, panelX, panelY, panelWidth, panelHeight, alpha);

  const centreX = r.width / 2;
  r.text(game.title || 'Game', centreX, panelY + 52, {
    font: 'display',
    size: 96,
    weight: 700,
    align: 'center',
    baseline: 'top',
    color: palette.text,
    alpha,
    maxWidth: panelWidth - 160,
  });
  r.text(game.tagline || '', centreX, panelY + 172, {
    size: 32,
    align: 'center',
    baseline: 'top',
    color: palette.textMuted,
    alpha,
    maxWidth: panelWidth - 160,
  });
  r.text(mode === 'teams' ? 'Teams' : 'Free for all', centreX, panelY + 228, {
    size: 28,
    weight: 800,
    align: 'center',
    baseline: 'top',
    color: palette.accent,
    alpha,
  });

  controlsRow(r.ctx, game.controls || [], centreX, panelY + 286, {
    center: true,
    labelSize: 28,
    alpha,
  });

  const groundY = panelY + panelHeight - 104;
  if (participants.length > 0) {
    const spacing = participants.length > 1
      ? Math.min(170, (panelWidth - 160) / participants.length)
      : 0;
    const startX = centreX - (spacing * (participants.length - 1)) / 2;
    participants.forEach((player, index) => {
      const x = startX + spacing * index;
      r.shadow(x, groundY + 8, 52);
      r.avatar(x, groundY, {
        player,
        mode,
        expression: 'normal',
        scale: 1.05,
        alpha,
        time,
      });
      r.text(player.name ?? player.id, x, groundY + 16, {
        size: 22,
        weight: 700,
        align: 'center',
        baseline: 'top',
        color: palette.textMuted,
        alpha,
        maxWidth: Math.max(48, spacing - 10),
      });
    });
  }

  r.text('Press Space or click to start', centreX, panelY + panelHeight + 18, {
    size: 24,
    align: 'center',
    baseline: 'top',
    color: palette.textMuted,
    alpha,
  });
}

const COUNTDOWN_NUMBER_SECONDS = 1;
const COUNTDOWN_GO_SECONDS = 0.4;

/** Total countdown length in seconds: 3, 2, 1 and Go. */
export const COUNTDOWN_SECONDS = COUNTDOWN_NUMBER_SECONDS * 3 + COUNTDOWN_GO_SECONDS;

/**
 * Work out the countdown label and progress for a phase time.
 * @param {number} phaseTime - Seconds since the countdown started.
 * @returns {{label: string, progress: number}} The label and step progress.
 */
export function countdownStep(phaseTime) {
  if (phaseTime < COUNTDOWN_NUMBER_SECONDS) {
    return { label: '3', progress: phaseTime / COUNTDOWN_NUMBER_SECONDS };
  }
  if (phaseTime < COUNTDOWN_NUMBER_SECONDS * 2) {
    return {
      label: '2',
      progress: (phaseTime - COUNTDOWN_NUMBER_SECONDS) / COUNTDOWN_NUMBER_SECONDS,
    };
  }
  if (phaseTime < COUNTDOWN_NUMBER_SECONDS * 3) {
    return {
      label: '1',
      progress: (phaseTime - COUNTDOWN_NUMBER_SECONDS * 2) / COUNTDOWN_NUMBER_SECONDS,
    };
  }
  return {
    label: 'Go',
    progress: Math.min(
      1,
      (phaseTime - COUNTDOWN_NUMBER_SECONDS * 3) / COUNTDOWN_GO_SECONDS,
    ),
  };
}

/**
 * Draw one countdown step: a big number (or "Go") that pops in with a
 * scale ease over the first part of its step and fades near the end.
 * @param {object} r - The renderer drawing kit.
 * @param {string|object} label - The text, or an options object with label and progress.
 * @param {number} [progress=0] - Fraction through this countdown step, 0 to 1.
 * @param {object} [opts] - Extra options when label is a string.
 * @returns {void}
 */
export function drawCountdown(r, label, progress = 0, opts = {}) {
  let text = label;
  let fraction = progress;
  if (label && typeof label === 'object') {
    text = label.label ?? label.text ?? '';
    fraction = typeof label.progress === 'number' ? label.progress : 0;
    opts = label;
  }
  const stepProgress = clamp(typeof fraction === 'number' ? fraction : 0, 0, 1);
  const pop = ease.outBack(Math.min(1, stepProgress / 0.4));
  const scaleValue = 0.7 + 0.3 * pop;
  const fadeStart = 0.8;
  const alpha = stepProgress <= fadeStart
    ? 1
    : clamp(1 - (stepProgress - fadeStart) / (1 - fadeStart), 0, 1);
  const isGo = text === 'Go';

  drawDim(r, 0.28 * alpha);
  r.ctx.save();
  r.ctx.translate(r.width / 2, r.height / 2);
  r.ctx.scale(scaleValue, scaleValue);
  r.text(String(text ?? ''), 0, 0, {
    font: 'display',
    size: isGo ? 180 : 240,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: isGo ? palette.accent : palette.text,
    alpha: alpha * (typeof opts.alpha === 'number' ? opts.alpha : 1),
    outline: { color: palette.ink, width: 12 },
  });
  r.ctx.restore();
}

/**
 * Draw the results card: places with avatars (happy for the winner group),
 * names and highlights. In teams mode the team order is shown first.
 * @param {object} r - The renderer drawing kit.
 * @param {object} opts - Results, participants or players, teams, mode, alpha and time.
 * @returns {void}
 */
export function drawResults(r, opts = {}) {
  const results = opts.results || { ranking: [] };
  const participants = opts.participants || opts.players || [];
  const teams = opts.teams || [];
  const mode = opts.mode || 'ffa';
  const alpha = clamp(typeof opts.alpha === 'number' ? opts.alpha : 1, 0, 1);
  const time = typeof opts.time === 'number' ? opts.time : 0;

  const participantsById = new Map();
  for (const player of participants) {
    participantsById.set(player.id, player);
  }
  const teamsById = new Map();
  for (const team of teams) {
    teamsById.set(team.id, team);
  }

  const playerRows = rankingRows(results.ranking);
  const showTeams = mode === 'teams' && Array.isArray(results.teamRanking)
    && results.teamRanking.length > 0;
  const teamRows = showTeams ? rankingRows(results.teamRanking) : [];
  const highlights = Array.isArray(results.highlights) ? results.highlights.slice(0, 3) : [];

  const panelWidth = 1020;
  const titleHeight = 84;
  const teamSectionHeight = showTeams ? 52 + teamRows.length * 44 + 18 : 0;
  const playerRowsHeight = playerRows.length * 58;
  const highlightsHeight = highlights.length > 0 ? 18 + highlights.length * 38 : 0;
  const promptHeight = 52;
  let panelHeight = 36 + titleHeight + teamSectionHeight + playerRowsHeight
    + highlightsHeight + promptHeight + 28;
  panelHeight = Math.min(980, Math.max(360, panelHeight));
  const panelX = (r.width - panelWidth) / 2;
  const panelY = (r.height - panelHeight) / 2;
  const padX = 56;
  const centreX = r.width / 2;

  drawDim(r, 0.62 * alpha);
  drawPanel(r, panelX, panelY, panelWidth, panelHeight, alpha);

  r.text('Results', centreX, panelY + 36, {
    font: 'display',
    size: 64,
    weight: 700,
    align: 'center',
    baseline: 'top',
    color: palette.text,
    alpha,
  });

  let cursorY = panelY + 36 + titleHeight;

  if (showTeams) {
    r.text('Teams', panelX + padX, cursorY, {
      size: 26,
      weight: 800,
      align: 'left',
      baseline: 'top',
      color: palette.accent,
      alpha,
    });
    cursorY += 52;
    for (const row of teamRows) {
      const team = teamsById.get(row.id);
      const teamName = team ? (team.name ?? team.id) : row.id;
      const colourIndex = team && typeof team.colorIndex === 'number'
        ? team.colorIndex
        : Number.parseInt(String(row.id).replace(/^t/, ''), 10);
      const centreY = cursorY + 22;
      r.text(`${row.place}.`, panelX + padX, centreY, {
        size: 28,
        weight: 700,
        align: 'left',
        baseline: 'middle',
        color: palette.textMuted,
        alpha,
      });
      r.shape.circle(panelX + padX + 78, centreY, 16, {
        fill: teamColor(colourIndex) ?? palette.stone,
        outline: null,
        width: 0,
        alpha,
      });
      r.text(teamName, panelX + padX + 116, centreY, {
        size: 30,
        weight: 700,
        align: 'left',
        baseline: 'middle',
        color: palette.text,
        alpha,
        maxWidth: panelWidth - padX * 2 - 116,
      });
      cursorY += 44;
    }
    cursorY += 18;
  }

  for (const row of playerRows) {
    const player = participantsById.get(row.id);
    const groundY = cursorY + 50;
    const avatarX = panelX + padX + 118;
    if (player) {
      r.shadow(avatarX, groundY + 5, 36);
      r.avatar(avatarX, groundY, {
        player,
        mode,
        expression: row.groupIndex === 0 ? 'happy' : 'normal',
        scale: 0.68,
        alpha,
        time,
      });
    }
    r.text(`${row.place}.`, panelX + padX, cursorY + 29, {
      size: 30,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: palette.textMuted,
      alpha,
    });
    r.text(player ? (player.name ?? player.id) : row.id, avatarX + 64, cursorY + 29, {
      size: 32,
      weight: 700,
      align: 'left',
      baseline: 'middle',
      color: palette.text,
      alpha,
      maxWidth: panelWidth - padX * 2 - 182,
    });
    cursorY += 58;
  }

  if (highlights.length > 0) {
    cursorY += 18;
    for (const line of highlights) {
      r.text(line, centreX, cursorY, {
        size: 26,
        align: 'center',
        baseline: 'top',
        color: palette.textMuted,
        alpha,
        maxWidth: panelWidth - padX * 2,
      });
      cursorY += 38;
    }
  }

  r.text('Press Space to continue', centreX, panelY + panelHeight - promptHeight + 8, {
    size: 24,
    align: 'center',
    baseline: 'top',
    color: palette.textMuted,
    alpha,
  });
}

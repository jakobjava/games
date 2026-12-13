// Drawing for the standings scenes: between-rounds bars, the final
// podium and table, and the showdown card. All take the renderer and
// a plain session object built by standings.js.

import { palette, teamColor } from '../gfx/palette.js';
import { clamp, ease, lerp } from '../engine/math.js';

/**
 * Draw a rounded panel with no outline.
 * @param {object} r - The renderer.
 * @param {number} x - Left x.
 * @param {number} y - Top y.
 * @param {number} width - Panel width.
 * @param {number} height - Panel height.
 * @param {number} alpha - Panel alpha.
 * @returns {void}
 */
function drawPanel(r, x, y, width, height, alpha) {
  r.shape.roundRect(x, y, width, height, 16, {
    fill: palette.surface, outline: null, width: 0, alpha,
  });
}

/**
 * Draw the thin countdown progress bar at a panel's bottom edge.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @param {number} x - Left x.
 * @param {number} y - Top y.
 * @param {number} width - Bar width.
 * @returns {void}
 */
function drawProgress(r, session, x, y, width) {
  if (!Number.isFinite(session.duration) || session.duration <= 0) return;
  const fraction = clamp(session.elapsed / session.duration, 0, 1);
  r.shape.roundRect(x, y, width, 8, 4, {
    fill: palette.surface2, outline: null, width: 0,
  });
  if (fraction > 0) {
    r.shape.roundRect(x, y, Math.max(8, width * fraction), 8, 4, {
      fill: palette.accent, outline: null, width: 0,
    });
  }
}

/**
 * Row colour for a standings row: the player or team colour.
 * @param {object} row - A standings row.
 * @param {string} mode - 'ffa' or 'teams'.
 * @returns {string} A palette colour.
 */
function rowColor(row, mode) {
  if (mode === 'teams' && row.team) {
    const index = typeof row.team.colorIndex === 'number'
      ? row.team.colorIndex
      : Number.parseInt(String(row.team.id).replace(/^t/, ''), 10);
    return teamColor(index) || palette.stone;
  }
  if (row.player && typeof row.player.slot === 'number') {
    return palette[`p${row.player.slot}`] || palette.stone;
  }
  return palette.stone;
}

/**
 * Draw one animated standings row.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @param {object} row - The standings row.
 * @param {number} x - Row left x.
 * @param {number} width - Row width.
 * @param {number} y - Animated row top y.
 * @param {number} height - Row height.
 * @param {number} maxTotal - Leading total, for bar proportions.
 * @returns {void}
 */
function drawStandingRow(r, session, row, x, width, y, height, maxTotal) {
  const alpha = row.left ? 0.45 : 1;
  const textColor = row.left ? palette.textMuted : palette.text;
  // With a round-result strip on top, the totals count up only after
  // the round result has had its reading beat (the merged screen).
  const hasRoundStrip = (session.rows || []).some((entry) => entry.roundPlace != null);
  const countDelay = hasRoundStrip ? 2.4 : 0;
  const countProgress = ease.outCubic(clamp((session.elapsed - countDelay) / 1.4, 0, 1));
  const previous = typeof row.previousTotal === 'number'
    ? row.previousTotal
    : row.total - (row.lastPoints || 0);
  const shown = Math.round(lerp(previous, row.total, countProgress));
  const enter = ease.outCubic(clamp(session.elapsed / 0.3, 0, 1));
  r.shape.roundRect(x, y, width, height - 10, 16, {
    fill: palette.surface2, outline: null, width: 0, alpha: alpha * enter,
  });
  r.text(`${row.rank}.`, x + 34, y + height / 2, {
    size: 28, weight: 800, align: 'center', baseline: 'middle',
    color: palette.textMuted, alpha,
  });
  const avatarX = x + 104;
  const groundY = y + height - 24;
  if (row.player) {
    r.shadow(avatarX, groundY + 4, 34);
    r.avatar(avatarX, groundY, {
      player: row.player, mode: session.mode, expression: 'normal',
      scale: height > 80 ? 0.8 : height > 62 ? 0.66 : 0.56, alpha, time: session.elapsed,
    });
  } else {
    r.shape.circle(avatarX, y + height / 2, 24, {
      fill: rowColor(row, session.mode), outline: null, width: 0, alpha,
    });
  }
  const nameX = x + 172;
  r.text(row.left ? `${row.name} (left)` : row.name, nameX, y + 17, {
    size: 30, weight: 800, align: 'left', baseline: 'top',
    color: textColor, alpha, maxWidth: 460,
  });
  const barX = nameX;
  const barWidth = 520;
  const barY = y + height - 28;
  r.shape.roundRect(barX, barY, barWidth, 12, 6, {
    fill: palette.surface, outline: null, width: 0, alpha,
  });
  const fillWidth = barWidth * clamp(shown / Math.max(1, maxTotal), 0, 1);
  if (fillWidth > 0) {
    r.shape.roundRect(barX, barY, Math.max(12, fillWidth), 12, 6, {
      fill: rowColor(row, session.mode), outline: null, width: 0, alpha,
    });
  }
  if ((row.lastPoints > 0 || row.roundPoints > 0) && countProgress < 1) {
    r.text(`+${row.lastPoints}`, x + width - 196, y + height / 2, {
      size: 27, weight: 800, align: 'right', baseline: 'middle',
      color: palette.accent, alpha,
    });
  }
  r.text(String(shown), x + width - 30, y + height / 2, {
    size: 34, weight: 800, align: 'right', baseline: 'middle', color: textColor, alpha,
  });
}

/**
 * Draw the between-rounds standings screen.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @returns {void}
 */
export function drawStandings(r, session) {
  const panelX = 310;
  const panelWidth = 1300;
  const panelY = 110;
  const panelHeight = 860;
  const centreX = r.width / 2;
  drawPanel(r, panelX, panelY, panelWidth, panelHeight, 1);
  const round = session.round || session.rows[0]?.rank || 1;
  const title = session.title || `Round ${round} of ${session.rounds || round}`;
  r.text(title, centreX, panelY + 30, {
    font: 'display', size: 60, weight: 700, align: 'center', baseline: 'top', color: palette.text,
  });
  let rowsTop = panelY + 132;
  if (session.nextMultiplier > 1) {
    const label = `Next round counts ${session.nextMultiplier}x points`;
    const pillWidth = Math.min(panelWidth - 160, r.text.measure(label, { size: 27, weight: 800 }) + 64);
    r.shape.roundRect(centreX - pillWidth / 2, panelY + 104, pillWidth, 44, 22, {
      fill: palette.accent, outline: null, width: 0,
    });
    r.text(label, centreX, panelY + 126, {
      size: 27, weight: 800, align: 'center', baseline: 'middle', color: palette.ink,
    });
    rowsTop = panelY + 164;
  }
  const rows = session.rows;
  const maxTotal = Math.max(1, ...rows.map((row) => row.total));
  // The merged score screen (task 057b): this round's places and points
  // gained on a strip at the top, then the total standings animating
  // in below it — one screen instead of a results card plus standings.
  const roundRows = rows
    .filter((row) => row.roundPlace != null)
    .slice()
    .sort((a, b) => a.roundPlace - b.roundPlace || b.roundPoints - a.roundPoints);
  const hasRoundStrip = roundRows.length > 1;
  if (hasRoundStrip) {
    r.text('This round', panelX + 44, rowsTop, {
      size: 24, weight: 800, align: 'left', baseline: 'top', color: palette.accent,
    });
    const chipY = rowsTop + 30;
    const chipGap = 8;
    const chipWidth = (panelWidth - 88 - chipGap * (roundRows.length - 1)) / roundRows.length;
    roundRows.forEach((row, index) => {
      const chipX = panelX + 44 + index * (chipWidth + chipGap);
      r.shape.roundRect(chipX, chipY, chipWidth, 54, 12, {
        fill: palette.surface2, outline: null, width: 0,
      });
      if (row.player) {
        r.avatar(chipX + 30, chipY + 48, {
          player: row.player, mode: session.mode, expression: row.roundPlace === 1 ? 'happy' : 'normal',
          scale: 0.42, time: session.elapsed,
        });
      }
      const placeText = `${row.roundPlace}.`;
      r.text(placeText, chipX + 52, chipY + 8, {
        size: 20, weight: 800, align: 'left', baseline: 'top', color: palette.text,
      });
      r.text(row.name, chipX + 52, chipY + 30, {
        size: 17, weight: 700, align: 'left', baseline: 'top', color: palette.textMuted,
        maxWidth: Math.max(30, chipWidth - 96),
      });
      r.text(`+${row.roundPoints || row.lastPoints || 0}`, chipX + chipWidth - 10, chipY + 8, {
        size: 20, weight: 800, align: 'right', baseline: 'top', color: palette.accent,
      });
    });
    rowsTop += 96;
  }
  const rowHeight = rows.length <= 4 ? 92 : rows.length <= 6 ? 74 : hasRoundStrip ? 50 : 58;
  const slideDelay = hasRoundStrip ? 2.4 : 0.45;
  const slide = ease.inOutQuad(clamp((session.elapsed - slideDelay) / 1.4, 0, 1));
  rows.forEach((row, index) => {
    const previousRank = row.previousRank || row.rank || index + 1;
    const startY = rowsTop + (previousRank - 1) * rowHeight;
    const targetY = rowsTop + index * rowHeight;
    drawStandingRow(r, session, row, panelX + 44, panelWidth - 88, lerp(startY, targetY, slide), rowHeight, maxTotal);
  });
  let cursorY = rowsTop + rows.length * rowHeight + 14;
  for (const line of session.highlights.slice(0, 3)) {
    r.text(line, centreX, cursorY, {
      size: 26, align: 'center', baseline: 'top', color: palette.textMuted,
      maxWidth: panelWidth - 160,
    });
    cursorY += 36;
  }
  if (session.nextLabel) {
    r.text(session.nextLabel, centreX, Math.min(cursorY + 16, panelY + panelHeight - 104), {
      size: 34, weight: 800, align: 'center', baseline: 'top', color: palette.accent,
      maxWidth: panelWidth - 160,
    });
  }
  r.text(
    session.continueReady ? 'Waiting for the host to continue.' : 'Press Space or click to continue',
    centreX, panelY + panelHeight - 54, {
      size: 23, align: 'center', baseline: 'top', color: palette.textMuted,
    },
  );
  drawProgress(r, session, panelX + 44, panelY + panelHeight - 18, panelWidth - 88);
}

/**
 * Draw one podium block with its avatar standing on top.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @param {object} row - The standings row.
 * @param {number} place - 1, 2 or 3.
 * @param {number} centreX - Podium centre x.
 * @returns {void}
 */
function drawPodiumBlock(r, session, row, place, centreX) {
  const tops = { 1: 372, 2: 432, 3: 462 };
  const heights = { 1: 188, 2: 128, 3: 98 };
  const topY = tops[place];
  const alpha = row.left ? 0.5 : 1;
  const pop = ease.outBack(clamp((session.elapsed - (place === 1 ? 0.15 : 0.35)) / 0.5, 0, 1));
  const scale = (place === 1 ? 1.55 : 1.35) * (0.7 + 0.3 * pop);
  if (row.player) {
    r.shadow(centreX, topY + 8, 62 * scale);
    r.avatar(centreX, topY + 4, {
      player: row.player, mode: session.mode,
      expression: place === 1 ? 'happy' : 'determined', scale, alpha, time: session.elapsed,
    });
  }
  r.shape.roundRect(centreX - 135, topY, 270, heights[place], 16, {
    fill: place === 1 ? palette.accent : palette.surface2, outline: null, width: 0, alpha,
  });
  r.shape.circle(centreX - 127, topY + 8, 26, {
    fill: place === 1 ? palette.text : palette.accent, outline: null, width: 0, alpha,
  });
  r.text(String(place), centreX - 127, topY + 9, {
    font: 'display', size: 34, weight: 700, align: 'center', baseline: 'middle',
    color: palette.ink, alpha,
  });
  r.text(row.name, centreX, topY + 22, {
    size: 28, weight: 800, align: 'center', baseline: 'top',
    color: place === 1 ? palette.ink : palette.text, alpha, maxWidth: 240,
  });
  r.text(String(row.total), centreX, topY + 58, {
    size: 26, weight: 700, align: 'center', baseline: 'top',
    color: place === 1 ? palette.ink : palette.textMuted, alpha,
  });
}

/**
 * Draw the final podium and full table.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @returns {void}
 */
export function drawFinal(r, session) {
  const centreX = r.width / 2;
  const rows = session.orderedRows;
  const champion = rows[0];
  r.text('Olympiad champion', centreX, 48, {
    size: 28, weight: 800, align: 'center', baseline: 'top', color: palette.textMuted,
  });
  r.text(champion ? champion.name : 'Champion', centreX, 82, {
    font: 'display', size: 92, weight: 700, align: 'center', baseline: 'top',
    color: palette.accent, maxWidth: 1500,
  });
  const podiumRows = rows.slice(0, 3);
  const spots = podiumRows.length >= 3
    ? [[2, 650], [1, 960], [3, 1270]]
    : podiumRows.map((row, index) => [index + 1, index === 0 ? 810 : 1110]);
  for (const [place, x] of spots) {
    const row = podiumRows[place - 1];
    if (row) drawPodiumBlock(r, session, row, place, x);
  }
  const tableX = 430;
  const tableWidth = 1060;
  const tableY = 600;
  const rowHeight = rows.length <= 4 ? 56 : rows.length <= 6 ? 48 : 44;
  drawPanel(r, tableX, tableY, tableWidth, rows.length * rowHeight + 24, 1);
  rows.forEach((row, index) => {
    const y = tableY + 12 + index * rowHeight;
    const alpha = row.left ? 0.5 : 1;
    const isChampion = index === 0;
    r.text(`${index + 1}.`, tableX + 30, y + rowHeight / 2, {
      size: 27, weight: 800, align: 'center', baseline: 'middle',
      color: palette.textMuted, alpha,
    });
    if (row.player) {
      r.avatar(tableX + 92, y + rowHeight - 4, {
        player: row.player, mode: session.mode,
        expression: isChampion ? 'happy' : 'normal', scale: 0.52, alpha, time: session.elapsed,
      });
    } else {
      r.shape.circle(tableX + 92, y + rowHeight / 2, 16, {
        fill: rowColor(row, session.mode), outline: null, width: 0, alpha,
      });
    }
    r.text(row.name, tableX + 150, y + rowHeight / 2, {
      size: 28, weight: 800, align: 'left', baseline: 'middle',
      color: isChampion ? palette.accent : palette.text, alpha, maxWidth: 620,
    });
    r.text(String(row.total), tableX + tableWidth - 30, y + rowHeight / 2, {
      size: 28, weight: 800, align: 'right', baseline: 'middle',
      color: palette.text, alpha,
    });
  });
  r.text(
    session.continueReady
      ? 'Waiting for the host to continue.'
      : 'Press Space or click to return to the lobby',
    centreX, tableY + rows.length * rowHeight + 44, {
      size: 24, align: 'center', baseline: 'top', color: palette.textMuted,
    },
  );
}

/**
 * Draw the short final-showdown card shown before each duel.
 * @param {object} r - The renderer.
 * @param {object} session - The scene session.
 * @returns {void}
 */
export function drawShowdown(r, session) {
  const panelX = 300;
  const panelWidth = 1320;
  const panelY = 220;
  const panelHeight = 640;
  const centreX = r.width / 2;
  drawPanel(r, panelX, panelY, panelWidth, panelHeight, 1);
  r.text('Final showdown', centreX, panelY + 52, {
    font: 'display', size: 72, weight: 700, align: 'center', baseline: 'top', color: palette.text,
  });
  r.text(`${session.aName} vs ${session.bName}`, centreX, panelY + 158, {
    size: 52, weight: 800, align: 'center', baseline: 'top', color: palette.accent,
    maxWidth: panelWidth - 160,
  });
  r.text('First to 2 wins the Olympiad', centreX, panelY + 238, {
    size: 32, align: 'center', baseline: 'top', color: palette.textMuted,
  });
  const scoreLine = `${session.winsA} - ${session.winsB}`;
  r.text(scoreLine, centreX, panelY + 292, {
    font: 'display', size: 104, weight: 700, align: 'center', baseline: 'top', color: palette.text,
  });
  const groundY = panelY + 548;
  const sides = [
    { player: session.aPlayer, name: session.aName },
    { player: session.bPlayer, name: session.bName },
  ];
  sides.forEach((side, index) => {
    const x = index === 0 ? 620 : 1300;
    if (side.player) {
      r.shadow(x, groundY + 6, 66);
      r.avatar(x, groundY, {
        player: side.player, mode: session.mode, expression: 'determined',
        scale: 1.35, time: session.elapsed,
      });
    }
    r.text(side.name, x, groundY + 16, {
      size: 28, weight: 800, align: 'center', baseline: 'top', color: palette.text, maxWidth: 360,
    });
  });
  if (session.gameTitle) {
    r.text(`Next game: ${session.gameTitle}`, centreX, panelY + 440, {
      size: 28, align: 'center', baseline: 'top', color: palette.textMuted, maxWidth: panelWidth - 160,
    });
  }
  if (session.continueReady) {
    r.text('Waiting for the host to continue.', centreX, panelY + panelHeight - 70, {
      size: 23, align: 'center', baseline: 'top', color: palette.textMuted,
    });
  }
  drawProgress(r, session, panelX + 64, panelY + panelHeight - 26, panelWidth - 128);
}


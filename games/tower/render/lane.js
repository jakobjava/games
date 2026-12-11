// Junk Tower lane drawing: background and player strip, the tower
// itself (with a filler column grounding the packed top objects), the
// height line and its number, then the crane and preview on top.

import { clamp, ease } from '../../../src/engine/math.js';
import { finaleExpression } from '../../../src/gfx/finale.js';
import { alpha, colorFor, playerColor } from '../../../src/gfx/palette.js';
import { rotatedPoints } from '../objects.js';
import { drawCrane, drawPlatform, drawPreview } from './crane.js';
import { recordFlashFor, squashFor, wobbleFor } from './effects.js';
import {
  HEADER_H, HEIGHT, PLATFORM_METRES, measureTapeFor, parseLaneObjects, toScreen,
} from './layout.js';
import { drawJunkObject } from './objects-draw.js';

/**
 * Draw the filler column below the lowest packed object, so a tall
 * tower whose lower objects are not in the snapshot still stands on
 * its platform instead of floating. The column lines up with the
 * lowest packed object (same centre and width), has a solid ink
 * outline and stacked-slab seams, and runs down behind the
 * platform slab, so it reads as the tower's own base rather than
 * a hovering block.
 * @param {object} r - The renderer drawing kit.
 * @param {object} geom - The lane geometry.
 * @param {Array<object>} entries - The parsed lane objects.
 * @returns {void}
 */
function drawFillerColumn(r, geom, entries) {
  if (entries.length === 0) return;
  let lowestBottomY = Infinity;
  let lowestCentreX = 0;
  let lowestWidthPx = 0;
  const widths = [];
  for (const entry of entries) {
    let minY = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const [pointX, pointY] of rotatedPoints(entry.def, entry.angle)) {
      minY = Math.min(minY, pointY);
      minX = Math.min(minX, pointX);
      maxX = Math.max(maxX, pointX);
    }
    if (minY !== Infinity && entry.y + minY < lowestBottomY) {
      lowestBottomY = entry.y + minY;
      lowestCentreX = entry.x + (minX + maxX) / 2;
      lowestWidthPx = (maxX - minX) * geom.scale;
    }
    if (maxX > minX) widths.push((maxX - minX) * geom.scale);
  }
  if (lowestBottomY === Infinity || widths.length === 0) return;
  const topY = geom.groundY - lowestBottomY * geom.scale;
  const bottomY = Math.min(geom.groundY + 12, HEIGHT);
  if (bottomY - topY <= 26) return;
  widths.sort((first, second) => first - second);
  const typicalWidth = widths[Math.floor(widths.length * 0.6)] || widths[widths.length - 1];
  const columnW = clamp(
    lowestWidthPx > 0 ? lowestWidthPx : typicalWidth,
    30,
    PLATFORM_METRES * geom.scale * 0.55,
  );
  const columnX = geom.centreX + lowestCentreX * geom.scale - columnW / 2;
  // Overlap the lowest object a little (objects draw over this) and
  // run down behind the platform slab, so there is no seam or gap.
  r.shape.rect(columnX, topY - 6, columnW, bottomY - topY + 6, {
    fill: alpha(r.palette.surface2, 0.9),
    outline: alpha(r.palette.ink, 0.85),
    width: 3,
  });
  const seamGap = Math.max(14, geom.scale * 0.75);
  for (let seamY = topY + seamGap; seamY < bottomY - 4; seamY += seamGap) {
    r.shape.line([
      { x: columnX + 4, y: seamY },
      { x: columnX + columnW - 4, y: seamY },
    ], { outline: alpha(r.palette.ink, 0.35), width: 2 });
  }
}

/**
 * Draw one lane: strip, platform, tower objects, crane, preview, the
 * dashed height line with its number and any record flash, and the
 * pulsing winner frame once the cranes have stopped.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} lane - The view lane.
 * @param {number} index - The lane index.
 * @param {object} geom - The lane geometry.
 * @param {boolean} isLeader - Whether this lane is currently tallest.
 * @returns {void}
 */
export function drawLane(r, view, ctx, lane, index, geom, isLeader) {
  const pal = r.palette;
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;
  const isLocal = Boolean(ctx && ctx.myId === lane.id);
  const players = ctx && Array.isArray(ctx.players) ? ctx.players : [];
  const player = players.find((entry) => entry.id === lane.id) || null;
  const playerCol = player ? colorFor(player, ctx && ctx.mode) : playerColor(index);
  const isFinal = (view.phase === 'settle' || view.phase === 'finished') && isLeader && lane.h > 0;

  // Lane ground: a whisper of alternating tint, a gap at each side and
  // a thin separator line, never a heavy frame.
  r.shape.rect(geom.laneX + 3, HEADER_H, geom.laneWidth - 6, HEIGHT - HEADER_H, {
    fill: index % 2 ? alpha(pal.surface, 0.5) : alpha(pal.surface, 0.16),
    outline: null,
    width: 0,
  });
  if (isLocal) {
    r.shape.rect(geom.laneX + 3, HEADER_H, geom.laneWidth - 6, HEIGHT - HEADER_H, {
      fill: alpha(pal.accent, 0.06), outline: null, width: 0,
    });
  }
  if (index > 0) {
    r.shape.line([
      { x: geom.laneX, y: HEADER_H },
      { x: geom.laneX, y: HEIGHT },
    ], { outline: alpha(pal.textMuted, 0.14), width: 2 });
  }
  r.shape.rect(geom.laneX + 3, HEADER_H + 2, geom.laneWidth - 6, 9, {
    fill: playerCol, outline: null, width: 0,
  });

  const entries = parseLaneObjects(lane.objs);
  drawFillerColumn(r, geom, entries);
  drawPlatform(r, geom, { isLocal, isWinner: isFinal });

  const ordered = entries.slice().sort((first, second) => first.y - second.y);
  for (const entry of ordered) {
    const screen = toScreen(geom, entry.x, entry.y);
    drawJunkObject(r, entry.def, screen.x, screen.y, entry.angle + wobbleFor(lane.id, entry.x, entry.y, now), geom.scale, {
      squash: squashFor(lane.id, entry.x, entry.y, now),
    });
  }

  // Finale crane behaviour: drive home and reel up over the first
  // 0.7 s after time up; the cab avatar watches its tape, then
  // reacts to the place (the winner's team celebrates in the cab).
  const finaleElapsed = view.phase === 'settle'
    ? (view.settleElapsed || 0)
    : (view.settleTotal || 0) + (view.phase === 'reveal' ? (view.revealElapsed || 0) : 0);
  const parkT = view.phase === 'build' ? 0 : ease.outCubic(clamp(finaleElapsed / 0.7, 0, 1));
  const tape = measureTapeFor(lane, view);
  const place = ctx && ctx.mode === 'teams' && lane.tpl ? lane.tpl : (lane.pl || 0);
  let expression;
  if (view.phase === 'reveal' && tape && !tape.done) expression = 'determined';
  else if ((view.phase === 'reveal' && tape && tape.done) || view.phase === 'finished') {
    if (place > 0) expression = finaleExpression(place);
  }
  const celebrate = place === 1
    && ((view.phase === 'reveal' && tape && tape.done) || view.phase === 'finished');
  drawCrane(r, geom, lane, ctx, player, isLocal, { parkT, expression, celebrate });
  drawPreview(r, geom, lane, view);

  // Height line and number, travelling with the top of the tower. The
  // leader's line is accent; everyone else's stays quiet. During the
  // reveal the measuring tape replaces both.
  const heightY = toScreen(geom, 0, lane.h || 0).y;
  const numberSize = clamp(geom.laneWidth * 0.115, 20, 38);
  const measuring = view.phase === 'reveal' || view.phase === 'finished';
  if (!measuring && lane.h > 0.05 && heightY > HEADER_H + 6 && heightY < HEIGHT - 4) {
    r.ctx.save();
    r.ctx.setLineDash([16, 12]);
    r.shape.line([
      { x: geom.laneX + 10, y: heightY },
      { x: geom.laneX + geom.laneWidth - 10, y: heightY },
    ], {
      outline: isLeader ? pal.accent : pal.textMuted,
      width: isLeader ? 5 : 3,
      alpha: isLeader ? 1 : 0.75,
    });
    r.ctx.restore();
  }
  const pillH = numberSize + 12;
  const pillCentreY = heightY - pillH / 2 - 6;
  // During the reveal the measuring tape carries the number instead.
  const showHeightPill = !measuring;
  if (showHeightPill && heightY > HEADER_H + 20 && heightY < HEIGHT + 10) {
    const label = `${(lane.h || 0).toFixed(1)} m`;
    const textOpts = { size: numberSize, weight: 800 };
    const textW = r.text && typeof r.text.measure === 'function'
      ? r.text.measure(label, textOpts)
      : label.length * numberSize * 0.55;
    const pillW = textW + 22;
    r.shape.roundRect(geom.laneX + 10, pillCentreY - pillH / 2, pillW, pillH, pillH / 2, {
      fill: alpha(pal.ink, 0.62), outline: null, width: 0,
    });
    r.text(label, geom.laneX + 10 + pillW / 2, pillCentreY + 1, {
      ...textOpts, align: 'center', baseline: 'middle',
      color: isLeader ? pal.accent : pal.text,
    });
  }

  const flash = recordFlashFor(lane.id, now);
  if (!measuring && flash && heightY > HEADER_H + 60) {
    r.text('New best', geom.centreX, pillCentreY - pillH / 2 - 14, {
      size: clamp(geom.laneWidth * 0.09, 18, 30), weight: 800, align: 'center',
      baseline: 'middle', color: pal.accent,
      outline: { color: pal.ink },
      alpha: clamp(flash.remaining, 0, 1),
    });
  }

  // The pulsing leader frame belongs to the settle; the reveal
  // spotlight takes over for the winner lane from there on.
  if (isFinal && view.phase === 'settle') {
    const pulse = 0.75 + 0.25 * Math.sin(now * 3);
    r.shape.roundRect(geom.laneX + 5, HEADER_H + 5, geom.laneWidth - 10, HEIGHT - HEADER_H - 10, 10, {
      fill: null, outline: pal.accent, width: 5, alpha: clamp(pulse, 0, 1),
    });
  }
}

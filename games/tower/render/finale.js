// Junk Tower finale overlay: the "Time!" banner over the settling
// world, then a measuring tape running up each tower from the
// lowest to the highest, the height counting up as it climbs, rank
// badges dropping in, team totals filling as their members are
// measured, and a spotlight, confetti and winner banner for the
// tallest tower. Everything is a pure function of the view's
// finale clocks, so every machine draws the same reveal.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import {
  drawConfetti, drawFinaleBanner, drawRankBadge, drawSpotlight, drawWinnerBanner,
} from '../../../src/gfx/finale.js';
import { alpha, teamColor } from '../../../src/gfx/palette.js';
import { HEADER_H, HEIGHT, layoutForPlayer, measureTapeFor, toScreen } from './layout.js';

const WIDTH = 1920;
const tickByLane = new Map();
let lastRevealElapsed = -1;

/**
 * Stereo pan from a screen x position.
 * @param {number} screenX - The screen x in logical pixels.
 * @returns {number} The pan value from -1 to 1.
 */
function panFor(screenX) {
  return clamp(((screenX - 960) / 960) * 0.8, -0.8, 0.8);
}

/**
 * Play the soft measuring ticks as a tape climbs, throttled so tall
 * towers measured quickly tick at a steady murmur, not a buzz.
 * @param {object} lane - The view lane.
 * @param {object} tape - The tape state from measureTapeFor.
 * @param {number} geom - The lane geometry.
 * @param {number} now - The render time in seconds.
 * @returns {void}
 */
function tickTape(lane, tape, geom, now) {
  if (tape.done) return;
  const index = Math.floor(tape.height * 2);
  const previous = tickByLane.get(lane.id);
  if (!previous) {
    tickByLane.set(lane.id, { index, at: now });
    return;
  }
  if (index > previous.index && now - previous.at >= 0.07) {
    const progress = tape.final > 0 ? tape.height / tape.final : 0;
    sfx.play('tick', {
      pitch: 0.85 + progress * 0.55,
      volume: 0.16,
      pan: panFor(geom.centreX),
    });
    tickByLane.set(lane.id, { index, at: now });
  } else if (index > previous.index) {
    tickByLane.set(lane.id, { index, at: previous.at });
  }
}

/**
 * Draw one lane's measuring tape: the strip from the platform to the
 * climbing head, metre ticks, and the counting height pill.
 * @param {object} r - The renderer drawing kit.
 * @param {object} lane - The view lane.
 * @param {object} tape - The tape state from measureTapeFor.
 * @param {object} geom - The lane geometry.
 * @param {boolean} isWinner - Whether this lane wins.
 * @returns {void}
 */
function drawTape(r, lane, tape, geom, isWinner) {
  const pal = r.palette;
  const tapeX = geom.laneX + geom.laneWidth - 20;
  const groundY = Math.min(toScreen(geom, 0, 0).y, HEIGHT);
  const headY = toScreen(geom, 0, tape.height).y;
  const activeAlpha = tape.done ? 0.8 : 1;
  if (groundY - headY > 4) {
    r.shape.rect(tapeX - 9, headY, 18, groundY - headY, {
      fill: alpha(pal.accent, 0.92 * activeAlpha), outline: pal.ink, width: 3, alpha: activeAlpha,
    });
  }
  const step = tape.final > 20 ? 2 : 1;
  for (let metre = 0; metre <= Math.floor(tape.final); metre += step) {
    const tickY = toScreen(geom, 0, metre).y;
    if (tickY < HEADER_H + 8 || tickY > HEIGHT - 4) continue;
    const long = metre % 5 === 0;
    r.shape.line([
      { x: tapeX - 9, y: tickY },
      { x: tapeX + (long ? 21 : 13), y: tickY },
    ], { outline: alpha(pal.text, long ? 1 : 0.75), width: long ? 4 : 3, alpha: activeAlpha });
  }
  r.shape.circle(tapeX, headY, 13, {
    fill: pal.accent, outline: pal.ink, width: 5, alpha: activeAlpha,
  });

  // The number rides at the tape head and settles at the top of
  // the tape once the measure completes.
  const label = `${tape.height.toFixed(1)} m`;
  const textOpts = { size: clamp(geom.laneWidth * 0.15, 22, 40), weight: 800 };
  const textW = r.text && typeof r.text.measure === 'function'
    ? r.text.measure(label, textOpts)
    : label.length * textOpts.size * 0.55;
  const pillW = textW + 24;
  const pillH = textOpts.size + 14;
  const pillX = clamp(tapeX - pillW - 16, geom.laneX + 8, geom.laneX + geom.laneWidth - pillW - 8);
  const pillY = clamp(headY - pillH - 16, HEADER_H + 10, HEIGHT - pillH - 8);
  r.shape.roundRect(pillX, pillY, pillW, pillH, pillH / 2, {
    fill: alpha(pal.ink, 0.7 * activeAlpha),
    outline: isWinner && tape.done ? pal.accent : null,
    width: isWinner && tape.done ? 3 : 0,
    alpha: activeAlpha,
  });
  r.text(label, pillX + pillW / 2, pillY + pillH / 2 + 1, {
    ...textOpts, align: 'center', baseline: 'middle',
    color: isWinner ? pal.accent : pal.text, alpha: activeAlpha,
  });
}

/**
 * The lane ids where a team's measuring completes (its last member
 * in the order), keyed by lane id to the team.
 * @param {object} ctx - The render context.
 * @param {Array<string>} order - Player ids from lowest to highest.
 * @returns {Map} Lane id to team object.
 */
function completingLanes(ctx, order) {
  const result = new Map();
  const teams = ctx && Array.isArray(ctx.teams) ? ctx.teams : [];
  for (const team of teams) {
    let bestLane = null;
    let bestPosition = -1;
    for (const memberId of team.members || []) {
      const position = order.indexOf(memberId);
      if (position > bestPosition) {
        bestPosition = position;
        bestLane = memberId;
      }
    }
    if (bestLane) result.set(bestLane, team);
  }
  return result;
}

/**
 * Draw the combined team bars in the header band while measuring:
 * each bar fills with the measured heights of that team's members.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {Map} tapeById - Lane id to tape state.
 * @returns {void}
 */
function drawTeamBars(r, view, ctx, tapeById) {
  const teams = ctx && Array.isArray(ctx.teams) ? ctx.teams : [];
  if (teams.length === 0) return;
  const laneById = new Map(view.lanes.map((lane) => [lane.id, lane]));
  const totals = teams.map((team) => {
    let target = 0;
    let current = 0;
    for (const memberId of team.members || []) {
      const lane = laneById.get(memberId);
      if (!lane) continue;
      target += Math.max(0, lane.fm ?? lane.h ?? 0);
      const tape = tapeById.get(memberId);
      if (tape) current += tape.done ? tape.final : tape.height;
    }
    return { team, target: Math.round(target * 10) / 10, current };
  });
  const maxTarget = Math.max(0.01, ...totals.map((entry) => entry.target));
  const rowH = teams.length <= 2 ? 38 : 21;
  const nameSize = teams.length <= 2 ? 22 : 15;
  const barX = 150;
  const barW = 330;
  totals.forEach((entry, index) => {
    const y = 8 + index * rowH;
    const barH = rowH - 10;
    const color = teamColor(entry.team.colorIndex) || r.palette.stone;
    r.text(entry.team.name || entry.team.id, 14, y + barH / 2 + 1, {
      size: nameSize, weight: 800, align: 'left', baseline: 'middle', color: r.palette.text,
    });
    r.shape.roundRect(barX, y, barW, barH, barH / 2, {
      fill: alpha(r.palette.surface2, 0.85), outline: null, width: 0,
    });
    const filled = barW * clamp(entry.current / maxTarget, 0, 1);
    if (filled > 2) {
      r.shape.roundRect(barX, y, filled, barH, barH / 2, {
        fill: color, outline: null, width: 0,
      });
    }
    r.text(`${entry.current.toFixed(1)} m`, barX + barW + 12, y + barH / 2 + 1, {
      size: nameSize, weight: 800, align: 'left', baseline: 'middle', color: r.palette.textMuted,
    });
  });
}

/**
 * Draw the whole finale overlay for the current phase: the banner
 * while settling, then tapes, badges, team bars, spotlight,
 * confetti and the winner banner while measuring.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawFinaleOverlay(r, view, ctx) {
  if (!r || !view || !Array.isArray(view.lanes)) return;
  if (view.phase === 'build') {
    tickByLane.clear();
    lastRevealElapsed = -1;
    return;
  }
  const now = ctx && Number.isFinite(ctx.time) ? ctx.time : 0;

  if (view.phase === 'settle') {
    drawFinaleBanner(r, {
      variant: 'time', elapsed: view.settleElapsed || 0, duration: 1.05, size: 130,
    });
    return;
  }
  if (view.phase !== 'reveal') return;

  const revealElapsed = view.revealElapsed || 0;
  if (revealElapsed < lastRevealElapsed - 0.001) tickByLane.clear();
  lastRevealElapsed = revealElapsed;

  const order = Array.isArray(view.measure) ? view.measure : [];
  const winnerId = order[order.length - 1] || null;
  const winnerLane = view.lanes.find((lane) => lane.id === winnerId) || null;
  const winnerAt = Math.max(0, view.winnerAt || 0);
  const winnerRevealed = winnerLane && revealElapsed >= winnerAt;
  const players = ctx && Array.isArray(ctx.players) ? ctx.players : [];
  const playerById = new Map(players.map((player) => [player.id, player]));

  const tapeById = new Map();
  for (const lane of view.lanes) {
    const tape = measureTapeFor(lane, view);
    if (tape) tapeById.set(lane.id, tape);
  }

  // Spotlight first, so the winner's tape and badge draw over it.
  if (winnerRevealed && winnerLane) {
    const geom = layoutForPlayer(winnerLane.id, ctx);
    if (geom) {
      drawSpotlight(r, {
        laneX: geom.centreX, laneWidth: geom.laneWidth,
        elapsed: revealElapsed - winnerAt,
      });
    }
  }

  const completing = completingLanes(ctx, order);
  const inTeams = Boolean(ctx && ctx.mode === 'teams');
  for (const lane of view.lanes) {
    const tape = tapeById.get(lane.id);
    if (!tape) continue;
    const geom = layoutForPlayer(lane.id, ctx);
    if (!geom) continue;
    const isWinner = lane.id === winnerId;
    if (!tape.done) tickTape(lane, tape, geom, now);
    drawTape(r, lane, tape, geom, isWinner);
    if (tape.done) {
      const badgePlace = inTeams
        ? (completing.has(lane.id) ? (lane.tpl || 0) : 0)
        : (lane.pl || 0);
      if (badgePlace > 0) {
        const topY = toScreen(geom, 0, tape.final).y;
        drawRankBadge(r, {
          place: badgePlace,
          // Top-left of the lane, clear of the tape pill on the right.
          x: geom.laneX + 46,
          y: clamp(topY - 52, HEADER_H + 46, HEIGHT - 60),
          elapsed: tape.local - tape.tapeSeconds,
          radius: clamp(geom.laneWidth * 0.16, 30, 46),
        });
      }
    }
  }

  if (inTeams) drawTeamBars(r, view, ctx, tapeById);

  if (winnerRevealed && winnerLane) {
    drawConfetti(r, { elapsed: revealElapsed - winnerAt, seed: 7 });
    let name = null;
    let color = null;
    if (inTeams) {
      const team = (ctx.teams || []).find((entry) => (
        (entry.members || []).includes(winnerId)
      ));
      if (team) {
        name = team.name || team.id;
        color = teamColor(team.colorIndex) || undefined;
      }
    }
    drawWinnerBanner(r, {
      player: playerById.get(winnerId) || null,
      name: name || undefined,
      color: color || undefined,
      mode: ctx && ctx.mode,
      x: WIDTH / 2,
      y: HEADER_H + 210,
      elapsed: revealElapsed - winnerAt,
    });
  }
}

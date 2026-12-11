// Hook Rush photo-finish finale overlay (screen space): the banner
// and a spotlight lane on the finish ribbon during the settle, then
// a last-to-first reveal of places, the winner banner and confetti.
// Timed off view.finaleTime (the simulation's finale clock), so every
// machine draws the same frames. Sound cues fire as thresholds are
// crossed, tracked against the previous finale frame.

import { clamp } from '../../../src/engine/math.js';
import { sfx } from '../../../src/audio/sfx.js';
import { colorFor, palette, teamColor } from '../../../src/gfx/palette.js';
import {
  drawConfetti, drawFinaleAvatar, drawFinaleBanner, drawRankBadge,
  drawSpotlight, drawWinnerBanner,
} from '../../../src/gfx/finale.js';

const REVEAL_START = 2.6;
const BANNER_SECONDS = 1.5;

let prevFinaleT = -1;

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
 * Participant info for a racer id.
 * @param {object} ctx - The render context.
 * @param {string} id - The racer id.
 * @returns {?object} The participant info, or null.
 */
function infoOf(ctx, id) {
  const players = (ctx && ctx.players) || [];
  return players.find((player) => player.id === id) || null;
}

/**
 * Reveal entries best first: one per racer in free-for-all, one per
 * team (by placement points) in teams mode.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {Array<object>} Entries {place, name, color, player}.
 */
function revealEntries(view, ctx) {
  const racers = (view.racers || []).slice().sort((a, b) => (a.pos || 99) - (b.pos || 99));
  const mode = (ctx && ctx.mode) || 'ffa';
  if (mode === 'teams' && ctx && Array.isArray(ctx.teams) && ctx.teams.length > 0) {
    const total = racers.length;
    const posOf = {};
    for (const racer of racers) posOf[racer.id] = racer.pos || total;
    const scored = ctx.teams.map((team) => {
      let score = 0;
      let bestPlace = total;
      let bestPlayer = null;
      for (const memberId of team.members || []) {
        const place = posOf[memberId] || total;
        score += total - place + 1;
        if (place < bestPlace) {
          bestPlace = place;
          bestPlayer = infoOf(ctx, memberId);
        }
      }
      return {
        team, score, place: bestPlace, player: bestPlayer,
        name: team.name || team.id,
        color: teamColor(team.colorIndex) || palette.accent,
      };
    });
    scored.sort((a, b) => (b.score - a.score) || (a.place - b.place));
    let place = 1;
    return scored.map((entry) => {
      const out = {
        place, name: entry.name, color: entry.color, player: entry.player,
      };
      place += 1;
      return out;
    });
  }
  let place = 1;
  return racers.map((racer) => {
    const info = infoOf(ctx, racer.id);
    const out = {
      place,
      name: info ? (info.name || info.id) : racer.id,
      color: info ? colorFor(info, mode) : palette.accent,
      player: info,
    };
    place += 1;
    return out;
  });
}

/**
 * When a reveal entry lands: last place first, winner last.
 * @param {number} rankIndex - 0 for the winner, counting down to last.
 * @param {number} count - How many entries there are.
 * @returns {number} Seconds since the finale started.
 */
function revealAt(rankIndex, count) {
  if (count <= 1) return REVEAL_START;
  const revealIndex = count - 1 - rankIndex;
  const step = clamp(1.5 / (count - 1), 0.2, 0.45);
  return REVEAL_START + revealIndex * step;
}

/**
 * Whether the local side won (for the win/lose jingle).
 * @param {object} ctx - The render context.
 * @param {object} winner - The winning entry.
 * @returns {boolean} True when the local player or team won.
 */
function localWon(ctx, winner) {
  if (!ctx || !ctx.myId || !winner || !winner.player) return false;
  if (winner.player.id === ctx.myId) return true;
  const mine = infoOf(ctx, ctx.myId);
  return Boolean(mine && winner.player.team !== null
    && winner.player.team !== undefined
    && mine.team === winner.player.team);
}

/**
 * Play a finale sound at centre pan.
 * @param {string} name - The sfx name.
 * @param {object} [opts] - Extra sfx options.
 * @returns {void}
 */
function playCue(name, opts = {}) {
  if (sfx && typeof sfx.play === 'function') {
    sfx.play(name, { pan: 0, ...opts });
  }
}

/**
 * Fire sound cues crossed since the previous finale frame: the
 * drumroll at the banner, a tick per reveal, the reveal hit when
 * the winner lands, then the local win or lose jingle.
 * @param {number} t - Finale elapsed seconds.
 * @param {Array<object>} entries - Reveal entries, winner first.
 * @param {boolean} mine - True when the local side won.
 * @returns {void}
 */
function finaleCues(t, entries, mine) {
  const crossed = (moment) => prevFinaleT < moment && t >= moment;
  if (crossed(0.05)) playCue('drumroll', { volume: 0.8 });
  const count = entries.length;
  for (let rankIndex = 0; rankIndex < count; rankIndex += 1) {
    if (crossed(revealAt(rankIndex, count))) {
      playCue(rankIndex === 0 ? 'revealHit' : 'tick', {
        volume: rankIndex === 0 ? 0.9 : 0.55,
        pitch: 1 + rankIndex * 0.04,
      });
    }
  }
  const winnerAt = count > 0 ? revealAt(0, count) : REVEAL_START;
  if (crossed(winnerAt + 0.35)) {
    playCue(mine ? 'win' : 'lose', { volume: mine ? 0.85 : 0.45 });
  }
}

/**
 * Draw the photo-finish finale overlay in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @param {object} course - The course definition.
 * @param {object} worldRect - The visible world rectangle (for the
 *   finish lane's screen position).
 * @returns {void}
 */
export function drawFinaleOverlay(r, view, ctx, course, worldRect) {
  const t = typeof view.finaleTime === 'number' ? view.finaleTime : 0;
  if (prevFinaleT > t) prevFinaleT = -1;
  const rect = visibleRect(r);
  const centreX = rect.x + rect.w / 2;
  const entries = revealEntries(view, ctx);
  const winner = entries[0] || null;
  const mine = localWon(ctx, winner);

  finaleCues(t, entries, mine);

  drawFinaleBanner(r, {
    text: 'Photo finish!', x: centreX, y: rect.y + 205,
    elapsed: t, duration: BANNER_SECONDS, size: 120,
  });

  // Spotlight lane on the finish ribbon while racers settle across.
  if (t < REVEAL_START && course && worldRect) {
    const laneX = rect.x + (course.finishX - worldRect.x);
    drawSpotlight(r, {
      laneX, laneWidth: 300, elapsed: t,
    });
  }

  // Reveal rows, last place first, stacked by rank.
  const count = entries.length;
  if (count > 0) {
    const rowH = count <= 4 ? 66 : count <= 6 ? 58 : 50;
    const panelW = 620;
    const panelX = centreX - panelW / 2;
    const panelTop = rect.y + rect.h * 0.42;
    entries.forEach((entry, rankIndex) => {
      const local = t - revealAt(rankIndex, count);
      if (local < 0) return;
      const rowY = panelTop + rankIndex * rowH;
      const rowMid = rowY + rowH / 2;
      const alphaValue = clamp(local / 0.18, 0, 1);
      r.shape.roundRect(panelX, rowY + 3, panelW, rowH - 6, 14, {
        fill: rankIndex === 0 ? palette.surface2 : palette.surface,
        outline: null, width: 0, alpha: alphaValue * 0.96,
      });
      drawRankBadge(r, {
        place: entry.place, x: panelX + 44, y: rowMid,
        elapsed: local, radius: Math.min(24, rowH * 0.36), alpha: alphaValue,
      });
      let nameX = panelX + 96;
      if (entry.player) {
        drawFinaleAvatar(r, {
          player: entry.player, mode: (ctx && ctx.mode) || 'ffa',
          place: entry.place, x: panelX + 124, y: rowY + rowH - 10,
          scale: 0.55, elapsed: local, alpha: alphaValue,
        });
        nameX = panelX + 176;
      }
      r.text(entry.name, nameX, rowMid + 1, {
        size: 27, weight: 700, align: 'left', baseline: 'middle',
        color: rankIndex === 0 ? palette.accent : palette.text,
        alpha: alphaValue, maxWidth: panelX + panelW - nameX - 20,
      });
      if (entry.color) {
        r.shape.circle(panelX + panelW - 34, rowMid, 9, {
          fill: entry.color, outline: palette.ink, width: 3, alpha: alphaValue,
        });
      }
    });
  }

  // Winner moment: spotlight, confetti and the winner banner.
  const winnerAt = count > 0 ? revealAt(0, count) : REVEAL_START;
  if (winner && t >= winnerAt + 0.2) {
    const local = t - (winnerAt + 0.2);
    drawSpotlight(r, {
      x: centreX, y: rect.y + 186, radius: 255, elapsed: local, alpha: 0.85,
    });
    drawConfetti(r, {
      elapsed: local, seed: 41, count: 80,
      colors: [winner.color, palette.accent, palette.text, palette.success],
      area: rect,
    });
    drawWinnerBanner(r, {
      player: winner.player, name: winner.name, color: winner.color,
      mode: (ctx && ctx.mode) || 'ffa',
      x: centreX, y: rect.y + 196, elapsed: local,
    });
  }

  prevFinaleT = t;
}

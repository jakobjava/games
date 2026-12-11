// The Beat Battle top HUD: local score/combo/accuracy panel (left),
// song title with progress and time left (centre, this game draws
// its own timer), and current place against the leader (right).

import { palette } from '../../src/gfx/palette.js';
import { comboMultiplier } from './judge.js';

/**
 * The visible logical rectangle (`r.view`), falling back to 1920x1080.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x)) return r.view;
  return { x: 0, y: 0, w: 1920, h: 1080 };
}

/**
 * Format seconds as `m:ss` for the time-left label.
 * @param {number} seconds - Seconds remaining.
 * @returns {string} The label.
 */
function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Ordinal text for a place (1st, 2nd, 3rd...).
 * @param {number} place - 1-based place.
 * @returns {string} The ordinal.
 */
function ordinalText(place) {
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return `${place}th`;
}

/**
 * Draw the top HUD: local score/combo/accuracy panel (left), song
 * title with progress and time left (center), and the player's
 * current rank against the leader (right). The local panel is hidden
 * for spectators.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The current view.
 * @param {object} ctx - The render context.
 * @param {number} elapsed - Song-clock seconds.
 * @param {object} song - The song definition (may be null).
 * @returns {void}
 */
export function drawHud(r, view, ctx, elapsed, song) {
  const rect = visibleRect(r);
  const myEntry = (view.players || []).find((entry) => entry.id === ctx.myId) || null;
  const panel = { fill: palette.surface, outline: null, width: 0, alpha: 0.94 };
  if (myEntry) {
    r.shape.roundRect(44, 34, 452, 138, 18, panel);
    r.text('Score', 74, 62, {
      size: 22, weight: 800, align: 'left', baseline: 'middle', color: palette.textMuted,
    });
    r.text(`${myEntry.score}`, 74, 108, {
      font: 'display', size: 52, weight: 700, align: 'left', baseline: 'middle',
      color: palette.text,
    });
    const judged = myEntry.perfect + myEntry.great + myEntry.good + myEntry.miss;
    const accuracy = judged > 0
      ? Math.round(((myEntry.perfect + myEntry.great * 0.7 + myEntry.good * 0.4) / judged) * 100)
      : null;
    r.text(accuracy === null ? '—' : `${accuracy}%`, 466, 74, {
      font: 'display', size: 38, weight: 700, align: 'right', baseline: 'middle',
      color: accuracy !== null && accuracy >= 85 ? palette.success : palette.text,
    });
    r.text('accurate', 466, 106, {
      size: 20, weight: 700, align: 'right', baseline: 'middle', color: palette.textMuted,
    });
    if (myEntry.combo >= 2) {
      r.text(`${myEntry.combo} combo · x${comboMultiplier(myEntry.combo)}`, 74, 148, {
        size: 24, weight: 800, align: 'left', baseline: 'middle',
        color: myEntry.combo >= 10 ? palette.accent : palette.textMuted,
      });
    }
  }
  // Song title, progress bar and time left (this game draws its own timer).
  const cx = rect.x + rect.w / 2;
  r.text(song ? song.title : 'Beat Battle', cx, 50, {
    font: 'display', size: 36, weight: 700, align: 'center', baseline: 'middle',
    color: palette.text, maxWidth: 620, outline: { color: palette.ink, width: 8 },
  });
  const barWidth = 640;
  const barY = 80;
  r.shape.roundRect(cx - barWidth / 2, barY, barWidth, 13, 6, {
    fill: palette.surface2, outline: null, width: 0, alpha: 0.95,
  });
  const progress = Math.max(0, Math.min(1, elapsed / (view.duration || 100)));
  if (progress > 0) {
    r.shape.roundRect(cx - barWidth / 2, barY, Math.max(13, barWidth * progress), 13, 6, {
      fill: palette.accent, outline: null, width: 0,
    });
  }
  r.text(`${formatClock(Math.max(0, (view.duration || 0) - elapsed))} left`, cx, barY + 36, {
    size: 22, weight: 700, align: 'center', baseline: 'middle', color: palette.textMuted,
  });
  // Rank against the leader.
  const ranks = [...(view.players || [])].sort((a, b) => b.score - a.score);
  const myRank = myEntry ? ranks.findIndex((entry) => entry.id === ctx.myId) + 1 : 0;
  if (myEntry && myRank > 0) {
    r.shape.roundRect(1424, 34, 452, 138, 18, panel);
    r.text(ordinalText(myRank), 1454, 84, {
      font: 'display', size: 52, weight: 700, align: 'left', baseline: 'middle',
      color: myRank === 1 ? palette.accent : palette.text,
    });
    r.text(`of ${ranks.length}`, 1454 + (myRank < 10 ? 118 : 150), 92, {
      size: 24, weight: 700, align: 'left', baseline: 'middle', color: palette.textMuted,
    });
    const leader = ranks[0];
    const leaderPlayer = (ctx.players || []).find((player) => player.id === leader?.id);
    const leaderName = leaderPlayer ? leaderPlayer.name : leader?.id;
    r.text(myRank === 1
      ? 'You are leading. Keep the beat.'
      : `${leaderName} leads by ${leader.score - myEntry.score}`, 1454, 132, {
      size: 24, weight: 700, align: 'left', baseline: 'middle',
      color: palette.textMuted, maxWidth: 400,
    });
  }
}


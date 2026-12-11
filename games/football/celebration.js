// Goal celebration and finale overlays for Bean Football, drawn in
// screen space over the frozen pitch. The finale uses the shared
// kit (src/gfx/finale.js): banner, score count-up, man-of-the-match
// spotlight, winner banner and confetti, with drumroll, count ticks
// and a reveal hit tracked across frames.

import { clamp, ease } from '../../src/engine/math.js';
import { palette, teamColor } from '../../src/gfx/palette.js';
import { sfx } from '../../src/audio/sfx.js';
import {
  countUpTickIndex, drawConfetti, drawCountUp, drawFinaleBanner,
  drawSpotlight, drawWinnerBanner,
} from '../../src/gfx/finale.js';
import { CENTER_X, CENTER_Y } from './pitch.js';

/** Seconds into the finale when the winner is revealed. */
export const FINALE_REVEAL_SECONDS = 2.4;
const COUNTUP_START = 1;
const COUNTUP_DURATION = 1.2;

let prevFinaleTime = -1;
let lastCountTick = -1;

/**
 * Team index for a team id ('t0' -> 0), defaulting to 0.
 * @param {string} teamId - The team id.
 * @returns {number} The team index.
 */
function teamIndexOf(teamId) {
  const index = typeof teamId === 'string'
    ? Number.parseInt(teamId.replace(/^t/, ''), 10)
    : NaN;
  return Number.isFinite(index) && index >= 0 ? index : 0;
}

/**
 * Display names for the two teams from the render context.
 * @param {object} ctx - The render context.
 * @returns {Array<string>} The two team names.
 */
function teamNamesOf(ctx) {
  const teams = (ctx && ctx.teams) || [];
  return [
    (teams[0] && teams[0].name) || 'Team 1',
    (teams[1] && teams[1].name) || 'Team 2',
  ];
}

/**
 * Find a player's info object from the render context.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {?object} The player info, or null.
 */
function infoOf(ctx, playerId) {
  return ((ctx && ctx.players) || []).find((entry) => entry.id === playerId) || null;
}

/**
 * Display name for a player id in the render context.
 * @param {object} ctx - The render context.
 * @param {string} playerId - The player id.
 * @returns {string} The name, or the id when unknown.
 */
function nameOf(ctx, playerId) {
  const info = infoOf(ctx, playerId);
  return (info && info.name) || playerId || '';
}

/**
 * The man of the match from a view: most goals, then assists, then
 * tackles. View players only carry nonzero stat fields.
 * @param {object} view - The interpolated snapshot.
 * @returns {?object} The man-of-the-match view player, or null.
 */
export function manOfMatch(view) {
  const players = (view && view.players) || [];
  if (players.length === 0) {
    return null;
  }
  return players.slice().sort((a, b) => {
    if ((b.goals || 0) !== (a.goals || 0)) return (b.goals || 0) - (a.goals || 0);
    if ((b.assists || 0) !== (a.assists || 0)) return (b.assists || 0) - (a.assists || 0);
    return (b.tackles || 0) - (a.tackles || 0);
  })[0];
}

/**
 * Reset the finale sound tracker (a new match or leaving the finale).
 * @returns {void}
 */
export function resetFinaleSounds() {
  prevFinaleTime = -1;
  lastCountTick = -1;
}

/**
 * Play finale sound cues crossed since the last frame: drumroll at
 * the start, a tick per count-up step, and a hit plus cheer when the
 * winner is revealed.
 * @param {object} view - The interpolated snapshot.
 * @returns {void}
 */
function updateFinaleSounds(view) {
  const t = view.phaseTime || 0;
  if (prevFinaleTime < 0 || t < prevFinaleTime - 0.5) {
    prevFinaleTime = -1;
    lastCountTick = -1;
  }
  const crossed = (moment) => prevFinaleTime < moment && t >= moment;
  if (crossed(0)) {
    sfx.play('drumroll', { volume: 0.75 });
  }
  if (t >= COUNTUP_START) {
    const scores = Object.values(view.score || {});
    const top = Math.max(0, ...scores);
    const tick = countUpTickIndex(0, top, t - COUNTUP_START, COUNTUP_DURATION);
    if (lastCountTick >= 0 && tick > lastCountTick) {
      sfx.play('tick', { volume: 0.35 });
    }
    lastCountTick = tick;
  }
  if (crossed(FINALE_REVEAL_SECONDS)) {
    sfx.play('revealHit', { volume: 0.85 });
    sfx.play('cheer', { volume: 0.65 });
  }
  prevFinaleTime = t;
}

/**
 * Convert a world point to screen (logical) coordinates through the
 * shared camera, for overlays drawn in screen space. The camera only
 * translates, rotates by the shake angle and zooms; ignoring the shake
 * offset and rotation is fine for a spotlight and a label.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - The world x.
 * @param {number} y - The world y.
 * @returns {{x: number, y: number}} The screen point.
 */
function screenPoint(r, x, y) {
  const camera = r && r.camera;
  if (!camera || typeof camera.centreX !== 'number' || typeof camera.zoom !== 'number') {
    return { x, y };
  }
  return {
    x: CENTER_X + (x - camera.centreX) * camera.zoom,
    y: CENTER_Y + (y - camera.centreY) * camera.zoom,
  };
}

/**
 * Draw the goal celebration: a popping "Goal!" with the scorer's
 * name (and assist when there was one) over the frozen pitch.
 * Called in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawGoalCelebration(r, view, ctx) {
  if (!r || !view || view.phase !== 'goal' || !r.text) {
    return;
  }
  const t = view.phaseTime || 0;
  const alpha = clamp(t / 0.12, 0, 1)
    * clamp((1.2 - t) / 0.3, 0, 1);
  if (alpha <= 0) {
    return;
  }
  const pop = ease.outBack(clamp(t / 0.3, 0, 1));
  const scaleValue = 0.85 + 0.15 * pop;
  const size = Math.round(124 * scaleValue);
  const teamIndex = teamIndexOf(view.goalTeam);
  const names = teamNamesOf(ctx);
  r.text('Goal!', CENTER_X, 296, {
    font: 'display',
    size,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: palette.accent,
    alpha,
    outline: { color: palette.ink, width: Math.round(16 * scaleValue) },
  });
  const scorerName = view.scorerId ? nameOf(ctx, view.scorerId) : null;
  const headline = scorerName
    ? `${scorerName} scores for ${names[teamIndex] || 'their team'}.`
    : 'Own goal. It counts.';
  r.text(headline, CENTER_X, 296 + size * 0.72, {
    font: 'display',
    size: 42,
    weight: 700,
    align: 'center',
    baseline: 'middle',
    color: teamColor(teamIndex),
    alpha,
    outline: { color: palette.ink, width: 8 },
  });
  if (view.assistId && view.assistId !== view.scorerId) {
    r.text(`Assist: ${nameOf(ctx, view.assistId)}`, CENTER_X, 296 + size * 0.72 + 52, {
      size: 30,
      weight: 800,
      align: 'center',
      baseline: 'middle',
      color: palette.text,
      alpha,
      outline: { color: palette.ink, width: 5 },
    });
  }
}

/**
 * Draw the finale reveal over the settled pitch: full-time banner,
 * score count-up, then the winner reveal with the man of the match
 * in a spotlight and confetti. Called in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawFinaleOverlay(r, view, ctx) {
  if (!r || !view || view.phase !== 'finale') {
    prevFinaleTime = -1;
    lastCountTick = -1;
    return;
  }
  const t = view.phaseTime || 0;
  updateFinaleSounds(view);
  const names = teamNamesOf(ctx);
  const teamIds = ((ctx && ctx.teams) || []).map((team) => team.id);
  const score = view.score || {};
  const scoreOf = (index) => score[teamIds[index] || `t${index}`] || 0;

  if (t < 1.05) {
    drawFinaleBanner(r, {
      text: 'Full time!',
      elapsed: t,
      duration: 1,
      y: 205,
      size: 118,
    });
  }

  if (t >= COUNTUP_START && t < 2.7) {
    const alpha = t > 2.3 ? clamp((2.7 - t) / 0.4, 0, 1) : 1;
    for (let index = 0; index < 2; index += 1) {
      drawCountUp(r, {
        from: 0,
        to: scoreOf(index),
        x: CENTER_X + (index === 0 ? -190 : 190),
        y: 380,
        elapsed: t - COUNTUP_START,
        duration: COUNTUP_DURATION,
        size: 120,
        color: teamColor(index),
        label: names[index],
        alpha,
      });
    }
  }

  if (t < FINALE_REVEAL_SECONDS) {
    return;
  }
  const local = t - FINALE_REVEAL_SECONDS;
  const motm = manOfMatch(view);
  const motmInfo = motm ? infoOf(ctx, motm.id) : null;
  if (motm) {
    const spot = screenPoint(r, motm.x, motm.y - 10);
    drawSpotlight(r, {
      x: spot.x,
      y: spot.y,
      radius: 198,
      elapsed: local,
    });
  }
  const winnerIndex = view.winnerTeam ? teamIndexOf(view.winnerTeam) : null;
  const confettiColors = winnerIndex === null
    ? [teamColor(0), teamColor(1), palette.accent, palette.text]
    : [teamColor(winnerIndex), palette.accent, palette.text, palette.success];
  drawConfetti(r, {
    elapsed: local,
    seed: 11,
    count: 90,
    colors: confettiColors,
  });

  if (winnerIndex !== null) {
    drawWinnerBanner(r, {
      player: motmInfo,
      name: names[winnerIndex],
      color: teamColor(winnerIndex),
      mode: 'teams',
      x: CENTER_X,
      y: 238,
      elapsed: local,
    });
  } else if (r.shape && r.text) {
    r.shape.roundRect(CENTER_X - 330, 173, 660, 130, 24, {
      fill: palette.surface2, outline: null, width: 0, alpha: 0.97,
    });
    r.text("It's a draw.", CENTER_X, 238, {
      font: 'display',
      size: 62,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: palette.text,
    });
  }

  if (motm) {
    const label = screenPoint(r, motm.x, motm.y + 76);
    const rightEdge = r.view && Number.isFinite(r.view.w)
      ? r.view.x + r.view.w - 240
      : 1680;
    const labelX = clamp(label.x, 240, rightEdge);
    r.text(`${nameOf(ctx, motm.id)} · Man of the match`, labelX, label.y, {
      size: 26,
      weight: 800,
      align: 'center',
      baseline: 'middle',
      color: palette.accent,
      outline: { color: palette.ink, width: 5 },
    });
  }
}

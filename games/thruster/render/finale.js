// The finale overlay: banner, spotlight on the looping winner ship,
// seeded fireworks in its colour, a distance count-up on timeout, the
// winner banner and confetti, all timed off the simulation finale
// clock so every machine draws the same celebration.

import { alpha, colorFor, palette, teamColor } from '../../../src/gfx/palette.js';
import { createRng } from '../../../src/engine/rng.js';
import { sfx } from '../../../src/audio/sfx.js';
import {
  drawConfetti, drawCountUp, drawFinaleBanner, drawSpotlight, drawWinnerBanner,
} from '../../../src/gfx/finale.js';
import { fx } from './state.js';

const SCREEN_W = 1920;
const SCREEN_H = 1080;
const BANNER_SECONDS = 1.0;
const WINNER_AT = 1.6;
const JINGLE_AT = 1.9;

/**
 * The visible logical rectangle (`r.view`), falling back to the safe area.
 * @param {object} r - The renderer drawing kit.
 * @returns {{x: number, y: number, w: number, h: number}} The visible rectangle.
 */
function visibleRect(r) {
  if (r && r.view && Number.isFinite(r.view.x) && Number.isFinite(r.view.y)
    && Number.isFinite(r.view.w) && Number.isFinite(r.view.h)) {
    return r.view;
  }
  return { x: 0, y: 0, w: SCREEN_W, h: SCREEN_H };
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
 * Resolve the winner's display name, colour and player info.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @returns {{name: string, color: string, player: ?object, isMine: boolean}} The winner.
 */
function winnerOf(view, ctx) {
  const players = (ctx && ctx.players) || [];
  const info = players.find((player) => player.id === view.winnerId) || null;
  const mode = (ctx && ctx.mode) || 'ffa';
  let name = info ? (info.name || info.id) : 'Winner';
  let color = info ? colorFor(info, mode) : palette.accent;
  let isMine = Boolean(ctx && ctx.myId && info && info.id === ctx.myId);
  if (mode === 'teams' && info) {
    const myInfo = players.find((player) => player.id === ctx.myId) || null;
    isMine = Boolean(myInfo && info.team !== null && info.team === myInfo.team);
    const team = ((ctx && ctx.teams) || []).find((entry) => entry.id === info.team);
    if (team) {
      name = team.name || team.id;
      color = teamColor(team.colorIndex) || color;
    }
  }
  return { name, color, player: info, isMine };
}

/**
 * Draw one deterministic firework burst at a screen point.
 * @param {object} r - The renderer drawing kit.
 * @param {number} x - Centre x.
 * @param {number} y - Centre y.
 * @param {number} age - Seconds since the burst (0..0.9).
 * @param {string} color - The burst colour.
 * @returns {void}
 */
function drawFirework(r, x, y, age, color) {
  if (age < 0 || age > 0.9) {
    return;
  }
  const progress = age / 0.9;
  const alphaValue = Math.max(0, 1 - progress);
  const radius = 30 + progress * 210;
  const points = [];
  const spikes = 10;
  for (let index = 0; index < spikes * 2; index += 1) {
    const angle = (index / (spikes * 2)) * Math.PI * 2;
    const reach = index % 2 === 0 ? radius : radius * 0.45;
    points.push({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach });
  }
  r.shape.polygon(points, {
    fill: alpha(color, alphaValue * 0.85), outline: null, width: 0,
  });
  r.shape.circle(x, y, 10 + progress * 16, {
    fill: alpha(palette.text, alphaValue * 0.9), outline: null, width: 0,
  });
}

/**
 * Draw the three celebration fireworks around the loop ship.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The snapshot.
 * @param {number} t - Finale elapsed seconds.
 * @param {string} color - The winner colour.
 * @param {?object} loopShip - The looping ship entity, or null.
 * @param {object} rect - The visible rectangle.
 * @returns {void}
 */
function drawFireworks(r, view, t, color, loopShip, rect) {
  const camX = typeof view.camX === 'number' ? view.camX : 0;
  const centerX = loopShip ? loopShip.x - camX : rect.x + rect.w / 2;
  const centerY = loopShip ? loopShip.y : rect.y + rect.h * 0.4;
  const colors = [color, palette.accent, palette.text];
  for (let index = 0; index < 3; index += 1) {
    const startedAt = 0.85 + index * 0.7;
    const age = t - startedAt;
    if (age < 0 || age > 0.9) {
      continue;
    }
    const rng = createRng((view.seed || 7) + index * 977);
    const offsetX = rng.range(-340, 340);
    const offsetY = rng.range(-190, 150);
    const fireX = Math.max(rect.x + 160, Math.min(rect.x + rect.w - 160, centerX + offsetX));
    const fireY = Math.max(rect.y + 140, Math.min(rect.y + rect.h - 220, centerY + offsetY));
    drawFirework(r, fireX, fireY, age, colors[index % colors.length]);
  }
}

/**
 * Fire finale sound cues crossed since the previous finale frame:
 * drumroll at the banner, a reveal hit as the winner lands, then the
 * win or lose jingle for the local player.
 * @param {number} t - Finale elapsed seconds.
 * @param {boolean} winnerIsMine - True when the local side won.
 * @returns {void}
 */
function finaleCues(t, winnerIsMine) {
  const crossed = (moment) => fx.prevFinaleT < moment && t >= moment;
  if (crossed(0.05)) {
    playCue('drumroll', { volume: 0.85 });
  }
  if (crossed(WINNER_AT)) {
    playCue('revealHit', { volume: 0.9 });
  }
  if (crossed(JINGLE_AT)) {
    playCue(winnerIsMine ? 'win' : 'lose', { volume: winnerIsMine ? 0.9 : 0.5 });
  }
}

/**
 * Draw the whole finale overlay in screen space.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function drawFinaleOverlay(r, view, ctx) {
  const t = typeof view.finaleTime === 'number' ? view.finaleTime : 0;
  const rect = visibleRect(r);
  const centerX = rect.x + rect.w / 2;
  const winner = winnerOf(view, ctx);
  const ships = view.ships || [];
  const loopShip = ships.find((ship) => ship.id === view.loopId) || null;
  if (fx.prevFinaleT < 0.05) {
    fx.finaleDist = Math.round((view.dist || 0));
  }

  finaleCues(t, winner.isMine);

  drawFinaleBanner(r, {
    variant: view.endReason === 'time' ? 'time' : view.endReason === 'out' ? 'knockout' : 'finish',
    x: centerX,
    y: rect.y + 190,
    elapsed: t,
    duration: BANNER_SECONDS,
  });

  if (loopShip && t > 0.3) {
    const camX = typeof view.camX === 'number' ? view.camX : 0;
    drawSpotlight(r, {
      x: loopShip.x - camX,
      y: loopShip.y,
      radius: 330,
      elapsed: t - 0.3,
    });
  }

  drawFireworks(r, view, t, winner.color, loopShip, rect);

  if (view.endReason === 'time' && t > 0.9 && t < 2.6) {
    drawCountUp(r, {
      from: 0,
      to: fx.finaleDist,
      x: centerX,
      y: rect.y + 330,
      elapsed: t - 0.9,
      duration: 1.2,
      size: 76,
      label: 'Distance flown',
      suffix: ' m',
      color: palette.accent,
    });
  }

  if (t >= WINNER_AT) {
    drawConfetti(r, {
      elapsed: t - WINNER_AT,
      seed: (view.seed || 7) + 31,
      count: 80,
      colors: [winner.color, palette.accent, palette.text, palette.success],
      area: rect,
    });
    drawWinnerBanner(r, {
      player: winner.player,
      name: winner.name,
      color: winner.color,
      mode: (ctx && ctx.mode) || 'ffa',
      x: centerX,
      y: rect.y + rect.h - 190,
      elapsed: t - WINNER_AT,
    });
  }
  fx.prevFinaleT = t;
}

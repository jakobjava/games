// Presentation for Bean Football: striped pitch with bulging nets,
// props, avatars, trailing ball, charge arc, local aim line, the
// score HUD, the goal celebration and the finale reveal (the last
// two live in celebration.js).

import {
  alpha, colorFor, palette, teamColor,
} from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { CENTER_X } from './pitch.js';
import { drawPitch } from './pitch-render.js';
import { pointCameraAtPitch } from './pitch-camera.js';
import { PLAYER_R } from './movement.js';
import { BALL_R } from './ball.js';
import { noteLocalPosition } from './effects.js';
import {
  FINALE_REVEAL_SECONDS, drawFinaleOverlay, drawGoalCelebration, manOfMatch,
  resetFinaleSounds,
} from './celebration.js';
import { cheerAt, drawCornerFlags, drawStadium } from './stadium.js';
import { beginGoalSlowMo, rememberView, slowMoView } from './slowmo.js';

let ballTrail = [];
let lastBallTrailPoint = null;
let lastRenderPhase = null;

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
 * The avatar expression for this frame.
 * @param {object} player - The view player.
 * @param {?object} info - The player info.
 * @param {object} view - The snapshot.
 * @returns {string} An avatar expression name.
 */
function expressionFor(player, info, view) {
  if (view.phase === 'finale' || view.phase === 'over') {
    if (view.winnerTeam && info && info.team === view.winnerTeam) {
      return 'happy';
    }
    return view.winnerTeam ? 'hurt' : 'determined';
  }
  if (view.phase === 'goal' && info && view.goalTeam && info.team === view.goalTeam) {
    return 'happy';
  }
  if (player.stun > 0) {
    return 'dizzy';
  }
  if (player.charging) {
    return 'determined';
  }
  return 'normal';
}

/**
 * Format seconds as m:ss.
 * @param {number} seconds - Seconds left.
 * @returns {string} The clock text.
 */
function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/**
 * Draw the charging arc in front of a charging player.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The view player.
 * @returns {void}
 */
function drawChargeArc(r, player, time) {
  const ctx2d = r.ctx;
  if (!ctx2d || typeof ctx2d.save !== 'function' || typeof ctx2d.arc !== 'function') {
    return;
  }
  const charge = clamp(player.charge || 0, 0, 1);
  const full = charge >= 1;
  const pulse = full ? Math.sin((time || 0) * 12) * 3 : 0;
  ctx2d.save();
  ctx2d.beginPath();
  ctx2d.arc(player.x, player.y, 52 + charge * 34 + pulse,
    (player.facing || 0) - 0.85, (player.facing || 0) + 0.85);
  ctx2d.strokeStyle = full ? palette.danger : palette.accent;
  ctx2d.lineWidth = full ? 8 : 6;
  ctx2d.lineCap = 'round';
  ctx2d.stroke();
  ctx2d.restore();
}

/**
 * Draw the local player's short dotted aim line.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The local view player.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawAimLine(r, player, ctx) {
  const ctx2d = r.ctx;
  const input = ctx && ctx.input ? ctx.input : null;
  if (!input || !input.aim || !ctx2d || typeof ctx2d.save !== 'function') {
    return;
  }
  const dx = input.aim.x - player.x;
  const dy = input.aim.y - player.y;
  const length = Math.hypot(dx, dy);
  if (length < 4) {
    return;
  }
  ctx2d.save();
  if (typeof ctx2d.setLineDash === 'function') {
    ctx2d.setLineDash([2, 14]);
  }
  const reach = 110 + clamp(player.charge || 0, 0, 1) * 70;
  ctx2d.beginPath();
  ctx2d.moveTo(player.x, player.y);
  ctx2d.lineTo(player.x + (dx / length) * reach, player.y + (dy / length) * reach);
  ctx2d.strokeStyle = palette.accent;
  ctx2d.lineWidth = 5;
  ctx2d.lineCap = 'round';
  ctx2d.stroke();
  ctx2d.restore();
}

/**
 * Update and draw the ball's short speed trail at high speed.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The view ball entity.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawBallTrail(r, ball, time) {
  if (!ball) {
    return;
  }
  if (lastBallTrailPoint
    && Math.hypot(ball.x - lastBallTrailPoint.x, ball.y - lastBallTrailPoint.y) > 180) {
    ballTrail = [];
  }
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
  const last = ballTrail[ballTrail.length - 1];
  if (speed > 420 && (!last
    || Math.hypot(ball.x - last.x, ball.y - last.y) > 16
    || time - last.at > 0.05)) {
    ballTrail.push({ x: ball.x, y: ball.y, at: time });
    if (ballTrail.length > 12) {
      ballTrail.shift();
    }
  }
  ballTrail = ballTrail.filter((point) => time - point.at < 0.28 && time >= point.at);
  lastBallTrailPoint = { x: ball.x, y: ball.y };
  for (const point of ballTrail) {
    const age = clamp((time - point.at) / 0.28, 0, 1);
    r.shape.circle(point.x, point.y, BALL_R * (0.85 - age * 0.45), {
      fill: alpha(palette.text, 0.22 * (1 - age)),
      outline: null,
      width: 0,
    });
  }
}

/**
 * Draw the ball: shadow, white body and ink pentagons that roll.
 * @param {object} r - The renderer drawing kit.
 * @param {object} ball - The view ball entity.
 * @returns {void}
 */
function drawBall(r, ball) {
  if (!ball) {
    return;
  }
  if (typeof r.shadow === 'function') {
    r.shadow(ball.x, ball.y + 8, BALL_R * 1.15);
  }
  r.shape.circle(ball.x, ball.y, BALL_R, {
    fill: palette.text, outline: palette.ink, width: 4,
  });
  const angle = ball.angle || 0;
  for (const offset of [0, 2.1, 4.2]) {
    const patchX = ball.x + Math.cos(angle + offset) * 14;
    const patchY = ball.y + Math.sin(angle + offset) * 14;
    r.shape.circle(patchX, patchY, 6, {
      fill: palette.ink, outline: null, width: 0,
    });
  }
  const pentagon = [];
  for (let index = 0; index < 5; index += 1) {
    const pointAngle = angle - Math.PI / 2 + (index * Math.PI * 2) / 5;
    pentagon.push({
      x: ball.x + Math.cos(pointAngle) * 8,
      y: ball.y + Math.sin(pointAngle) * 8,
    });
  }
  r.shape.polygon(pentagon, {
    fill: palette.ink, outline: null, width: 0,
  });
}

/**
 * Draw the score, timer and phase banner (the whole HUD).
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function drawHud(r, view, ctx) {
  if (view.phase === 'finale') {
    return;
  }
  const teams = (ctx && ctx.teams) || [];
  const teamIds = teams.map((team) => team.id);
  while (teamIds.length < 2) {
    teamIds.push(teamIds.length === 0 ? 't0' : 't1');
  }
  const score = view.score || {};
  const names = [
    (teams[0] && teams[0].name) || 'Team 1',
    (teams[1] && teams[1].name) || 'Team 2',
  ];
  const pillW = 600;
  const pillX = CENTER_X - pillW / 2;
  r.shape.roundRect(pillX, 10, pillW, 64, 20, {
    fill: alpha(palette.ink, 0.85), outline: null, width: 0,
  });
  r.shape.circle(CENTER_X - 238, 42, 7, {
    fill: teamColor(0), outline: null, width: 0,
  });
  r.text(names[0], CENTER_X - 222, 43, {
    size: 24, weight: 800, align: 'left', baseline: 'middle',
    color: teamColor(0), maxWidth: 120,
  });
  r.text(`${score[teamIds[0]] || 0}`, CENTER_X - 26, 44, {
    font: 'display', size: 50, weight: 700, align: 'right',
    baseline: 'middle', color: palette.text,
  });
  r.text('-', CENTER_X, 42, {
    font: 'display', size: 40, weight: 700, align: 'center',
    baseline: 'middle', color: palette.textMuted,
  });
  r.text(`${score[teamIds[1]] || 0}`, CENTER_X + 26, 44, {
    font: 'display', size: 50, weight: 700, align: 'left',
    baseline: 'middle', color: palette.text,
  });
  r.text(names[1], CENTER_X + 222, 43, {
    size: 24, weight: 800, align: 'right', baseline: 'middle',
    color: teamColor(1), maxWidth: 120,
  });
  r.shape.circle(CENTER_X + 238, 42, 7, {
    fill: teamColor(1), outline: null, width: 0,
  });

  let timerText = formatClock(view.timeLeft);
  if (view.phase === 'settle' || view.phase === 'finale' || view.phase === 'over') {
    timerText = 'Full time';
  } else if (view.golden) {
    timerText = 'Golden goal';
  }
  r.shape.roundRect(CENTER_X - 96, 78, 192, 36, 18, {
    fill: alpha(palette.ink, 0.85), outline: null, width: 0,
  });
  r.text(timerText, CENTER_X, 97, {
    size: 24, weight: 800, align: 'center', baseline: 'middle',
    color: view.golden ? palette.accent : palette.text,
  });

}

/**
 * Draw one frame: background, pitch, ball, players and the HUD.
 * Player shadows and the "you" ground ring go under the avatars; the
 * chevron is queued with afterEffects so bursts never cover it.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderFootball(r, view, ctx) {
  if (!r || !view) {
    return;
  }
  const context = ctx || {};
  const time = typeof context.time === 'number' ? context.time : 0;
  rememberView(view, time);
  if (view.phase === 'goal' && lastRenderPhase !== 'goal') {
    beginGoalSlowMo(time);
    cheerAt(time);
  }
  lastRenderPhase = view.phase;
  const displayView = slowMoView(view, time);
  const geom = pointCameraAtPitch(r, view, context);
  drawStadium(r, view, time);
  drawPitch(r, displayView, time);
  drawCornerFlags(r, time, geom);

  const players = (displayView.players || []).slice().sort((a, b) => a.y - b.y);
  const localEntry = players.find((entry) => entry.id === context.myId) || null;

  const ball = Array.isArray(displayView.ball) ? displayView.ball[0] : displayView.ball;
  drawBallTrail(r, ball, time);
  drawBall(r, ball);
  if (localEntry) {
    noteLocalPosition(localEntry.x, localEntry.y);
  }

  let carrier = null;
  if (ball && view.phase === 'play') {
    let carrierDist = 100;
    for (const player of players) {
      const dist = Math.hypot(player.x - ball.x, player.y - ball.y);
      if (dist < carrierDist) {
        carrierDist = dist;
        carrier = player;
      }
    }
  }
  const motm = view.phase === 'finale' ? manOfMatch(view) : null;

  for (const player of players) {
    const info = infoOf(context, player.id)
      || { id: player.id, slot: 0, team: null };
    const feetY = player.y + PLAYER_R + 2;
    if (typeof r.shadow === 'function') {
      r.shadow(player.x, feetY + 6, 38);
    }
    if (carrier && player.id === carrier.id) {
      r.shape.circle(player.x, feetY + 2, 42, {
        fill: null,
        outline: alpha(colorFor(info, context.mode || 'teams'), 0.85),
        width: 4,
      });
    }
    if (player.id === context.myId && typeof r.youMarker === 'function') {
      if (typeof r.youMarker.ground === 'function') {
        r.youMarker.ground(player.x, feetY, { time });
      } else {
        r.youMarker(player.x, feetY, { time });
      }
    }
  }

  for (const player of players) {
    const info = infoOf(context, player.id)
      || { id: player.id, slot: 0, team: null };
    const feetY = player.y + PLAYER_R + 2;
    const slotPhase = (info.slot || 0) * 1.37;
    const speed = Math.hypot(player.vx || 0, player.vy || 0);
    let hop = 0;
    if (view.phase === 'goal' && info.team && info.team === view.goalTeam) {
      const amount = player.id === view.scorerId ? 15 : 8;
      hop = Math.abs(Math.sin(time * 7 + slotPhase)) * amount;
    } else if (view.phase === 'finale' && (view.phaseTime || 0) >= FINALE_REVEAL_SECONDS
      && view.winnerTeam && info.team === view.winnerTeam) {
      hop = Math.abs(Math.sin(time * 6 + slotPhase)) * 11;
    }
    const bob = view.phase === 'play' && speed > 50
      ? Math.abs(Math.sin(time * 11 + slotPhase)) * 2.5
      : 0;
    let squash = speed > 40 ? Math.sin(time * 11 + slotPhase) * 0.06 : 0;
    if (player.dash > 0) {
      squash = -0.32;
    } else if (player.charging) {
      squash = 0.12;
    }
    const isMotm = motm && player.id === motm.id
      && (view.phaseTime || 0) >= FINALE_REVEAL_SECONDS;
    if (player.charging) {
      drawChargeArc(r, player, time);
    }
    r.avatar(player.x, feetY - hop - bob, {
      player: { slot: info.slot, team: info.team },
      mode: context.mode || 'teams',
      facing: player.facing,
      expression: expressionFor(player, info, view),
      scale: isMotm ? 1.28 : 1.06,
      squash,
      time: time + slotPhase,
      highlight: player.id === context.myId ? 'accent' : undefined,
    });
  }

  if (localEntry && view.phase === 'play') {
    drawAimLine(r, localEntry, context);
  }
  if (localEntry && typeof r.youMarker === 'function') {
    const drawTop = () => {
      const feetY = localEntry.y + PLAYER_R + 2;
      if (typeof r.youMarker.top === 'function') {
        r.youMarker.top(localEntry.x, feetY, { scale: 1.06, time });
      }
    };
    if (typeof r.afterEffects === 'function') {
      r.afterEffects(drawTop);
    } else {
      drawTop();
    }
  }

  const drawOverlays = () => {
    drawHud(r, view, context);
    if (view.phase === 'goal') {
      drawGoalCelebration(r, view, context);
    } else if (view.phase === 'finale') {
      drawFinaleOverlay(r, view, context);
    }
  };
  if (typeof r.screenSpace === 'function') {
    r.screenSpace(drawOverlays);
  } else {
    drawOverlays();
  }
  if (view.phase !== 'finale') {
    resetFinaleSounds();
  }
}

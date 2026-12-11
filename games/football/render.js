// Placeholder presentation for Bean Football (part A): striped pitch,
// props, avatars, ball, charge arc, local aim line and the score HUD.
// Part B replaces this with the full celebration, sounds and finale.

import {
  alpha, palette, shade, teamColor, tint,
} from '../../src/gfx/palette.js';
import { clamp } from '../../src/engine/math.js';
import { createProps, propsView, applyPropsView } from '../../src/props/index.js';
import { drawProps } from '../../src/gfx/props/index.js';
import {
  CENTER_X, CENTER_Y, GOAL_BOTTOM, GOAL_DEPTH, GOAL_TOP, PITCH_BOTTOM,
  PITCH_LEFT, PITCH_RIGHT, PITCH_TOP, POSTS, POST_RADIUS, CORNER_RADIUS,
  buildPitch,
} from './pitch.js';
import { PLAYER_R } from './movement.js';
import { BALL_R } from './ball.js';

let cachedPitchId = null;
let cachedFullProps = null;

/**
 * Full static props for a pitch id, rebuilt when the pitch changes.
 * @param {string} pitchId - The pitch id from the view.
 * @returns {Array<object>} Full prop view objects.
 */
function fullPropsFor(pitchId) {
  if (cachedPitchId !== pitchId || !cachedFullProps) {
    cachedPitchId = pitchId;
    cachedFullProps = propsView(
      createProps(buildPitch(pitchId).propDefs, { dimension: '2d' }),
      { full: true },
    );
  }
  return cachedFullProps;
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
    return view.winnerTeam ? 'sad' : 'determined';
  }
  if (view.phase === 'goal' && view.scorerId === player.id) {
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
 * Draw the pitch: stripes, lines, props, nets and posts.
 * @param {object} r - The renderer drawing kit.
 * @param {object} view - The interpolated snapshot.
 * @param {number} time - The render time in seconds.
 * @returns {void}
 */
function drawPitch(r, view, time) {
  const base = view.pitch === 'ice' ? shade(palette.ice, 0.12) : palette.grass;
  const ctx2d = r.ctx;
  let clipped = false;
  if (ctx2d && typeof ctx2d.save === 'function'
    && typeof ctx2d.beginPath === 'function'
    && typeof ctx2d.roundRect === 'function'
    && typeof ctx2d.clip === 'function') {
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.roundRect(PITCH_LEFT, PITCH_TOP, PITCH_RIGHT - PITCH_LEFT,
      PITCH_BOTTOM - PITCH_TOP, CORNER_RADIUS);
    ctx2d.clip();
    clipped = true;
  }
  const bands = 10;
  const bandW = (PITCH_RIGHT - PITCH_LEFT) / bands;
  for (let index = 0; index < bands; index += 1) {
    r.shape.rect(PITCH_LEFT + index * bandW, PITCH_TOP, bandW + 1,
      PITCH_BOTTOM - PITCH_TOP, {
        fill: index % 2 === 0 ? tint(base, 0.05) : shade(base, 0.05),
        outline: null,
        width: 0,
      });
  }
  if (clipped) {
    ctx2d.restore();
  }

  const props = applyPropsView(fullPropsFor(view.pitch), view.props || []);
  drawProps(r, props, { time });

  const line = { fill: null, outline: palette.text, width: 5 };
  r.shape.roundRect(PITCH_LEFT, PITCH_TOP, PITCH_RIGHT - PITCH_LEFT,
    PITCH_BOTTOM - PITCH_TOP, CORNER_RADIUS, line);
  r.shape.line([
    { x: CENTER_X, y: PITCH_TOP },
    { x: CENTER_X, y: PITCH_BOTTOM },
  ], line);
  r.shape.circle(CENTER_X, CENTER_Y, 110, line);
  r.shape.circle(CENTER_X, CENTER_Y, 7, {
    fill: palette.text, outline: null, width: 0,
  });
  r.shape.rect(PITCH_LEFT, CENTER_Y - 210, 220, 420, line);
  r.shape.rect(PITCH_RIGHT - 220, CENTER_Y - 210, 220, 420, line);

  for (const side of ['left', 'right']) {
    const isLeft = side === 'left';
    const goalX = isLeft ? PITCH_LEFT : PITCH_RIGHT;
    const netX = isLeft ? goalX - GOAL_DEPTH : goalX;
    const frameColor = teamColor(isLeft ? 0 : 1);
    r.shape.rect(netX, GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP, {
      fill: alpha(palette.text, 0.16),
      outline: frameColor,
      width: 5,
    });
  }
  for (const post of POSTS) {
    r.shape.circle(post.x, post.y, POST_RADIUS, {
      fill: palette.text, outline: palette.ink, width: 3,
    });
  }
}

/**
 * Draw the charging arc in front of a charging player.
 * @param {object} r - The renderer drawing kit.
 * @param {object} player - The view player.
 * @returns {void}
 */
function drawChargeArc(r, player) {
  const ctx2d = r.ctx;
  if (!ctx2d || typeof ctx2d.save !== 'function' || typeof ctx2d.arc !== 'function') {
    return;
  }
  const charge = clamp(player.charge || 0, 0, 1);
  ctx2d.save();
  ctx2d.beginPath();
  ctx2d.arc(player.x, player.y, 52 + charge * 34,
    (player.facing || 0) - 0.85, (player.facing || 0) + 0.85);
  ctx2d.strokeStyle = palette.accent;
  ctx2d.lineWidth = 6;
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
  ctx2d.beginPath();
  ctx2d.moveTo(player.x, player.y);
  ctx2d.lineTo(player.x + (dx / length) * 120, player.y + (dy / length) * 120);
  ctx2d.strokeStyle = palette.accent;
  ctx2d.lineWidth = 5;
  ctx2d.lineCap = 'round';
  ctx2d.stroke();
  ctx2d.restore();
}

/**
 * Draw the ball: shadow, white body and ink patches that roll.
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
    const patchX = ball.x + Math.cos(angle + offset) * 13;
    const patchY = ball.y + Math.sin(angle + offset) * 13;
    r.shape.circle(patchX, patchY, 5, {
      fill: palette.ink, outline: null, width: 0,
    });
  }
  r.shape.circle(ball.x, ball.y, 6, {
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
  r.text(names[0], CENTER_X - 170, 52, {
    size: 28, weight: 800, align: 'right', baseline: 'middle',
    color: teamColor(0),
  });
  r.text(names[1], CENTER_X + 170, 52, {
    size: 28, weight: 800, align: 'left', baseline: 'middle',
    color: teamColor(1),
  });
  r.text(`${score[teamIds[0]] || 0} - ${score[teamIds[1]] || 0}`,
    CENTER_X, 76, {
      font: 'display', size: 72, weight: 700, align: 'center',
      baseline: 'middle', color: palette.text,
      outline: { color: palette.ink, width: 12 },
    });

  let timerText = formatClock(view.timeLeft);
  if (view.phase === 'settle' || view.phase === 'finale' || view.phase === 'over') {
    timerText = 'Full time';
  } else if (view.golden) {
    timerText = 'Golden goal';
  }
  r.text(timerText, CENTER_X, 132, {
    size: 30, weight: 800, align: 'center', baseline: 'middle',
    color: view.golden ? palette.accent : palette.textMuted,
  });

  if (view.phase === 'goal') {
    r.text('Goal!', CENTER_X, 300, {
      font: 'display', size: 110, weight: 700, align: 'center',
      baseline: 'middle', color: palette.accent,
      outline: { color: palette.ink, width: 16 },
    });
  } else if (view.phase === 'finale' || view.phase === 'over') {
    r.text('Full time', CENTER_X, 300, {
      font: 'display', size: 96, weight: 700, align: 'center',
      baseline: 'middle', color: palette.text,
      outline: { color: palette.ink, width: 14 },
    });
  }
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
  r.shape.rect(0, 0, 1920, 1080, { fill: palette.night, outline: null, width: 0 });
  drawPitch(r, view, time);

  const players = (view.players || []).slice().sort((a, b) => a.y - b.y);
  const localEntry = players.find((entry) => entry.id === context.myId) || null;

  const ball = Array.isArray(view.ball) ? view.ball[0] : view.ball;
  drawBall(r, ball);

  for (const player of players) {
    const info = infoOf(context, player.id)
      || { id: player.id, slot: 0, team: null };
    const feetY = player.y + PLAYER_R + 2;
    if (typeof r.shadow === 'function') {
      r.shadow(player.x, feetY + 6, 38);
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
    if (player.charging) {
      drawChargeArc(r, player);
    }
    r.avatar(player.x, feetY, {
      player: { slot: info.slot, team: info.team },
      mode: context.mode || 'teams',
      facing: player.facing,
      expression: expressionFor(player, info, view),
      scale: 1.06,
      time: time + (info.slot || 0) * 0.7,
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

  if (typeof r.screenSpace === 'function') {
    r.screenSpace(() => drawHud(r, view, context));
  } else {
    drawHud(r, view, context);
  }
}

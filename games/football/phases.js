// Match phases for Bean Football: goals and kickoff resets, the
// whistle settle (a ball in flight still counts), golden-goal
// overtime, and the closing finale. The match clock runs during
// play, goal celebrations and kickoffs; it stops for the settle.

import { clampToPitch } from './pitch.js';
import { resetBall } from './ball.js';
import { PLAYER_R } from './movement.js';
import { playerName, teamName } from './results.js';

export const ROUND_SECONDS = 180;
export const OVERTIME_SECONDS = 60;
export const GOAL_CELEBRATION_SECONDS = 1.2;
export const KICKOFF_SECONDS = 0.8;
export const SETTLE_SECONDS = 2;
export const FINALE_SECONDS = 4;

/**
 * Cancel every pending charge (whistle, tackle, phase change).
 * @param {object} state - The game state.
 * @returns {void}
 */
export function cancelCharges(state) {
  for (const player of state.players) {
    player.charging = false;
    player.chargeTime = 0;
    player.pendingShotCharge = null;
  }
}

/**
 * Let players slide to a stop (used outside open play).
 * @param {object} state - The game state.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
export function dampPlayers(state, dt) {
  const decay = Math.exp(-6 * dt);
  for (const player of state.players) {
    player.vx *= decay;
    player.vy *= decay;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    if (Math.hypot(player.vx, player.vy) < 4) {
      player.vx = 0;
      player.vy = 0;
    }
    clampToPitch(player, PLAYER_R, state.pitchGeom);
  }
}

/**
 * Reset every player to its kickoff formation spot and the ball to
 * the centre spot. Enters the short kickoff freeze.
 * @param {object} state - The game state.
 * @returns {void}
 */
export function resetKickoff(state) {
  for (const player of state.players) {
    player.x = player.homeX;
    player.y = player.homeY;
    player.vx = 0;
    player.vy = 0;
    player.facing = player.attackDir > 0 ? 0 : Math.PI;
    player.dashDx = Math.cos(player.facing);
    player.dashDy = Math.sin(player.facing);
    player.stunTime = 0;
    player.dashTime = 0;
    player.dashCooldown = 0;
    player.dashActive = false;
    player.dashEnded = false;
    player.dashHitDone = false;
    player.kickCd = 0;
    player.touchCd = 0;
    player.charging = false;
    player.chargeTime = 0;
    player.pendingShotCharge = null;
  }
  resetBall(state.ball);
  state.phase = 'kickoff';
  state.phaseTime = 0;
}

/**
 * The leading team id, or null when the score is level.
 * @param {object} state - The game state.
 * @returns {?string} The winning team id.
 */
export function leadingTeam(state) {
  let best = null;
  let bestScore = -Infinity;
  let tied = false;
  for (const teamId of state.teamIds) {
    const score = state.score[teamId] || 0;
    if (score > bestScore) {
      bestScore = score;
      best = teamId;
      tied = false;
    } else if (score === bestScore) {
      tied = true;
    }
  }
  return tied ? null : best;
}

/**
 * Enter the finale reveal: inputs stop mattering, the world settles,
 * and after FINALE_SECONDS the round is over.
 * @param {object} state - The game state.
 * @param {string} reason - 'time', 'golden' or 'golden-goal'.
 * @returns {void}
 */
export function startFinale(state, reason) {
  cancelCharges(state);
  state.phase = 'finale';
  state.phaseTime = 0;
  state.finaleReason = reason;
  state.winnerTeam = leadingTeam(state);
}

/**
 * Register a goal: update the score, credit scorer and assist,
 * announce it, and route play onward (kickoff after a normal goal,
 * the finale after a golden goal, stay in the settle after a
 * settle goal).
 * @param {object} state - The game state.
 * @param {string} side - 'left' or 'right': the goal that was breached.
 * @param {object} ctx - The simulation context.
 * @returns {object} The goal record just scored.
 */
export function registerGoal(state, side, ctx) {
  const scoringTeam = side === 'left' ? state.teamIds[1] : state.teamIds[0];
  const ball = state.ball;

  let scorerId = null;
  if (ball.lastTouchTeam === scoringTeam) {
    scorerId = ball.lastTouchId;
  } else if (ball.lastKickTeam === scoringTeam && ball.lastKickKind === 'shot'
    && ctx.time - ball.lastKickAt <= 2) {
    scorerId = ball.lastKickId;
  }
  let assistId = null;
  if (scorerId && ball.pendingAssistId && ball.pendingAssistId !== scorerId) {
    const passer = state.players.find((entry) => entry.id === ball.pendingAssistId);
    if (passer && passer.team === scoringTeam) {
      assistId = passer.id;
    }
  }

  state.score[scoringTeam] = (state.score[scoringTeam] || 0) + 1;
  if (scorerId) {
    const scorer = state.players.find((entry) => entry.id === scorerId);
    if (scorer) scorer.goals = (scorer.goals || 0) + 1;
  }
  if (assistId) {
    const passer = state.players.find((entry) => entry.id === assistId);
    if (passer) passer.assists = (passer.assists || 0) + 1;
  }

  ball.inNet = side;
  const record = {
    teamId: scoringTeam,
    scorerId,
    assistId,
    side,
    at: ctx.time,
  };
  state.lastGoal = record;
  state.goalTeam = scoringTeam;

  const golden = Boolean(state.golden);
  ctx.emit('goal', {
    teamId: scoringTeam,
    scorerId,
    assistId,
    ownGoal: !scorerId,
    goldenGoal: golden,
    x: Math.round(ball.x),
    y: Math.round(ball.y),
  });
  if (golden) {
    ctx.emit('feed', { text: `Golden goal! ${teamName(state, ctx, scoringTeam)} wins.` });
  } else if (scorerId) {
    ctx.emit('feed', {
      text: `${playerName(state, ctx, scorerId)} scores for ${teamName(state, ctx, scoringTeam)}.`,
    });
  } else {
    ctx.emit('feed', {
      text: `Own goal. ${teamName(state, ctx, scoringTeam)} scores.`,
    });
  }

  if (state.phase === 'settle') {
    return record;
  }
  if (golden) {
    startFinale(state, 'golden-goal');
    return record;
  }
  state.phase = 'goal';
  state.phaseTime = 0;
  return record;
}

/**
 * Begin golden-goal overtime after a reset (used when a settle goal
 * levels the match): brief kickoff, then open play with fixtures.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function startGoldenGoal(state, ctx) {
  state.golden = true;
  state.overtimeUsed = true;
  state.overtimeTime = 0;
  ctx.emit('goldenGoalStart', {});
  ctx.emit('feed', { text: 'Golden goal. Next goal wins.' });
}

/**
 * Handle the full-time whistle during play, a goal celebration or a
 * kickoff: a level score goes to golden goal, otherwise the match
 * settles (a ball in flight may still change the score).
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function handleWhistle(state, ctx) {
  cancelCharges(state);
  ctx.emit('whistle', { reason: 'time' });
  ctx.emit('feed', { text: 'Full time.' });
  if (!leadingTeam(state)) {
    if (state.phase === 'play') {
      startGoldenGoal(state, ctx);
    } else {
      resetKickoff(state);
      state.phase = 'kickoff';
      state.phaseTime = 0;
      startGoldenGoal(state, ctx);
    }
    return;
  }
  state.phase = 'settle';
  state.phaseTime = 0;
}

/**
 * Handle golden-goal overtime expiring level: the same settle as the
 * whistle (a ball in flight may still win it), after which a level
 * score stays a draw.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function handleGoldenExpiry(state, ctx) {
  cancelCharges(state);
  ctx.emit('whistle', { reason: 'overtime' });
  ctx.emit('feed', { text: 'Full time.' });
  state.phase = 'settle';
  state.phaseTime = 0;
}

/**
 * End the whistle settle when the ball has had its chance: either
 * 2 seconds passed, or the ball stopped. A level score that was
 * never settled before goes to golden goal; anything else ends.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function updateSettleEnd(state, ctx) {
  if (state.phase !== 'settle') {
    return;
  }
  const ball = state.ball;
  const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
  const done = state.phaseTime >= SETTLE_SECONDS
    || (ball.inNet && state.phaseTime >= 0.5)
    || (state.phaseTime >= 0.35 && speed < 12);
  if (!done) {
    return;
  }
  if (!leadingTeam(state) && !state.overtimeUsed) {
    resetKickoff(state);
    startGoldenGoal(state, ctx);
    return;
  }
  startFinale(state, state.golden ? 'golden' : 'time');
}

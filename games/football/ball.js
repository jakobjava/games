// Ball physics for Bean Football: weighty rolling with drag, spin-free
// bounces off walls and posts, a net that catches goals, dribble touches
// off players' bodies, and the curve (aftertouch) stretch after a shot.
// Everything here is pure simulation code over plain-data state.

import { clamp, wrapAngle } from '../../src/engine/math.js';
import {
  CENTER_X, CENTER_Y, POST_RADIUS, applyRoundedCorners,
  netBoundsForSide, pitchGeomOf,
} from './pitch.js';
import { MAX_SPEED, PLAYER_R } from './movement.js';

export const BALL_R = 24;
export const KICK_RANGE = 132;
export const WALL_RESTITUTION = 0.78;
export const POST_RESTITUTION = 0.82;
export const BALL_DRAG = 0.65;
export const ICE_BALL_DRAG = 0.14;
export const NET_DRAG = 4.5;
export const SHOT_SPEED_MIN = 560;
export const SHOT_SPEED_MAX = 1180;
export const SHOT_CHARGE_SECONDS = 1;
export const SHOT_CHARGE_DELAY = 0.15;
export const PASS_SPEED_MIN = 520;
export const PASS_SPEED_MAX = 820;
export const CURVE_SECONDS = 0.3;
export const CURVE_ACCEL = 1050;

/**
 * Create a fresh ball state at the centre spot.
 * @returns {object} The ball state.
 */
export function createBallState() {
  return {
    id: 'ball',
    x: CENTER_X,
    y: CENTER_Y,
    vx: 0,
    vy: 0,
    r: BALL_R,
    projectile: true,
    angle: 0,
    curveTime: 0,
    curvePower: 0,
    curveBy: null,
    inNet: null,
    lastTouchId: null,
    lastTouchTeam: null,
    lastTouchAt: -100,
    lastKickId: null,
    lastKickTeam: null,
    lastKickAt: -100,
    lastKickKind: null,
    passFromId: null,
    passFromTeam: null,
    passAt: -100,
    pendingAssistId: null,
    postCd: 0,
    bounceCd: 0,
  };
}

/**
 * Reset a ball state to the centre spot, ready for kickoff.
 * @param {object} ball - The ball state to mutate.
 * @returns {void}
 */
export function resetBall(ball) {
  const fresh = createBallState();
  for (const key of Object.keys(fresh)) {
    ball[key] = fresh[key];
  }
}

/**
 * The ball's current speed in px/s.
 * @param {object} ball - The ball state.
 * @returns {number} The speed.
 */
export function ballSpeed(ball) {
  return Math.hypot(ball.vx || 0, ball.vy || 0);
}

/**
 * Record a deliberate kick (shot or pass) by a player, including the
 * assist chain: a pass remembers its passer until a teammate first
 * touches the ball, and a shot by that teammate keeps the assist alive.
 * @param {object} state - The game state.
 * @param {object} player - The kicking player.
 * @param {string} kind - 'shot' or 'pass'.
 * @param {number} time - The current simulation time.
 * @returns {void}
 */
export function noteKick(state, player, kind, time) {
  const ball = state.ball;
  ball.lastTouchId = player.id;
  ball.lastTouchTeam = player.team;
  ball.lastTouchAt = time;
  ball.lastKickId = player.id;
  ball.lastKickTeam = player.team;
  ball.lastKickAt = time;
  ball.lastKickKind = kind;
  if (kind === 'pass') {
    ball.passFromId = player.id;
    ball.passFromTeam = player.team;
    ball.passAt = time;
    ball.pendingAssistId = null;
  } else {
    if (ball.passFromId && ball.passFromTeam === player.team
      && ball.passFromId !== player.id) {
      ball.pendingAssistId = ball.passFromId;
    }
    ball.passFromId = null;
    ball.passFromTeam = null;
  }
}

/**
 * Record body contact between a player and the ball: updates the last
 * touch and consumes a waiting pass (a teammate's first touch banks the
 * assist, an opponent's interception cancels it).
 * @param {object} state - The game state.
 * @param {object} player - The touching player.
 * @param {number} time - The current simulation time.
 * @returns {void}
 */
function recordContact(state, player, time) {
  const ball = state.ball;
  ball.lastTouchId = player.id;
  ball.lastTouchTeam = player.team;
  ball.lastTouchAt = time;
  if (ball.passFromId) {
    if (ball.passFromTeam === player.team && ball.passFromId !== player.id) {
      ball.pendingAssistId = ball.passFromId;
    }
    ball.passFromId = null;
    ball.passFromTeam = null;
  }
  if (ball.pendingAssistId && ball.pendingAssistId !== player.id) {
    const holder = state.players.find((entry) => entry.id === ball.pendingAssistId);
    if (holder && holder.team !== player.team) {
      ball.pendingAssistId = null;
    }
  }
}

/**
 * Emit a wall bounce event after a hard impact (rate limited).
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @param {number} impact - The normal impact speed.
 * @param {string} side - 'top', 'bottom', 'left' or 'right'.
 * @returns {void}
 */
function noteBounce(state, ctx, impact, side) {
  const ball = state.ball;
  if (impact < 170 || ball.bounceCd > 0) {
    return;
  }
  ball.bounceCd = 0.18;
  ctx.emit('bounce', {
    x: Math.round(ball.x), y: Math.round(ball.y), side, speed: Math.round(impact),
  });
}

/**
 * Bounce the ball off the goal posts (spin-free: the tangential speed is
 * kept, the normal speed reflects with a little loss).
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
function collidePosts(state, ctx) {
  const ball = state.ball;
  for (const post of pitchGeomOf(state.pitchGeom).posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const reach = BALL_R + POST_RADIUS;
    const distSq = dx * dx + dy * dy;
    if (distSq >= reach * reach || distSq < 0.0001) {
      continue;
    }
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = post.x + nx * reach;
    ball.y = post.y + ny * reach;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + POST_RESTITUTION) * vn * nx;
      ball.vy -= (1 + POST_RESTITUTION) * vn * ny;
      if (-vn > 140 && ball.postCd <= 0) {
        ball.postCd = 0.25;
        ctx.emit('post', { x: Math.round(ball.x), y: Math.round(ball.y), speed: Math.round(-vn) });
      }
    }
  }
}

/**
 * Collide the ball with the pitch walls, posts and net, and report a
 * goal when the ball centre crosses a goal line inside the mouth.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {?string} 'left' or 'right' when a goal was scored, else null.
 */
export function collideBallWalls(state, ctx) {
  const ball = state.ball;
  const geom = pitchGeomOf(state.pitchGeom);
  if (ball.inNet) {
    const bounds = netBoundsForSide(ball.inNet, geom);
    if (ball.x < bounds.minX + BALL_R) {
      ball.x = bounds.minX + BALL_R;
      if (ball.vx < 0) ball.vx = -ball.vx * 0.25;
    }
    if (ball.x > bounds.maxX - BALL_R) {
      ball.x = bounds.maxX - BALL_R;
      if (ball.vx > 0) ball.vx = -ball.vx * 0.25;
    }
    if (ball.y < bounds.minY + BALL_R) {
      ball.y = bounds.minY + BALL_R;
      if (ball.vy < 0) ball.vy = -ball.vy * 0.25;
    }
    if (ball.y > bounds.maxY - BALL_R) {
      ball.y = bounds.maxY - BALL_R;
      if (ball.vy > 0) ball.vy = -ball.vy * 0.25;
    }
    return null;
  }

  if (ball.y < geom.top + BALL_R) {
    ball.y = geom.top + BALL_R;
    if (ball.vy < 0) {
      noteBounce(state, ctx, -ball.vy, 'top');
      ball.vy = -ball.vy * WALL_RESTITUTION;
    }
  }
  if (ball.y > geom.bottom - BALL_R) {
    ball.y = geom.bottom - BALL_R;
    if (ball.vy > 0) {
      noteBounce(state, ctx, ball.vy, 'bottom');
      ball.vy = -ball.vy * WALL_RESTITUTION;
    }
  }

  const mouthOpen = state.phase === 'play' || state.phase === 'settle';
  const inMouth = mouthOpen
    && ball.y > geom.goalTop && ball.y < geom.goalBottom;
  if (ball.x < geom.left + BALL_R && !inMouth) {
    ball.x = geom.left + BALL_R;
    if (ball.vx < 0) {
      noteBounce(state, ctx, -ball.vx, 'left');
      ball.vx = -ball.vx * WALL_RESTITUTION;
    }
  }
  if (ball.x > geom.right - BALL_R && !inMouth) {
    ball.x = geom.right - BALL_R;
    if (ball.vx > 0) {
      noteBounce(state, ctx, ball.vx, 'right');
      ball.vx = -ball.vx * WALL_RESTITUTION;
    }
  }

  applyRoundedCorners(ball, BALL_R, geom);
  collidePosts(state, ctx);

  if (inMouth && ball.x < geom.left) {
    return 'left';
  }
  if (inMouth && ball.x > geom.right) {
    return 'right';
  }
  return null;
}

/**
 * Advance the ball one tick: curve, drag, sub-stepped movement (fast
 * shots cannot tunnel through posts), then wall/post/net collisions.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id (curve only).
 * @param {number} dt - Tick length in seconds.
 * @param {object} ctx - The simulation context.
 * @returns {?string} 'left' or 'right' when a goal was scored, else null.
 */
export function stepBallPhysics(state, inputs, dt, ctx) {
  const ball = state.ball;
  ball.postCd = Math.max(0, ball.postCd - dt);
  ball.bounceCd = Math.max(0, ball.bounceCd - dt);

  if (state.phase === 'play' && ball.curveTime > 0 && ball.curveBy) {
    const shooterInput = inputs ? inputs[ball.curveBy] : null;
    const move = shooterInput && shooterInput.move ? shooterInput.move : null;
    const speed = ballSpeed(ball);
    if (move && speed > 60) {
      const dirX = ball.vx / speed;
      const dirY = ball.vy / speed;
      const perpX = -dirY;
      const perpY = dirX;
      const side = move.x * perpX + move.y * perpY;
      const accel = CURVE_ACCEL * ball.curvePower * side;
      ball.vx += perpX * accel * dt;
      ball.vy += perpY * accel * dt;
    }
    ball.curveTime = Math.max(0, ball.curveTime - dt);
  }

  const drag = ball.inNet
    ? NET_DRAG
    : (state.pitchId === 'ice' ? ICE_BALL_DRAG : BALL_DRAG);
  const dragFactor = Math.exp(-drag * dt);
  ball.vx *= dragFactor;
  ball.vy *= dragFactor;

  const speed = ballSpeed(ball);
  const substeps = clamp(Math.ceil((speed * dt) / (BALL_R * 0.6)), 1, 4);
  const subDt = dt / substeps;
  let goalSide = null;
  for (let index = 0; index < substeps; index += 1) {
    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;
    goalSide = collideBallWalls(state, ctx);
    if (goalSide) {
      break;
    }
  }

  if (!goalSide && ballSpeed(ball) < 9) {
    ball.vx = 0;
    ball.vy = 0;
  }
  const finalSpeed = ballSpeed(ball);
  if (finalSpeed > 0) {
    ball.angle = wrapAngle(ball.angle + (finalSpeed * dt) / BALL_R);
  }
  return goalSide;
}

/**
 * Resolve ball contacts with player bodies: a running player knocks the
 * ball ahead (close control at low speed, looser touches at full
 * speed), and a ball hitting a standing player bounces off softly.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function resolveBallPlayers(state, ctx) {
  const ball = state.ball;
  if (ball.inNet) {
    return;
  }
  const touchDist = PLAYER_R + BALL_R;
  for (const player of state.players) {
    let dx = ball.x - player.x;
    let dy = ball.y - player.y;
    let dist = Math.hypot(dx, dy);
    if (dist >= touchDist) {
      continue;
    }
    if (dist < 0.001) {
      dx = Math.cos(player.facing);
      dy = Math.sin(player.facing);
      dist = 1;
    }
    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = player.x + nx * (touchDist + 0.5);
    ball.y = player.y + ny * (touchDist + 0.5);
    recordContact(state, player, ctx.time);
    if (player.touchCd > 0) {
      continue;
    }

    const pvN = player.vx * nx + player.vy * ny;
    const bvN = ball.vx * nx + ball.vy * ny;
    const relN = bvN - pvN;
    const playerSpeed = Math.hypot(player.vx, player.vy);
    const pushing = pvN > 25 && relN < 25;
    const ballHits = relN < -25;
    if (!pushing && !ballHits) {
      continue;
    }

    const tx = -ny;
    const ty = nx;
    const bvT = ball.vx * tx + ball.vy * ty;
    const pvT = player.vx * tx + player.vy * ty;
    let newN;
    let kind;
    if (pushing) {
      const frac = clamp(playerSpeed / MAX_SPEED, 0, 1.3);
      newN = Math.max(bvN * 0.2, pvN * 1.15 + 35 + 55 * frac * frac);
      newN = Math.min(newN, 620);
      kind = 'dribble';
      player.touchCd = 0.16;
    } else {
      newN = -bvN * 0.38 + pvN * 0.5;
      kind = 'block';
      player.touchCd = 0.12;
    }
    const newT = bvT * 0.55 + pvT * 0.75;
    ball.vx = nx * newN + tx * newT;
    ball.vy = ny * newN + ty * newT;
    if (kind === 'dribble' || ballSpeed(ball) > 220) {
      ctx.emit('touch', {
        playerId: player.id,
        kind,
        x: Math.round(ball.x),
        y: Math.round(ball.y),
      });
    }
  }
}

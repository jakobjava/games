// Chaos Golf rules: shooting, turns, hole flow, scoring and results.
//
// The state here is plain JSON data. Static hole geometry stays in the hole
// definitions; the state only stores the hole id and the moving balls.

import { getHole, holes, courses } from './holes/index.js';
import {
  MAX_PULL, MAX_SPEED, REST_SPEED, advanceBalls, teePositions,
} from './physics.js';

export const HOLE_TIME = 60;
export const HURRY_TIME = 15;
export const SCORECARD_TIME = 4;
export const STROKE_CAP = 8;
export const CAP_SCORE = 10;
export const MIN_PULL = 15;

const COURSE_IDS = ['meadow', 'desert', 'glacier'];

/**
 * Choose the ordered list of hole ids for a round from the settings.
 * @param {object} ctx - The simulation context.
 * @returns {Array<string>} The hole ids to play.
 */
export function selectHoleIds(ctx) {
  const settings = ctx.settings || {};
  let wanted = Number.parseInt(settings.holes, 10);
  if (![3, 6, 9].includes(wanted)) wanted = 3;
  const courseSetting = COURSE_IDS.includes(settings.course) ? settings.course : 'random';

  if (wanted === 3) {
    const courseId = courseSetting === 'random' ? ctx.rng.pick(COURSE_IDS) : courseSetting;
    const pool = courses[courseId].map((hole) => hole.id);
    return ctx.rng.shuffle(pool).slice(0, 3);
  }

  if (courseSetting !== 'random') {
    const coursePool = courses[courseSetting].map((hole) => hole.id);
    const first = ctx.rng.shuffle(coursePool).slice(0, Math.min(3, coursePool.length));
    const restPool = holes
      .map((hole) => hole.id)
      .filter((id) => !first.includes(id));
    const rest = ctx.rng.shuffle(restPool).slice(0, wanted - first.length);
    return [...first, ...rest];
  }

  const pool = holes.map((hole) => hole.id);
  return ctx.rng.shuffle(pool).slice(0, wanted);
}

function placeBallsOnTee(state) {
  const hole = getHole(state.holeId) || holes[0];
  const positions = teePositions(hole, state.balls.length);
  state.balls.forEach((ball, index) => {
    ball.x = positions[index].x;
    ball.y = positions[index].y;
    ball.vx = 0;
    ball.vy = 0;
    ball.strokes = 0;
    ball.sunk = false;
    ball.capped = false;
    ball.splashed = false;
    // Not shot yet on this hole: a ghost ball other balls pass through.
    ball.ghost = true;
    ball.aiming = false;
    ball.aimX = ball.x;
    ball.aimY = ball.y;
    ball.lastX = ball.x;
    ball.lastY = ball.y;
    ball.sunkAt = null;
    ball.teleCooldown = 0;
    ball.cupInside = false;
  });
}

function startHole(state) {
  placeBallsOnTee(state);
  state.phase = 'play';
  state.holeTime = 0;
  state.timeLeft = HOLE_TIME;
  state.scorecardLeft = 0;
  state.hurryUp = false;
  state.firstInDone = false;
}

/**
 * Set up a whole round.
 * @param {object} ctx - The simulation context.
 * @returns {object} The initial game state.
 */
export function setupRound(ctx) {
  const holeIds = selectHoleIds(ctx);
  const players = ctx.players || [];
  const state = {
    holeIds,
    holeIndex: 0,
    holeId: holeIds[0],
    phase: 'play',
    balls: players.map((player) => ({
      id: player.id,
      x: 0, y: 0, vx: 0, vy: 0,
      strokes: 0,
      sunk: false, capped: false, splashed: false, ghost: true,
      aiming: false, aimX: 0, aimY: 0,
      lastX: 0, lastY: 0, sunkAt: null,
      teleCooldown: 0, cupInside: false,
    })),
    totals: {},
    holeScores: {},
    sinkTimes: {},
    holeInOnes: {},
    firstIns: {},
    bumps: {},
    holeTime: 0,
    // Simulation seconds since the round started (ctx.time of the latest
    // step). The snapshot carries it so clients can drive windmills and
    // movers from the same clock as the host instead of a frozen local one.
    time: 0,
    timeLeft: HOLE_TIME,
    scorecardLeft: 0,
    hurryUp: false,
    firstInDone: false,
    finished: false,
  };
  for (const player of players) {
    state.totals[player.id] = 0;
    state.holeScores[player.id] = [];
    state.sinkTimes[player.id] = 0;
    state.holeInOnes[player.id] = 0;
    state.firstIns[player.id] = 0;
    state.bumps[player.id] = 0;
  }
  startHole(state);
  return state;
}

function playerName(ctx, playerId) {
  const player = (ctx.players || []).find((entry) => entry.id === playerId);
  return player ? player.name : playerId;
}

function emitEvent(ctx, type, data) {
  if (ctx && typeof ctx.emit === 'function') ctx.emit(type, data);
}

function emitFeed(ctx, text) {
  emitEvent(ctx, 'feed', { text });
}

function buttonHeld(input, button) {
  return Boolean(input && input.down && input.down[button]);
}

function buttonPressed(input, button) {
  return Boolean(input && input.pressed && input.pressed[button]);
}

function aimPoint(input) {
  if (input && input.aim && Number.isFinite(input.aim.x) && Number.isFinite(input.aim.y)) {
    return { x: input.aim.x, y: input.aim.y };
  }
  return { x: 0, y: 0 };
}

function processInput(ball, input, ctx) {
  if (ball.sunk || ball.capped) {
    ball.aiming = false;
    return;
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  const aim = aimPoint(input);

  if (ball.aiming) {
    if (speed >= REST_SPEED) {
      // Knocked away while aiming: the shot is gone.
      ball.aiming = false;
      return;
    }
    if (buttonHeld(input, 'secondary') || buttonPressed(input, 'secondary')) {
      ball.aiming = false;
      ball.aimX = aim.x;
      ball.aimY = aim.y;
      return;
    }
    ball.aimX = aim.x;
    ball.aimY = aim.y;
    if (buttonHeld(input, 'primary')) return;

    // Released: shoot from the current pull, unless it barely moved.
    const dx = ball.x - aim.x;
    const dy = ball.y - aim.y;
    const distance = Math.hypot(dx, dy);
    ball.aiming = false;
    if (distance < MIN_PULL || distance === 0) return;
    const pull = Math.min(distance, MAX_PULL);
    const shotSpeed = (pull / MAX_PULL) * MAX_SPEED;
    ball.vx = (dx / distance) * shotSpeed;
    ball.vy = (dy / distance) * shotSpeed;
    ball.ghost = false;
    ball.lastX = ball.x;
    ball.lastY = ball.y;
    ball.strokes += 1;
    emitEvent(ctx, 'shot', {
      playerId: ball.id, x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy,
    });
    return;
  }

  if (speed < REST_SPEED && buttonPressed(input, 'primary')) {
    ball.aiming = true;
    ball.aimX = aim.x;
    ball.aimY = aim.y;
  }
}

function finishHole(state) {
  for (const ball of state.balls) {
    const score = ball.sunk ? ball.strokes : CAP_SCORE;
    state.holeScores[ball.id].push(score);
    state.totals[ball.id] += score;
    const time = ball.sunk && ball.sunkAt !== null ? ball.sunkAt : state.holeTime;
    state.sinkTimes[ball.id] += time;
    ball.aiming = false;
  }
  state.phase = 'scorecard';
  state.scorecardLeft = SCORECARD_TIME;
}

function handleSink(state, ball, event, ctx) {
  ball.aiming = false;
  ball.sunkAt = state.holeTime;
  const holeInOne = ball.strokes === 1;
  const isFirst = !state.firstInDone;
  if (holeInOne) state.holeInOnes[ball.id] += 1;
  if (isFirst) {
    state.firstIns[ball.id] += 1;
    state.firstInDone = true;
  }
  emitEvent(ctx, 'sink', {
    playerId: ball.id, x: event.x, y: event.y, strokes: ball.strokes,
  });
  if (holeInOne) {
    emitEvent(ctx, 'holeInOne', {
      playerId: ball.id, x: event.x, y: event.y, strokes: ball.strokes,
    });
    emitFeed(ctx, `${playerName(ctx, ball.id)} got a hole in one.`);
  } else {
    emitFeed(ctx, `${playerName(ctx, ball.id)} sank it in ${ball.strokes}.`);
  }
}

function handleSplash(ball, event, ctx) {
  ball.splashed = false;
  ball.aiming = false;
  ball.strokes += 1;
  ball.x = ball.lastX;
  ball.y = ball.lastY;
  ball.vx = 0;
  ball.vy = 0;
  ball.teleCooldown = 0;
  ball.cupInside = false;
  emitEvent(ctx, 'splash', {
    playerId: ball.id, x: event.x, y: event.y, reason: event.reason,
  });
  if (event.reason === 'water') {
    emitFeed(ctx, `${playerName(ctx, ball.id)} found the water.`);
  } else {
    emitFeed(ctx, `${playerName(ctx, ball.id)} went out of bounds.`);
  }
}

/**
 * Advance the whole round by one tick.
 * @param {object} state - The game state.
 * @param {object} inputs - Sanitized inputs by player id.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepRound(state, inputs, ctx) {
  if (ctx && Number.isFinite(ctx.time)) state.time = ctx.time;
  if (state.finished) return;
  const dt = ctx.dt || 1 / 60;

  if (state.phase === 'scorecard') {
    state.scorecardLeft -= dt;
    if (state.scorecardLeft > 0) return;
    if (state.holeIndex + 1 >= state.holeIds.length) {
      state.finished = true;
      return;
    }
    state.holeIndex += 1;
    state.holeId = state.holeIds[state.holeIndex];
    startHole(state);
    return;
  }

  state.holeTime += dt;
  state.timeLeft -= dt;

  const hole = getHole(state.holeId) || holes[0];
  for (const ball of state.balls) {
    processInput(ball, inputs ? inputs[ball.id] : null, ctx);
  }

  const activeBalls = state.balls.filter((ball) => !ball.sunk && !ball.capped);
  // Ball collisions always run; ghost balls (not shot yet) are skipped in
  // collideBalls, so a waiting ball can never be knocked off the tee.
  const events = advanceBalls(activeBalls, hole, ctx.time || 0, dt);

  const ballById = new Map(state.balls.map((ball) => [ball.id, ball]));
  for (const event of events) {
    if (event.type === 'wallHit') {
      if (event.speed > 150) {
        emitEvent(ctx, 'wallHit', {
          playerId: event.ballId, x: event.x, y: event.y, kind: event.kind, speed: event.speed,
        });
      }
    } else if (event.type === 'bumperHit') {
      if (event.speed > 120) {
        emitEvent(ctx, 'wallHit', {
          playerId: event.ballId, x: event.x, y: event.y, kind: 'bumper', speed: event.speed,
        });
      }
    } else if (event.type === 'lipOut') {
      emitEvent(ctx, 'wallHit', {
        playerId: event.ballId, x: event.x, y: event.y, kind: 'cup', speed: event.speed,
      });
    } else if (event.type === 'bump') {
      if (event.attackerId && state.bumps[event.attackerId] !== undefined) {
        state.bumps[event.attackerId] += 1;
      }
      emitEvent(ctx, 'bump', {
        playerId: event.attackerId, otherId: event.otherId,
        x: event.x, y: event.y, speed: event.speed,
      });
    } else if (event.type === 'sink') {
      const ball = ballById.get(event.ballId);
      if (ball) handleSink(state, ball, event, ctx);
    } else if (event.type === 'splash') {
      const ball = ballById.get(event.ballId);
      if (ball) handleSplash(ball, event, ctx);
    } else if (event.type === 'teleport') {
      emitEvent(ctx, 'teleport', {
        playerId: event.ballId, x: event.x, y: event.y,
      });
    }
  }

  // Aiming ends when the ball is knocked, and the stroke cap finishes a
  // ball that spent its eighth stroke without sinking.
  for (const ball of state.balls) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (ball.aiming && speed >= REST_SPEED) ball.aiming = false;
    if (!ball.sunk && !ball.capped && ball.strokes >= STROKE_CAP && speed < REST_SPEED) {
      ball.capped = true;
      ball.aiming = false;
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  const unfinished = state.balls.filter((ball) => !ball.sunk && !ball.capped);
  if (unfinished.length === 0 || state.timeLeft <= 0) {
    finishHole(state);
    return;
  }

  const sunkCount = state.balls.filter((ball) => ball.sunk).length;
  if (!state.hurryUp && state.balls.length > 1 && sunkCount * 2 >= state.balls.length) {
    state.hurryUp = true;
    state.timeLeft = Math.min(state.timeLeft, HURRY_TIME);
    emitFeed(ctx, 'Hurry up. Fifteen seconds left.');
  }
}

/**
 * Whether the round has been played to the end.
 * @param {object} state - The game state.
 * @returns {boolean} True after the last scorecard.
 */
export function isRoundOver(state) {
  return Boolean(state.finished);
}

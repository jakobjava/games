// Bot planning for Bean Football: charge and kick decisions, keeper
// and formation positioning, and the per-role plan refresh.

import { clamp } from '../../src/engine/math.js';
import { CENTER_X, CENTER_Y, clampPointToPitch, pitchGeomOf } from './pitch.js';
import { PLAYER_R } from './movement.js';
import {
  aimWithError, bestPassTarget, distBetween, farCornerPoint, goalPoint,
  predictedBallPoint,
} from './bot-aim.js';

/**
 * Start (or retarget) a charged shot: hold primary for a charged
 * stretch scaled by distance, aimed at a fixed target point.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} aimPoint - The point to shoot toward.
 * @param {object} settings - The difficulty settings.
 * @param {object} ctx - The bot simulation context.
 * @param {object} memory - The bot's private memory.
 * @returns {void}
 */
function startCharge(state, me, aimPoint, settings, ctx, memory) {
  memory.mode = 'charge';
  memory.chargeTargetX = aimPoint.x;
  memory.chargeTargetY = aimPoint.y;
  const aim = aimWithError(me, aimPoint, settings.aimError, ctx);
  memory.aimX = aim.x;
  memory.aimY = aim.y;
  memory.destX = state.ball.x;
  memory.destY = state.ball.y;
  const seconds = ctx.rng.range(settings.chargeMin, settings.chargeMax);
  memory.releaseTick = ctx.tick + Math.max(12, Math.round(seconds * 60));
  memory.nextThinkTick = ctx.tick + settings.reactTicks;
  const goal = goalPoint(state, me.attackDir, false);
  const dirX = goal.x - me.x;
  const dirY = goal.y - me.y;
  const len = Math.hypot(dirX, dirY) || 1;
  let nearestOpp = null;
  let nearestDist = Infinity;
  for (const player of state.players) {
    if (player.team === me.team) continue;
    const dist = distBetween(player, state.ball);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestOpp = player;
    }
  }
  if (nearestOpp && nearestDist < 420) {
    const cross = (dirX / len) * (nearestOpp.y - me.y)
      - (dirY / len) * (nearestOpp.x - me.x);
    memory.curveSign = cross > 0 ? -1 : 1;
  } else {
    memory.curveSign = ctx.rng.next() < 0.5 ? -1 : 1;
  }
}

/**
 * Decide whether to kick now (shoot or pass); returns true when a
 * kick action was started. Otherwise the bot keeps dribbling.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} settings - The difficulty settings.
 * @param {object} ctx - The bot simulation context.
 * @param {object} memory - The bot's private memory.
 * @returns {boolean} True when a kick was started.
 */
function kickDecision(state, me, settings, ctx, memory) {
  const ball = state.ball;
  const geom = pitchGeomOf(state.pitchGeom);
  const scaleX = geom.width / 1700;
  const scaleY = geom.height / 900;
  // Shot ranges are tuned on the original pitch; scale them with it so
  // bots still shoot from a similar share of the way to the goal.
  const shotRange = settings.shotRange * scaleX;
  const attackGoal = goalPoint(state, me.attackDir, false);
  const distGoal = distBetween(ball, attackGoal);
  let nearestOppDist = Infinity;
  for (const player of state.players) {
    if (player.team !== me.team) {
      nearestOppDist = Math.min(nearestOppDist, distBetween(player, ball));
    }
  }
  if (distGoal <= shotRange) {
    startCharge(state, me, farCornerPoint(state, me), settings, ctx, memory);
    return true;
  }
  const pass = bestPassTarget(state, me, settings);
  if (pass && nearestOppDist < 230
    && ctx.rng.next() <= settings.passChance) {
    memory.passNow = true;
    const aim = aimWithError(me, pass.point, settings.passError, ctx);
    memory.aimX = aim.x;
    memory.aimY = aim.y;
    return true;
  }
  const ownGoal = goalPoint(state, me.attackDir, true);
  const inDefensiveThird = Math.abs(ball.x - ownGoal.x) < 500 * scaleX;
  if (inDefensiveThird && nearestOppDist < 260) {
    const wingY = ball.y < CENTER_Y ? CENTER_Y - 280 * scaleY : CENTER_Y + 280 * scaleY;
    startCharge(
      state, me,
      { x: attackGoal.x, y: wingY },
      settings, ctx, memory,
    );
    return true;
  }
  if (distGoal <= shotRange + 130 * scaleX && settings.shotRange >= 470
    && ctx.rng.next() < 0.5) {
    startCharge(state, me, farCornerPoint(state, me), settings, ctx, memory);
    return true;
  }
  return false;
}

/**
 * The keeper's arc point: in front of the own goal, pulled toward
 * the ball's height.
 * @param {object} state - The game state.
 * @param {object} me - The bot player (the keeper).
 * @returns {{x: number, y: number}} The keeper point.
 */
function keeperPoint(state, me) {
  const geom = pitchGeomOf(state.pitchGeom);
  const scaleX = geom.width / 1700;
  const scaleY = geom.height / 900;
  const ownGoal = goalPoint(state, me.attackDir, true);
  return clampPointToPitch(
    ownGoal.x + me.attackDir * 165 * scaleX,
    CENTER_Y + clamp((state.ball.y - CENTER_Y) * 0.72, -175 * scaleY, 175 * scaleY),
    52,
    geom,
  );
}

/**
 * The player's kickoff formation spot, shifted with the ball.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @returns {{x: number, y: number}} The shifted home point.
 */
function shiftedHome(state, me) {
  const ball = state.ball;
  const factorX = me.role === 'keeper' ? 0 : me.role === 'forward' ? 0.32 : 0.22;
  return clampPointToPitch(
    me.homeX + (ball.x - CENTER_X) * factorX,
    me.homeY + (ball.y - CENTER_Y) * 0.18,
    65,
    state.pitchGeom,
  );
}

/**
 * Refresh the bot's plan from the current scene snapshot.
 * @param {object} state - The game state.
 * @param {object} me - The bot player.
 * @param {object} settings - The difficulty settings.
 * @param {object} ctx - The bot simulation context.
 * @param {object} memory - The bot's private memory.
 * @returns {void}
 */
export function decide(state, me, settings, ctx, memory) {
  const ball = state.ball;
  const geom = pitchGeomOf(state.pitchGeom);
  const scaleX = geom.width / 1700;
  const scaleY = geom.height / 900;
  const attackGoal = goalPoint(state, me.attackDir, false);
  const ownGoal = goalPoint(state, me.attackDir, true);
  memory.dashNow = false;
  memory.passNow = false;
  memory.intent = 'support';

  let carrier = null;
  let carrierDist = Infinity;
  let closestMate = null;
  let closestMateDist = Infinity;
  for (const player of state.players) {
    const distBall = distBetween(player, ball);
    if (distBall < carrierDist) {
      carrierDist = distBall;
      carrier = player;
    }
    if (player.team === me.team && distBall < closestMateDist) {
      closestMateDist = distBall;
      closestMate = player;
    }
  }
  // A carrier is a player actually in contact range of the ball, not
  // merely the nearest body: with a looser range a bot beside a loose
  // ball would dribble away from it instead of running through it.
  if (carrierDist > PLAYER_R + 24 + 24) {
    carrier = null;
  }
  const iAmClosest = closestMate && closestMate.id === me.id;

  const aimAtGoal = () => {
    const aim = aimWithError(me, attackGoal, settings.aimError * 0.5, ctx);
    memory.aimX = aim.x;
    memory.aimY = aim.y;
  };

  if (carrier && carrier.id === me.id) {
    memory.intent = 'dribble';
    if (distBetween(me, ball) <= 132 && kickDecision(state, me, settings, ctx, memory)) {
      return;
    }
    let dirX = attackGoal.x - ball.x;
    let dirY = attackGoal.y - ball.y;
    const len = Math.hypot(dirX, dirY) || 1;
    dirX /= len;
    dirY /= len;
    let targetX = ball.x + dirX * 260;
    let targetY = ball.y + dirY * 260;
    let nearOpp = null;
    let nearDist = Infinity;
    for (const player of state.players) {
      if (player.team === me.team) continue;
      const dist = distBetween(player, ball);
      if (dist < nearDist) {
        nearDist = dist;
        nearOpp = player;
      }
    }
    if (nearOpp && nearDist < 340) {
      const cross = dirX * (nearOpp.y - ball.y) - dirY * (nearOpp.x - ball.x);
      const side = cross > 0 ? -1 : 1;
      const avoid = clamp((340 - nearDist) / 340, 0, 1) * 150;
      targetX += -dirY * side * avoid;
      targetY += dirX * side * avoid;
    }
    const dest = clampPointToPitch(targetX, targetY, 65, geom);
    memory.destX = dest.x;
    memory.destY = dest.y;
    aimAtGoal();
    return;
  }

  if (carrier && carrier.team === me.team) {
    memory.intent = 'support';
    const home = shiftedHome(state, me);
    const wingY = carrier.y < CENTER_Y ? CENTER_Y + 210 * scaleY : CENTER_Y - 210 * scaleY;
    let destX = home.x + me.attackDir * 170;
    let destY = home.y * 0.45 + wingY * 0.55;
    const toCarrier = Math.hypot(destX - carrier.x, destY - carrier.y);
    if (toCarrier < 200 && toCarrier > 0.001) {
      destX = carrier.x + ((destX - carrier.x) / toCarrier) * 200;
      destY = carrier.y + ((destY - carrier.y) / toCarrier) * 200;
    }
    const dest = clampPointToPitch(destX, destY, 65, geom);
    memory.destX = dest.x;
    memory.destY = dest.y;
    aimAtGoal();
    return;
  }

  if (carrier) {
    memory.intent = 'defend';
    const ballThreat = distBetween(ball, ownGoal);
    if (me.role === 'keeper' && !(ballThreat < settings.keeperComeOut * scaleX && iAmClosest)) {
      const point = keeperPoint(state, me);
      memory.destX = point.x;
      memory.destY = point.y;
      aimAtGoal();
      return;
    }
    if (iAmClosest) {
      if (distBetween(me, ball) <= 132 && kickDecision(state, me, settings, ctx, memory)) {
        return;
      }
      let toGoalX = ownGoal.x - carrier.x;
      let toGoalY = ownGoal.y - carrier.y;
      const len = Math.hypot(toGoalX, toGoalY) || 1;
      toGoalX /= len;
      toGoalY /= len;
      const dest = clampPointToPitch(
        carrier.x + toGoalX * 30,
        carrier.y + toGoalY * 30,
        50,
        geom,
      );
      memory.destX = dest.x;
      memory.destY = dest.y;
      const aim = aimWithError(me, ball, settings.aimError, ctx);
      memory.aimX = aim.x;
      memory.aimY = aim.y;
      memory.intent = 'press';
      if (distBetween(me, carrier) <= 265 && (me.dashCooldown || 0) <= 0
        && ctx.rng.next() <= settings.tackleChance) {
        memory.dashNow = true;
      }
      return;
    }
    if (me.role === 'defender' || me.role === 'keeper') {
      const dest = clampPointToPitch(
        ownGoal.x + (ball.x - ownGoal.x) * 0.38,
        ownGoal.y + (ball.y - ownGoal.y) * 0.38,
        60,
        geom,
      );
      memory.destX = dest.x;
      memory.destY = dest.y;
      aimAtGoal();
      return;
    }
    const home = shiftedHome(state, me);
    memory.destX = home.x;
    memory.destY = home.y;
    aimAtGoal();
    return;
  }

  memory.intent = 'chase';
  if (iAmClosest) {
    if (distBetween(me, ball) <= 132 && kickDecision(state, me, settings, ctx, memory)) {
      return;
    }
    const pred = predictedBallPoint(state, me, settings);
    let dirX = attackGoal.x - pred.x;
    let dirY = attackGoal.y - pred.y;
    const len = Math.hypot(dirX, dirY) || 1;
    dirX /= len;
    dirY /= len;
    const ballComingAtMe = (ball.vx * me.attackDir) < -80;
    const dest = ballComingAtMe
      ? pred
      : clampPointToPitch(pred.x + dirX * 18, pred.y + dirY * 18, 50, geom);
    memory.destX = dest.x;
    memory.destY = dest.y;
    const aim = aimWithError(me, pred, settings.aimError, ctx);
    memory.aimX = aim.x;
    memory.aimY = aim.y;
    return;
  }

  const home = shiftedHome(state, me);
  memory.destX = home.x;
  memory.destY = home.y;
  aimAtGoal();
}


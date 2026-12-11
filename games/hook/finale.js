// Hook Rush ending: section records, the finish line, and the
// photo-finish finale (a short settle where late crossings still
// count, then a frozen reveal). The race tick itself lives in race.js.

import { round1, round2 } from '../../src/engine/math.js';
import { stepProps } from '../../src/props/index.js';
import { stepFlight, tryLand } from './physics.js';
import { detach, leaderId, refreshPlaces } from './rank.js';
import { ordinal, playerName } from './results.js';

export const SETTLE_SECONDS = 2.5;
export const FINALE_SECONDS = 5.5;

/**
 * Record a finished section time for a racer crossing a gate.
 * @param {object} racer - The racer that crossed.
 * @param {number} section - The section index just completed.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function recordSection(racer, section, ctx) {
  const taken = ctx.time - racer.sectionStart;
  const best = racer.bestSections[section];
  if (taken > 0 && (best === null || taken < best)) {
    racer.bestSections[section] = round2(taken);
  }
  racer.sectionStart = ctx.time;
  racer.nextSection = section + 1;
}

/**
 * Mark a racer finished: time, place, feed line and the race clock.
 * @param {object} state - The game state.
 * @param {object} racer - The racer that crossed the finish line.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function finishRacer(state, racer, ctx) {
  racer.finished = true;
  racer.finishTime = round2(ctx.time);
  racer.finishTick = ctx.tick;
  state.finishCount += 1;
  racer.place = state.finishCount;
  detach(racer);
  if (state.leaderFinishAt === null) {
    state.leaderFinishAt = ctx.time;
    state.leaderId = racer.id;
  }
  ctx.emit('finish', {
    playerId: racer.id, place: state.finishCount,
    time: round1(ctx.time), x: Math.round(racer.x), y: Math.round(racer.y),
  });
  ctx.emit('feed', {
    text: `${playerName(ctx, racer.id)} finished ${ordinal(state.finishCount)}.`,
  });
}

/**
 * Start the photo-finish settle: ropes off, inputs ignored, the world
 * keeps flying for a few seconds so late crossings still count.
 * @param {object} state - The game state.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function enterSettle(state, ctx) {
  state.phase = 'settle';
  state.finaleTime = 0;
  state.raceEndAt = ctx.time;
  for (const racer of state.racers) detach(racer);
  ctx.emit('settle', { leaderId: leaderId(state), time: round1(ctx.time) });
}

/**
 * Advance the settle phase: free flight with no inputs, finish line
 * still live, then the reveal freeze.
 * @param {object} state - The game state.
 * @param {object} course - The course definition.
 * @param {object} ctx - The simulation context.
 * @returns {void}
 */
export function stepSettle(state, course, ctx) {
  state.finaleTime += ctx.dt;
  for (const racer of state.racers) {
    racer.prevX = racer.x;
    if (!racer.alive) continue;
    if (racer.grounded) {
      stepFlight(racer, ctx.dt);
      tryLand(racer, course, racer.y - racer.vy * ctx.dt);
    } else {
      const prevY = racer.y;
      stepFlight(racer, ctx.dt);
      tryLand(racer, course, prevY);
    }
    if (racer.finished) {
      const damp = Math.exp(-1.1 * ctx.dt);
      racer.vx *= damp;
      racer.vy *= damp;
    }
    if (racer.y > course.killY + 60) {
      racer.y = course.killY + 60;
      racer.vy = 0;
      racer.vx *= 0.9;
    }
    if (racer.x > racer.bestX) racer.bestX = racer.x;
    if (!racer.finished && racer.prevX < course.finishX && racer.x >= course.finishX) {
      const section = course.gates.length - 1;
      if (racer.nextSection <= section) recordSection(racer, section, ctx);
      finishRacer(state, racer, ctx);
    }
  }
  const bodies = state.racers.filter((racer) => racer.alive && !racer.finished);
  stepProps(state.props, ctx, bodies, { dimension: '2d' });
  refreshPlaces(state);
  if (state.finaleTime >= SETTLE_SECONDS) {
    state.phase = 'reveal';
  }
}
